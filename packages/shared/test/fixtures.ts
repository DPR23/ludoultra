import type { PlayerStats } from '@ludo/engine';
import { createProfile } from '../src';
import type { LifetimeStats, MatchOutcome, Profile } from '../src';

export const NOW = Date.UTC(2026, 0, 15, 12);
export const DAY = 86_400_000;

export const noPlay: PlayerStats = { rolls: 0, sixes: 0, captures: 0, timesCaptured: 0, stepsMoved: 0, tokensHome: 0 };

/** Every achievement already recorded, so rewards contain nothing but the match itself. */
export function veteran(stats: Partial<LifetimeStats> = {}): Profile {
  const base = createProfile('p1', 'Asha', NOW);
  const ids = ['first-win', 'first-capture', 'hunter', 'homebody', 'lucky-six', 'untouchable', 'bot-slayer', 'social', 'regular', 'veteran', 'streak-3', 'champion'] as const;
  return { ...base, stats: { ...base.stats, ...stats }, achievements: Object.fromEntries(ids.map((id) => [id, { unlockedAt: 1 }])) };
}

export function outcome(patch: Partial<Omit<MatchOutcome, 'stats'>> & { stats?: Partial<PlayerStats> } = {}): MatchOutcome {
  return {
    matchId: 'm1', mode: 'solo', rules: 'classic', playerCount: 4, rank: 1, forfeited: false, seat: 0, botDifficulty: 'hard',
    opponents: [], finishedAt: NOW, durationMs: 60_000, ...patch, stats: { ...noPlay, timesCaptured: 1, ...patch.stats },
  };
}
