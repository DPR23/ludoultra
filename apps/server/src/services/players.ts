import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { claimDaily, cleanName, createProfile, equip, levelFor, purchase, rename } from '@ludo/shared';
import type { AchievementId, DailyReward, EconomyError, EconomyResult, ItemKind, LeaderboardEntry, LeaderboardPeriod, Profile } from '@ludo/shared';
import type { HistoryEntry } from '@ludo/shared';
import { json } from '../db/database';
import type { Database, Queryable } from '../db/database';
import { HttpError } from '../errors';

const GUEST_ADJECTIVES = ['Lucky', 'Swift', 'Brave', 'Jolly', 'Clever', 'Sunny', 'Bold', 'Merry', 'Royal', 'Nimble'];
const GUEST_NOUNS = ['Tiger', 'Peacock', 'Mango', 'Lotus', 'Raja', 'Rani', 'Comet', 'Falcon', 'Drum', 'Kite'];

const ECONOMY_ERRORS: Readonly<Record<EconomyError, [status: number, message: string]>> = {
  'not-found': [404, 'That item does not exist.'],
  'already-owned': [409, 'You already own this.'],
  'not-enough-coins': [402, 'You do not have enough coins yet.'],
  locked: [403, 'You have not unlocked this yet.'],
  'not-owned': [403, 'You do not own this yet.'],
  'already-claimed': [409, 'You already collected today\'s reward.'],
  'invalid-name': [400, 'Names need 2 to 16 letters, digits or spaces.'],
};

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export const LEADERBOARD_SIZE = 50;
const HISTORY_SIZE = 50;
const WEEK_MS = 7 * 86_400_000;
/** Weeks start on Monday 00:00 UTC (1970-01-01 was a Thursday). */
export const weekOf = (now: number): number => Math.floor((now + 3 * 86_400_000) / WEEK_MS);

/** Writes the profile document and the ranked columns next to it. The caller holds the row lock. */
export async function saveProfile(tx: Queryable, p: Profile, now: number): Promise<void> {
  await tx.query(
    `UPDATE profiles SET name = $2, xp = $3, coins = $4, avatar = $5, wins = $6, matches = $7, data = $8::text::jsonb, updated_at = $9 WHERE player_id = $1`,
    [p.id, p.name, p.xp, p.coins, p.loadout.avatar, p.stats.wins, p.stats.matches, json(p), now],
  );
}

export async function lockProfile(tx: Queryable, playerId: string): Promise<Profile | null> {
  const [row] = await tx.query<{ data: Profile }>('SELECT data FROM profiles WHERE player_id = $1 FOR UPDATE', [playerId]);
  return row?.data ?? null;
}

export class PlayerService {
  constructor(private readonly db: Database, private readonly now: () => number = Date.now) {}

  /** Creates a guest. The token is returned once and only its SHA-256 is stored. */
  async createGuest(rawName?: string): Promise<{ token: string; profile: Profile }> {
    let name = `${GUEST_ADJECTIVES[randomInt(GUEST_ADJECTIVES.length)]} ${GUEST_NOUNS[randomInt(GUEST_NOUNS.length)]}`;
    if (rawName !== undefined && rawName.trim() !== '') {
      const clean = cleanName(rawName);
      if (clean === null) throw economyError('invalid-name');
      name = clean;
    }
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const profile = createProfile(randomUUID(), name, now);
    await this.db.transaction(async (tx) => {
      await tx.query('INSERT INTO players (id, token_hash, created_at, last_seen_at) VALUES ($1, $2, $3, $3)', [profile.id, hashToken(token), now]);
      await tx.query(
        `INSERT INTO profiles (player_id, name, xp, coins, avatar, wins, matches, data, updated_at) VALUES ($1, $2, $3, $4, $5, 0, 0, $6::text::jsonb, $7)`,
        [profile.id, profile.name, profile.xp, profile.coins, profile.loadout.avatar, json(profile), now],
      );
    });
    return { token, profile };
  }

  /** Player id for a bearer token, or null. */
  async authenticate(token: string): Promise<string | null> {
    const [row] = await this.db.query<{ id: string }>('UPDATE players SET last_seen_at = $2 WHERE token_hash = $1 RETURNING id', [hashToken(token), this.now()]);
    return row?.id ?? null;
  }

  async profile(playerId: string): Promise<Profile> {
    const [row] = await this.db.query<{ data: Profile }>('SELECT data FROM profiles WHERE player_id = $1', [playerId]);
    if (!row) throw new HttpError(404, 'not-found', 'This profile no longer exists.');
    return row.data;
  }

  rename(playerId: string, name: string): Promise<Profile> {
    return this.change(playerId, (p) => rename(p, name)).then((r) => r.profile);
  }

  equip(playerId: string, kind: ItemKind, id: string): Promise<Profile> {
    return this.change(playerId, (p) => equip(p, kind, id)).then((r) => r.profile);
  }

  buy(playerId: string, kind: ItemKind, id: string): Promise<Profile> {
    return this.change(playerId, (p) => purchase(p, kind, id)).then((r) => r.profile);
  }

  async claimDaily(playerId: string): Promise<{ profile: Profile; reward: DailyReward; unlocked: AchievementId[] }> {
    const { profile, reward, unlocked } = await this.change(playerId, (p) => claimDaily(p, this.now()));
    return { profile, reward, unlocked };
  }

  /** Every economy change goes through here: lock the row, apply the shared pure function, save, commit. */
  private change<T extends object>(playerId: string, apply: (p: Profile) => EconomyResult<T>): Promise<{ profile: Profile } & T> {
    return this.db.transaction(async (tx) => {
      const profile = await lockProfile(tx, playerId);
      if (!profile) throw new HttpError(404, 'not-found', 'This profile no longer exists.');
      const result = apply(profile);
      if (!result.ok) throw economyError(result.error);
      await saveProfile(tx, result.profile, this.now());
      return result;
    });
  }

  async history(playerId: string): Promise<HistoryEntry[]> {
    const rows = await this.db.query<{ entry: HistoryEntry }>(
      'SELECT entry FROM match_players WHERE player_id = $1 ORDER BY finished_at DESC, match_id LIMIT $2', [playerId, HISTORY_SIZE]);
    return rows.map((r) => r.entry);
  }

  async leaderboard(period: LeaderboardPeriod, me: string): Promise<{ entries: LeaderboardEntry[]; me: LeaderboardEntry | null }> {
    type Row = { player_id: string; name: string; avatar: LeaderboardEntry['avatar']; total_xp: number; xp: number; wins: number; matches: number };
    const week = weekOf(this.now());
    const toEntry = (r: Row, rank: number): LeaderboardEntry => ({
      rank, playerId: r.player_id, name: r.name, avatar: r.avatar, level: levelFor(r.total_xp).level, wins: r.wins, matches: r.matches, xp: r.xp, isMe: r.player_id === me,
    });
    // Same ordering for the page and for counting who is ahead of me: xp, then wins, then id.
    const source = period === 'all'
      ? `SELECT player_id, name, avatar, xp AS total_xp, xp, wins, matches FROM profiles WHERE matches > 0`
      : `SELECT w.player_id, p.name, p.avatar, p.xp AS total_xp, w.xp, w.wins, w.matches FROM weekly_scores w JOIN profiles p USING (player_id) WHERE w.week = ${week}`;
    const rows = await this.db.query<Row>(`SELECT * FROM (${source}) s ORDER BY xp DESC, wins DESC, player_id LIMIT $1`, [LEADERBOARD_SIZE]);
    const entries = rows.map((r, i) => toEntry(r, i + 1));
    const listed = entries.find((e) => e.isMe);
    if (listed) return { entries, me: listed };
    const [own] = await this.db.query<Row>(`SELECT * FROM (${source}) s WHERE player_id = $1`, [me]);
    if (!own) return { entries, me: null };
    const [ahead] = await this.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM (${source}) s WHERE xp > $1 OR (xp = $1 AND wins > $2) OR (xp = $1 AND wins = $2 AND player_id < $3)`, [own.xp, own.wins, me]);
    return { entries, me: toEntry(own, (ahead?.n ?? 0) + 1) };
  }
}

export function economyError(code: EconomyError): HttpError {
  const [status, message] = ECONOMY_ERRORS[code];
  return new HttpError(status, code, message);
}
