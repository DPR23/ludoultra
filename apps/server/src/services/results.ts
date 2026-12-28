import type { Difficulty, HistoryEntry, MatchOutcome, Profile, RewardBreakdown } from '@ludo/shared';
import { applyMatch } from '@ludo/shared';
import type { GameAction, GameState, RulePresetId, Seat } from '@ludo/engine';
import { json } from '../db/database';
import type { Database, Queryable } from '../db/database';
import { packActions } from './actionLog';
import { lockProfile, saveProfile, weekOf } from './players';

export interface FinishedSeat { seat: Seat; playerId: string | null; name: string; avatar: MatchOutcome['opponents'][number]['avatar']; difficulty: Difficulty | null }

export interface FinishedMatch {
  matchId: string;
  mode: 'solo' | 'room' | 'quick';
  rules: RulePresetId;
  seed: string;
  firstTurn: Seat;
  startedAt: number;
  finishedAt: number;
  state: GameState;
  actions: readonly GameAction[];
  seats: readonly FinishedSeat[];
}

export interface Payout { profile: Profile; rewards: RewardBreakdown }

const STRENGTH: Readonly<Record<Difficulty, number>> = { easy: 1, medium: 2, hard: 3 };

/** The match from one player's point of view, ready for the shared economy. */
export function outcomeFor(match: FinishedMatch, seat: Seat): MatchOutcome {
  const { state, seats } = match;
  const player = state.players.find((p) => p.seat === seat)!;
  const rankOf = (s: Seat) => state.ranking.indexOf(s) + 1;
  const bots = seats.flatMap((s) => (s.playerId === null && s.difficulty ? [s.difficulty] : []));
  const people = seats.filter((s) => s.playerId !== null).length;
  return {
    matchId: match.matchId,
    // One person against computers is a computer match, wherever it was started: no online bonus for beating bots.
    mode: people < 2 ? 'solo' : match.mode,
    rules: match.rules,
    playerCount: seats.length as 2 | 3 | 4,
    rank: rankOf(seat),
    forfeited: player.status === 'forfeited',
    seat,
    stats: player.stats,
    botDifficulty: bots.sort((a, b) => STRENGTH[b] - STRENGTH[a])[0] ?? null,
    opponents: seats.filter((s) => s.seat !== seat)
      .map((s) => ({ name: s.name, avatar: s.avatar, rank: rankOf(s.seat), bot: s.playerId === null }))
      .sort((a, b) => a.rank - b.rank),
    finishedAt: match.finishedAt,
    durationMs: match.finishedAt - match.startedAt,
  };
}

/**
 * Stores a finished match and pays everybody, all inside the caller's transaction. Idempotent: the match row is the
 * claim ticket, so a second call pays nothing and returns the rewards recorded the first time.
 */
export async function settleMatch(tx: Queryable, match: FinishedMatch): Promise<Map<string, Payout>> {
  const people = match.seats.filter((s) => s.playerId !== null).sort((a, b) => (a.playerId! < b.playerId! ? -1 : 1));
  const payouts = new Map<string, Payout>();
  // Rows are always locked in id order, so two matches ending at once cannot deadlock.
  const profiles = new Map<string, Profile>();
  for (const s of people) {
    const p = await lockProfile(tx, s.playerId!);
    if (p) profiles.set(p.id, p);
  }
  const claimed = await tx.query(
    `INSERT INTO matches (id, mode, rules, player_count, seed, first_turn, actions, started_at, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING RETURNING id`,
    [match.matchId, match.mode, match.rules, match.seats.length, match.seed, match.firstTurn, packActions(match.actions), match.startedAt, match.finishedAt],
  );
  if (claimed.length === 0) {
    const rows = await tx.query<{ player_id: string; rewards: RewardBreakdown }>(
      'SELECT player_id, rewards FROM match_players WHERE match_id = $1 AND player_id IS NOT NULL', [match.matchId]);
    for (const r of rows) {
      const profile = profiles.get(r.player_id);
      if (profile) payouts.set(r.player_id, { profile, rewards: r.rewards });
    }
    return payouts;
  }
  const week = weekOf(match.finishedAt);
  for (const s of match.seats) {
    const outcome = outcomeFor(match, s.seat);
    const before = s.playerId === null ? undefined : profiles.get(s.playerId);
    let entry: HistoryEntry | null = null;
    let rewards: RewardBreakdown | null = null;
    if (before) {
      const paid = applyMatch(before, outcome);
      rewards = paid.rewards;
      entry = { ...outcome, coins: rewards.coins, xp: rewards.xp };
      await saveProfile(tx, paid.profile, match.finishedAt);
      await tx.query(
        `INSERT INTO weekly_scores (week, player_id, xp, wins, matches) VALUES ($1, $2, $3, $4, 1)
         ON CONFLICT (week, player_id) DO UPDATE SET xp = weekly_scores.xp + excluded.xp, wins = weekly_scores.wins + excluded.wins, matches = weekly_scores.matches + 1`,
        [week, before.id, rewards.xp, outcome.rank === 1 && !outcome.forfeited ? 1 : 0],
      );
      payouts.set(before.id, { profile: paid.profile, rewards });
    }
    await tx.query(
      `INSERT INTO match_players (match_id, seat, player_id, rank, forfeited, finished_at, entry, rewards) VALUES ($1, $2, $3, $4, $5, $6, $7::text::jsonb, $8::text::jsonb)`,
      [match.matchId, s.seat, before?.id ?? null, outcome.rank, outcome.forfeited, match.finishedAt, entry && json(entry), rewards && json(rewards)],
    );
  }
  return payouts;
}

/** Settles an online match and removes its crash-recovery snapshot in the same transaction. */
export function settleOnlineMatch(db: Database, match: FinishedMatch): Promise<Map<string, Payout>> {
  return db.transaction(async (tx) => {
    const payouts = await settleMatch(tx, match);
    await tx.query('DELETE FROM active_matches WHERE match_id = $1', [match.matchId]);
    return payouts;
  });
}
