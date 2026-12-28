import type { GameState, Seat, Steps, TokenId } from '@ludo/engine';
import type { DisplayToken, Presentation } from './types';

/**
 * What the presentation queue adds on top of the frozen `Presentation`, so TokenLayer can animate *how* a token got to
 * its square and not only where it stands. Plain `Presentation` objects still work: the layer then infers the motion.
 */
export type MotionKind =
  /** One cell along the path. */
  | 'hop'
  /** Out of the yard, onto the start square. */
  | 'release'
  /** Last hop, into the centre. */
  | 'home'
  /** Hit, flattened and thrown back to the yard. */
  | 'captured'
  /** Walks back to the yard because its player left. */
  | 'recall'
  /** Time-lapse: slides straight to where it stands several steps later. */
  | 'glide'
  /** Reduced motion: fades in at the new place. */
  | 'fade';

export interface TokenMotion {
  /** Changes with every new motion; the layer starts an animation when it sees a new id. */
  id: number;
  kind: MotionKind;
  ms: number;
  /** Wait before moving (several victims leave one after the other). */
  delay: number;
}

export interface StageToken extends DisplayToken {
  motion: TokenMotion | null;
  /** Between take-off and final landing: drawn on top and ignored by the stack layout. */
  airborne: boolean;
}

export type BurstKind = 'capture' | 'home' | 'puff' | 'release';
/** One-shot effect at a point of the board, in cell units (0..15). */
export interface Burst { id: number; kind: BurstKind; x: number; y: number; seat: Seat }

export interface StageView extends Presentation {
  tokens: StageToken[];
  bursts: readonly Burst[];
  /** The state being displayed (lags the controller's while animating). Used for move previews. */
  state: GameState;
  /** Token the player just chose, waiting for the controller to confirm. */
  chosen: TokenId | null;
  /** Increments when the board jumps (reset, tab hidden): the layer then places everything without transitions. */
  cut: number;
  reduced: boolean;
}

export function isStageToken(token: DisplayToken): token is StageToken {
  return 'motion' in token;
}

export type TokenKey = `${Seat}-${TokenId}`;
export const keyOf = (t: { seat: Seat; token: TokenId }): TokenKey => `${t.seat}-${t.token}`;
export type { Steps };
