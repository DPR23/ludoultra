import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECONNECT_GRACE_MS } from '@ludo/shared';
import { z } from 'zod';

/** Every duration the realtime side uses, so tests can run a whole match in seconds. */
export interface Timers {
  /** Waiting player gets bots for the empty seats after this long. */
  matchmakingFillMs: number;
  /** Seat is held (on autopilot) this long after a disconnect, then forfeited. */
  reconnectGraceMs: number;
  /** A disconnected host keeps the room this long before the next player takes over. */
  hostMigrateMs: number;
  /** A room without anybody connected is removed after this long. */
  emptyRoomMs: number;
  /** A lobby in which nothing happens is closed after this long. */
  idleRoomMs: number;
  /** Multiplies `turnSeconds`; 1 in production. */
  turnScale: number;
  /** Multiplies the time clients need to animate an action (see realtime/pacing.ts); 1 in production. */
  animationScale: number;
  /** Bots act this long after the animation of the previous action ended. */
  botDelayMs: number;
  /** Same for a bot standing in for a person, so somebody who is only reloading can still act first. */
  autopilotDelayMs: number;
}

export interface SoloLimits {
  /** Rewarded solo matches per player and UTC day. */
  dailyCap: number;
  expiryMs: number;
  /** Fastest plausible pace. Low on purpose: quick but legal humans must never be rejected. */
  minMsPerAction: number;
}

export interface Config {
  version: string;
  production: boolean;
  host: string;
  port: number;
  logLevel: string;
  /** PostgreSQL connection string, or null for embedded PGlite. */
  databaseUrl: string | null;
  /** Directory for PGlite, or 'memory://'. */
  pgliteDir: string;
  /** Folder with the built web app, or null when there is none. */
  webDir: string | null;
  corsOrigins: string[];
  /** Express "trust proxy" value: number of reverse proxies in front of the server. */
  trustProxy: number;
  /** Multiplies every rate limit. */
  rateLimitScale: number;
  timers: Timers;
  solo: SoloLimits;
}

export const DEFAULT_TIMERS: Timers = {
  matchmakingFillMs: 12_000,
  reconnectGraceMs: RECONNECT_GRACE_MS,
  hostMigrateMs: 10_000,
  emptyRoomMs: 60_000,
  idleRoomMs: 30 * 60_000,
  turnScale: 1,
  animationScale: 1,
  botDelayMs: 350,
  autopilotDelayMs: 2_500,
};

export const DEFAULT_SOLO: SoloLimits = { dailyCap: 60, expiryMs: 48 * 3_600_000, minMsPerAction: 10 };

/** Works from src/ (tsx) as well as from the bundled dist/main.js: both are one level below apps/server. */
const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const emptyAsUnset = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const env = <T extends z.ZodType>(schema: T) => z.preprocess(emptyAsUnset, schema);

const envSchema = z.object({
  NODE_ENV: env(z.string().default('development')),
  HOST: env(z.string().default('0.0.0.0')),
  PORT: env(z.coerce.number().int().min(0).max(65_535).default(4000)),
  LOG_LEVEL: env(z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info')),
  DATABASE_URL: env(z.string().regex(/^postgres(ql)?:\/\//, 'must start with postgres:// or postgresql://').optional()),
  PGLITE_DIR: env(z.string().optional()),
  WEB_DIR: env(z.string().optional()),
  CORS_ORIGINS: env(z.string().default('')),
  TRUST_PROXY: env(z.coerce.number().int().min(0).max(10).default(0)),
  RATE_LIMIT_SCALE: env(z.coerce.number().positive().default(1)),
  MATCHMAKING_FILL_MS: env(z.coerce.number().int().min(0).max(300_000).default(DEFAULT_TIMERS.matchmakingFillMs)),
  RECONNECT_GRACE_MS: env(z.coerce.number().int().min(1_000).max(600_000).default(DEFAULT_TIMERS.reconnectGraceMs)),
  SOLO_DAILY_CAP: env(z.coerce.number().int().min(0).default(DEFAULT_SOLO.dailyCap)),
});

/** Reads and validates the environment. Throws one readable error that lists every bad variable. */
export function configFromEnv(source: NodeJS.ProcessEnv = process.env, version = '1.0.0'): Config {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  const e = parsed.data;
  const webDir = e.WEB_DIR ? resolve(e.WEB_DIR) : resolve(serverRoot, '../web/dist');
  const pglite = e.PGLITE_DIR ?? resolve(serverRoot, '../../.data/pglite');
  return {
    version,
    production: e.NODE_ENV === 'production',
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    databaseUrl: e.DATABASE_URL ?? null,
    pgliteDir: pglite.startsWith('memory:') ? 'memory://' : resolve(pglite),
    webDir: existsSync(resolve(webDir, 'index.html')) ? webDir : null,
    corsOrigins: e.CORS_ORIGINS.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
    trustProxy: e.TRUST_PROXY,
    rateLimitScale: e.RATE_LIMIT_SCALE,
    timers: { ...DEFAULT_TIMERS, matchmakingFillMs: e.MATCHMAKING_FILL_MS, reconnectGraceMs: e.RECONNECT_GRACE_MS },
    solo: { ...DEFAULT_SOLO, dailyCap: e.SOLO_DAILY_CAP },
  };
}
