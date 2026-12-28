import type { Logger } from '../logger';
import type { Database } from './database';

/** Append-only: never edit a migration that has shipped, add the next one instead. */
export const MIGRATIONS: readonly { id: number; name: string; sql: string[] }[] = [
  {
    id: 1,
    name: 'initial schema',
    sql: [
      `CREATE TABLE players (
        id           uuid PRIMARY KEY,
        token_hash   char(64) NOT NULL UNIQUE,
        created_at   bigint NOT NULL,
        last_seen_at bigint NOT NULL
      )`,
      `CREATE TABLE profiles (
        player_id    uuid PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32),
        xp           integer NOT NULL CHECK (xp >= 0),
        coins        integer NOT NULL CHECK (coins >= 0),
        avatar       text NOT NULL,
        wins         integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
        matches      integer NOT NULL DEFAULT 0 CHECK (matches >= 0),
        -- The full profile document; the columns above mirror the parts that are ranked, constrained or joined.
        data         jsonb NOT NULL,
        updated_at   bigint NOT NULL
      )`,
      `CREATE INDEX profiles_ranking ON profiles (xp DESC, wins DESC, player_id) WHERE matches > 0`,
      `CREATE TABLE matches (
        id           uuid PRIMARY KEY,
        mode         text NOT NULL CHECK (mode IN ('solo', 'room', 'quick')),
        rules        text NOT NULL,
        player_count smallint NOT NULL CHECK (player_count BETWEEN 2 AND 4),
        seed         char(64) NOT NULL,
        first_turn   smallint NOT NULL,
        actions      text NOT NULL,
        started_at   bigint NOT NULL,
        finished_at  bigint NOT NULL
      )`,
      `CREATE TABLE match_players (
        match_id     uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seat         smallint NOT NULL CHECK (seat BETWEEN 0 AND 3),
        player_id    uuid REFERENCES players(id) ON DELETE SET NULL,
        rank         smallint NOT NULL CHECK (rank BETWEEN 1 AND 4),
        forfeited    boolean NOT NULL,
        finished_at  bigint NOT NULL,
        -- History entry and reward breakdown exactly as shown to this player; null for bots.
        entry        jsonb,
        rewards      jsonb,
        PRIMARY KEY (match_id, seat)
      )`,
      `CREATE UNIQUE INDEX match_players_once ON match_players (match_id, player_id) WHERE player_id IS NOT NULL`,
      `CREATE INDEX match_players_history ON match_players (player_id, finished_at DESC) WHERE player_id IS NOT NULL`,
      `CREATE TABLE weekly_scores (
        week         integer NOT NULL,
        player_id    uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        xp           integer NOT NULL DEFAULT 0,
        wins         integer NOT NULL DEFAULT 0,
        matches      integer NOT NULL DEFAULT 0,
        PRIMARY KEY (week, player_id)
      )`,
      `CREATE INDEX weekly_ranking ON weekly_scores (week, xp DESC, wins DESC, player_id)`,
      `CREATE TABLE active_matches (
        match_id     uuid PRIMARY KEY,
        snapshot     jsonb NOT NULL,
        updated_at   bigint NOT NULL
      )`,
      `CREATE TABLE solo_matches (
        id           uuid PRIMARY KEY,
        player_id    uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        seed         char(64) NOT NULL,
        player_count smallint NOT NULL,
        rules        text NOT NULL,
        difficulty   text NOT NULL,
        created_at   bigint NOT NULL,
        expires_at   bigint NOT NULL,
        attempts     smallint NOT NULL DEFAULT 0,
        status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'rejected')),
        finished_at  bigint
      )`,
      `CREATE INDEX solo_matches_player ON solo_matches (player_id, status, finished_at)`,
      `CREATE INDEX solo_matches_expiry ON solo_matches (expires_at) WHERE status = 'open'`,
    ],
  },
];

/** Brings the schema up to date. Safe to run from several servers at once: an advisory lock serialises them. */
export async function migrate(db: Database, log: Logger): Promise<void> {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())')
    .catch((err: { code?: string }) => { if (err.code !== '23505') throw err; }); // two servers creating it at the same instant
  await db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(7302541)');
    const done = new Set((await tx.query<{ id: number }>('SELECT id FROM schema_migrations')).map((r) => r.id));
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      for (const sql of m.sql) await tx.query(sql);
      await tx.query('INSERT INTO schema_migrations (id, name) VALUES ($1, $2)', [m.id, m.name]);
      log.info({ migration: m.id, name: m.name }, 'database migrated');
    }
  });
}
