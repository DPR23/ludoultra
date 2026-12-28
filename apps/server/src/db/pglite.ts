import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PGlite, types } from '@electric-sql/pglite';
import type { Database, Queryable } from './database';

/** Embedded PostgreSQL (WebAssembly). One connection: transactions run strictly one after another. */
export async function openPGlite(dir: string): Promise<Database> {
  const memory = dir.startsWith('memory:');
  if (!memory) mkdirSync(dirname(dir), { recursive: true });
  const db = await PGlite.create({ ...(memory ? {} : { dataDir: dir }), parsers: { [types.INT8]: Number } });

  const wrap = (runner: Pick<PGlite, 'query'>): Queryable => ({
    query: async <Row extends object>(sql: string, params: unknown[] = []) => (await runner.query<Row>(sql, params)).rows,
  });

  return {
    kind: 'pglite',
    ...wrap(db),
    transaction: (work) => db.transaction((tx) => work(wrap(tx as unknown as PGlite))) as ReturnType<typeof work>,
    close: () => db.close(),
  };
}
