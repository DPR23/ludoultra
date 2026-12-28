import type { Database } from '../db/database';
import { json } from '../db/database';
import type { Logger } from '../logger';
import type { MatchSnapshotData } from './match';
import type { RoomData } from './room';

export interface ActiveMatch { match: MatchSnapshotData; room: RoomData }

/** Saves running matches so a restart can resume them. One write per match at a time; bursts collapse into the latest. */
export class SnapshotWriter {
  private readonly pending = new Map<string, () => ActiveMatch>();
  private readonly running = new Map<string, Promise<void>>();
  private readonly closed = new Set<string>();

  constructor(private readonly db: Database, private readonly log: Logger) {}

  /** `capture` runs when the write starts, so it always stores the newest state. */
  save(matchId: string, capture: () => ActiveMatch): void {
    if (this.closed.has(matchId)) return;
    this.pending.set(matchId, capture);
    if (!this.running.has(matchId)) this.running.set(matchId, this.drain(matchId));
  }

  private async drain(matchId: string): Promise<void> {
    for (let capture = this.pending.get(matchId); capture; capture = this.pending.get(matchId)) {
      this.pending.delete(matchId);
      try {
        await this.db.query(
          `INSERT INTO active_matches (match_id, snapshot, updated_at) VALUES ($1, $2::text::jsonb, $3)
           ON CONFLICT (match_id) DO UPDATE SET snapshot = excluded.snapshot, updated_at = excluded.updated_at`,
          [matchId, json(capture()), Date.now()]);
      } catch (err) {
        this.log.error({ err, matchId }, 'could not save a running match');
      }
    }
    this.running.delete(matchId);
  }

  /** No further writes for this match; resolves when the last one is done, so its row can be deleted for good. */
  async close(matchId: string): Promise<void> {
    this.closed.add(matchId);
    this.pending.delete(matchId);
    await this.running.get(matchId);
    this.closed.delete(matchId);
  }

  async flush(): Promise<void> {
    await Promise.all(this.running.values());
  }

  async load(): Promise<ActiveMatch[]> {
    const rows = await this.db.query<{ snapshot: ActiveMatch }>('SELECT snapshot FROM active_matches ORDER BY updated_at');
    return rows.map((r) => r.snapshot);
  }

  async discard(matchId: string): Promise<void> {
    await this.db.query('DELETE FROM active_matches WHERE match_id = $1', [matchId]);
  }
}
