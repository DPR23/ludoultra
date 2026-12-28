import { describe, expect, it } from 'vitest';
import { clientIp } from '../src/realtime/gateway';
import { configFromEnv } from '../src/config';
import { isAllowedOrigin } from '../src/http/origin';
import { RateLimiter } from '../src/rateLimit';

describe('configuration', () => {
  it('treats empty variables as unset and has working defaults', () => {
    const c = configFromEnv({ DATABASE_URL: '', PORT: '', PGLITE_DIR: '', LOG_LEVEL: '', RATE_LIMIT_SCALE: '', MATCHMAKING_FILL_MS: '' });
    expect(c).toMatchObject({ port: 4000, databaseUrl: null, logLevel: 'info', rateLimitScale: 1, production: false });
    expect(c.pgliteDir).toMatch(/\.data\/pglite$/);
    expect(c.timers).toMatchObject({ matchmakingFillMs: 12_000, reconnectGraceMs: 60_000, turnScale: 1, animationScale: 1 });
  });

  it('reads every documented variable', () => {
    const c = configFromEnv({
      PORT: '4300', DATABASE_URL: 'postgres://u:p@h/db', PGLITE_DIR: 'memory://', LOG_LEVEL: 'warn', MATCHMAKING_FILL_MS: '2500', RATE_LIMIT_SCALE: '50',
      RECONNECT_GRACE_MS: '30000', CORS_ORIGINS: 'https://a.example/, https://b.example', TRUST_PROXY: '1', NODE_ENV: 'production', SOLO_DAILY_CAP: '5',
    });
    expect(c).toMatchObject({
      port: 4300, databaseUrl: 'postgres://u:p@h/db', pgliteDir: 'memory://', logLevel: 'warn', rateLimitScale: 50, corsOrigins: ['https://a.example', 'https://b.example'],
      trustProxy: 1, production: true, timers: { matchmakingFillMs: 2500, reconnectGraceMs: 30_000 }, solo: { dailyCap: 5 },
    });
  });

  it('names every bad variable at once', () => {
    expect(() => configFromEnv({ PORT: 'abc', DATABASE_URL: 'mysql://x', LOG_LEVEL: 'loud' })).toThrow(/PORT[\s\S]*LOG_LEVEL[\s\S]*DATABASE_URL/);
  });
});

describe('addresses and origins', () => {
  it('believes X-Forwarded-For only as far as the configured proxies go', () => {
    const headers = { 'x-forwarded-for': '6.6.6.6, 1.2.3.4' };
    expect(clientIp(headers, '10.0.0.1', 0)).toBe('10.0.0.1');
    expect(clientIp(headers, '10.0.0.1', 1)).toBe('1.2.3.4'); // the first entry was sent by the client itself
  });

  it('accepts the own origin, listed origins and clients that are not web pages', () => {
    const config = { corsOrigins: ['https://play.example'], trustProxy: 0 };
    expect(isAllowedOrigin(undefined, { host: 'x' }, config)).toBe(true);
    expect(isAllowedOrigin('http://localhost:4000', { host: 'localhost:4000' }, config)).toBe(true);
    expect(isAllowedOrigin('https://play.example', { host: 'api.example' }, config)).toBe(true);
    expect(isAllowedOrigin('https://evil.example', { host: 'api.example', 'x-forwarded-host': 'evil.example' }, config)).toBe(false);
    expect(isAllowedOrigin('https://ludo.example', { host: 'internal', 'x-forwarded-host': 'ludo.example' }, { ...config, trustProxy: 1 })).toBe(true);
    expect(isAllowedOrigin('null', { host: 'x' }, config)).toBe(false);
  });
});

describe('rate limiter', () => {
  it('allows a burst, then refills steadily', () => {
    let now = 0;
    const limiter = new RateLimiter(1, () => now);
    const rule = { max: 3, perMs: 3000 };
    expect([1, 2, 3].map(() => limiter.take('x', 'a', rule))).toEqual([0, 0, 0]);
    expect(limiter.take('x', 'a', rule)).toBe(1000);
    expect(limiter.take('x', 'b', rule)).toBe(0);
    now = 1000;
    expect(limiter.peek('x', 'a', rule)).toBe(0);
    expect(limiter.take('x', 'a', rule)).toBe(0);
    expect(limiter.take('x', 'a', rule)).toBeGreaterThan(0);
    limiter.close();
  });
});
