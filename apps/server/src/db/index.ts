import type { Config } from '../config';
import type { Logger } from '../logger';
import type { Database } from './database';
import { migrate } from './migrations';
import { openPGlite } from './pglite';
import { openPostgres } from './postgres';

export async function openDatabase(config: Pick<Config, 'databaseUrl' | 'pgliteDir'>, log: Logger): Promise<Database> {
  const db = config.databaseUrl ? await openPostgres(config.databaseUrl, log) : await openPGlite(config.pgliteDir);
  try {
    await migrate(db, log);
  } catch (err) {
    await db.close();
    throw err;
  }
  return db;
}
