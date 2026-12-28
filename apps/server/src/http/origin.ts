import type { IncomingHttpHeaders } from 'node:http';
import type { Config } from '../config';

/** Same origin always works; anything else has to be listed in CORS_ORIGINS. Requests without an Origin are not from a page. */
export function isAllowedOrigin(origin: string | undefined, headers: IncomingHttpHeaders, config: Pick<Config, 'corsOrigins' | 'trustProxy'>): boolean {
  if (origin === undefined) return true;
  if (config.corsOrigins.includes(origin)) return true;
  const forwarded = config.trustProxy > 0 ? String(headers['x-forwarded-host'] ?? '').split(',')[0]!.trim() : '';
  const host = forwarded || headers.host;
  try {
    return host !== undefined && new URL(origin).host === host;
  } catch {
    return false;
  }
}
