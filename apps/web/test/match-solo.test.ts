import type { RulePresetId } from '@ludo/engine';
import { soloGameConfig, verifyDice } from '@ludo/shared';
import type { DieValue } from '@ludo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REWARD_TIMEOUT_MS } from '../src/match/LocalMatchController';
import { FAST_FORWARD_MS } from '../src/match/pacing';
import { SAVED_MATCH_KEY } from '../src/match/savedMatch';
import { useMatch } from '../src/match/store';
import type { SoloConfig } from '../src/match/store';
import { useProfile } from '../src/profile/store';
import { current, playToResult, playUntil, startApp, tapOnce, verifyLog, watch } from './match-support';

const match = () => useMatch.getState();
const blitz: SoloConfig = { playerCount: 2, rules: 'blitz', difficulty: 'easy' };

beforeEach(async () => { vi.useFakeTimers(); await startApp(); });
afterEach(() => { match().clear(); vi.useRealTimers(); });

describe('a solo match from start to rewards', () => {
  const setups: SoloConfig[] = [
    { playerCount: 2, rules: 'classic', difficulty: 'easy' },
    { playerCount: 3, rules: 'quick', difficulty: 'medium' },
    { playerCount: 4, rules: 'blitz', difficulty: 'medium' },
    { playerCount: 2, rules: 'fortress', difficulty: 'easy' },
  ];

  it.each(setups)('$rules, $playerCount players, $difficulty', async (config) => {
    await match().startSolo(config);
    const controller = current();
    const { steps, actions } = watch(controller);
    const before = useProfile.getState().profile!;
    await playToResult(controller);

    const { state, result, matchId } = controller.getSnapshot();
    expect(state.phase).toBe('over');
    expect(result).toMatchObject({ ranking: state.ranking, verified: false });
    expect(result!.durationMs).toBeGreaterThan(0);
    expect(steps.map((s) => s.seq)).toEqual(steps.map((_, i) => i + 1));

    const { seed, commitment, rolls } = result!.fairness!;
    expect(rolls).toHaveLength(state.rollCount);
    expect(verifyDice(seed, commitment, rolls as DieValue[])).toBe(true);
    expect(verifyLog(soloGameConfig(config.playerCount, config.rules), seed, [0], config.difficulty, actions())).toEqual(state);

    const after = useProfile.getState().profile!;
    const rank = state.ranking.indexOf(0) + 1;
    expect(after.coins - before.coins).toBe(result!.rewards!.coins);
    expect(after.stats).toMatchObject({ matches: 1, wins: rank === 1 ? 1 : 0, rolls: state.players[0]!.stats.rolls });
    const [entry, ...others] = await useProfile.getState().backend!.history();
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ matchId, mode: 'solo', rules: config.rules, rank, forfeited: false, seat: 0, botDifficulty: config.difficulty });
    expect(entry!.opponents).toHaveLength(config.playerCount - 1);
    expect(entry!.opponents.every((o) => o.bot && o.rank >= 1 && o.rank !== rank)).toBe(true);

    expect(match().saved).toBeNull();
    expect(localStorage.getItem(SAVED_MATCH_KEY)).toBeNull();
  });

  it('describes itself to the screen', async () => {
    await match().startSolo({ playerCount: 4, rules: 'classic', difficulty: 'hard' });
    const snapshot = current().getSnapshot();
    const { profile } = useProfile.getState();
    expect(snapshot).toMatchObject({
      mode: 'solo', rules: 'classic', controllable: [0], mySeat: 0, link: 'local', deadline: null, turnSeconds: null, spectators: 0, roomCode: null,
      result: null, rematch: { requested: false },
    });
    expect(snapshot.seats[0]).toMatchObject({ seat: 0, color: 'red', kind: 'human', playerId: profile!.id, name: profile!.name, avatar: profile!.loadout.avatar, difficulty: null });
    const bots = snapshot.seats.slice(1);
    expect(bots.map((b) => b.seat)).toEqual([1, 2, 3]);
    expect(bots.every((b) => b.kind === 'bot' && b.difficulty === 'hard' && /^Bot \p{L}+$/u.test(b.name) && b.level > 1)).toBe(true);
    expect(new Set(snapshot.seats.map((s) => s.name)).size).toBe(4);
    expect(new Set(snapshot.seats.map((s) => s.avatar)).size).toBe(4);
  });
});

describe('when the profile cannot pay', () => {
  const finishWith = async (change: () => void) => {
    await match().startSolo(blitz);
    const controller = current();
    watch(controller);
    change();
    await playToResult(controller);
    return controller;
  };
  const patchBackend = (patch: object) => useProfile.setState((s) => ({ backend: { ...s.backend!, ...patch } }));

  it.each([
    ['rejects', () => patchBackend({ finishSolo: () => Promise.reject(new Error('offline')) })],
    ['refuses', () => patchBackend({ finishSolo: async () => ({ ok: false, error: 'offline' }) })],
    ['never answers', () => patchBackend({ finishSolo: () => new Promise(() => {}) })],
    ['is another profile than the one that issued the seed', () => patchBackend({ source: 'server' })],
    ['is gone', () => useProfile.setState({ backend: null })],
  ])('the result still appears, without rewards, when it %s', async (_, change) => {
    const { result } = (await finishWith(change)).getSnapshot();
    expect(result).toMatchObject({ rewards: null, verified: false });
    expect(result!.fairness!.rolls.length).toBeGreaterThan(0);
  });

  it('adds rewards that arrive after the result was shown', async () => {
    const real = useProfile.getState().backend!;
    const controller = await finishWith(() => patchBackend({
      finishSolo: async (...args: Parameters<typeof real.finishSolo>) => {
        await new Promise((resolve) => { setTimeout(resolve, REWARD_TIMEOUT_MS + 5000); });
        return real.finishSolo(...args);
      },
    }));
    expect(controller.getSnapshot().result!.rewards).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(controller.getSnapshot().result!.rewards).not.toBeNull();
  });

  it('marks rewards from the server as verified', async () => {
    patchBackend({ source: 'server' });
    const { result } = (await finishWith(() => {})).getSnapshot();
    expect(result).toMatchObject({ verified: true });
    expect(result!.rewards).not.toBeNull();
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('offline'))],
    ['never answers', () => new Promise(() => {})],
  ])('a match starts anyway when beginSolo %s, and cannot be paid later', async (_, beginSolo) => {
    patchBackend({ beginSolo });
    const started = match().startSolo(blitz);
    await vi.advanceTimersByTimeAsync(5000);
    await started;
    const controller = current();
    watch(controller);
    await playToResult(controller);
    expect(controller.getSnapshot().result!.rewards).toBeNull();
    expect(useProfile.getState().profile!.stats.matches).toBe(0);
  });
});

describe('saving and resuming', () => {
  const config: SoloConfig = { playerCount: 3, rules: 'quick', difficulty: 'easy' };

  it('continues exactly where the match was closed, and ends as if it had never stopped', async () => {
    await match().startSolo(config);
    const startedAt = Date.now();
    const first = current();
    const beforeClosing = watch(first);
    await playUntil(first, () => first.getSnapshot().state.actionCount >= 60);
    const closed = first.getSnapshot();
    const closedAt = Date.now();
    match().clear();
    const saved = match().saved!;
    expect(saved).toMatchObject({ mode: 'solo', rules: 'quick', playerCount: 3 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(first.getSnapshot()).toBe(closed);

    const resumedAt = Date.now();
    expect(match().resume()).toBe(true);
    const second = current();
    expect(second).not.toBe(first);
    expect(second.getSnapshot()).toMatchObject({ matchId: closed.matchId, state: closed.state, seats: closed.seats });
    const afterResuming = watch(second);
    await playToResult(second);

    const { state, result } = second.getSnapshot();
    const log = [...beforeClosing.actions(), ...afterResuming.actions()];
    expect(result!.fairness!.rolls).toHaveLength(state.rollCount);
    expect(verifyLog(soloGameConfig(3, 'quick'), result!.fairness!.seed, [0], 'easy', log)).toEqual(state);
    expect(result!.rewards).not.toBeNull();
    // Counts from the last save, so up to one playing tick (1 s here) before closing may be missing. The minute away is not in it.
    const played = closedAt - startedAt + (Date.now() - resumedAt);
    expect(result!.durationMs).toBeLessThanOrEqual(played);
    expect(result!.durationMs).toBeGreaterThan(played - 2500);
  });

  it('is offered again after a reload', async () => {
    await match().startSolo(config);
    const { matchId } = current().getSnapshot();
    vi.resetModules();
    const reloaded = (await import('../src/match/store')).useMatch;
    expect(reloaded.getState()).toMatchObject({ controller: null, saved: { mode: 'solo', rules: 'quick', playerCount: 3 } });
    expect(reloaded.getState().resume()).toBe(true);
    expect(reloaded.getState().controller!.getSnapshot().matchId).toBe(matchId);
    reloaded.getState().clear();
  });

  it('has nothing to resume after leaving or discarding', async () => {
    await match().startSolo(config);
    current().leave();
    expect(match().saved).toBeNull();
    expect(match().resume()).toBe(false);

    await match().startSolo(config);
    match().clear();
    expect(match().saved).not.toBeNull();
    match().discardSaved();
    expect(match().saved).toBeNull();
    expect(match().resume()).toBe(false);
  });

  it('drops damaged saves instead of crashing', async () => {
    await match().startSolo(config);
    await playUntil(current(), () => current().getSnapshot().state.actionCount >= 5);
    match().clear();
    const good = JSON.parse(localStorage.getItem(SAVED_MATCH_KEY)!) as Record<string, unknown>;
    const damaged: unknown[] = [
      null, 7, [], {}, { ...good, version: 99 }, { ...good, seed: 5 }, { ...good, matchId: null }, { ...good, issuer: 'me' }, { ...good, elapsedMs: 'x' },
      { ...good, actions: 'none' }, { ...good, actions: [null] }, { ...good, actions: [{ type: 'MOVE', seat: 0, token: 0 }] },
      { ...good, request: { mode: 'solo', config: { ...config, playerCount: 5 } } }, { ...good, request: { mode: 'solo', config: { ...config, rules: 'toString' } } },
      { ...good, request: { mode: 'solo', config: { ...config, difficulty: 'god' } } }, { ...good, request: { mode: 'local', config: { rules: 'quick', players: [] } } },
      { ...good, request: { mode: 'local', config: { rules: 'quick', players: [null, 3] } } }, { ...good, request: { mode: 'online' } },
      { ...good, actions: [{ type: 'FORFEIT', seat: 0 }, { type: 'FORFEIT', seat: 1 }] },
    ];
    for (const raw of [...damaged.map((d) => JSON.stringify(d)), '{"version":1,', '']) {
      localStorage.setItem(SAVED_MATCH_KEY, raw);
      expect(match().resume()).toBe(false);
      expect(match().controller).toBeNull();
      expect(localStorage.getItem(SAVED_MATCH_KEY)).toBeNull();
    }
    localStorage.setItem(SAVED_MATCH_KEY, JSON.stringify(good));
    expect(match().resume()).toBe(true);
  });
});

describe('switching matches', () => {
  it('rematch starts the same setup with new dice', async () => {
    await match().startSolo(blitz);
    const first = current();
    watch(first);
    await playToResult(first);
    first.rematch();
    expect(first.getSnapshot().rematch).toMatchObject({ requested: true });
    first.rematch();
    await vi.advanceTimersByTimeAsync(0);
    const second = current();
    expect(second).not.toBe(first);
    expect(second.getSnapshot()).toMatchObject({ mode: 'solo', rules: 'blitz', result: null, state: { actionCount: 0 } });
    expect(second.getSnapshot().state.players).toHaveLength(2);
    expect(second.getSnapshot().matchId).not.toBe(first.getSnapshot().matchId);
    expect(match().saved).not.toBeNull();
  });

  it('a slow start does not replace what was opened meanwhile', async () => {
    let answer: (v: { matchId: string; seed: string }) => void = () => {};
    useProfile.setState((s) => ({ backend: { ...s.backend!, beginSolo: () => new Promise((resolve) => { answer = resolve; }) } }));
    const slow = match().startSolo(blitz);
    match().startLocal({ rules: 'quick', players: [{ seat: 0, name: 'A', avatar: 'tiger', kind: 'human' }, { seat: 2, name: 'B', avatar: 'fox', kind: 'human' }] });
    const local = current();
    answer({ matchId: 'late', seed: 'late' });
    await slow;
    expect(current()).toBe(local);
  });
});

describe('after the human is done', () => {
  it('the bots settle the other places quickly, without waiting for the screen', async () => {
    const rules: RulePresetId = 'blitz';
    for (let attempt = 0; attempt < 40; attempt++) {
      await match().startSolo({ playerCount: 4, rules, difficulty: 'easy' });
      const controller = current();
      let silent = false;
      controller.onStep((step) => {
        const me = step.after.players[0]!;
        if (!silent) controller.presented(step.seq);
        if (me.status === 'finished') silent = true;
      });
      // Coming last also ends the match, without the human ever finishing.
      await playUntil(controller, () => silent || controller.getSnapshot().state.phase === 'over');
      if (controller.getSnapshot().state.phase === 'over') continue;
      const { actionCount } = controller.getSnapshot().state;
      await vi.advanceTimersByTimeAsync(20 * FAST_FORWARD_MS);
      const { state } = controller.getSnapshot();
      if (state.phase === 'over') continue;
      expect(state.actionCount).toBeGreaterThanOrEqual(actionCount + 15);
      return;
    }
    throw new Error('the human never finished early enough to watch the rest');
  });
});

it('tapOnce does nothing on a bot turn', async () => {
  await match().startSolo(blitz);
  const controller = current();
  await playUntil(controller, () => controller.getSnapshot().state.turn === 2);
  const before = controller.getSnapshot();
  tapOnce(controller);
  expect(controller.getSnapshot()).toBe(before);
});
