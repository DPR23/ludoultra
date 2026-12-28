import { HOME, YARD, applyAction, createGame, validateState } from '@ludo/engine';
import type { GameState, RulePresetId, Seat } from '@ludo/engine';
import { describe, expect, it, vi } from 'vitest';
import { PresentationQueue } from '../src/fx/PresentationQueue';
import type { QueueOptions, Tuning } from '../src/fx/PresentationQueue';
import { DemoController } from '../src/fx/dev/DemoController';
import type { DemoOptions } from '../src/fx/dev/DemoController';
import { ANSWER_TIMEOUT, REDUCED, SPEED, TIMING, catchUp } from '../src/fx/timing';

/** Manual clock: timers fire in due order, and only when told to. */
class FakeClock {
  time = 0;
  private timers: { id: number; at: number; fn: () => void }[] = [];
  private ids = 0;
  now = (): number => this.time;
  set = (fn: () => void, ms: number): number => { const id = ++this.ids; this.timers.push({ id, at: this.time + ms, fn }); return id; };
  clear = (id: unknown): void => { this.timers = this.timers.filter((t) => t.id !== id); };
  get pending(): number { return this.timers.length; }
  tick(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const next = this.timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      this.time = Math.max(this.time, next.at);
      this.clear(next.id);
      next.fn();
    }
    this.time = end;
  }
}

function setup(options: DemoOptions = {}, tuning: Partial<Tuning> = {}, more: QueueOptions = {}) {
  const clock = new FakeClock();
  const controller = new DemoController({ timers: clock, ...options });
  const sounds: string[] = [];
  let hidden = false;
  const visibilityListeners = new Set<() => void>();
  const queue = new PresentationQueue(controller, {
    clock, tuning: () => ({ speed: 'normal', reduced: false, autoMove: false, ...tuning }),
    sfx: (name) => sounds.push(name),
    visibility: { hidden: () => hidden, subscribe: (cb) => { visibilityListeners.add(cb); return () => visibilityListeners.delete(cb); } },
    ...more,
  });
  queue.start();
  const seen: { t: number; what: string }[] = [];
  let last = queue.getView();
  queue.subscribe(() => {
    const v = queue.getView();
    if (v.die !== last.die) seen.push({ t: clock.time, what: `die ${v.die.seat} ${v.die.rolling ? 'rolling' : v.die.value}` });
    if (v.activeSeat !== last.activeSeat) seen.push({ t: clock.time, what: `turn ${v.activeSeat}` });
    v.tokens.forEach((t, i) => { if (t.steps !== last.tokens[i]?.steps) seen.push({ t: clock.time, what: `token ${t.seat}-${t.token} ${t.steps}` }); });
    if (v.callout && v.callout !== last.callout) seen.push({ t: clock.time, what: `say ${v.callout.text}` });
    last = v;
  });
  return {
    clock, controller, queue, sounds, seen,
    view: () => queue.getView(),
    steps: (seat: Seat) => queue.getView().tokens.filter((t) => t.seat === seat).map((t) => t.steps),
    setHidden: (h: boolean) => { hidden = h; for (const l of visibilityListeners) l(); },
  };
}
const shownSteps = (state: GameState): number[] => state.players.flatMap((p) => [...p.tokens]);

describe('PresentationQueue timeline', () => {
  it('rolls, hops cell by cell, then passes the turn, and acknowledges each step once it has been shown', () => {
    const g = setup({ controllable: [0], mySeat: 0, tokens: { 0: [3, -1, -1, -1] }, dice: [3] });
    expect(g.view().canRoll).toBe(true);
    g.queue.roll();
    expect(g.view().die).toEqual({ seat: 0, value: null, rolling: true });
    expect(g.view().canRoll).toBe(false);
    g.clock.tick(TIMING.tumble - 1);
    expect(g.view().die.rolling).toBe(true);
    g.clock.tick(1);
    expect(g.view().die).toEqual({ seat: 0, value: 3, rolling: false });
    expect(g.controller.log.presented).toEqual([]);
    expect(g.view().mustMove).toBe(false);
    g.clock.tick(TIMING.settle);
    expect(g.controller.log.presented).toEqual([1]);
    expect(g.view().mustMove).toBe(true);
    expect(g.view().tokens.filter((t) => t.movable).map((t) => t.token)).toEqual([0]);

    g.queue.select(0);
    expect(g.view().mustMove).toBe(false);
    const hops = [4, 5, 6].map((s) => { const now = g.steps(0)[0]; g.clock.tick(TIMING.hop); return [now, s]; });
    expect(hops.every(([now, s]) => now === s)).toBe(true);
    expect(g.view().activeSeat).toBe(1);
    g.clock.tick(TIMING.turnChange);
    expect(g.controller.log.presented).toEqual([1, 2]);
    expect(g.sounds).toEqual(['dice-shake', 'dice-land', 'step', 'step', 'step']);
    expect(g.view().busy).toBe(false);
  });

  it('releases a token with a single leap and offers the extra roll', () => {
    const g = setup({ controllable: [0], mySeat: 0 });
    g.controller.play({ type: 'ROLL', seat: 0, value: 6 });
    g.clock.tick(TIMING.tumble + TIMING.settle);
    g.queue.select(2);
    expect(g.steps(0)).toEqual([-1, -1, 0, -1]);
    expect(g.view().tokens.find((t) => t.seat === 0 && t.token === 2)?.motion?.kind).toBe('release');
    g.clock.tick(TIMING.release + TIMING.extraTurn);
    expect(g.view().canRoll).toBe(true);
    expect(g.view().callout?.text).toBe('Six. Roll again');
    expect(g.sounds).toContain('six');
  });

  it('shows the hit before the victim leaves, and says who captured whom', () => {
    const g = setup({ controllable: [0], mySeat: 0, tokens: { 0: [3, 20, -1, -1], 1: [46, -1, -1, -1] } });
    g.controller.play({ type: 'ROLL', seat: 0, value: 4 });
    g.clock.tick(800);
    g.queue.select(0);
    g.clock.tick(TIMING.hop * 4 - 1);
    expect(g.steps(1)[0]).toBe(46);
    g.clock.tick(1);
    expect(g.steps(1)[0]).toBe(YARD);
    expect(g.view().tokens.find((t) => t.seat === 1 && t.token === 0)?.motion?.kind).toBe('captured');
    expect(g.view().callout).toMatchObject({ seat: 0, tone: 'good', text: 'You captured Ravi. Roll again' });
    expect(g.view().bursts.at(-1)).toMatchObject({ kind: 'capture', seat: 1 });
    g.clock.tick(TIMING.capture + TIMING.extraTurn);
    expect(g.view().canRoll).toBe(true);
    expect(g.view().tokens.some((t) => t.airborne)).toBe(false);
  });

  it('counts a token home when it arrives, not when it takes off', () => {
    const g = setup({ controllable: [0], mySeat: 0, tokens: { 0: [54, 20, -1, -1] } });
    g.controller.play({ type: 'ROLL', seat: 0, value: 2 });
    g.clock.tick(800);
    g.queue.select(0);
    g.clock.tick(TIMING.hop + 10);
    expect(g.steps(0)[0]).toBe(HOME);
    expect(g.view().homeCount[0]).toBe(0);
    g.clock.tick(TIMING.home);
    expect(g.view().homeCount[0]).toBe(1);
    expect(g.view().callout?.text).toBe('You brought a token home. Roll again');
  });

  it('explains a roll without a move and a third six before the turn passes', () => {
    const g = setup({ controllable: [0], mySeat: 0 });
    g.controller.play({ type: 'ROLL', seat: 0, value: 3 });
    g.clock.tick(TIMING.tumble + TIMING.settle);
    expect(g.view().callout?.text).toBe('No moves this time');
    expect(g.view().activeSeat).toBe(0);
    g.clock.tick(TIMING.noMoves);
    expect(g.view().activeSeat).toBe(1);

    const h = setup({ controllable: [0, 1, 2, 3], mySeat: 0, tokens: { 0: [3, -1, -1, -1] } });
    for (let i = 0; i < 2; i++) {
      h.controller.play({ type: 'ROLL', seat: 0, value: 6 });
      h.controller.play({ type: 'MOVE', seat: 0, token: 0 });
    }
    h.controller.play({ type: 'ROLL', seat: 0, value: 6 });
    h.clock.tick(10_000);
    expect(h.view().callout).toMatchObject({ tone: 'bad', text: 'Three sixes - turn lost' });
    expect(h.seen.map((s) => s.what).slice(-3)).toEqual(['say Three sixes - turn lost', 'die 1 null', 'turn 1']);
  });

  it('announces a forfeit, clears the tokens and ends a two-player match', () => {
    const g = setup({ seats: [0, 2], controllable: [0], mySeat: 0, tokens: { 2: [10, 20, -1, 56] } });
    g.controller.play({ type: 'FORFEIT', seat: 2 });
    expect(g.view().callout?.text).toBe('Meera left the match');
    expect(g.steps(2)).toEqual([-1, -1, -1, 56]);
    expect(g.view().finished).toBe(false);
    g.clock.tick(TIMING.recall + TIMING.gameOver);
    expect(g.view().finished).toBe(true);
    expect(g.sounds.at(-1)).toBe('victory');
    expect(g.view().canRoll).toBe(false);
  });

  it('scales with the speed setting', () => {
    for (const speed of ['relaxed', 'normal', 'fast'] as const) {
      const g = setup({ controllable: [0], tokens: { 0: [3, -1, -1, -1] } }, { speed });
      g.controller.play({ type: 'ROLL', seat: 0, value: 2 });
      const total = Math.round(TIMING.tumble * SPEED[speed]) + Math.round(TIMING.settle * SPEED[speed]);
      g.clock.tick(total - 1);
      expect(g.view().busy).toBe(true);
      g.clock.tick(1);
      expect(g.view().busy).toBe(false);
    }
  });

  it('keeps the order of information under reduced motion but drops the travel', () => {
    const play = (reduced: boolean) => {
      const g = setup({ controllable: [0], mySeat: 0, tokens: { 0: [3, 20, -1, -1], 1: [46, -1, -1, -1] } }, { reduced });
      g.controller.play({ type: 'ROLL', seat: 0, value: 4 });
      g.controller.play({ type: 'MOVE', seat: 0, token: 0 });
      g.controller.play({ type: 'ROLL', seat: 0, value: 3 });
      g.clock.tick(20_000);
      return g;
    };
    const full = play(false);
    const calm = play(true);
    const milestones = (list: { what: string }[]) => list.map((s) => s.what).filter((w) => !/^token 0-0 [456]$/.test(w));
    expect(milestones(calm.seen)).toEqual(milestones(full.seen));
    expect(calm.seen.at(-1)!.t).toBeLessThan(full.seen.at(-1)!.t * 0.6);
    expect(calm.seen.filter((s) => s.what.startsWith('token 0-0'))).toHaveLength(1);
    expect(calm.view().tokens.find((t) => t.seat === 0 && t.token === 0)?.motion).toMatchObject({ kind: 'fade', ms: REDUCED.move });
  });
});

describe('optimistic input', () => {
  it('starts the die at once and counts the time already spent when a slow answer arrives', () => {
    const g = setup({ controllable: [0], mySeat: 0, tokens: { 0: [3, -1, -1, -1] }, dice: [2], latency: 300 });
    g.queue.roll();
    expect(g.view().die.rolling).toBe(true);
    expect(g.sounds).toEqual(['dice-shake']);
    g.clock.tick(TIMING.tumble);
    expect(g.view().die).toMatchObject({ value: 2, rolling: false });
    expect(g.sounds).toEqual(['dice-shake', 'dice-land']);
  });

  it('keeps tumbling through a very slow answer and never lands in less than the minimum', () => {
    const g = setup({ controllable: [0], tokens: { 0: [3, -1, -1, -1] }, dice: [2], latency: 2000 });
    g.queue.roll();
    g.clock.tick(2000 + TIMING.tumbleMin - 1);
    expect(g.view().die.rolling).toBe(true);
    g.clock.tick(1);
    expect(g.view().die).toMatchObject({ value: 2, rolling: false });
  });

  it('gives the roll back when no answer ever comes, and the next one works', () => {
    const g = setup({ controllable: [0], mySeat: 0, latency: 50, deaf: true, dice: [6] });
    g.queue.roll();
    g.queue.roll();
    g.clock.tick(ANSWER_TIMEOUT.online);
    expect(g.view().die.rolling).toBe(false);
    expect(g.view().canRoll).toBe(true);
    expect(g.view().callout?.text).toContain('Try again');
    g.controller.deaf = false;
    g.queue.roll();
    g.clock.tick(3000);
    expect(g.view().mustMove).toBe(true);
  });

  it('plays an answer that arrives after giving up', () => {
    const g = setup({ controllable: [0], mySeat: 0, latency: ANSWER_TIMEOUT.online + 500, dice: [6] });
    g.queue.roll();
    g.clock.tick(ANSWER_TIMEOUT.online + 500 + TIMING.tumble + TIMING.settle);
    expect(g.view().die.value).toBe(6);
    expect(g.view().mustMove).toBe(true);
  });

  it('gives the choice back when a move is lost, and ignores double taps', () => {
    const g = setup({ controllable: [0], tokens: { 0: [3, 9, -1, -1] }, latency: 50 });
    g.controller.play({ type: 'ROLL', seat: 0, value: 2 });
    g.clock.tick(2000);
    g.controller.deaf = true;
    const move = vi.spyOn(g.controller, 'move');
    g.queue.select(3);
    g.queue.select(1);
    g.queue.select(0);
    expect(move.mock.calls).toEqual([[1]]);
    expect(g.view().chosen).toBe(1);
    g.clock.tick(ANSWER_TIMEOUT.online);
    expect(g.view().mustMove).toBe(true);
    expect(g.view().chosen).toBe(null);
  });

  it('stops tumbling on a reset and jumps to the new state', () => {
    const g = setup({ controllable: [0], latency: 50, deaf: true });
    g.queue.roll();
    const state = createGame({ seats: [0, 1, 2, 3], rules: 'quick', firstTurn: 2 });
    g.controller.resetTo(state);
    expect(g.view().die.rolling).toBe(false);
    expect(g.view().activeSeat).toBe(2);
    expect(g.view().tokens.map((t) => t.steps)).toEqual(shownSteps(state));
    expect(g.view().tokens.every((t) => t.motion === null)).toBe(true);
    g.clock.tick(20_000);
    expect(g.view().canRoll).toBe(false);
  });

  it('locks the buttons while the link is down', () => {
    const g = setup({ controllable: [0], latency: 50 });
    g.controller.patch({ link: 'reconnecting' });
    expect(g.view().canRoll).toBe(false);
    g.controller.patch({ link: 'online' });
    expect(g.view().canRoll).toBe(true);
  });

  it('moves a lone token by itself only when asked to', () => {
    for (const autoMove of [true, false]) {
      const g = setup({ controllable: [0], tokens: { 0: [3, -1, -1, -1] } }, { autoMove });
      g.controller.play({ type: 'ROLL', seat: 0, value: 2 });
      g.clock.tick(5000);
      expect(g.steps(0)[0]).toBe(autoMove ? 5 : 3);
    }
    const two = setup({ controllable: [0], tokens: { 0: [3, 9, -1, -1] } }, { autoMove: true });
    two.controller.play({ type: 'ROLL', seat: 0, value: 2 });
    two.clock.tick(5000);
    expect(two.view().mustMove).toBe(true);
  });
});

describe('keeping up', () => {
  it('leaves a short queue alone and speeds up progressively', () => {
    expect([0, 1, 2].map(catchUp)).toEqual([1, 1, 1]);
    for (let n = 3; n < 30; n++) expect(catchUp(n)).toBeLessThanOrEqual(catchUp(n - 1));
    expect(catchUp(100)).toBeGreaterThan(0);
  });

  /** Fires `count` steps at once, as after a stall of the connection. */
  const flood = (g: ReturnType<typeof setup>, count: number): number => {
    let sent = 0;
    while (sent < count) { const a = g.controller.autoAction(); if (!a || !g.controller.play(a)) break; sent++; }
    return sent;
  };

  it('works through a backlog faster than real time, acknowledging everything in order', () => {
    const g = setup({ controllable: [0, 1, 2, 3], rules: 'blitz', seed: 11 });
    const sent = flood(g, 40);
    expect(sent).toBe(40);
    g.clock.tick(12_000);
    expect(g.view().busy).toBe(false);
    expect(g.controller.log.presented).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(g.view().tokens.map((t) => t.steps)).toEqual(shownSteps(g.controller.getSnapshot().state));
  });

  it.each([false, true])('folds the bots racing for the last places into calm glides (reduced motion: %s)', (reduced) => {
    const g = setup({ controllable: [0], mySeat: 0, rules: 'blitz', tokens: { 0: [55, 3, 3, 3], 1: [0, 0, 0, 0], 2: [0, 0, 0, 0], 3: [0, 0, 0, 0] }, seed: 21, think: 1e9 }, { reduced });
    g.controller.play({ type: 'ROLL', seat: 0, value: 1 });
    g.controller.play({ type: 'MOVE', seat: 0, token: 0 });
    g.clock.tick(6000);
    expect(g.view().callout?.text).toBe('You finish 1st');
    const heard = g.sounds.length;
    let kinds = 0;
    let updates = 0;
    const off = g.queue.subscribe(() => { updates++; if (g.view().tokens.some((t) => t.motion?.kind === 'fade' && t.seat !== 0)) kinds++; });
    let actions = 0;
    while (g.controller.getSnapshot().state.phase !== 'over') { g.controller.play(g.controller.autoAction()!); actions++; g.clock.tick(25); }
    expect(actions).toBeGreaterThan(60);
    // Far fewer pictures than actions, and next to silence.
    expect(updates).toBeLessThan(actions / 2);
    expect(g.sounds.slice(heard).filter((s) => s === 'dice-shake').length).toBeLessThanOrEqual(2);
    if (reduced) expect(kinds).toBeLessThan(6);
    off();
    g.clock.tick(8000);
    expect(g.view().finished).toBe(true);
    expect(g.view().tokens.map((t) => t.steps)).toEqual(shownSteps(g.controller.getSnapshot().state));
    expect(g.controller.log.presented).toEqual(g.controller.log.steps.map((s) => s.seq));
    expect(g.sounds.at(-1)).toBe('victory');
  });

  it('shows the latest state at once when the tab comes back', () => {
    const g = setup({ controllable: [0, 1, 2, 3], rules: 'blitz' });
    flood(g, 5);
    g.setHidden(true);
    flood(g, 5);
    g.setHidden(false);
    expect(g.view().busy).toBe(false);
    expect(g.view().tokens.map((t) => t.steps)).toEqual(shownSteps(g.controller.getSnapshot().state));
    expect(g.controller.log.presented).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(g.clock.pending).toBeLessThanOrEqual(1);
  });

  it('does not hold up the match while hidden', () => {
    const g = setup({ controllable: [], rules: 'blitz', think: 10 });
    g.setHidden(true);
    g.controller.begin();
    g.clock.tick(60_000);
    expect(g.controller.getSnapshot().state.phase).toBe('over');
    expect(g.view().finished).toBe(true);
  });

  it('jumps over a gap in the steps instead of animating nonsense', () => {
    const g = setup({ controllable: [0, 1, 2, 3], rules: 'blitz' });
    g.queue.stop();
    flood(g, 6);
    g.queue.start();
    expect(g.view().tokens.map((t) => t.steps)).toEqual(shownSteps(g.controller.getSnapshot().state));
    g.controller.play(g.controller.autoAction()!);
    g.clock.tick(5000);
    expect(g.view().tokens.map((t) => t.steps)).toEqual(shownSteps(g.controller.getSnapshot().state));
  });

  it('notices a controller whose state moved without a step', () => {
    const g = setup({ controllable: [0] });
    const next = applyAction(g.controller.getSnapshot().state, { type: 'ROLL', seat: 0, value: 6 });
    g.controller.patch({ state: next.state });
    g.clock.tick(1000);
    expect(g.view().mustMove).toBe(true);
  });
});

describe('lifecycle', () => {
  it('survives StrictMode-style start, stop, start and leaves no timer behind', () => {
    const g = setup({ controllable: [0], tokens: { 0: [3, -1, -1, -1] }, dice: [2] });
    g.queue.stop();
    g.queue.start();
    g.queue.start();
    g.queue.roll();
    expect(g.controller.log.steps).toHaveLength(1);
    g.queue.stop();
    expect(g.clock.pending).toBe(0);
    expect(g.controller.log.presented).toEqual([1]);
    g.queue.start();
    expect(g.view().mustMove).toBe(true);
  });

  it('keeps going when a listener, the sound or the controller throws', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const g = setup({ controllable: [], rules: 'blitz', think: 1 }, {}, { sfx: () => { throw new Error('no audio'); } });
    g.queue.subscribe(() => { throw new Error('bad listener'); });
    const presented = g.controller.presented.bind(g.controller);
    let n = 0;
    g.controller.presented = (seq) => { presented(seq); if (++n % 3 === 0) throw new Error('bad controller'); };
    g.controller.begin();
    for (let i = 0; i < 4000 && !g.view().finished; i++) g.clock.tick(1000);
    expect(g.view().finished).toBe(true);
    quiet.mockRestore();
  });
});

describe('whole games', () => {
  it.each(['classic', 'quick', 'blitz', 'fortress'] as RulePresetId[])('plays %s to the end with bots that wait for every animation', (rules) => {
    for (let seed = 1; seed <= 4; seed++) {
      const g = setup({ rules, seed: seed * 977, think: 50 });
      g.controller.begin();
      for (let i = 0; i < 20_000 && !g.view().finished; i++) {
        g.clock.tick(500);
        const v = g.view();
        // The display may lag, but never shows more tokens home than there are.
        if (!v.busy) expect(v.tokens.map((t) => t.steps)).toEqual(shownSteps(g.controller.getSnapshot().state));
      }
      const { state } = g.controller.getSnapshot();
      expect(state.phase).toBe('over');
      expect(validateState(state)).toEqual([]);
      expect(g.view().finished).toBe(true);
      expect(g.controller.log.presented).toEqual(g.controller.log.steps.map((s) => s.seq));
    }
  });

  it('is never stuck, whatever the timing of thousands of steps, resets, hiding and link changes', () => {
    let r = 12345;
    const rand = (): number => { r = (r * 1103515245 + 12345) & 0x7fffffff; return (r >> 8) / 0x7fffff; };
    let total = 0;
    for (let game = 0; game < 25; game++) {
      const g = setup({ rules: (['classic', 'quick', 'blitz', 'fortress'] as const)[game % 4], seed: game * 31 + 5, controllable: [0, 1, 2, 3], mySeat: game % 2 ? 0 : null }, { reduced: game % 5 === 0, autoMove: game % 3 === 0 });
      for (let i = 0; i < 260; i++) {
        const dice = rand();
        if (dice < 0.6) { const a = g.controller.autoAction(); if (a && g.controller.play(a)) total++; }
        else if (dice < 0.75) g.queue.roll();
        else if (dice < 0.85) { const m = g.view().tokens.filter((t) => t.movable); if (m[0]) g.queue.select(m[Math.floor(rand() * m.length)]!.token); }
        else if (dice < 0.88) g.controller.resetTo(g.controller.getSnapshot().state);
        else if (dice < 0.91) g.setHidden(rand() < 0.5);
        else if (dice < 0.93) g.controller.patch({ link: rand() < 0.5 ? 'reconnecting' : 'local' });
        else if (dice < 0.94) { g.queue.stop(); g.queue.start(); }
        g.clock.tick(rand() * rand() * 1500);
      }
      g.setHidden(false);
      g.controller.patch({ link: 'local' });
      g.clock.tick(60_000);
      const { state } = g.controller.getSnapshot();
      const v = g.view();
      expect(v.busy).toBe(false);
      expect(v.tokens.map((t) => t.steps)).toEqual(shownSteps(state));
      expect(v.activeSeat).toBe(state.turn);
      expect([v.canRoll, v.mustMove, v.finished]).toEqual([state.phase === 'roll', state.phase === 'move', state.phase === 'over']);
      const { presented, steps } = g.controller.log;
      expect([...presented].sort((a, b) => a - b)).toEqual(steps.map((s) => s.seq));
    }
    expect(total).toBeGreaterThan(3000);
  });
});

