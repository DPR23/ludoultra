import { HOME, SEATS_FOR, START_OFFSETS, TRACK_LENGTH, applyAction, createGame, validateState } from '../src';
import type { DieValue, GameAction, GameConfig, GameEvent, GameState, PlayerState, Seat, Steps, TokenId } from '../src';
import { expect } from 'vitest';

export type Tokens = [Steps, Steps, Steps, Steps];

export interface Position {
  players?: 2 | 3 | 4;
  seats?: Seat[];
  rules?: GameConfig['rules'];
  turn?: Seat;
  tokens?: Partial<Record<Seat, Tokens>>;
  sixStreak?: number;
}

/** A healthy mid-game state with the given tokens on the board, waiting for `turn` to roll. */
export function position({ players = 2, seats = [...SEATS_FOR[players]], rules, turn, tokens = {}, sixStreak = 0 }: Position = {}): GameState {
  const fresh = createGame({ seats, rules, firstTurn: turn });
  const placed = fresh.players.map((p): PlayerState => {
    const mine = tokens[p.seat] ?? p.tokens;
    return { ...p, tokens: mine, stats: { ...p.stats, tokensHome: mine.filter((s) => s === HOME).length } };
  });
  const state = { ...fresh, players: placed, sixStreak };
  expect(validateState(state)).toEqual([]);
  return state;
}

/** Own-path progress of a token of `seat` standing on a global track square. */
export function stepsAt(seat: Seat, cell: number): Steps {
  return (cell - START_OFFSETS[seat] + TRACK_LENGTH) % TRACK_LENGTH;
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

export interface Played { state: GameState; events: GameEvent[] }

/** Applies an action that must be legal, on a frozen input, and checks the result is healthy. */
export function play(state: GameState, action: GameAction): Played {
  const result = applyAction(deepFreeze(state), deepFreeze(action));
  if (!result.ok) throw new Error(`${JSON.stringify(action)} was refused: ${result.reason}`);
  expect(validateState(result.state)).toEqual([]);
  expect(result.state.actionCount).toBe(state.actionCount + 1);
  return result;
}

export const roll = (state: GameState, value: DieValue): Played => play(state, { type: 'ROLL', seat: state.turn, value });
export const move = (state: GameState, token: TokenId): Played => play(state, { type: 'MOVE', seat: state.turn, token });
export const forfeit = (state: GameState, seat: Seat): Played => play(state, { type: 'FORFEIT', seat });
/** Roll, then move the given token. Returns what the move caused. */
export const rollAndMove = (state: GameState, value: DieValue, token: TokenId): Played => move(roll(state, value).state, token);

export const types = (events: readonly GameEvent[]): string[] => events.map((e) => e.type);
export function find<T extends GameEvent['type']>(events: readonly GameEvent[], type: T): Extract<GameEvent, { type: T }> {
  const event = events.find((e): e is Extract<GameEvent, { type: T }> => e.type === type);
  if (!event) throw new Error(`no ${type} in ${types(events).join(', ')}`);
  return event;
}
export const player = (state: GameState, seat: Seat): PlayerState => state.players.find((p) => p.seat === seat)!;
export const tokensOf = (state: GameState, seat: Seat): Steps[] => [...player(state, seat).tokens];
