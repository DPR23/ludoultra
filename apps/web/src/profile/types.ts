import type { GameAction } from '@ludo/engine';
import type {
  AchievementId, DailyReward, EconomyError, HistoryEntry, ItemKind, LeaderboardEntry, LeaderboardPeriod, MatchOutcome, Profile, RewardBreakdown,
} from '@ludo/shared';
import type { SoloConfig } from '../match/store';

export type ProfileError = EconomyError | 'offline' | 'server-error';
export type Result<T> = ({ ok: true } & T) | { ok: false; error: ProfileError };

/** Two implementations: device (Agent 1, localStorage + shared economy) and server (Agent 4, REST). */
export interface ProfileBackend {
  readonly source: 'device' | 'server';
  load(): Promise<Profile>;
  rename(name: string): Promise<Result<{ profile: Profile }>>;
  equip(kind: ItemKind, id: string): Promise<Result<{ profile: Profile }>>;
  buy(kind: ItemKind, id: string): Promise<Result<{ profile: Profile }>>;
  claimDaily(): Promise<Result<{ profile: Profile; reward: DailyReward; unlocked: AchievementId[] }>>;
  history(): Promise<HistoryEntry[]>;
  /** The device backend returns only the player themselves; the UI then explains that global ranks need the server. */
  leaderboard(period: LeaderboardPeriod): Promise<{ entries: LeaderboardEntry[]; me: LeaderboardEntry | null }>;
  beginSolo(config: SoloConfig): Promise<{ matchId: string; seed: string }>;
  finishSolo(matchId: string, actions: GameAction[], outcome: MatchOutcome): Promise<Result<{ profile: Profile; rewards: RewardBreakdown }>>;
}
