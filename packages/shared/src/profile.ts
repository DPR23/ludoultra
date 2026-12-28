import type { Difficulty } from '@ludo/ai';
import type { PlayerStats, RulePresetId, Seat } from '@ludo/engine';
import type { AchievementId, AvatarId, BoardThemeId, DiceSkinId, ItemKind, TokenSkinId } from './catalog';

/** solo = vs computer, local = pass-and-play, room = private room, quick = matchmaking. */
export type MatchMode = 'solo' | 'local' | 'room' | 'quick';

export interface LifetimeStats {
  matches: number; wins: number; losses: number;
  onlineMatches: number; onlineWins: number; hardBotWins: number; untouchedWins: number;
  winStreak: number; bestWinStreak: number;
  captures: number; timesCaptured: number; sixes: number; rolls: number; tokensHome: number; stepsMoved: number;
  dailyClaims: number;
}

export interface Loadout { dice: DiceSkinId; token: TokenSkinId; board: BoardThemeId; avatar: AvatarId }

export interface Profile {
  id: string;
  name: string;
  createdAt: number;
  /** Lifetime XP. Level is always derived with levelFor(xp). */
  xp: number;
  coins: number;
  loadout: Loadout;
  /** "kind:id" keys for purchased items. Free, level and achievement items are derived, never stored. */
  owned: string[];
  stats: LifetimeStats;
  achievements: Partial<Record<AchievementId, { unlockedAt: number }>>;
  daily: { /** UTC day number of the last claim, or null. */ lastDay: number | null; /** 0-based position in the 7-day cycle of the NEXT reward. */ streak: number };
}

/** One finished match from one player's point of view. */
export interface MatchOutcome {
  matchId: string;
  mode: MatchMode;
  rules: RulePresetId;
  playerCount: 2 | 3 | 4;
  /** 1-based finishing position. */
  rank: number;
  forfeited: boolean;
  seat: Seat;
  stats: PlayerStats;
  /** Strongest bot faced, null when no bots played. */
  botDifficulty: Difficulty | null;
  opponents: { name: string; avatar: AvatarId; rank: number; bot: boolean }[];
  finishedAt: number;
  durationMs: number;
}

export interface RewardBreakdown {
  coins: number;
  xp: number;
  /** Human-readable lines that sum to coins/xp, e.g. { label: '1st place', coins: 200, xp: 100 }. */
  lines: { label: string; coins: number; xp: number }[];
  levelBefore: number;
  levelAfter: number;
  unlocked: AchievementId[];
}

export interface HistoryEntry extends MatchOutcome { coins: number; xp: number }

export interface DailyReward { day: number; coins: number; xp: number }

export type EconomyError = 'not-found' | 'already-owned' | 'not-enough-coins' | 'locked' | 'not-owned' | 'already-claimed' | 'invalid-name';
export type EconomyResult<T = object> = ({ ok: true; profile: Profile } & T) | { ok: false; error: EconomyError; profile: Profile };

export interface LeaderboardEntry {
  rank: number; playerId: string; name: string; avatar: AvatarId; level: number; wins: number; matches: number; xp: number; isMe: boolean;
}
export type LeaderboardPeriod = 'all' | 'week';
export type EquipKind = ItemKind;
