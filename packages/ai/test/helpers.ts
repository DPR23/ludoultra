import { HOME, RULE_PRESETS, SEATS_FOR, applyAction, createGame, validateState } from '@ludo/engine';
import type { DieValue, GameState, RulePresetId, RuleSet, Seat, Steps, TokenId } from '@ludo/engine';
import { seededRandom } from '@ludo/shared';
import type { Difficulty } from '../src';
import { chooseMove } from '../src';

export const PRESETS = Object.keys(RULE_PRESETS) as RulePresetId[];
export const PLAYER_COUNTS = [2, 3, 4] as const;

export type Policy = Difficulty | 'random';

export function pick(state: GameState, policy: Policy, rand: () => number): TokenId {
  return policy === 'random' ? state.movable[Math.floor(rand() * state.movable.length)]! : chooseMove(state, policy, rand);
}

/** Plays one full game; `onDecision` sees every state in which a token has to be chosen. */
export function playGame(o: {
  rules: RulePresetId; players: 2 | 3 | 4; policies: Partial<Record<Seat, Policy>>; seed: string; onDecision?: (state: GameState) => void;
}): GameState {
  const rand = seededRandom(o.seed);
  const seats = [...SEATS_FOR[o.players]];
  let state = createGame({ seats, rules: o.rules, firstTurn: seats[Math.floor(rand() * seats.length)]! });
  for (let i = 0; i < 20_000 && state.phase !== 'over'; i++) {
    if (state.phase === 'move') o.onDecision?.(state);
    const result = state.phase === 'roll'
      ? applyAction(state, { type: 'ROLL', seat: state.turn, value: (1 + Math.floor(rand() * 6)) as DieValue })
      : applyAction(state, { type: 'MOVE', seat: state.turn, token: pick(state, o.policies[state.turn] ?? 'random', rand) });
    if (!result.ok) throw new Error(`illegal: ${result.reason}`);
    state = result.state;
  }
  if (state.phase !== 'over') throw new Error('game did not finish');
  return state;
}

/** A hand-made position with `die` already rolled by `turn`. */
export function position(o: {
  tokens: Partial<Record<Seat, [Steps, Steps, Steps, Steps]>>; turn: Seat; die: DieValue; rules?: RulePresetId | Partial<RuleSet>;
}): GameState {
  const seats = Object.keys(o.tokens).map(Number) as Seat[];
  const base = createGame({ seats, rules: o.rules ?? 'classic', firstTurn: o.turn });
  const set: GameState = {
    ...base,
    players: base.players.map((p) => {
      const tokens = o.tokens[p.seat]!;
      return { ...p, tokens, stats: { ...p.stats, tokensHome: tokens.filter((s) => s === HOME).length } };
    }),
  };
  const rolled = applyAction(set, { type: 'ROLL', seat: o.turn, value: o.die });
  if (!rolled.ok || rolled.state.phase !== 'move') throw new Error('position has no legal move');
  const problems = validateState(rolled.state);
  if (problems.length > 0) throw new Error(problems.join('; '));
  return rolled.state;
}

export interface TournamentResult { games: number; wins: number; rate: number; /** 95% confidence limits */ low: number; high: number }

/**
 * `challenger` takes the seats of each entry of `seatings` in turn, `field` takes the others. Every dice sequence is played
 * once per seating, so neither luck nor seating favours anybody. Fully seeded: the result only changes when the players do.
 */
export function tournament(o: { rules: RulePresetId; players: 2 | 3 | 4; challenger: Policy; field: Policy; games: number; seatings?: readonly (readonly Seat[])[] }): TournamentResult {
  const seats = SEATS_FOR[o.players];
  const seatings = o.seatings ?? seats.map((s) => [s]);
  let wins = 0;
  for (let g = 0; g < o.games; g++) {
    const mine = seatings[g % seatings.length]!;
    const policies = Object.fromEntries(seats.map((s) => [s, mine.includes(s) ? o.challenger : o.field])) as Partial<Record<Seat, Policy>>;
    const end = playGame({ rules: o.rules, players: o.players, policies, seed: `tournament:${o.rules}:${o.players}:${Math.floor(g / seatings.length)}` });
    if (mine.includes(end.ranking[0]!)) wins++;
  }
  const rate = wins / o.games;
  const margin = 1.96 * Math.sqrt((rate * (1 - rate)) / o.games);
  return { games: o.games, wins, rate, low: rate - margin, high: rate + margin };
}

/** Every way to put two players at a table of four. */
export const PAIRS: readonly (readonly Seat[])[] = [[0, 2], [1, 3], [0, 1], [2, 3], [1, 2], [3, 0]];
