import { HOME, YARD, globalCell, isSafeCell, pointFor } from '@ludo/engine';
import type { ExtraTurnReason, GameEvent, GameState, Seat, Steps, TokenId } from '@ludo/engine';
import type { HapticKind, Sfx } from '../audio';
import type { MatchController, MatchStep } from '../match/types';
import type { Burst, BurstKind, MotionKind, StageToken, StageView } from './stage';
import { ANSWER_TIMEOUT, KEEP_AFTER_SNAP, LAPSE_BACKLOG, LAPSE_MS, QUIET_PACE, REDUCED, SNAP_BACKLOG, SPEED, TIMING, catchUp } from './timing';

export interface Clock {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}
export interface Tuning { speed: keyof typeof SPEED; reduced: boolean; autoMove: boolean }
/** Page visibility, injectable for tests. */
export interface Visibility { hidden(): boolean; subscribe(cb: () => void): () => void }
export interface QueueOptions {
  clock?: Clock;
  tuning?: () => Tuning;
  visibility?: Visibility;
  sfx?: (name: Sfx, opts?: { step?: number; pan?: number }) => void;
  haptic?: (kind: HapticKind) => void;
}

export const systemClock: Clock = {
  now: () => performance.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};
const pageVisibility: Visibility = {
  hidden: () => typeof document !== 'undefined' && document.hidden,
  subscribe: (cb) => {
    if (typeof document === 'undefined') return () => {};
    document.addEventListener('visibilitychange', cb);
    return () => document.removeEventListener('visibilitychange', cb);
  },
};

/** A stretch of the timeline. `start` runs when it begins, `end` when its time is up; both may be omitted. */
interface Beat { ms: number; start?: (ms: number) => void; end?: () => void }
interface Playing { step: MatchStep; beats: Beat[]; next: number; /** Stands for many skipped steps: fixed pace. */ lapse: boolean }
type Tone = 'good' | 'bad' | 'info';

const MAX_BURSTS = 8;
/** Heard even while rushing through a backlog. */
const ALWAYS_HEARD: ReadonlySet<Sfx> = new Set(['capture', 'home', 'my-turn', 'victory', 'defeat']);
const ORDINAL = ['', '1st', '2nd', '3rd', '4th'];

function attempt(fn: (() => void) | undefined): void {
  try { fn?.(); } catch (error) { console.error('[presentation]', error); }
}

function countHome(state: GameState): Record<Seat, number> {
  const count: Record<Seat, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const p of state.players) count[p.seat] = p.tokens.filter((s) => s >= HOME).length;
  return count;
}

function placeTokens(state: GameState): StageToken[] {
  return state.players.flatMap((p) => p.tokens.map((steps, token) => (
    { seat: p.seat, token: token as TokenId, steps, movable: false, motion: null, airborne: false })));
}

/**
 * Plays MatchSteps as a timed sequence and exposes what is on screen right now. No React, no DOM: the clock, the page
 * visibility and the sound output are injected, so tests drive it with a fake clock.
 *
 * Guarantees: every accepted step gets exactly one `controller.presented(seq)`; the display always ends on the
 * controller's state; nothing waits on anything but the clock.
 */
export class PresentationQueue {
  private readonly clock: Clock;
  private readonly tuning: () => Tuning;
  private readonly visibility: Visibility;
  private readonly output: NonNullable<QueueOptions['sfx']>;
  private readonly haptic: NonNullable<QueueOptions['haptic']>;

  private view: StageView;
  /** State at the end of the last finished (or skipped) step. */
  private shown: GameState;
  private waiting: MatchStep[] = [];
  private playing: Playing | null = null;
  private timer: unknown = null;
  private pumping = false;
  private dirty = false;
  private started = false;
  private teardown: (() => void)[] = [];
  private readonly listeners = new Set<() => void>();
  private ids = 0;
  /** Current duration multiplier; small while catching up. */
  private pace = 1;

  private pendingRoll: { seat: Seat; at: number; timer: unknown } | null = null;
  private pendingMove: { token: TokenId; timer: unknown } | null = null;
  private autoTimer: unknown = null;
  private driftTimer: unknown = null;

  constructor(private readonly controller: MatchController, options: QueueOptions = {}) {
    this.clock = options.clock ?? systemClock;
    this.tuning = options.tuning ?? (() => ({ speed: 'normal', reduced: false, autoMove: false }));
    this.visibility = options.visibility ?? pageVisibility;
    this.output = options.sfx ?? (() => {});
    this.haptic = options.haptic ?? (() => {});
    this.shown = controller.getSnapshot().state;
    this.view = this.viewOf(this.shown, 0);
    this.refresh();
    this.dirty = false;
  }

  /* ---------- Store interface ---------- */

  readonly getView = (): StageView => this.view;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** Connects to the controller. Idempotent; pairs with `stop()` (StrictMode mounts twice). */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.teardown = [
      this.controller.onStep((step) => this.enqueue(step)),
      this.controller.onReset((state) => this.reset(state)),
      this.controller.subscribe(() => this.snapshotChanged()),
      this.visibility.subscribe(() => { if (!this.visibility.hidden()) this.skip(); }),
    ];
    // Anything that happened before we listened is shown as a fact, not as an animation.
    const { state } = this.controller.getSnapshot();
    if (state !== this.shown) this.jump(state);
    this.refresh();
    this.publish();
  }

  /** Disconnects and releases every timer. Unfinished steps are acknowledged so no bot keeps waiting for them. */
  stop(): void {
    if (!this.started) return;
    this.started = false;
    for (const off of this.teardown) attempt(off);
    this.teardown = [];
    const owed = this.drain();
    this.cancelPending();
    this.clock.clear(this.autoTimer);
    this.clock.clear(this.driftTimer);
    this.autoTimer = null;
    this.driftTimer = null;
    if (owed.length > 0) this.jump(owed[owed.length - 1]!.after);
    for (const step of owed) attempt(() => this.controller.presented(step.seq));
  }

  /** Jumps to the latest known state. Called when the tab becomes visible again. */
  skip(): void {
    const owed = this.drain();
    if (owed.length === 0) return;
    this.jump(owed[owed.length - 1]!.after);
    for (const step of owed) attempt(() => this.controller.presented(step.seq));
    this.pump();
  }

  /* ---------- Intents ---------- */

  readonly roll = (): void => {
    if (!this.view.canRoll) return;
    const seat = this.shown.turn;
    const local = this.controller.getSnapshot().link === 'local';
    this.pendingRoll = {
      seat, at: this.clock.now(),
      timer: this.clock.set(() => this.rollUnanswered(), local ? ANSWER_TIMEOUT.local : ANSWER_TIMEOUT.online),
    };
    this.pace = 1;
    this.patch({ die: { seat, value: this.view.die.value, rolling: true } });
    this.sfx('dice-shake');
    this.haptic('light');
    this.refresh();
    this.publish();
    attempt(() => this.controller.roll());
  };

  readonly select = (token: TokenId): void => {
    if (!this.view.mustMove || !this.shown.movable.includes(token)) return;
    const local = this.controller.getSnapshot().link === 'local';
    this.pendingMove = {
      token,
      timer: this.clock.set(() => { this.pendingMove = null; this.refresh(); this.publish(); }, local ? ANSWER_TIMEOUT.local : ANSWER_TIMEOUT.online),
    };
    this.haptic('light');
    this.refresh();
    this.publish();
    attempt(() => this.controller.move(token));
  };

  /** Lost packet, stale intent, dropped connection: give the die back instead of spinning forever. */
  private rollUnanswered(): void {
    if (!this.pendingRoll) return;
    const { seat } = this.pendingRoll;
    this.pendingRoll = null;
    this.patch({ die: { ...this.view.die, rolling: false } });
    if (this.controller.getSnapshot().link !== 'local') this.say(seat, 'That roll got lost. Try again', 'info');
    this.refresh();
    this.publish();
  }

  private cancelPending(): void {
    if (this.pendingRoll) this.clock.clear(this.pendingRoll.timer);
    if (this.pendingMove) this.clock.clear(this.pendingMove.timer);
    this.pendingRoll = null;
    this.pendingMove = null;
  }

  /* ---------- Queue ---------- */

  private enqueue(step: MatchStep): void {
    const newest = this.waiting.at(-1) ?? this.playing?.step;
    const known = newest ? newest.after.actionCount : this.shown.actionCount;
    if (step.after.actionCount <= known) {
      // Already on screen (a resync overtook it). Still owed an answer.
      attempt(() => this.controller.presented(step.seq));
      return;
    }
    this.waiting.push(step);
    // Bots racing to the end: do not finish a leisurely roll first.
    if (this.playing && !this.playing.lapse && !this.pumping && this.timer !== null && this.rushing()) {
      this.clock.clear(this.timer);
      this.timer = null;
      this.finish(this.playing.step);
    }
    this.pump();
  }

  /** Everybody on this device is done playing and steps arrive faster than anyone could watch. */
  private rushing(): boolean {
    if (this.waiting.length <= LAPSE_BACKLOG) return false;
    const { controllable } = this.controller.getSnapshot();
    const { players } = this.waiting[0]!.before;
    return controllable.length > 0 && players.every((p) => p.status !== 'playing' || !controllable.includes(p.seat));
  }

  private reset(state: GameState): void {
    const owed = this.drain();
    this.cancelPending();
    this.jump(state);
    for (const step of owed) attempt(() => this.controller.presented(step.seq));
    this.pump();
  }

  private snapshotChanged(): void {
    // Seats, link or controllable may have changed the buttons.
    this.refresh();
    this.publish();
    // Safety net: a controller whose state moved on without a step or reset must not leave the board behind.
    if (this.driftTimer !== null || !this.idle()) return;
    if (this.controller.getSnapshot().state.actionCount === this.shown.actionCount) return;
    this.driftTimer = this.clock.set(() => {
      this.driftTimer = null;
      const { state } = this.controller.getSnapshot();
      if (this.idle() && state.actionCount !== this.shown.actionCount) this.reset(state);
    }, 500);
  }

  private idle(): boolean { return this.playing === null && this.waiting.length === 0; }

  /** Stops the timeline and returns every step that has not been acknowledged yet, oldest first. */
  private drain(): MatchStep[] {
    const owed = this.playing ? [this.playing.step, ...this.waiting] : this.waiting;
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
    this.playing = null;
    this.waiting = [];
    return owed;
  }

  /** Runs beats until one needs time. Not re-entrant: a controller may emit the next step from inside `presented()`. */
  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.started && this.timer === null) {
        if (!this.playing) {
          if (this.waiting.length === 0) break;
          if (this.visibility.hidden()) { this.jumpAhead(); continue; }
          const rushing = this.rushing();
          if (rushing || this.waiting.length > SNAP_BACKLOG) this.lapse(rushing);
          else this.begin(this.waiting.shift()!);
        }
        const current: Playing = this.playing!;
        const beat = current.beats[current.next++];
        if (!beat) { this.finish(current.step); continue; }
        this.pace = current.lapse ? 1 : SPEED[this.tuning().speed] * catchUp(this.waiting.length);
        const ms = Math.round(beat.ms * this.pace);
        attempt(() => beat.start?.(ms));
        if (ms <= 0) { attempt(beat.end); continue; }
        this.timer = this.clock.set(() => {
          this.timer = null;
          attempt(beat.end);
          this.pump();
        }, ms);
      }
      this.refresh();
    } finally {
      this.pumping = false;
    }
    this.publish();
  }

  /** Hidden tab: nobody is watching, so everything waiting is simply done. */
  private jumpAhead(): void {
    const skipped = this.waiting.splice(0);
    this.jump(skipped[skipped.length - 1]!.after);
    for (const step of skipped) attempt(() => this.controller.presented(step.seq));
  }

  /**
   * Far behind: folds many steps into one glide of every token to where it stands afterwards. The HUD and the die hold
   * still meanwhile. The deciding step is never folded, so a match always ends with a real move.
   */
  private lapse(rushing: boolean): void {
    const ends = this.waiting[this.waiting.length - 1]!.after.phase === 'over';
    const skipped = this.waiting.splice(0, this.waiting.length - (rushing ? (ends ? 1 : 0) : KEEP_AFTER_SNAP));
    const last = skipped.pop();
    if (!last) { this.begin(this.waiting.shift()!); return; }
    this.clock.clear(this.autoTimer);
    this.autoTimer = null;
    this.cancelPending();
    const place = [...skipped, last].flatMap((s) => s.events).filter((e) => e.type === 'PLAYER_FINISHED').at(-1);
    this.playing = {
      step: last, next: 0, lapse: true,
      beats: [{
        ms: LAPSE_MS,
        start: (ms) => {
          // Reduced motion: change places without a fade, which would blink several times a second.
          const { reduced } = this.tuning();
          const tokens = placeTokens(last.after).map((want, i) => {
            const have = this.view.tokens[i];
            return have && have.steps === want.steps ? { ...have, airborne: false } : { ...want, motion: reduced ? null : this.motion('glide', ms) };
          });
          this.patch({ tokens, homeCount: countHome(last.after), die: this.view.die.rolling ? { ...this.view.die, rolling: false } : this.view.die });
          if (place) this.say(place.seat, this.placeText(place.seat, place.rank), 'good');
        },
      }],
    };
    this.shown = last.after;
    for (const step of skipped) attempt(() => this.controller.presented(step.seq));
    this.refresh();
  }

  private begin(step: MatchStep): void {
    // A gap means steps were lost: start from the state this step was made in.
    if (step.before.actionCount !== this.shown.actionCount) this.jump(step.before);
    this.clock.clear(this.autoTimer);
    this.autoTimer = null;
    if (this.pendingMove) { this.clock.clear(this.pendingMove.timer); this.pendingMove = null; }
    let beats: Beat[] = [];
    attempt(() => { beats = this.compile(step); });
    this.playing = { step, beats, next: 0, lapse: false };
    this.refresh();
  }

  private finish(step: MatchStep): void {
    this.playing = null;
    this.shown = step.after;
    this.reconcile(step.after, this.rushing());
    if (this.pendingRoll && (step.after.turn !== this.pendingRoll.seat || step.after.phase !== 'roll')) {
      this.clock.clear(this.pendingRoll.timer);
      this.pendingRoll = null;
      this.patch({ die: { ...this.view.die, rolling: false } });
    }
    this.refresh();
    this.publish();
    attempt(() => this.controller.presented(step.seq));
  }

  /** The state is the truth; whatever the events left different is corrected. */
  private reconcile(state: GameState, holdTurn: boolean): void {
    const wanted = placeTokens(state);
    const current = this.view.tokens;
    let changed = wanted.length !== current.length;
    const tokens = wanted.map((want, i) => {
      const have = current[i];
      if (have && have.seat === want.seat && have.token === want.token && have.steps === want.steps && !have.airborne) return have;
      changed = true;
      return have && have.steps === want.steps ? { ...have, airborne: false } : want;
    });
    const homeCount = countHome(state);
    if (([0, 1, 2, 3] as const).some((s) => homeCount[s] !== this.view.homeCount[s])) this.patch({ homeCount });
    if (changed) this.patch({ tokens });
    if (this.view.activeSeat !== state.turn && !holdTurn) this.patch({ activeSeat: state.turn });
    this.patch({ state, finished: state.phase === 'over' });
  }

  private jump(state: GameState): void {
    this.shown = state;
    const { callout } = this.view;
    this.view = { ...this.viewOf(state, this.view.cut + 1), callout };
    this.dirty = true;
  }

  private viewOf(state: GameState, cut: number): StageView {
    return {
      busy: false, canRoll: false, mustMove: false, chosen: null, callout: null, bursts: [], cut,
      reduced: this.tuning().reduced,
      tokens: placeTokens(state),
      die: { seat: state.turn, value: state.die, rolling: false },
      activeSeat: state.turn,
      homeCount: countHome(state),
      finished: state.phase === 'over',
      state, roll: this.roll, select: this.select,
    };
  }

  /* ---------- View ---------- */

  private patch(part: Partial<StageView>): void {
    this.view = { ...this.view, ...part };
    this.dirty = true;
  }

  private publish(): void {
    if (!this.dirty || this.pumping) return;
    this.dirty = false;
    for (const listener of [...this.listeners]) attempt(listener);
  }

  /** Recomputes everything that depends on "may somebody on this device act now". */
  private refresh(): void {
    const { controllable, link } = this.controller.getSnapshot();
    const { turn, phase, movable } = this.shown;
    const idle = this.idle();
    const mine = idle && link !== 'reconnecting' && controllable.includes(turn);
    const canRoll = mine && phase === 'roll' && !this.pendingRoll;
    const choosing = mine && phase === 'move' && movable.length > 0;
    const mustMove = choosing && !this.pendingMove;
    const busy = !idle || this.pendingRoll !== null || this.pendingMove !== null;
    const chosen = this.pendingMove?.token ?? null;
    const { reduced } = this.tuning();
    const v = this.view;
    if (v.canRoll !== canRoll || v.mustMove !== mustMove || v.busy !== busy || v.chosen !== chosen || v.reduced !== reduced) {
      this.patch({ canRoll, mustMove, busy, chosen, reduced });
    }
    if (v.tokens.some((t) => t.movable !== (mustMove && t.seat === turn && movable.includes(t.token)))) {
      this.patch({
        tokens: v.tokens.map((t) => {
          const can = mustMove && t.seat === turn && movable.includes(t.token);
          return t.movable === can ? t : { ...t, movable: can };
        }),
      });
    }
    this.planAutoMove(mustMove);
  }

  private planAutoMove(mustMove: boolean): void {
    const { autoMove, speed } = this.tuning();
    const { movable, players, turn } = this.shown;
    // Tokens on one square (or all in the yard) lead to the same position, so there is nothing to choose.
    const squares = mustMove && autoMove ? new Set(movable.map((t) => players.find((p) => p.seat === turn)?.tokens[t])) : null;
    const lone = squares?.size === 1 ? movable[0]! : null;
    if (lone === null) {
      this.clock.clear(this.autoTimer);
      this.autoTimer = null;
    } else if (this.autoTimer === null) {
      this.autoTimer = this.clock.set(() => { this.autoTimer = null; this.select(lone); }, TIMING.autoMove * SPEED[speed]);
    }
  }

  private move(seat: Seat, token: TokenId, change: Partial<StageToken>): void {
    this.patch({ tokens: this.view.tokens.map((t) => (t.seat === seat && t.token === token ? { ...t, ...change } : t)) });
  }

  private motion(kind: MotionKind, ms: number, delay = 0): StageToken['motion'] {
    return { id: ++this.ids, kind, ms, delay };
  }

  private burst(kind: BurstKind, seat: Seat, x: number, y: number): void {
    if (this.tuning().reduced && kind === 'puff') return;
    const next: Burst = { id: ++this.ids, kind, seat, x, y };
    this.patch({ bursts: [...this.view.bursts, next].slice(-MAX_BURSTS) });
  }

  private say(seat: Seat, text: string, tone: Tone): void {
    this.patch({ callout: { id: ++this.ids, seat, text, tone } });
  }

  /* ---------- Words ---------- */

  private isMe(seat: Seat): boolean { return this.controller.getSnapshot().mySeat === seat; }
  private isLocal(seat: Seat): boolean { return this.controller.getSnapshot().controllable.includes(seat); }
  private rawName(seat: Seat): string {
    const { seats, state } = this.controller.getSnapshot();
    const color = state.players.find((p) => p.seat === seat)?.color ?? 'player';
    return seats.find((s) => s.seat === seat)?.name ?? `${color[0]!.toUpperCase()}${color.slice(1)}`;
  }
  private subject(seat: Seat): string { return this.isMe(seat) ? 'You' : this.rawName(seat); }
  private object(seat: Seat): string { return this.isMe(seat) ? 'you' : this.rawName(seat); }

  private placeText(seat: Seat, rank: number): string {
    return `${this.subject(seat)} ${this.isMe(seat) ? 'finish' : 'finishes'} ${ORDINAL[rank] ?? `${rank}th`}`;
  }

  private captureText(seat: Seat, victims: Seat[], again: boolean): string {
    const unique = [...new Set(victims)];
    const [only] = unique;
    const what = unique.length === 1 && victims.length > 1 && only !== undefined
      ? `${victims.length} of ${this.isMe(only) ? 'your' : `${this.rawName(only)}'s`} tokens`
      : unique.map((v) => this.object(v)).join(' and ');
    return `${this.subject(seat)} captured ${what}${again ? '. Roll again' : ''}`;
  }

  /* ---------- Compiling a step into beats ---------- */

  private compile(step: MatchStep): Beat[] {
    const { reduced } = this.tuning();
    const { events } = step;
    const beats: Beat[] = [];
    const rules = step.before.rules;
    const extra = events.find((e) => e.type === 'EXTRA_TURN');
    /** Where the mover stands while the step is being compiled. */
    const from = new Map(step.before.players.flatMap((p) => p.tokens.map((s, t) => [`${p.seat}-${t}`, s] as const)));
    let stood: { seat: Seat; token: TokenId } | null = null;

    for (let i = 0; i < events.length; i++) {
      const event = events[i]!;
      switch (event.type) {
        case 'DICE_ROLLED': beats.push(...this.rollBeats(event, reduced, events.some((e) => e.type === 'THREE_SIXES'))); break;
        case 'TOKEN_RELEASED':
        case 'TOKEN_MOVED': {
          const { seat, token } = event;
          const at = from.get(`${seat}-${token}`) ?? YARD;
          const path = (event.type === 'TOKEN_MOVED' ? event.path : [0]).filter((s) => s > at);
          const hits = events[i + 1]?.type === 'TOKEN_CAPTURED';
          if (path.length > 0) beats.push(...this.travelBeats(seat, token, at, path, hits, reduced, rules));
          from.set(`${seat}-${token}`, path.at(-1) ?? at);
          stood = { seat, token };
          break;
        }
        case 'TOKEN_CAPTURED': {
          const victims = [event];
          for (let next = events[i + 1]; next?.type === 'TOKEN_CAPTURED'; next = events[++i + 1]) victims.push(next);
          beats.push(...this.captureBeats(victims, extra !== undefined, reduced, stood));
          break;
        }
        case 'TOKEN_HOME': beats.push(...this.homeBeats(event, extra !== undefined, events.some((e) => e.type === 'PLAYER_FINISHED'), reduced)); break;
        case 'EXTRA_TURN': beats.push(this.extraBeat(event.seat, event.reasons)); break;
        case 'THREE_SIXES':
          beats.push({ ms: TIMING.threeSixes, start: () => { this.say(event.seat, 'Three sixes - turn lost', 'bad'); this.cue(event.seat, 'pass', 'warning'); } });
          break;
        case 'TURN_PASSED': beats.push(...this.passBeats(event)); break;
        case 'PLAYER_FINISHED':
          beats.push({
            ms: TIMING.finishHold,
            start: () => {
              this.say(event.seat, this.placeText(event.seat, event.rank), 'good');
              if (event.rank === 1 && !events.some((e) => e.type === 'GAME_OVER')) this.cue(event.seat, 'victory', 'success');
            },
          });
          break;
        case 'PLAYER_FORFEITED': beats.push(this.forfeitBeat(event.seat, step.after, reduced)); break;
        case 'GAME_OVER': beats.push(this.overBeat(event.ranking)); break;
      }
    }
    return beats;
  }

  private sfx(name: Sfx, opts?: { step?: number; pan?: number }): void {
    if (this.pace >= QUIET_PACE || ALWAYS_HEARD.has(name)) this.output(name, opts);
  }

  /** Sound for everybody, vibration only for players holding this device. */
  private cue(seat: Seat, name: Sfx, kind?: HapticKind, opts?: { step?: number; pan?: number }): void {
    this.sfx(name, opts);
    if (kind && this.isLocal(seat)) this.haptic(kind);
  }

  private rollBeats(event: Extract<GameEvent, { type: 'DICE_ROLLED' }>, reduced: boolean, voided: boolean): Beat[] {
    const T = reduced ? REDUCED : TIMING;
    const { seat, value } = event;
    const mine = this.pendingRoll?.seat === seat ? this.pendingRoll : null;
    const speed = SPEED[this.tuning().speed];
    const already = mine ? (this.clock.now() - mine.at) / speed : 0;
    if (mine) { this.clock.clear(mine.timer); this.pendingRoll = null; }
    return [
      {
        ms: Math.max(T.tumbleMin, T.tumble - already),
        start: () => {
          this.patch({ activeSeat: seat, die: { seat, value: this.view.die.value, rolling: true } });
          if (!mine) this.sfx('dice-shake');
        },
      },
      {
        ms: T.settle,
        start: () => {
          this.patch({ die: { seat, value, rolling: false } });
          this.cue(seat, 'dice-land', 'medium');
          if (value === 6 && !voided) this.sfx('six');
        },
      },
    ];
  }

  private travelBeats(seat: Seat, token: TokenId, from: Steps, path: Steps[], hits: boolean, reduced: boolean, rules: GameState['rules']): Beat[] {
    const to = path[path.length - 1]!;
    const safe = (steps: Steps): boolean => { const cell = globalCell(seat, steps); return cell === null || isSafeCell(cell, rules); };
    const panAt = (steps: Steps): number => (pointFor(seat, token, steps).x / 7.5 - 1) * 0.5;
    /** Sound and dust when the foot touches the final square. Captures and arrivals bring their own. */
    const touchDown = (): void => {
      if (!hits) this.move(seat, token, { airborne: false });
      if (hits || to >= HOME) return;
      if (safe(to)) {
        const p = pointFor(seat, token, to);
        this.burst('puff', seat, p.x, p.y);
        this.cue(seat, 'land-safe', 'light', { pan: panAt(to) });
      } else this.cue(seat, 'step', 'light', { step: path.length - 1, pan: panAt(to) });
    };

    if (reduced) {
      return [{
        ms: to >= HOME ? REDUCED.home : REDUCED.move,
        start: (ms) => {
          this.move(seat, token, { steps: to, motion: this.motion('fade', ms), airborne: false });
          if (from === YARD) this.sfx('release');
        },
        end: touchDown,
      }];
    }
    return path.map((steps, i): Beat => {
      const last = i === path.length - 1;
      const kind: MotionKind = steps >= HOME ? 'home' : i === 0 && from === YARD ? 'release' : 'hop';
      return {
        ms: kind === 'hop' ? TIMING.hop : TIMING[kind],
        start: (ms) => {
          this.move(seat, token, { steps, motion: this.motion(kind, ms), airborne: true });
          if (kind === 'release') {
            const yard = pointFor(seat, token, YARD);
            this.burst('release', seat, yard.x, yard.y);
            this.cue(seat, 'release', 'medium', { pan: panAt(0) });
          }
        },
        end: last ? touchDown : () => this.cue(seat, 'step', undefined, { step: i, pan: panAt(steps) }),
      };
    });
  }

  private captureBeats(victims: Extract<GameEvent, { type: 'TOKEN_CAPTURED' }>[], again: boolean, reduced: boolean, attacker: { seat: Seat; token: TokenId } | null): Beat[] {
    const T = reduced ? REDUCED : TIMING;
    const { seat } = victims[0]!;
    return [{
      ms: T.capture + T.captureStagger * (victims.length - 1),
      start: (ms) => {
        const each = Math.round(ms * T.capture / (T.capture + T.captureStagger * (victims.length - 1)));
        const gap = victims.length > 1 ? Math.round((ms - each) / (victims.length - 1)) : 0;
        victims.forEach((v, i) => {
          const spot = pointFor(v.victimSeat, v.victimToken, v.victimFrom);
          if (i === 0 || victims[i - 1]!.victimSeat !== v.victimSeat) this.burst('capture', v.victimSeat, spot.x, spot.y);
          this.move(v.victimSeat, v.victimToken, { steps: YARD, motion: this.motion(reduced ? 'fade' : 'captured', each, i * gap), airborne: true });
        });
        if (attacker) this.move(attacker.seat, attacker.token, { airborne: false });
        const hurt = victims.some((v) => this.isMe(v.victimSeat));
        this.say(seat, this.captureText(seat, victims.map((v) => v.victimSeat), again), hurt ? 'bad' : 'good');
        const pan = (pointFor(victims[0]!.victimSeat, victims[0]!.victimToken, victims[0]!.victimFrom).x / 7.5 - 1) * 0.5;
        this.sfx('capture', { pan });
        if (this.isLocal(seat) || victims.some((v) => this.isLocal(v.victimSeat))) this.haptic('heavy');
      },
      end: () => { for (const v of victims) this.move(v.victimSeat, v.victimToken, { airborne: false }); },
    }];
  }

  private homeBeats(event: Extract<GameEvent, { type: 'TOKEN_HOME' }>, again: boolean, finishes: boolean, reduced: boolean): Beat[] {
    const { seat, token } = event;
    return [{
      ms: finishes ? 200 : (reduced ? REDUCED : TIMING).homeHold,
      start: () => {
        const p = pointFor(seat, token, HOME);
        this.burst('home', seat, p.x, p.y);
        this.patch({ homeCount: { ...this.view.homeCount, [seat]: this.view.homeCount[seat] + 1 } });
        if (!finishes) this.say(seat, `${this.subject(seat)} brought a token home${again ? '. Roll again' : ''}`, 'good');
        this.cue(seat, 'home', 'success');
      },
    }];
  }

  private extraBeat(seat: Seat, reasons: ExtraTurnReason[]): Beat {
    return {
      ms: TIMING.extraTurn,
      start: () => {
        // Captures and arrivals already said "Roll again" in their own caption.
        if (!reasons.includes('capture') && !reasons.includes('home')) this.say(seat, `${this.isMe(seat) ? 'Six' : `${this.rawName(seat)} rolled a six`}. Roll again`, 'good');
        this.patch({ die: { seat, value: null, rolling: false } });
      },
    };
  }

  private passBeats(event: Extract<GameEvent, { type: 'TURN_PASSED' }>): Beat[] {
    const beats: Beat[] = [];
    if (event.reason === 'no-moves') {
      beats.push({
        ms: TIMING.noMoves,
        start: () => {
          this.say(event.from, this.isMe(event.from) ? 'No moves this time' : `No moves for ${this.rawName(event.from)}`, 'info');
          this.sfx('pass');
        },
      });
    }
    beats.push({
      ms: TIMING.turnChange,
      start: () => {
        this.patch({ activeSeat: event.to, die: { seat: event.to, value: null, rolling: false } });
        if (this.isLocal(event.to)) this.cue(event.to, 'my-turn', 'light');
      },
    });
    return beats;
  }

  private forfeitBeat(seat: Seat, after: GameState, reduced: boolean): Beat {
    const T = reduced ? REDUCED : TIMING;
    return {
      ms: T.recall,
      start: (ms) => {
        const left = after.players.find((p) => p.seat === seat);
        this.patch({
          tokens: this.view.tokens.map((t) => {
            const to = left?.tokens[t.token] ?? t.steps;
            return t.seat !== seat || t.steps === to ? t : { ...t, steps: to, motion: this.motion(reduced ? 'fade' : 'recall', ms), airborne: false };
          }),
        });
        this.say(seat, `${this.subject(seat)} left the match`, 'info');
        this.sfx('pass');
      },
    };
  }

  private overBeat(ranking: Seat[]): Beat {
    return {
      ms: TIMING.gameOver,
      start: () => {
        const { mySeat } = this.controller.getSnapshot();
        const won = mySeat === null || ranking[0] === mySeat;
        this.sfx(won ? 'victory' : 'defeat');
        this.haptic(won ? 'success' : 'warning');
      },
    };
  }
}
