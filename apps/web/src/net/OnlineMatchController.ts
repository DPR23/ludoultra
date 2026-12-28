import { playerAt } from '@ludo/engine';
import type { DieValue, GameState, Seat, TokenId } from '@ludo/engine';
import type { ClientToServer, MatchResult, MatchUpdate, MatchView, ReactionId, RoomState, SeatInfo } from '@ludo/shared';
import type { MatchController, MatchSnapshot, MatchStep } from '../match/types';
import type { OnlineResult } from './online';

type Listener<T> = (value: T) => void;
type Sent<E extends keyof ClientToServer> = Parameters<ClientToServer[E]>[0];

/** What the controller needs from the connection. */
export interface MatchLink {
  /** `T` is whatever the acknowledgement carries besides `ok`. */
  request<E extends keyof ClientToServer, T = object>(event: E, payload: Sent<E>): Promise<OnlineResult<T>>;
  /** Short message for the player, e.g. "You are playing in another tab." */
  notify(message: string): void;
  /** The server no longer knows this match. */
  gone(controller: OnlineMatchController): void;
  disposed(controller: OnlineMatchController, how: 'left' | 'closed'): void;
}

/** A sequence number no match ever reaches: the server refuses the intent but notes that somebody is here again. */
const HELLO_SEQ = 1_000_000;
const ACTIVITY = ['pointerdown', 'keydown'] as const;

/** Mirrors a match that runs on the server. Never computes anything itself: the state always comes from the server. */
export class OnlineMatchController implements MatchController {
  private snapshot: MatchSnapshot;
  /** Smallest (local receive time - server send time) seen: clock skew plus the shortest network delay. */
  private skew = Infinity;
  private serverDeadline: number | null = null;
  /** Updates that arrived ahead of a gap, waiting for the sync that closes it. */
  private early: MatchUpdate[] = [];
  private syncing = false;
  /** An intent is on its way; a second tap must not send another one. */
  private sending = false;
  private rematchAsked = false;
  private closed = false;
  /** Received before the outcome was known, so "Verify dice" does not depend on anything the server says afterwards. */
  private readonly commitment: string;
  /** Dice this device saw being rolled, by roll index. */
  private readonly seenRolls = new Map<number, DieValue>();

  private readonly changeListeners = new Set<Listener<void>>();
  private readonly stepListeners = new Set<Listener<MatchStep>>();
  private readonly resetListeners = new Set<Listener<GameState>>();
  private readonly reactionListeners = new Set<Listener<{ seat: Seat; reaction: ReactionId; at: number }>>();
  private readonly outbox: (() => void)[] = [];
  private delivering = false;

  constructor(view: MatchView, private readonly link: MatchLink, room: RoomState | null = null) {
    this.measureSkew(view.serverNow);
    this.serverDeadline = view.deadline;
    this.commitment = view.commitment;
    this.snapshot = {
      matchId: view.matchId, mode: view.mode, rules: view.rules, state: view.state, seats: view.seats,
      controllable: view.mySeat === null ? [] : [view.mySeat], mySeat: view.mySeat,
      deadline: this.localDeadline(), turnSeconds: view.turnSeconds, link: 'online', spectators: view.spectators, roomCode: view.roomCode,
      result: view.result, rematch: null,
    };
    this.snapshot = { ...this.snapshot, rematch: this.rematchFrom(room) };
    if (typeof window !== 'undefined') for (const e of ACTIVITY) window.addEventListener(e, this.onActivity, { passive: true });
  }

  get matchId(): string { return this.snapshot.matchId; }

  /* ---------- MatchController ---------- */

  readonly getSnapshot = (): MatchSnapshot => this.snapshot;
  readonly subscribe = (listener: () => void) => listen(this.changeListeners, listener);
  readonly onStep = (listener: Listener<MatchStep>) => listen(this.stepListeners, listener);
  readonly onReset = (listener: Listener<GameState>) => listen(this.resetListeners, listener);
  readonly onReaction = (listener: Listener<{ seat: Seat; reaction: ReactionId; at: number }>) => listen(this.reactionListeners, listener);

  readonly roll = (): void => {
    if (this.mayAct('roll')) void this.act('match:roll', { matchId: this.matchId, seq: this.seq });
  };

  readonly move = (token: TokenId): void => {
    if (this.mayAct('move') && this.snapshot.state.movable.includes(token)) void this.act('match:move', { matchId: this.matchId, seq: this.seq, token });
  };

  readonly react = (reaction: ReactionId): void => {
    if (this.closed || this.snapshot.mySeat === null) return;
    void this.link.request('match:react', { matchId: this.matchId, reaction }).then((r) => { if (!r.ok && r.error === 'rate-limited') this.link.notify(r.message); });
  };

  readonly leave = (): void => {
    if (this.closed) return;
    void this.link.request('match:leave', { matchId: this.matchId });
    this.shutDown('left');
  };

  readonly rematch = (): void => {
    const { rematch } = this.snapshot;
    if (this.closed || !rematch || rematch.requested || !this.snapshot.result) return;
    this.rematchAsked = true;
    this.change({ rematch: { ...rematch, requested: true } });
    void this.link.request('match:rematch', { matchId: this.matchId }).then((r) => {
      if (r.ok) return;
      this.rematchAsked = false;
      this.change({ rematch: this.snapshot.rematch && { ...this.snapshot.rematch, requested: false } });
      this.link.notify(r.message);
    });
  };

  /** The server paces online matches by itself and allows for animation time. */
  readonly presented = (): void => {};

  readonly dispose = (): void => { if (!this.closed) this.shutDown('closed'); };

  private shutDown(how: 'left' | 'closed'): void {
    this.closed = true;
    if (typeof window !== 'undefined') for (const e of ACTIVITY) window.removeEventListener(e, this.onActivity);
    this.link.disposed(this, how);
  }

  /* ---------- Intents ---------- */

  private get seq(): number { return this.snapshot.state.actionCount; }

  private get me(): SeatInfo | undefined { return this.snapshot.seats.find((s) => s.seat === this.snapshot.mySeat); }

  private mayAct(phase: GameState['phase']): boolean {
    const { state, mySeat, link } = this.snapshot;
    return !this.closed && !this.sending && !this.syncing && link === 'online' && state.phase === phase && state.turn === mySeat;
  }

  private async act<E extends 'match:roll' | 'match:move'>(event: E, payload: Sent<E>): Promise<void> {
    this.sending = true;
    const answer = await this.link.request(event, payload);
    this.sending = false;
    if (answer.ok || this.closed) return;
    if (answer.error === 'match-not-found') return this.link.gone(this);
    if (answer.error === 'bad-request' || answer.error === 'rate-limited') this.link.notify(answer.message);
    // Whatever the reason, the screen and the server may disagree now: take the server's version.
    if (answer.error !== 'offline') void this.sync();
  }

  /** While the computer plays my seat because I was idle, any touch or key press takes it back. */
  private readonly onActivity = (): void => {
    if (this.closed || this.sending || this.snapshot.link !== 'online' || !this.me?.autopilot || this.snapshot.state.phase === 'over') return;
    if (playerAt(this.snapshot.state, this.snapshot.mySeat!)?.status !== 'playing') return;
    this.sending = true;
    void this.link.request('match:roll', { matchId: this.matchId, seq: HELLO_SEQ }).finally(() => { this.sending = false; });
  };

  /* ---------- Messages from the server ---------- */

  applyUpdate(u: MatchUpdate): void {
    if (this.closed || u.matchId !== this.matchId) return;
    this.measureSkew(u.serverNow);
    if (this.syncing) { this.early.push(u); return; }
    if (u.seq <= this.seq) return; // seen already
    if (u.seq > this.seq + 1) {
      this.early.push(u);
      void this.sync();
      return;
    }
    const before = this.snapshot.state;
    if (u.action.type === 'ROLL') this.seenRolls.set(before.rollCount, u.action.value);
    this.serverDeadline = u.deadline;
    this.snapshot = { ...this.snapshot, state: u.state, deadline: this.localDeadline() };
    this.deliver(() => {
      notifyAll(this.stepListeners, { seq: u.seq, action: u.action, events: u.events, before, after: u.state });
      notifyAll(this.changeListeners, undefined);
    });
  }

  /** Takes over a complete view (reconnect, sync, or the server settling the remaining bot turns at once). */
  applyView(view: MatchView): void {
    if (this.closed || view.matchId !== this.matchId) return;
    this.measureSkew(view.serverNow);
    const jumped = view.seq !== this.seq;
    this.serverDeadline = view.deadline;
    this.snapshot = {
      ...this.snapshot, state: jumped ? view.state : this.snapshot.state, seats: view.seats, mySeat: view.mySeat,
      controllable: view.mySeat === null ? [] : [view.mySeat],
      spectators: view.spectators, deadline: this.localDeadline(), result: view.result ? this.asWitnessed(view.result) : this.snapshot.result, link: 'online',
    };
    this.syncing = false;
    this.deliver(() => {
      if (jumped) notifyAll(this.resetListeners, view.state);
      notifyAll(this.changeListeners, undefined);
    });
    const waiting = this.early.sort((a, b) => a.seq - b.seq);
    this.early = [];
    for (const u of waiting) this.applyUpdate(u);
  }

  applySeats(seats: SeatInfo[], spectators: number): void { this.change({ seats, spectators }); }

  applyResult(result: MatchResult): void {
    this.serverDeadline = null;
    this.change({ result: this.asWitnessed(result), deadline: null });
    // The last update may have been lost with the connection; the result alone is not enough to draw the board.
    if (this.snapshot.state.phase !== 'over') void this.sync();
  }

  /** Replaces the server's account of the dice with what this device saw itself. An honest server's result is unchanged. */
  private asWitnessed(result: MatchResult): MatchResult {
    if (!result.fairness) return result;
    const rolls = [...result.fairness.rolls];
    for (const [index, value] of this.seenRolls) rolls[index] = value;
    return { ...result, fairness: { ...result.fairness, commitment: this.commitment, rolls } };
  }

  applyReaction(seat: Seat, reaction: ReactionId): void {
    this.deliver(() => notifyAll(this.reactionListeners, { seat, reaction, at: Date.now() }));
  }

  applyRoom(room: RoomState): void { this.change({ rematch: this.rematchFrom(room) }); }

  /** Connection state. A lost connection keeps the board on screen; the next `session` brings the new view. */
  setLink(link: 'online' | 'reconnecting'): void {
    if (this.snapshot.link === link) return;
    if (link === 'reconnecting') { this.syncing = false; this.early = []; }
    this.change({ link });
  }

  /** Asks for the full state and jumps to it. */
  async sync(): Promise<void> {
    if (this.syncing || this.closed) return;
    this.syncing = true;
    const answer = await this.link.request<'match:sync', { match: MatchView }>('match:sync', { matchId: this.matchId });
    if (this.closed || !this.syncing) return;
    if (answer.ok) return this.applyView(answer.match);
    this.syncing = false;
    if (answer.error === 'match-not-found') this.link.gone(this);
    else if (answer.error !== 'offline') setTimeout(() => void this.sync(), 1_000);
  }

  /* ---------- Details ---------- */

  private measureSkew(serverNow: number): void { this.skew = Math.min(this.skew, Date.now() - serverNow); }

  private localDeadline(): number | null { return this.serverDeadline === null ? null : Math.round(this.serverDeadline + this.skew); }

  /** Everybody still in the room has to agree; seats of people who left go to computer players. */
  private rematchFrom(room: RoomState | null): MatchSnapshot['rematch'] {
    const { mySeat, seats } = this.snapshot;
    if (mySeat === null) return null;
    const requested = this.rematchAsked;
    if (!room) return { requested, votes: requested ? 1 : 0, needed: seats.filter((s) => s.kind === 'human').length };
    const players = room.members.filter((m) => m.seat !== null);
    if (!players.some((m) => m.seat === mySeat) || players.length + room.bots.length < 2) return null;
    const votes = room.status === 'playing' ? 0 : players.filter((m) => room.rematchVotes.includes(m.playerId)).length;
    return { requested, votes, needed: players.length };
  }

  private change(patch: Partial<MatchSnapshot>): void {
    if (this.closed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.deliver(() => notifyAll(this.changeListeners, undefined));
  }

  /** A listener may answer with an intent. Queueing keeps the order of messages the same for every listener. */
  private deliver(message: () => void): void {
    this.outbox.push(message);
    if (this.delivering) return;
    this.delivering = true;
    try {
      for (let next = this.outbox.shift(); next; next = this.outbox.shift()) next();
    } finally {
      this.delivering = false;
    }
  }
}

function listen<T>(listeners: Set<Listener<T>>, listener: Listener<T>): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notifyAll<T>(listeners: ReadonlySet<Listener<T>>, value: T): void {
  for (const listener of [...listeners]) listener(value);
}
