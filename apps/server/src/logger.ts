import { pino } from 'pino';
import type { Logger } from 'pino';

export type { Logger };

/** Structured JSON logs. Tokens never reach a log call; redaction is the second line of defence. */
export function createLogger(level: string): Logger {
  return pino({
    level,
    base: { app: 'ludo-ultra' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: ['token', '*.token', 'authorization', '*.authorization', 'headers', 'seed', '*.seed', 'databaseUrl'], censor: '[redacted]' },
  });
}
