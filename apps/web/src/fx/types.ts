import type { DieValue, Seat, Steps, TokenId } from '@ludo/engine';
import type { MatchSnapshot } from '../match/types';

export interface DisplayToken {
  seat: Seat; token: TokenId;
  /** Where the token is being drawn right now (may lag the real state while animating). */
  steps: Steps;
  /** Tappable right now. */
  movable: boolean;
}

/** What is on screen at this moment. Produced by usePresentation, which plays MatchSteps as timed animations. */
export interface Presentation {
  /** True while queued steps are still animating. */
  busy: boolean;
  tokens: DisplayToken[];
  die: { seat: Seat; value: DieValue | null; rolling: boolean };
  /** Whose turn the HUD should show (switches after the previous turn's animation ends). */
  activeSeat: Seat;
  /** A controllable seat may roll now. */
  canRoll: boolean;
  /** A controllable seat must pick a token now. */
  mustMove: boolean;
  /** Short moment caption, e.g. "Three sixes - turn lost". */
  callout: { id: number; seat: Seat; text: string; tone: 'good' | 'bad' | 'info' } | null;
  /** Tokens home per displayed state, indexed by seat. */
  homeCount: Record<Seat, number>;
  /** True once the winning animation has finished and the result screen may open. */
  finished: boolean;
  roll(): void;
  select(token: TokenId): void;
}
export type UsePresentation = (controller: import('../match/types').MatchController) => { snapshot: MatchSnapshot; view: Presentation };
