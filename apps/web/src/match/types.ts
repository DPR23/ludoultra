import type { GameAction, GameEvent, GameState, RulePresetId, Seat, TokenId } from '@ludo/engine';
import type { MatchMode, MatchResult, ReactionId, SeatInfo } from '@ludo/shared';

/**
 * One interface for every way of playing. The game screen never knows whether a match runs in the
 * browser (vs computer, pass-and-play) or on the server (rooms, matchmaking, spectating).
 */
export interface MatchSnapshot {
  matchId: string;
  mode: MatchMode;
  rules: RulePresetId;
  /** Latest authoritative state. Animations lag behind it - render boards from Presentation, not from this. */
  state: GameState;
  seats: SeatInfo[];
  /** Seats this device may act for: [0] solo, every human seat for local, [mySeat] online, [] spectator. */
  controllable: Seat[];
  /** The seat that counts as "me" for camera, results and highlights; null for spectators and local play. */
  mySeat: Seat | null;
  /** Local epoch ms (already corrected for clock skew) when the turn auto-plays; null = untimed. */
  deadline: number | null;
  turnSeconds: number | null;
  link: 'local' | 'online' | 'reconnecting';
  spectators: number;
  roomCode: string | null;
  result: MatchResult | null;
  /** null = rematch impossible (spectator / everyone left). */
  rematch: { requested: boolean; votes: number; needed: number } | null;
}

export interface MatchStep { seq: number; action: GameAction; events: GameEvent[]; before: GameState; after: GameState }

export interface MatchController {
  /** Referentially stable until something changes (useSyncExternalStore-safe). */
  getSnapshot(): MatchSnapshot;
  subscribe(listener: () => void): () => void;
  /** Fires once per accepted action, in order. After a resync, `onReset` fires instead: jump to the state without animating. */
  onStep(listener: (step: MatchStep) => void): () => void;
  onReset(listener: (state: GameState) => void): () => void;
  onReaction(listener: (r: { seat: Seat; reaction: ReactionId; at: number }) => void): () => void;

  /** Intents. They no-op when it is not a controllable seat's turn or the phase is wrong. */
  roll(): void;
  move(token: TokenId): void;
  react(reaction: ReactionId): void;
  /** Leaves for good: forfeits online, abandons locally. */
  leave(): void;
  rematch(): void;

  /** The UI calls this when it has finished animating step `seq`; local bots wait for it (with a safety timeout). */
  presented(seq: number): void;
  dispose(): void;
}
