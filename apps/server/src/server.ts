import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Config } from './config';
import { openDatabase } from './db';
import type { Database } from './db/database';
import { createApp } from './http/app';
import { createLogger } from './logger';
import type { Logger } from './logger';
import { RateLimiter } from './rateLimit';
import { Presence, createSocketServer, outboxFor, startGateway } from './realtime/gateway';
import { Hub } from './realtime/hub';
import { Matchmaking } from './realtime/matchmaking';
import { PlayerService } from './services/players';
import { SoloService } from './services/solo';

export interface LudoServer {
  readonly port: number;
  readonly url: string;
  readonly db: Database;
  readonly hub: Hub;
  /** Stops accepting work, saves running matches and closes the database (unless it was passed in). */
  close(): Promise<void>;
}

const CLEAN_UP_MS = 6 * 3_600_000;

/** Builds and starts a complete server. Tests pass port 0 and their own database; main.ts passes the environment. */
export async function createServer(config: Config, given: { db?: Database; log?: Logger } = {}): Promise<LudoServer> {
  const log = given.log ?? createLogger(config.logLevel);
  const db = given.db ?? await openDatabase(config, log);

  const limiter = new RateLimiter(config.rateLimitScale);
  const players = new PlayerService(db);
  const solo = new SoloService(db, config.solo, log);
  // The app listens first: Socket.IO then takes over its own path and passes everything else on.
  const http = createHttpServer((req, res) => { app(req, res); });
  const io = createSocketServer(http, config);
  const presence = new Presence();
  const out = outboxFor(io);
  const hub = new Hub(db, players, out, (id) => presence.isOnline(id), config.timers, log);
  const matchmaking = new Matchmaking(out, config.timers.matchmakingFillMs, (ids, count, rules, announce) => hub.startQuick(ids, count, rules, announce), log);
  const app = createApp({
    config, log, players, solo, limiter,
    onProfile: (profile) => hub.profileChanged(profile),
    ready: async () => { await db.query('SELECT 1'); },
  });
  // Slow or stuck clients must not hold connections forever.
  http.requestTimeout = 30_000;
  http.headersTimeout = 15_000;

  startGateway(io, { config, log, players, hub, matchmaking, presence, limiter });
  const resumed = await hub.resume();
  if (resumed > 0) log.info({ matches: resumed }, 'running matches resumed');

  const cleaner = setInterval(() => { solo.cleanUp().catch((err: unknown) => log.warn({ err }, 'clean-up failed')); }, CLEAN_UP_MS);
  cleaner.unref();

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(config.port, config.host, () => { http.off('error', reject); resolve(); });
  });
  const { port } = http.address() as AddressInfo;

  let closing: Promise<void> | null = null;
  return {
    port, url: `http://localhost:${port}`, db, hub,
    close: () => closing ??= (async () => {
      clearInterval(cleaner);
      matchmaking.close();
      const saved = hub.close();
      await io.close(); // also closes the HTTP server; clients reconnect to the next instance by themselves
      http.closeAllConnections();
      await saved;
      limiter.close();
      if (!given.db) await db.close();
    })(),
  };
}
