import { chooseMove } from '@ludo/ai';
import { SEAT_COLORS, applyAction, createGame, playerAt, replay } from '@ludo/engine';
import type { GameAction, GameState, RulePresetId, Seat, TokenId } from '@ludo/engine';
import { botRandom, commitmentFor, dieAt } from '@ludo/shared';
import type { Difficulty, MatchResult, MatchUpdate, MatchView, SeatInfo } from '@ludo/shared';
import type { Timers } from '../config';
import { IntentError } from '../errors';
import { packActions, unpackActions } from '../services/actionLog';
import type { FinishedMatch, Payout } from '../services/results';
import { animationMs } from './pacing';

export type SeatSetup = Pick<SeatInfo, 'seat' | 'kind' | 'playerId' | 'name' | 'avatar' | 'level' | 'difficulty' | 'tokenSkin' | 'diceSkin'>;

export interface MatchSetup {
  matchId: string;
  mode: 'room' | 'quick';
  roomCode: string;
  rules: RulePresetId;
  turnSeconds: number;
  seed: string;
  firstTurn: Seat;
  startedAt: number;
  seats: SeatSetup[];
}

/** Everything needed to continue after a crash. The state itself is not stored: it is replayed from the log. */
export interface MatchSnapshotData extends MatchSetup { v: 1; actions: string; idle: [Seat, number][] }

export interface MatchHooks {
  update(update: MatchUpdate): void;
  seatsChanged(): void;
  /** The state jumped (remaining bot turns were settled at once): clients need a full view. */
  jumped(): void;
  /** Called after every accepted action so the match can be saved. */
  changed(): void;
  over(finished: FinishedMatch): void;
}

/** After this many timeouts in a row the seat stays on autopilot until its owner acts. */
const IDLE_LIMIT = 3;
/** A returning player gets at least this long, but never more than one extra turn length in total. */
const COMEBACK_MS = 5_000;
/** The last human's finishing move is celebrated before the remaining bot turns are settled. */
const CONCLUDE_MS = 1_400;
/** Screen change and board intro before the first turn. */
const INTRO_MS = 1_500;
const MAX_ACTIONS = 20_000;

/** One live match. Owns the state, the clock and every decision about who may do what. Knows nothing about sockets. */
export class Match {
  readonly commitment: string;
  state: GameState;
  finished: FinishedMatch | null = null;
  payouts: Map<string, Payout> | null = null;
  private readonly actions: GameAction[] = [];
  private readonly seats: SeatInfo[];
  /** Consecutive timeouts per seat. */
  private readonly idle = new Map<Seat, number>();
  private readonly graceTimers = new Map<Seat, NodeJS.Timeout>();
  private timer: NodeJS.Timeout | undefined;
  /** When clients will have finished showing everything sent so far. */
  private busyUntil = 0;
  /** Deadline of the current human decision; `limit` caps extensions from reconnecting. */
  private clock: { action: number; deadline: number; limit: number } | null = null;
  private deadline: number | null = null;
  /** Turn number that a timeout handed to the computer. */
  private autoTurn = -1;
  private disposed = false;

  constructor(
    readonly setup: MatchSetup,
    private readonly timers: Timers,
    private readonly hooks: MatchHooks,
    private readonly now: () => number = Date.now,
  ) {
    this.commitment = commitmentFor(setup.seed);
    this.state = createGame({ seats: setup.seats.map((s) => s.seat), rules: setup.rules, firstTurn: setup.firstTurn });
    this.seats = setup.seats.map((s) => ({ ...s, color: SEAT_COLORS[s.seat], connected: true, autopilot: false }));
  }

  /** Rebuilds a match from its snapshot. Everybody counts as disconnected until they come back. */
  static restore(data: MatchSnapshotData, timers: Timers, hooks: MatchHooks, now?: () => number): Match {
    const { v: _v, actions, idle, ...setup } = data;
    const match = new Match(setup, timers, hooks, now);
    const log = unpackActions(actions);
    const played = replay({ seats: setup.seats.map((s) => s.seat), rules: setup.rules, firstTurn: setup.firstTurn }, log);
    if (!played.ok) throw new Error(`snapshot does not replay: ${played.reason} at ${played.failedAt}`);
    match.state = played.state;
    match.actions.push(...log);
    for (const [seat, n] of idle) match.idle.set(seat, n);
    return match;
  }

  snapshot(): MatchSnapshotData {
    return { v: 1, ...this.setup, actions: packActions(this.actions), idle: [...this.idle] };
  }

  get id(): string { return this.setup.matchId; }
  get isOver(): boolean { return this.state.phase === 'over'; }

  /** Starts the clock. `connected` tells who is online right now; a fresh match waits for the board to appear. */
  begin(connected: (playerId: string) => boolean, fresh = false): void {
    if (fresh) this.busyUntil = this.now() + INTRO_MS * this.timers.animationScale;
    for (const s of this.seats) if (s.playerId !== null && !connected(s.playerId)) this.markAway(s);
    if (this.isOver) this.finish();
    else this.plan();
  }

  seatOf(playerId: string): Seat | null {
    return this.seats.find((s) => s.playerId === playerId)?.seat ?? null;
  }

  isPlaying(playerId: string): boolean {
    const seat = this.seatOf(playerId);
    return !this.isOver && seat !== null && playerAt(this.state, seat)?.status === 'playing';
  }

  /** What one player (or spectator) may know. */
  view(playerId: string, spectators: number): MatchView {
    const { matchId, mode, roomCode, rules, turnSeconds } = this.setup;
    return {
      matchId, mode, rules, turnSeconds,
      roomCode: mode === 'quick' ? null : roomCode,
      seats: this.seatInfos(),
      mySeat: this.seatOf(playerId),
      state: this.state,
      seq: this.state.actionCount,
      deadline: this.deadline,
      serverNow: this.now(),
      commitment: this.commitment,
      spectators,
      result: this.payouts ? this.resultFor(playerId) : null,
    };
  }

  seatInfos(): SeatInfo[] { return this.seats.map((s) => ({ ...s })); }

  resultFor(playerId: string): MatchResult {
    const f = this.finished!;
    return {
      ranking: [...f.state.ranking],
      durationMs: f.finishedAt - f.startedAt,
      rewards: this.payouts?.get(playerId)?.rewards ?? null,
      verified: true,
      fairness: { seed: f.seed, commitment: this.commitment, rolls: f.actions.flatMap((a) => (a.type === 'ROLL' ? [a.value] : [])) },
    };
  }

  /* ---------- Intents ---------- */

  roll(playerId: string, seq: number): void {
    const seat = this.authorise(playerId, seq);
    if (this.state.phase !== 'roll') throw new IntentError('illegal-move', 'Pick a token first.');
    this.perform({ type: 'ROLL', seat, value: dieAt(this.setup.seed, this.state.rollCount) });
  }

  move(playerId: string, seq: number, token: TokenId): void {
    const seat = this.authorise(playerId, seq);
    if (this.state.phase !== 'move') throw new IntentError('illegal-move', 'Roll the die first.');
    if (!this.state.movable.includes(token)) throw new IntentError('illegal-move', 'That token cannot move.');
    this.perform({ type: 'MOVE', seat, token });
  }

  private authorise(playerId: string, seq: number): Seat {
    const seat = this.seatOf(playerId);
    if (seat === null) throw new IntentError('not-your-turn', 'You are watching this match.');
    if (this.isOver) throw new IntentError('stale', 'This match is over.');
    this.welcomeBack(seat);
    if (seq !== this.state.actionCount) throw new IntentError('stale', 'The match has moved on.');
    if (this.state.turn !== seat) throw new IntentError('not-your-turn', 'It is not your turn.');
    this.idle.delete(seat);
    return seat;
  }

  /** Any intent proves that somebody is there: autopilot ends. */
  private welcomeBack(seat: Seat): void {
    const info = this.info(seat);
    if (!info.autopilot || !info.connected) return;
    info.autopilot = false;
    this.idle.delete(seat);
    this.autoTurn = -1;
    this.hooks.seatsChanged();
    if (this.state.turn === seat) this.plan(true);
  }

  touch(playerId: string): void {
    const seat = this.seatOf(playerId);
    if (seat !== null && !this.isOver) this.welcomeBack(seat);
  }

  /** Leaves for good. No-op for spectators and players who already finished. */
  forfeit(playerId: string): void {
    const seat = this.seatOf(playerId);
    if (seat === null || !this.isPlaying(playerId)) return;
    clearTimeout(this.graceTimers.get(seat));
    this.graceTimers.delete(seat);
    const info = this.info(seat);
    info.connected = false;
    info.autopilot = false;
    this.perform({ type: 'FORFEIT', seat });
    this.hooks.seatsChanged();
  }

  /* ---------- Presence ---------- */

  setConnected(playerId: string, connected: boolean): void {
    const info = this.seats.find((s) => s.playerId === playerId);
    if (!info || info.connected === connected || this.isOver) return;
    if (connected) {
      clearTimeout(this.graceTimers.get(info.seat));
      this.graceTimers.delete(info.seat);
      info.connected = true;
      info.autopilot = false;
      this.idle.delete(info.seat);
      this.autoTurn = -1;
    } else this.markAway(info);
    this.hooks.seatsChanged();
    if (this.state.turn === info.seat || !connected) this.plan(connected);
  }

  private markAway(info: SeatInfo): void {
    info.connected = false;
    if (playerAt(this.state, info.seat)?.status !== 'playing') return;
    info.autopilot = true;
    const timer = setTimeout(() => this.forfeit(info.playerId!), this.timers.reconnectGraceMs);
    this.graceTimers.set(info.seat, timer);
  }

  /* ---------- Clock and bots ---------- */

  private info(seat: Seat): SeatInfo { return this.seats.find((s) => s.seat === seat)!; }

  /** Decides what happens next if nobody does anything, replacing any earlier plan. */
  private plan(comeback = false): void {
    clearTimeout(this.timer);
    this.deadline = null;
    if (this.disposed || this.isOver) return;
    const { state, timers } = this;
    const ready = Math.max(this.now(), this.busyUntil);
    if (!this.seats.some((s) => s.kind === 'human' && playerAt(state, s.seat)?.status === 'playing')) {
      const watched = this.seats.some((s) => s.kind === 'human' && s.connected);
      this.wake(watched ? ready + CONCLUDE_MS * timers.animationScale : this.now(), () => this.conclude());
      return;
    }
    const info = this.info(state.turn);
    if (info.kind === 'bot') {
      const weighs = state.phase === 'move' && state.movable.length > 1;
      this.wake(ready + timers.botDelayMs * (weighs ? 1.8 : 1), () => this.actForSeat());
      return;
    }
    if (this.autoTurn === state.turnNumber) {
      this.wake(ready + timers.botDelayMs, () => this.actForSeat());
      return;
    }
    if (info.autopilot) {
      this.wake(ready + timers.autopilotDelayMs, () => this.actForSeat());
      return;
    }
    const turnMs = this.setup.turnSeconds * 1000 * timers.turnScale;
    if (this.clock?.action !== state.actionCount) {
      this.clock = { action: state.actionCount, deadline: ready + turnMs, limit: ready + 2 * turnMs };
    } else if (comeback) {
      this.clock.deadline = Math.min(Math.max(this.clock.deadline, this.now() + COMEBACK_MS * timers.turnScale), this.clock.limit);
    }
    this.deadline = Math.round(this.clock.deadline);
    this.wake(this.clock.deadline, () => this.timeOut());
  }

  private wake(at: number, run: () => void): void {
    this.timer = setTimeout(run, Math.max(0, at - this.now()));
  }

  private timeOut(): void {
    const seat = this.state.turn;
    const count = (this.idle.get(seat) ?? 0) + 1;
    this.idle.set(seat, count);
    this.autoTurn = this.state.turnNumber;
    if (count >= IDLE_LIMIT) {
      this.info(seat).autopilot = true;
      this.hooks.seatsChanged();
    }
    this.actForSeat();
  }

  private actForSeat(): void {
    const { state } = this;
    if (this.isOver) return;
    this.perform(this.computerAction(this.info(state.turn).difficulty ?? 'medium'));
  }

  private computerAction(difficulty: Difficulty): GameAction {
    const { state } = this;
    const seat = state.turn;
    return state.phase === 'roll'
      ? { type: 'ROLL', seat, value: dieAt(this.setup.seed, state.rollCount) }
      : { type: 'MOVE', seat, token: chooseMove(state, difficulty, botRandom(this.setup.seed, state.actionCount)) };
  }

  private apply(action: GameAction) {
    const result = applyAction(this.state, action);
    if (!result.ok) throw new IntentError('illegal-move', 'That is not possible right now.');
    this.state = result.state;
    this.actions.push(action);
    return result.events;
  }

  private perform(action: GameAction): void {
    const events = this.apply(action);
    this.busyUntil = Math.max(this.now(), this.busyUntil) + animationMs(events) * this.timers.animationScale;
    this.plan();
    this.hooks.update({
      matchId: this.id, seq: this.state.actionCount, action, events, state: this.state, deadline: this.deadline, serverNow: this.now(),
    });
    if (this.isOver) this.finish();
    else this.hooks.changed();
  }

  /** Nobody is left to watch their own tokens: the bots' remaining turns are settled in one go. */
  private conclude(): void {
    while (!this.isOver && this.actions.length < MAX_ACTIONS) this.apply(this.computerAction('medium'));
    this.finish();
    this.hooks.jumped();
  }

  private finish(): void {
    clearTimeout(this.timer);
    this.clearGrace();
    this.deadline = null;
    const { matchId, mode, rules, seed, firstTurn, startedAt } = this.setup;
    this.finished = {
      matchId, mode, rules, seed, firstTurn, startedAt, finishedAt: this.now(), state: this.state, actions: this.actions,
      seats: this.setup.seats.map(({ seat, playerId, name, avatar, difficulty }) => ({ seat, playerId, name, avatar, difficulty })),
    };
    this.hooks.over(this.finished);
  }

  private clearGrace(): void {
    for (const t of this.graceTimers.values()) clearTimeout(t);
    this.graceTimers.clear();
  }

  /** Stops every timer. The match can be restored from its last snapshot. */
  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.clearGrace();
  }
}
