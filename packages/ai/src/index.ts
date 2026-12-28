import type { GameState, TokenId } from '@ludo/engine';
import { easyMove, mediumMove } from './heuristic';
import { searchMove } from './search';

export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

/**
 * Picks a legal token for the player to move. MUST be deterministic for a given (state, difficulty, rand stream):
 * the server replays solo matches and re-derives every bot move to validate them.
 * Precondition: state.phase === 'move' && state.movable.length > 0.
 *
 *  - easy:   mostly random, with an occasional sensible move
 *  - medium: one-ply rules of thumb (heuristic.ts)
 *  - hard:   expectimax over real dice odds with a self-play-trained win-probability evaluation (search.ts)
 */
export function chooseMove(state: GameState, difficulty: Difficulty, rand: () => number): TokenId {
  if (state.movable.length === 1) return state.movable[0]!;
  switch (difficulty) {
    case 'easy': return easyMove(state, rand);
    case 'medium': return mediumMove(state, rand);
    case 'hard': return searchMove(state, rand, 2);
  }
}
