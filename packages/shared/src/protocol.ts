import type { Difficulty } from '@ludo/ai';
import type { Color, GameAction, GameEvent, GameState, RulePresetId, Seat, TokenId } from '@ludo/engine';
import type { AchievementId, AvatarId, DiceSkinId, ItemKind, ReactionId, TokenSkinId } from './catalog';
import type { DailyReward, HistoryEntry, LeaderboardEntry, LeaderboardPeriod, MatchMode, Profile, RewardBreakdown } from './profile';

export const ROOM_CODE_LENGTH = 6;
/** No 0/O/1/I/L, so codes survive being read aloud. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TURN_SECONDS_OPTIONS = [15, 20, 30] as const;
export type TurnSeconds = (typeof TURN_SECONDS_OPTIONS)[number];
/** Seat is held this long after a disconnect; a bot plays the turns meanwhile. */
export const RECONNECT_GRACE_MS = 60_000;

/* ---------- Match (shared by local and online play) ---------- */

export interface SeatInfo {
  seat: Seat;
  color: Color;
  /** 'human' = a person (on any device), 'bot' = computer player. */
  kind: 'human' | 'bot';
  playerId: string | null;
  name: string;
  avatar: AvatarId;
  level: number;
  difficulty: Difficulty | null;
  tokenSkin: TokenSkinId;
  diceSkin: DiceSkinId;
  connected: boolean;
  /** A bot is temporarily playing for this disconnected or idle human. */
  autopilot: boolean;
}

export interface MatchResult {
  ranking: Seat[];
  durationMs: number;
  /** My reward, null for spectators and local pass-and-play. */
  rewards: RewardBreakdown | null;
  /** True when rewards were granted by the server; false = offline profile. */
  verified: boolean;
  /** Provably fair reveal. */
  fairness: { seed: string; commitment: string; rolls: number[] } | null;
}

/* ---------- Rooms ---------- */

export interface RoomSettings { playerCount: 2 | 3 | 4; rules: RulePresetId; turnSeconds: TurnSeconds; allowSpectators: boolean }

export interface RoomMember {
  playerId: string; name: string; avatar: AvatarId; level: number; seat: Seat | null; ready: boolean; connected: boolean; isHost: boolean;
}
export interface RoomBot { seat: Seat; name: string; avatar: AvatarId; difficulty: Difficulty }

export interface RoomState {
  code: string;
  hostId: string;
  settings: RoomSettings;
  /** Seats in play for the current playerCount. */
  seats: Seat[];
  members: RoomMember[];
  bots: RoomBot[];
  spectators: number;
  status: 'lobby' | 'playing' | 'finished';
  matchId: string | null;
  /** playerIds that asked for a rematch after the last match. */
  rematchVotes: string[];
}

export type MatchmakingState =
  | { status: 'idle' }
  | { status: 'searching'; since: number; playerCount: 2 | 4; found: number; /** when bots fill the empty seats */ fillsAt: number }
  | { status: 'found'; matchId: string };

/* ---------- Socket.IO ---------- */

export type ErrorCode =
  | 'unauthorized' | 'bad-request' | 'rate-limited' | 'room-not-found' | 'room-full' | 'room-in-progress' | 'not-host' | 'not-in-room'
  | 'not-ready' | 'match-not-found' | 'not-your-turn' | 'illegal-move' | 'stale' | 'already-in-match' | 'spectators-off' | 'server-error';
export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: ErrorCode; message: string }) => void;

export interface MatchView {
  matchId: string;
  mode: Extract<MatchMode, 'room' | 'quick'>;
  roomCode: string | null;
  rules: RulePresetId;
  seats: SeatInfo[];
  /** null = spectator */
  mySeat: Seat | null;
  state: GameState;
  /** Number of accepted actions == state.actionCount. Clients echo it with every intent. */
  seq: number;
  turnSeconds: number;
  /** Server epoch ms at which the current turn auto-plays. */
  deadline: number | null;
  serverNow: number;
  commitment: string;
  spectators: number;
  result: MatchResult | null;
}

export interface MatchUpdate { matchId: string; seq: number; action: GameAction; events: GameEvent[]; state: GameState; deadline: number | null; serverNow: number }

/** Clients send intents only: a roll request carries no die value, a move carries only the token id. */
export interface ClientToServer {
  'room:create': (p: { settings: RoomSettings }, ack: Ack<{ room: RoomState }>) => void;
  'room:join': (p: { code: string; as: 'player' | 'spectator' }, ack: Ack<{ room: RoomState; match: MatchView | null }>) => void;
  'room:leave': (p: object, ack: Ack) => void;
  'room:ready': (p: { ready: boolean }, ack: Ack) => void;
  'room:settings': (p: { settings: RoomSettings }, ack: Ack) => void;
  'room:add-bot': (p: { difficulty: Difficulty }, ack: Ack) => void;
  'room:remove-seat': (p: { seat: Seat }, ack: Ack) => void;
  'room:start': (p: object, ack: Ack) => void;
  'mm:join': (p: { playerCount: 2 | 4; rules: RulePresetId }, ack: Ack) => void;
  'mm:cancel': (p: object, ack: Ack) => void;
  'match:roll': (p: { matchId: string; seq: number }, ack: Ack) => void;
  'match:move': (p: { matchId: string; seq: number; token: TokenId }, ack: Ack) => void;
  'match:react': (p: { matchId: string; reaction: ReactionId }, ack: Ack) => void;
  'match:leave': (p: { matchId: string }, ack: Ack) => void;
  'match:sync': (p: { matchId: string }, ack: Ack<{ match: MatchView }>) => void;
  'match:rematch': (p: { matchId: string }, ack: Ack) => void;
}

export interface ServerToClient {
  /** Sent right after connecting; restores a room or match after a reload or dropped connection. */
  'session': (p: { profile: Profile; room: RoomState | null; match: MatchView | null }) => void;
  'profile': (p: Profile) => void;
  'room:state': (p: RoomState) => void;
  'room:closed': (p: { code: string; reason: 'empty' | 'kicked' | 'expired' }) => void;
  'mm:state': (p: MatchmakingState) => void;
  'match:start': (p: MatchView) => void;
  'match:update': (p: MatchUpdate) => void;
  'match:seats': (p: { matchId: string; seats: SeatInfo[]; spectators: number }) => void;
  'match:reaction': (p: { matchId: string; seat: Seat; reaction: ReactionId }) => void;
  'match:over': (p: { matchId: string; result: MatchResult }) => void;
}

/* ---------- REST (JSON, `Authorization: Bearer <token>` except health and guest) ---------- */

export interface Rest {
  'GET /api/health': { res: { ok: true; version: string } };
  'POST /api/auth/guest': { body: { name?: string }; res: { token: string; profile: Profile } };
  'GET /api/me': { res: { profile: Profile } };
  'PATCH /api/me': { body: { name: string }; res: { profile: Profile } };
  'POST /api/me/equip': { body: { kind: ItemKind; id: string }; res: { profile: Profile } };
  'POST /api/me/daily': { body: object; res: { profile: Profile; reward: DailyReward; unlocked: AchievementId[] } };
  'GET /api/me/matches': { res: { matches: HistoryEntry[] } };
  'POST /api/shop/buy': { body: { kind: ItemKind; id: string }; res: { profile: Profile } };
  /** ?period=all|week */
  'GET /api/leaderboard': { query: { period: LeaderboardPeriod }; res: { entries: LeaderboardEntry[]; me: LeaderboardEntry | null } };
  /** Server issues the seed; the finished log is replayed and every bot move re-derived before rewards are paid. */
  'POST /api/solo/start': { body: { playerCount: 2 | 3 | 4; rules: RulePresetId; difficulty: Difficulty }; res: { matchId: string; seed: string } };
  'POST /api/solo/finish': { body: { matchId: string; actions: GameAction[] }; res: { profile: Profile; rewards: RewardBreakdown } };
}
export interface RestError { error: string; message: string }
