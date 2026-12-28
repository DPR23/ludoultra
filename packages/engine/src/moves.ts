import { FIRST_LANE_STEP, HOME, LAST_TRACK_STEP, TOKEN_IDS, YARD, globalCell, isStarCell, isStartCell } from './board';
import type { DieValue, ExtraTurnReason, GameState, MovePreview, PlayerState, RuleSet, Seat, Steps, TokenId } from './types';

export function playerAt(state: GameState, seat: Seat): PlayerState | undefined {
  return state.players.find((p) => p.seat === seat);
}

/** Start squares always protect; star squares only when the rule set says so. */
export function isSafeCell(global: number, rules: RuleSet): boolean {
  return isStartCell(global) || (rules.starsAreSafe && isStarCell(global));
}

/** Step values visited by a die, or null when the token cannot use it (yard without a six, or overshooting home). */
export function pathFor(from: Steps, die: DieValue): Steps[] | null {
  if (from === YARD) return die === 6 ? [0] : null;
  if (from >= HOME || from + die > HOME) return null;
  const path: Steps[] = [];
  for (let step = from + 1; step <= from + die; step++) path.push(step);
  return path;
}

function tokensOnCell(player: PlayerState, cell: number): TokenId[] {
  return TOKEN_IDS.filter((t) => globalCell(player.seat, player.tokens[t]) === cell);
}

/**
 * Only seats still playing can hold a wall: a finished player's leftover pair (quick rules plus blockades)
 * never moves again and would otherwise lock the track forever.
 */
function isWalledFor(state: GameState, seat: Seat, cell: number): boolean {
  return state.players.some((p) => p.seat !== seat && p.status === 'playing' && tokensOnCell(p, cell).length >= 2);
}

function legalPath(state: GameState, player: PlayerState, token: TokenId, die: DieValue): Steps[] | null {
  const path = pathFor(player.tokens[token], die);
  if (!path || !state.rules.blockades) return path;
  const blocked = path.some((step) => {
    const cell = globalCell(player.seat, step);
    return cell !== null && isWalledFor(state, player.seat, cell);
  });
  return blocked ? null : path;
}

export function movableTokens(state: GameState, player: PlayerState, die: DieValue): TokenId[] {
  return TOKEN_IDS.filter((t) => legalPath(state, player, t, die) !== null);
}

function capturesAt(state: GameState, seat: Seat, to: Steps): MovePreview['captures'] {
  const cell = globalCell(seat, to);
  if (cell === null || isSafeCell(cell, state.rules)) return [];
  return state.players
    .filter((p) => p.seat !== seat)
    .flatMap((p) => tokensOnCell(p, cell).map((token) => ({ seat: p.seat, token })));
}

export interface PlannedMove {
  preview: MovePreview;
  extraTurnReasons: ExtraTurnReason[];
  /** The move brings home the last token this player needs. */
  finishes: boolean;
}

/** Everything a move causes, computed once and shared by previews and the reducer so they can never disagree. */
export function planMove(state: GameState, player: PlayerState, token: TokenId, die: DieValue): PlannedMove | null {
  const path = legalPath(state, player, token, die);
  if (!path) return null;

  const { rules } = state;
  const from = player.tokens[token];
  const to = path[path.length - 1]!;
  const captures = capturesAt(state, player.seat, to);
  const reachesHome = to === HOME;
  const finishes = reachesHome && player.stats.tokensHome + 1 >= rules.tokensToWin;
  const cell = globalCell(player.seat, to);

  const extraTurnReasons: ExtraTurnReason[] = [];
  if (!finishes) {
    if (die === 6) extraTurnReasons.push('six');
    if (captures.length > 0 && rules.extraTurnOnCapture) extraTurnReasons.push('capture');
    if (reachesHome && rules.extraTurnOnHome) extraTurnReasons.push('home');
  }

  return {
    finishes,
    extraTurnReasons,
    preview: {
      token, from, to, path, captures, reachesHome,
      releases: from === YARD,
      entersHomeLane: from <= LAST_TRACK_STEP && to >= FIRST_LANE_STEP,
      landsOnSafe: cell === null || isSafeCell(cell, rules),
      grantsExtraTurn: extraTurnReasons.length > 0,
    },
  };
}
