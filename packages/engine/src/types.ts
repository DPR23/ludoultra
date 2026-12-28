/**
 * LUDO ULTRA - engine contract (owner: Agent 1, interface frozen by the Lead Architect).
 *
 * The engine is a pure reducer: `applyAction(state, action) -> { state, events }`.
 * It never reads a clock, never touches the DOM and never generates randomness: the die value
 * arrives inside the ROLL action. That makes every match replayable from its action log.
 */

/** Seats double as colours and are listed clockwise around the board. */
export type Seat = 0 | 1 | 2 | 3;
export type Color = 'red' | 'green' | 'yellow' | 'blue';
export type TokenId = 0 | 1 | 2 | 3;
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * A token's progress along its own path ("steps"):
 *   -1       in the yard (base)
 *   0        on its start square
 *   0..50    on the shared 52-square track
 *   51..55   in its private home lane
 *   56       home (finished)
 */
export type Steps = number;

export interface RuleSet {
  /** Tokens a player must bring home to finish: 4 classic, 2 quick, 1 blitz. */
  tokensToWin: 1 | 2 | 4;
  /** Tokens already standing on the start square when the match begins (0 classic). */
  tokensOutAtStart: 0 | 1 | 4;
  /** Star squares protect tokens (start squares always do). */
  starsAreSafe: boolean;
  extraTurnOnCapture: boolean;
  extraTurnOnHome: boolean;
  /** Third consecutive six is void and ends the turn. */
  threeSixesForfeit: boolean;
  /** Two same-colour tokens on one track square block opponents from landing on or passing it. */
  blockades: boolean;
}

export type RulePresetId = 'classic' | 'quick' | 'blitz' | 'fortress';

export type PlayerStatus = 'playing' | 'finished' | 'forfeited';

export interface PlayerStats {
  rolls: number;
  sixes: number;
  captures: number;
  timesCaptured: number;
  stepsMoved: number;
  tokensHome: number;
}

export interface PlayerState {
  seat: Seat;
  color: Color;
  tokens: [Steps, Steps, Steps, Steps];
  status: PlayerStatus;
  stats: PlayerStats;
}

export type Phase = 'roll' | 'move' | 'over';

export interface GameState {
  readonly version: 1;
  readonly rules: RuleSet;
  /** Active players only, ordered clockwise by seat. 2 players sit opposite (0 & 2). */
  readonly players: readonly PlayerState[];
  readonly turn: Seat;
  readonly phase: Phase;
  /** Die waiting to be used (phase 'move'), otherwise null. */
  readonly die: DieValue | null;
  /** Tokens the current player may legally move. Empty unless phase is 'move'. */
  readonly movable: readonly TokenId[];
  /** Consecutive sixes rolled by the current player in this turn. */
  readonly sixStreak: number;
  /** Seats in finishing order. Forfeited seats are appended at the end when the game is over. */
  readonly ranking: readonly Seat[];
  /** Seats that left, earliest first. Present only once somebody has forfeited; decides the bottom of the ranking. */
  readonly forfeitOrder?: readonly Seat[];
  /** Increments whenever the turn passes to another player. */
  readonly turnNumber: number;
  /** Total rolls so far == index of the next die in the dice stream. */
  readonly rollCount: number;
  /** Total accepted actions so far. */
  readonly actionCount: number;
}

export type GameAction =
  | { type: 'ROLL'; seat: Seat; value: DieValue }
  | { type: 'MOVE'; seat: Seat; token: TokenId }
  /** Player leaves for good. Legal at any time before the game is over, for any playing seat. */
  | { type: 'FORFEIT'; seat: Seat };

export type ExtraTurnReason = 'six' | 'capture' | 'home';
export type TurnPassReason = 'moved' | 'no-moves' | 'three-sixes' | 'finished' | 'forfeit';

/** Ordered facts about what an action caused. The UI animates these; the server logs them. */
export type GameEvent =
  | { type: 'DICE_ROLLED'; seat: Seat; value: DieValue; movable: TokenId[] }
  | { type: 'TOKEN_RELEASED'; seat: Seat; token: TokenId }
  /** `path` lists every step value visited after `from`, ending at `to`. */
  | { type: 'TOKEN_MOVED'; seat: Seat; token: TokenId; from: Steps; to: Steps; path: Steps[] }
  | { type: 'TOKEN_CAPTURED'; seat: Seat; token: TokenId; victimSeat: Seat; victimToken: TokenId; victimFrom: Steps }
  | { type: 'TOKEN_HOME'; seat: Seat; token: TokenId; tokensHome: number }
  | { type: 'THREE_SIXES'; seat: Seat }
  | { type: 'EXTRA_TURN'; seat: Seat; reasons: ExtraTurnReason[] }
  | { type: 'PLAYER_FINISHED'; seat: Seat; rank: number }
  | { type: 'PLAYER_FORFEITED'; seat: Seat }
  | { type: 'TURN_PASSED'; from: Seat; to: Seat; reason: TurnPassReason }
  | { type: 'GAME_OVER'; ranking: Seat[] };

export type IllegalReason =
  | 'game-over'
  | 'not-your-turn'
  | 'wrong-phase'
  | 'token-not-movable'
  | 'unknown-seat'
  | 'seat-not-playing'
  | 'malformed-action';

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  /** Illegal actions never throw and never change state. */
  | { ok: false; reason: IllegalReason; state: GameState };

export interface GameConfig {
  seats: Seat[];
  rules?: Partial<RuleSet> | RulePresetId;
  /** Who starts. Defaults to the first seat. */
  firstTurn?: Seat;
}

/** What moving a token would do. Used by the AI and by move previews in the UI. */
export interface MovePreview {
  token: TokenId;
  from: Steps;
  to: Steps;
  path: Steps[];
  releases: boolean;
  captures: { seat: Seat; token: TokenId }[];
  reachesHome: boolean;
  entersHomeLane: boolean;
  landsOnSafe: boolean;
  grantsExtraTurn: boolean;
}
