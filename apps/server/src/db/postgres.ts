import pg from 'pg';
import type { Logger } from '../logger';
import type { Database, Queryable } from './database';

/** bigint columns hold epoch milliseconds and counters, all far below 2^53. */
const types = new pg.TypeOverrides();
types.setTypeParser(pg.types.builtins.INT8, Number);

export async function openPostgres(connectionString: string, log: Logger): Promise<Database> {
  const pool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, types });
  pool.on('error', (err) => log.error({ err: err.message }, 'idle database connection failed'));
  await pool.query('SELECT 1');

  const wrap = (runner: Pick<pg.Pool, 'query'>): Queryable => ({
    query: async <Row extends object>(sql: string, params: unknown[] = []) => (await runner.query(sql, params)).rows as Row[],
  });

  return {
    kind: 'postgres',
    ...wrap(pool),
    async transaction(work) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('BEGIN');
        const result = await work(wrap(client as unknown as pg.Pool));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => { broken = true; });
        throw err;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}
