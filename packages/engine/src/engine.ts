import { HOME, SEATS, SEAT_COLORS, TOKEN_IDS, YARD, globalCell } from './board';
import { movableTokens, planMove, playerAt } from './moves';
import type { PlannedMove } from './moves';
import { resolveRules } from './ruleset';
import type {
  ApplyResult, DieValue, GameAction, GameConfig, GameEvent, GameState, IllegalReason, MovePreview, PlayerState, PlayerStats,
  RuleSet, Seat, Steps, TokenId, TurnPassReason,
} from './types';

export { isSafeCell, playerAt } from './moves';
export { resolveRules } from './ruleset';
export { validateState } from './validate';

/** Forfeit order decides the bottom of the ranking, so it travels with the state. Present only once somebody has left. */
export type ForfeitLog = { readonly forfeitOrder?: readonly Seat[] };
type TrackedState = GameState & ForfeitLog;

/* ---------- Creation ---------- */

function newPlayer(seat: Seat, rules: RuleSet): PlayerState {
  const start = (token: TokenId): Steps => (token < rules.tokensOutAtStart ? 0 : YARD);
  return {
    seat,
    color: SEAT_COLORS[seat],
    tokens: [start(0), start(1), start(2), start(3)],
    status: 'playing',
    stats: { rolls: 0, sixes: 0, captures: 0, timesCaptured: 0, stepsMoved: 0, tokensHome: 0 },
  };
}

/** Creates the initial state. Throws RangeError on an invalid config (duplicate seats, <2 or >4 players). */
export function createGame(config: GameConfig): GameState {
  const { seats } = config;
  if (seats.length < 2 || seats.length > 4) throw new RangeError(`A game needs 2 to 4 players, got ${seats.length}`);
  if (!seats.every((s) => SEATS.includes(s))) throw new RangeError(`Unknown seat in [${seats.join(', ')}]`);
  if (new Set(seats).size !== seats.length) throw new RangeError(`Duplicate seat in [${seats.join(', ')}]`);
  const turn = config.firstTurn ?? seats[0]!;
  if (!seats.includes(turn)) throw new RangeError(`firstTurn ${turn} is not one of the seats`);

  const rules = resolveRules(config.rules);
  return {
    version: 1,
    rules,
    players: SEATS.filter((s) => seats.includes(s)).map((s) => newPlayer(s, rules)),
    turn,
    phase: 'roll',
    die: null,
    movable: [],
    sixStreak: 0,
    ranking: [],
    turnNumber: 1,
    rollCount: 0,
    actionCount: 0,
  };
}

/* ---------- Input checking ---------- */

function isIntegerIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** Actions can come straight off the network, so nothing about their shape is assumed. */
function isWellFormed(action: unknown): action is GameAction {
  if (typeof action !== 'object' || action === null) return false;
  const { type, seat, value, token } = action as Record<string, unknown>;
  if (!Number.isInteger(seat)) return false;
  switch (type) {
    case 'ROLL': return isIntegerIn(value, 1, 6);
    case 'MOVE': return isIntegerIn(token, 0, 3);
    case 'FORFEIT': return true;
    default: return false;
  }
}

function findProblem(state: GameState, action: GameAction): IllegalReason | null {
  if (!isWellFormed(action)) return 'malformed-action';
  if (state.phase === 'over') return 'game-over';
  const player = playerAt(state, action.seat);
  if (!player) return 'unknown-seat';
  if (player.status !== 'playing') return 'seat-not-playing';
  if (action.type === 'FORFEIT') return null;
  if (action.seat !== state.turn) return 'not-your-turn';
  if (state.phase !== (action.type === 'ROLL' ? 'roll' : 'move')) return 'wrong-phase';
  if (action.type === 'MOVE' && !state.movable.includes(action.token)) return 'token-not-movable';
  return null;
}

/* ---------- State building blocks ---------- */

function updatePlayer(state: TrackedState, seat: Seat, change: (player: PlayerState) => PlayerState): TrackedState {
  return { ...state, players: state.players.map((p) => (p.seat === seat ? change(p) : p)) };
}

function withStats(player: PlayerState, added: Partial<PlayerStats>): PlayerState {
  const stats = { ...player.stats };
  for (const key of Object.keys(added) as (keyof PlayerStats)[]) stats[key] += added[key] ?? 0;
  return { ...player, stats };
}

function withToken(player: PlayerState, token: TokenId, steps: Steps): PlayerState {
  const tokens: PlayerState['tokens'] = [...player.tokens];
  tokens[token] = steps;
  return { ...player, tokens };
}

function readyToRoll(state: TrackedState): TrackedState {
  return { ...state, phase: 'roll', die: null, movable: [] };
}

function nextPlayingSeat(state: GameState): Seat {
  const at = state.players.findIndex((p) => p.seat === state.turn);
  for (let i = 1; i < state.players.length; i++) {
    const candidate = state.players[(at + i) % state.players.length]!;
    if (candidate.status === 'playing') return candidate.seat;
  }
  return state.turn;
}

interface Outcome { state: TrackedState; events: GameEvent[] }

function passTurn(state: TrackedState, reason: TurnPassReason, events: GameEvent[]): Outcome {
  const to = nextPlayingSeat(state);
  return {
    state: { ...readyToRoll(state), turn: to, sixStreak: 0, turnNumber: state.turnNumber + 1 },
    events: [...events, { type: 'TURN_PASSED', from: state.turn, to, reason }],
  };
}

function isDecided(state: GameState): boolean {
  return state.players.filter((p) => p.status === 'playing').length < 2;
}

function endGame(state: TrackedState, events: GameEvent[]): Outcome {
  const survivors = state.players.filter((p) => p.status === 'playing').map((p) => p.seat);
  const lastToLeaveFirst = [...(state.forfeitOrder ?? [])].reverse();
  const ranking = [...state.ranking, ...survivors, ...lastToLeaveFirst];
  return {
    state: { ...readyToRoll(state), phase: 'over', sixStreak: 0, ranking },
    events: [...events, { type: 'GAME_OVER', ranking: [...ranking] }],
  };
}

/* ---------- Actions ---------- */

function roll(state: TrackedState, seat: Seat, value: DieValue): Outcome {
  const isSix = value === 6;
  const sixStreak = isSix ? state.sixStreak + 1 : 0;
  const rolled: TrackedState = {
    ...updatePlayer(state, seat, (p) => withStats(p, { rolls: 1, sixes: isSix ? 1 : 0 })),
    rollCount: state.rollCount + 1,
    sixStreak,
  };

  if (state.rules.threeSixesForfeit && sixStreak >= 3) {
    return passTurn(rolled, 'three-sixes', [{ type: 'DICE_ROLLED', seat, value, movable: [] }, { type: 'THREE_SIXES', seat }]);
  }

  const movable = movableTokens(rolled, playerAt(rolled, seat)!, value);
  const events: GameEvent[] = [{ type: 'DICE_ROLLED', seat, value, movable: [...movable] }];
  if (movable.length === 0) return passTurn(rolled, 'no-moves', events);
  return { state: { ...rolled, phase: 'move', die: value, movable }, events };
}

function sendToYard(state: TrackedState, seat: Seat, token: TokenId): TrackedState {
  return updatePlayer(state, seat, (victim) => {
    const moved = withToken(victim, token, YARD);
    // A finished player's record is final: losing a leftover token must not spoil an untouched win.
    return victim.status === 'playing' ? withStats(moved, { timesCaptured: 1 }) : moved;
  });
}

function move(state: TrackedState, player: PlayerState, { preview, extraTurnReasons, finishes }: PlannedMove): Outcome {
  const { seat } = player;
  const { token, from, to, path, releases, captures, reachesHome } = preview;
  const events: GameEvent[] = [
    releases ? { type: 'TOKEN_RELEASED', seat, token } : { type: 'TOKEN_MOVED', seat, token, from, to, path },
  ];

  let next = updatePlayer(state, seat, (p) => withStats(withToken(p, token, to), {
    stepsMoved: releases ? 0 : path.length,
    captures: captures.length,
    tokensHome: reachesHome ? 1 : 0,
  }));
  for (const victim of captures) {
    const victimFrom = playerAt(next, victim.seat)!.tokens[victim.token];
    events.push({ type: 'TOKEN_CAPTURED', seat, token, victimSeat: victim.seat, victimToken: victim.token, victimFrom });
    next = sendToYard(next, victim.seat, victim.token);
  }
  if (reachesHome) events.push({ type: 'TOKEN_HOME', seat, token, tokensHome: player.stats.tokensHome + 1 });

  if (finishes) {
    const ranking = [...next.ranking, seat];
    next = { ...updatePlayer(next, seat, (p) => ({ ...p, status: 'finished' })), ranking };
    events.push({ type: 'PLAYER_FINISHED', seat, rank: ranking.length });
    return isDecided(next) ? endGame(next, events) : passTurn(next, 'finished', events);
  }
  if (extraTurnReasons.length > 0) {
    return { state: readyToRoll(next), events: [...events, { type: 'EXTRA_TURN', seat, reasons: extraTurnReasons }] };
  }
  return passTurn(next, 'moved', events);
}

function forfeit(state: TrackedState, seat: Seat): Outcome {
  const backToYard = (steps: Steps): Steps => (steps === HOME ? HOME : YARD);
  const left: TrackedState = {
    ...updatePlayer(state, seat, (p) => ({
      ...p,
      status: 'forfeited',
      tokens: [backToYard(p.tokens[0]), backToYard(p.tokens[1]), backToYard(p.tokens[2]), backToYard(p.tokens[3])],
    })),
    forfeitOrder: [...(state.forfeitOrder ?? []), seat],
  };
  const events: GameEvent[] = [{ type: 'PLAYER_FORFEITED', seat }];
  if (isDecided(left)) return endGame(left, events);
  if (seat === state.turn) return passTurn(left, 'forfeit', events);
  if (left.phase === 'move' && left.die !== null) {
    // The leaver may have been holding a wall that restricted the pending move.
    return { state: { ...left, movable: movableTokens(left, playerAt(left, left.turn)!, left.die) }, events };
  }
  return { state: left, events };
}

function perform(state: GameState, action: GameAction): Outcome | null {
  switch (action.type) {
    case 'ROLL': return roll(state, action.seat, action.value);
    case 'FORFEIT': return forfeit(state, action.seat);
    case 'MOVE': {
      const player = playerAt(state, action.seat);
      const plan = player && state.die !== null ? planMove(state, player, action.token, state.die) : null;
      return player && plan ? move(state, player, plan) : null;
    }
  }
}

/** The only way to change a game. Pure: never mutates `state`, never throws on bad input. */
export function applyAction(state: GameState, action: GameAction): ApplyResult {
  const reason = findProblem(state, action);
  if (reason) return { ok: false, reason, state };
  const outcome = perform(state, action);
  if (!outcome) return { ok: false, reason: 'token-not-movable', state };
  return { ok: true, state: { ...outcome.state, actionCount: state.actionCount + 1 }, events: outcome.events };
}

/* ---------- Queries ---------- */

/** Details of moving `token` with the pending die, or null when that move is illegal. */
export function previewMove(state: GameState, token: TokenId): MovePreview | null {
  if (state.phase !== 'move' || state.die === null || !state.movable.includes(token)) return null;
  const player = playerAt(state, state.turn);
  return player ? planMove(state, player, token, state.die)?.preview ?? null : null;
}

/** previewMove for every legal token of the current player. */
export function legalMoves(state: GameState): MovePreview[] {
  return state.movable.flatMap((token) => previewMove(state, token) ?? []);
}

/** Squares that currently hold a wall (two or more tokens of one playing seat). Empty when the rule is off. */
export function blockadeCells(state: GameState): { seat: Seat; cell: number }[] {
  if (!state.rules.blockades) return [];
  return state.players.filter((p) => p.status === 'playing').flatMap((p) => {
    const cells = TOKEN_IDS.flatMap((t) => globalCell(p.seat, p.tokens[t]) ?? []);
    return [...new Set(cells)].filter((c) => cells.filter((x) => x === c).length >= 2).map((cell) => ({ seat: p.seat, cell }));
  });
}

/** Runs an action log from the start. Returns the final state, or the index of the first illegal action. */
export function replay(config: GameConfig, actions: readonly GameAction[]):
  { ok: true; state: GameState } | { ok: false; failedAt: number; reason: string; state: GameState } {
  let state = createGame(config);
  for (const [index, action] of actions.entries()) {
    const result = applyAction(state, action);
    if (!result.ok) return { ok: false, failedAt: index, reason: result.reason, state };
    state = result.state;
  }
  return { ok: true, state };
}
