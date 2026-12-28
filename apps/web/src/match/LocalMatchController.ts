import { chooseMove } from '@ludo/ai';
import { applyAction, createGame, legalMoves, playerAt } from '@ludo/engine';
import type { GameAction, GameState, Seat, TokenId } from '@ludo/engine';
import { botRandom, dieAt } from '@ludo/shared';
import type { MatchOutcome, MatchResult, ReactionId, RewardBreakdown, SeatInfo } from '@ludo/shared';
import { useSettings } from '../stores/settings';
import { botReactionTo } from './bots';
import { buildOutcome, revealDice } from './outcome';
import { FAST_FORWARD_MS, PresentationGate, autoMoveBeat, thinkTime } from './pacing';
import type { LocalMatchSetup } from './setup';
import type { MatchController, MatchSnapshot, MatchStep } from './types';

/** After this the result is shown without rewards; if they still arrive they are added to it. */
export const REWARD_TIMEOUT_MS = 6000;
const BOT_REACTION_COOLDOWN_MS = 8000;

/** What the controller needs from the outside world. The match store wires it to storage and the profile. */
export interface LocalMatchHooks {
  save(actions: readonly GameAction[], elapsedMs: number): void;
  /** The match is over or abandoned: nothing left to resume. */
  forget(): void;
  /** Pays for a finished solo match. Null = could not be paid. May reject. */
  claimRewards(outcome: MatchOutcome, actions: readonly GameAction[]): Promise<{ rewards: RewardBreakdown; verified: boolean } | null>;
  rematch(): void;
}

export interface ResumePoint { state: GameState; actions: readonly GameAction[]; elapsedMs: number }

/** Runs a whole match in the browser: human seats act through intents, bots act by themselves. */
export class LocalMatchController implements MatchController {
  private snapshot: MatchSnapshot;
  private readonly actions: GameAction[];
  private readonly startedAt: number;
  private readonly gate: PresentationGate;
  private readonly unwatchSettings: () => void;
  private cancelPlan: () => void = () => {};
  /** Step after which only bots were left playing, or null. */
  private humansDoneAt: number | null = null;
  private lastBotReactionAt = -Infinity;
  /** Disposed or abandoned: every timer is gone and intents are ignored. */
  private closed = false;

  private readonly changeListeners = new Set<() => void>();
  private readonly stepListeners = new Set<(step: MatchStep) => void>();
  private readonly resetListeners = new Set<(state: GameState) => void>();
  private readonly reactionListeners = new Set<(r: { seat: Seat; reaction: ReactionId; at: number }) => void>();
  private readonly outbox: (() => void)[] = [];
  private delivering = false;

  constructor(
    private readonly setup: LocalMatchSetup,
    private readonly hooks: LocalMatchHooks,
    resumeFrom?: ResumePoint,
    private readonly random: () => number = Math.random,
  ) {
    const state = resumeFrom?.state ?? createGame(setup.gameConfig);
    this.actions = [...(resumeFrom?.actions ?? [])];
    this.startedAt = Date.now() - (resumeFrom?.elapsedMs ?? 0);
    this.gate = new PresentationGate(state.actionCount);
    this.snapshot = {
      matchId: setup.matchId,
      mode: setup.mode,
      rules: setup.rules,
      state,
      seats: setup.seats,
      controllable: setup.seats.filter((s) => s.kind === 'human').map((s) => s.seat),
      mySeat: setup.mySeat,
      deadline: null,
      turnSeconds: null,
      link: 'local',
      spectators: 0,
      roomCode: null,
      result: null,
      rematch: { requested: false, votes: 0, needed: 1 },
    };
    this.unwatchSettings = useSettings.subscribe((now, before) => { if (now.autoMove !== before.autoMove) this.plan(); });
    this.save();
    this.plan();
  }

  /* ---------- Observing (arrow functions, so they can be passed around unbound) ---------- */

  readonly getSnapshot = (): MatchSnapshot => this.snapshot;
  readonly subscribe = (listener: () => void) => listen(this.changeListeners, listener);
  readonly onStep = (listener: (step: MatchStep) => void) => listen(this.stepListeners, listener);
  readonly onReset = (listener: (state: GameState) => void) => listen(this.resetListeners, listener);
  readonly onReaction = (listener: (r: { seat: Seat; reaction: ReactionId; at: number }) => void) => listen(this.reactionListeners, listener);

  /* ---------- Intents ---------- */

  readonly roll = (): void => {
    if (this.humanMayAct('roll')) this.rollDie();
  };

  readonly move = (token: TokenId): void => {
    if (this.humanMayAct('move')) this.perform({ type: 'MOVE', seat: this.state.turn, token });
  };

  readonly react = (reaction: ReactionId): void => {
    const { mySeat, controllable } = this.snapshot;
    const seat = mySeat ?? controllable.find((s) => s === this.state.turn) ?? controllable[0];
    if (seat !== undefined && !this.closed) this.sendReaction(seat, reaction);
  };

  readonly leave = (): void => {
    if (this.closed) return;
    this.hooks.forget();
    this.dispose();
  };

  readonly rematch = (): void => {
    if (this.closed || this.snapshot.rematch?.requested) return;
    this.change({ rematch: { requested: true, votes: 1, needed: 1 } });
    this.hooks.rematch();
  };

  readonly presented = (seq: number): void => {
    // Never trust a step from the future: it would let the bots outrun the screen for the rest of the match.
    this.gate.shown(Math.min(seq, this.state.actionCount));
  };

  readonly dispose = (): void => {
    this.closed = true;
    this.cancelPlan();
    this.gate.dispose();
    this.unwatchSettings();
  };

  /* ---------- Playing ---------- */

  private get state(): GameState { return this.snapshot.state; }

  private get elapsedMs(): number { return Math.max(0, Date.now() - this.startedAt); }

  private seatInfo(seat: Seat): SeatInfo { return this.snapshot.seats.find((s) => s.seat === seat)!; }

  private humanMayAct(phase: GameState['phase']): boolean {
    return !this.closed && this.state.phase === phase && this.snapshot.controllable.includes(this.state.turn);
  }

  private rollDie(): void {
    const { turn, rollCount } = this.state;
    this.perform({ type: 'ROLL', seat: turn, value: dieAt(this.setup.seed, rollCount) });
  }

  private perform(action: GameAction): void {
    const before = this.state;
    const result = applyAction(before, action);
    if (this.closed || !result.ok) return;
    const { state: after, events } = result;
    this.actions.push(action);
    this.snapshot = { ...this.snapshot, state: after };
    if (this.humansDoneAt === null && this.onlyBotsRemain()) this.humansDoneAt = after.actionCount;

    // Everything that keeps the match going happens before listeners run, so a faulty listener cannot stall it.
    if (after.phase === 'over') {
      this.hooks.forget();
      void this.finish(after);
    } else {
      this.save();
    }
    this.plan();
    this.planBotReaction(after.actionCount, botReactionTo(events, this.snapshot.seats, this.random));
    this.deliver(() => {
      notify(this.stepListeners, { seq: after.actionCount, action, events, before, after });
      notify(this.changeListeners, undefined);
    });
  }

  private save(): void { this.hooks.save(this.actions, this.elapsedMs); }

  /** Every human seat has finished. A match between bots only was started to be watched, so it never counts. */
  private onlyBotsRemain(): boolean {
    const { controllable } = this.snapshot;
    return controllable.length > 0 && controllable.every((seat) => playerAt(this.state, seat)?.status !== 'playing');
  }

  /* ---------- Bots and automatic moves ---------- */

  /** Schedules whatever happens next without a tap, replacing any earlier plan. */
  private plan(): void {
    this.cancelPlan();
    this.cancelPlan = () => {};
    const { state } = this;
    if (this.closed || state.phase === 'over') return;
    const { speed } = useSettings.getState();

    if (this.seatInfo(state.turn).kind === 'bot') {
      const act = () => this.actAsBot();
      this.cancelPlan = this.humansDoneAt === null
        ? this.gate.after(state.actionCount, thinkTime(state, speed, this.random), act)
        : this.gate.after(this.humansDoneAt, FAST_FORWARD_MS, act);
    } else if (this.moveIsForced()) {
      const token = state.movable[0]!;
      this.cancelPlan = this.gate.after(state.actionCount, autoMoveBeat(speed), () => this.move(token));
    }
  }

  /** Tokens on the same square (or all in the yard) lead to the same position, so there is nothing to choose. */
  private moveIsForced(): boolean {
    if (this.state.phase !== 'move' || !useSettings.getState().autoMove) return false;
    return new Set(legalMoves(this.state).map((m) => m.from)).size === 1;
  }

  private actAsBot(): void {
    const { state } = this;
    if (state.phase === 'roll') return this.rollDie();
    const choice = chooseMove(state, this.seatInfo(state.turn).difficulty ?? 'medium', botRandom(this.setup.seed, state.actionCount));
    this.perform({ type: 'MOVE', seat: state.turn, token: state.movable.includes(choice) ? choice : state.movable[0]! });
  }

  /* ---------- Reactions ---------- */

  private planBotReaction(seq: number, reply: { seat: Seat; reaction: ReactionId } | null): void {
    const now = Date.now();
    if (!reply || now - this.lastBotReactionAt < BOT_REACTION_COOLDOWN_MS) return;
    this.lastBotReactionAt = now;
    this.gate.after(seq, 300 + 600 * this.random(), () => this.sendReaction(reply.seat, reply.reaction));
  }

  private sendReaction(seat: Seat, reaction: ReactionId): void {
    this.deliver(() => notify(this.reactionListeners, { seat, reaction, at: Date.now() }));
  }

  /* ---------- Result ---------- */

  private async finish(state: GameState): Promise<void> {
    const durationMs = this.elapsedMs;
    const { mySeat } = this.setup;
    const publish = (paid: { rewards: RewardBreakdown; verified: boolean } | null): void => {
      const result: MatchResult = {
        ranking: [...state.ranking],
        durationMs,
        rewards: paid?.rewards ?? null,
        verified: paid?.verified ?? false,
        fairness: revealDice(this.setup.seed, this.actions),
      };
      this.change({ result });
    };

    if (mySeat === null || this.setup.mode === 'local') return publish(null);
    const outcome = buildOutcome(this.setup, mySeat, state, { finishedAt: Date.now(), durationMs });
    const giveUpWaiting = setTimeout(() => publish(null), REWARD_TIMEOUT_MS);
    const paid = await this.hooks.claimRewards(outcome, [...this.actions]).catch(() => null);
    clearTimeout(giveUpWaiting);
    if (paid || !this.snapshot.result) publish(paid);
  }

  /* ---------- Telling the screen ---------- */

  private change(patch: Partial<MatchSnapshot>): void {
    if (this.closed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.deliver(() => notify(this.changeListeners, undefined));
  }

  /** A listener may answer a step with an intent. Queueing keeps the order of steps the same for every listener. */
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

function listen<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify<T>(listeners: ReadonlySet<(value: T) => void>, value: T): void {
  for (const listener of [...listeners]) listener(value);
}
