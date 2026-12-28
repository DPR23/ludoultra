import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { io } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LudoServer } from '../src/server';
import { weekOf } from '../src/services/players';
import { guest, rest, startServer } from './harness';

let server: LudoServer;
beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());

const give = (playerId: string, coins: number, extra: object = {}) => server.db.query(
  `UPDATE profiles SET coins = $2, data = data || jsonb_build_object('coins', $2::int) || $3::text::jsonb WHERE player_id = $1`, [playerId, coins, JSON.stringify(extra)]);

describe('accounts', () => {
  it('creates guests and stores only a hash of the token', async () => {
    const a = await guest(server, '  Meera   K ');
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.profile).toMatchObject({ name: 'Meera K', coins: 500, xp: 0 });
    const [row] = await server.db.query<{ token_hash: string }>('SELECT token_hash FROM players WHERE id = $1', [a.profile.id]);
    expect(row!.token_hash).toBe(createHash('sha256').update(a.token).digest('hex'));
    const everything = JSON.stringify([await server.db.query('SELECT * FROM players'), await server.db.query('SELECT * FROM profiles')]);
    expect(everything).not.toContain(a.token);
    expect((await guest(server)).profile.name).toMatch(/^\w+ \w+$/);
    expect((await rest(server, 'GET /api/me', { token: a.token })).body.profile).toEqual(a.profile);
  });

  it('rejects missing, malformed and unknown tokens on every protected route', async () => {
    const routes = ['GET /api/me', 'PATCH /api/me', 'POST /api/me/equip', 'POST /api/me/daily', 'GET /api/me/matches', 'POST /api/shop/buy', 'GET /api/leaderboard', 'POST /api/solo/start', 'POST /api/solo/finish'] as const;
    for (const route of routes) {
      for (const token of [undefined, 'short', 'A'.repeat(43)]) {
        const r = await rest(server, route, token ? { token } : {});
        expect([route, token, r.status, r.body.error]).toEqual([route, token, 401, 'unauthorized']);
      }
    }
    const socket = io(server.url.replace('localhost', '127.0.0.1'), { auth: { token: 'A'.repeat(43) }, transports: ['websocket'], reconnection: false, forceNew: true });
    const err = await new Promise<Error & { data?: { code: string } }>((resolve) => socket.on('connect_error', resolve as never));
    expect(err.data?.code).toBe('unauthorized');
    socket.close();
  });

  it('validates names and unknown fields', async () => {
    const { token } = await guest(server);
    for (const name of ['', 'x', 'a'.repeat(17), '<script>', '!!!']) expect((await rest(server, 'PATCH /api/me', { token, body: { name } })).body.error).toBe('invalid-name');
    expect((await rest(server, 'PATCH /api/me', { token, body: { name: 'आशा' } })).body.profile.name).toBe('आशा');
    for (const body of [{}, { name: 5 }, { name: 'Good', coins: 1e6 }, [], null]) expect((await rest(server, 'PATCH /api/me', { token, body })).status).toBe(400);
    expect((await rest(server, 'POST /api/auth/guest', { body: { name: '<b>' } })).body.error).toBe('invalid-name');
  });
});

describe('shop and rewards', () => {
  it('sells, equips and refuses with the right reason', async () => {
    const { token, profile } = await guest(server);
    const item = (kind: 'dice' | 'avatar' | 'board', id: string) => ({ token, body: { kind, id } });
    expect((await rest(server, 'POST /api/me/equip', item('dice', 'ruby'))).body.error).toBe('not-owned');
    const bought = await rest(server, 'POST /api/shop/buy', item('dice', 'ruby'));
    expect(bought.body.profile).toMatchObject({ coins: 100, owned: ['dice:ruby'] });
    expect((await rest(server, 'POST /api/shop/buy', item('dice', 'ruby')))).toMatchObject({ status: 409, body: { error: 'already-owned' } });
    expect((await rest(server, 'POST /api/shop/buy', item('dice', 'marigold')))).toMatchObject({ status: 402, body: { error: 'not-enough-coins' } });
    expect((await rest(server, 'POST /api/shop/buy', item('dice', 'midnight')))).toMatchObject({ status: 403, body: { error: 'locked' } });
    expect((await rest(server, 'POST /api/shop/buy', item('dice', 'nope')))).toMatchObject({ status: 404, body: { error: 'not-found' } });
    expect((await rest(server, 'POST /api/shop/buy', { token, body: { kind: 'car', id: 'x' } as never })).status).toBe(400);
    expect((await rest(server, 'POST /api/me/equip', item('dice', 'ruby'))).body.profile.loadout.dice).toBe('ruby');
    expect((await rest(server, 'GET /api/me', { token })).body.profile).toMatchObject({ id: profile.id, coins: 100, loadout: { dice: 'ruby' } });
  });

  it('cannot double-spend: ten simultaneous purchases buy one item', async () => {
    const { token, profile } = await guest(server);
    await give(profile.id, 5000);
    const same = await Promise.all(Array.from({ length: 10 }, () => rest(server, 'POST /api/shop/buy', { token, body: { kind: 'token', id: 'robot' } })));
    expect(same.filter((r) => r.status === 200)).toHaveLength(1);
    expect(same.filter((r) => r.body.error === 'already-owned')).toHaveLength(9);
    // 3500 left: these cost 1400 + 1200 + 1000 + 900 = 4500, so not all of them can go through.
    const wish = [['dice', 'marble'], ['board', 'midnight'], ['token', 'lotus'], ['dice', 'glacier']] as const;
    const mixed = await Promise.all(wish.map(([kind, id]) => rest(server, 'POST /api/shop/buy', { token, body: { kind, id } })));
    expect(mixed.some((r) => r.body.error === 'not-enough-coins')).toBe(true);
    const { coins, owned } = (await rest(server, 'GET /api/me', { token })).body.profile;
    const spent = { 'token:robot': 1500, 'dice:marble': 1400, 'board:midnight': 1200, 'token:lotus': 1000, 'dice:glacier': 900 } as Record<string, number>;
    expect(coins).toBe(5000 - owned.reduce((sum, key) => sum + spent[key]!, 0));
    expect(coins).toBeGreaterThanOrEqual(0);
  });

  it('pays the daily reward once, however many requests arrive together', async () => {
    const { token } = await guest(server);
    const claims = await Promise.all(Array.from({ length: 12 }, () => rest(server, 'POST /api/me/daily', { token })));
    expect(claims.filter((r) => r.status === 200)).toHaveLength(1);
    expect(claims.filter((r) => r.status === 409 && r.body.error === 'already-claimed')).toHaveLength(11);
    expect(claims.find((r) => r.status === 200)!.body.reward).toEqual({ day: 1, coins: 50, xp: 10 });
    expect((await rest(server, 'GET /api/me', { token })).body.profile).toMatchObject({ coins: 550, xp: 10, stats: { dailyClaims: 1 } });
  });

  it('ranks all-time and weekly, with my own place even when I am not on the page', async () => {
    const people = await Promise.all(Array.from({ length: 4 }, (_, i) => guest(server, `Ranked ${i}`)));
    const week = weekOf(Date.now());
    for (const [i, p] of people.entries()) {
      await server.db.query('UPDATE profiles SET xp = $2, wins = $3, matches = 5 WHERE player_id = $1', [p.profile.id, 100_000 + i * 10, i]);
      if (i < 2) await server.db.query('INSERT INTO weekly_scores VALUES ($1, $2, $3, 1, 2)', [week, p.profile.id, 50_000 - i]);
    }
    await server.db.query('INSERT INTO weekly_scores VALUES ($1, $2, 999999, 9, 9)', [week - 1, people[3]!.profile.id]);
    const all = (await rest(server, 'GET /api/leaderboard', { token: people[0]!.token })).body;
    expect(all.entries.slice(0, 4).map((e) => e.name)).toEqual(['Ranked 3', 'Ranked 2', 'Ranked 1', 'Ranked 0']);
    expect(all.entries.map((e) => e.rank)).toEqual(all.entries.map((_, i) => i + 1));
    expect(all.me).toMatchObject({ rank: 4, isMe: true, matches: 5 });
    const weekly = (await rest(server, 'GET /api/leaderboard', { token: people[3]!.token, query: '?period=week' })).body;
    expect(weekly.entries.map((e) => e.name)).toEqual(['Ranked 0', 'Ranked 1']);
    expect(weekly.me).toBeNull();
    // Push 60 players in front: page of 50, my rank still right.
    for (let i = 0; i < 60; i++) {
      const { profile } = await guest(server);
      await server.db.query('UPDATE profiles SET xp = 900000, matches = 1 WHERE player_id = $1', [profile.id]);
    }
    const far = (await rest(server, 'GET /api/leaderboard', { token: people[0]!.token, query: '?period=all' })).body;
    expect(far.entries).toHaveLength(50);
    expect(far.me).toMatchObject({ rank: 64, name: 'Ranked 0' });
    expect((await rest(server, 'GET /api/leaderboard', { token: people[0]!.token, query: '?period=year' })).status).toBe(400);
    expect((await rest(server, 'GET /api/leaderboard', { token: people[0]!.token, query: '?period=all&x=1' })).status).toBe(400);
  });
});

describe('protection', () => {
  it('answers bad requests without leaking anything', async () => {
    const { token } = await guest(server);
    const broken = await rest(server, 'POST /api/shop/buy', { token, raw: '{"kind": "di' });
    expect(broken).toMatchObject({ status: 400, body: { error: 'bad-request', message: 'Bad Request.' } });
    const huge = await rest(server, 'PATCH /api/me', { token, body: { name: 'x'.repeat(5_000) } });
    expect(huge.status).toBe(413);
    expect(await rest(server, 'GET /api/nope' as never, { token })).toMatchObject({ status: 404, body: { error: 'not-found' } });
    expect((await rest(server, 'GET /api/me', { token })).headers.get('x-powered-by')).toBeNull();
    for (const r of [broken, huge]) expect(JSON.stringify(r.body)).not.toMatch(/node_modules|at \w+ \(|SyntaxError/);
  });

  it('reports internal failures as a plain 500', async () => {
    const db = { kind: 'pglite' as const, query: async () => [], transaction: async () => { throw new Error('secret detail'); }, close: async () => {} };
    const broken = await startServer({ db });
    const r = await rest(broken, 'POST /api/auth/guest', { body: {} });
    expect(r).toMatchObject({ status: 500, body: { error: 'server-error', message: 'Something went wrong. Please try again.' } });
    expect(JSON.stringify(r.body)).not.toContain('secret');
    await broken.close();
  });

  it('limits requests per address and says when to come back', async () => {
    const strict = await startServer({ db: server.db, config: { rateLimitScale: 0.1 } }); // 3 guests per 10 minutes
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await rest(strict, 'POST /api/auth/guest', { body: {} }));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 429, 429]);
    expect(Number(results[4]!.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await rest(strict, 'GET /api/health')).status).toBe(200); // health checks are never limited
    await strict.close();
  });

  it('allows cross-origin pages only when configured', async () => {
    const own = await rest(server, 'GET /api/health', { headers: { Origin: 'https://evil.example' } });
    expect(own.headers.get('access-control-allow-origin')).toBeNull();
    const socket = await fetch(`http://127.0.0.1:${server.port}/socket.io/?EIO=4&transport=polling`, { headers: { Origin: 'https://evil.example' } });
    expect(socket.status).toBe(403);
    const open = await startServer({ db: server.db, config: { corsOrigins: ['https://play.example'] } });
    const ok = await rest(open, 'GET /api/health', { headers: { Origin: 'https://play.example' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://play.example');
    expect((await rest(open, 'GET /api/health', { headers: { Origin: 'https://evil.example' } })).headers.get('access-control-allow-origin')).toBeNull();
    await open.close();
  });
});

describe('web app hosting', () => {
  it('serves the build with cache headers, a CSP and an app-shell fallback', async () => {
    const dir = mkdtempSync(path(tmpdir(), 'ludo-web-'));
    mkdirSync(path(dir, 'assets'));
    writeFileSync(path(dir, 'index.html'), '<!doctype html><title>Ludo</title>');
    writeFileSync(path(dir, 'assets/app-abc123.js'), 'console.log(1)');
    writeFileSync(path(dir, 'icon.svg'), '<svg/>');
    const web = await startServer({ db: server.db, config: { webDir: dir } });
    const get = (p: string, accept = 'text/html') => fetch(`http://127.0.0.1:${web.port}${p}`, { headers: { Accept: accept } });
    for (const p of ['/', '/room/ABC234', '/match']) {
      const r = await get(p);
      expect([p, r.status, r.headers.get('cache-control')]).toEqual([p, 200, 'no-cache']);
      expect(await r.text()).toContain('Ludo');
      const csp = r.headers.get('content-security-policy')!;
      expect(csp).toContain("script-src 'self';");
      expect(csp).toContain(`ws://127.0.0.1:${web.port}`);
      expect(csp).not.toContain('upgrade-insecure-requests'); // plain http on a LAN has to work
    }
    expect((await get('/assets/app-abc123.js')).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect((await get('/icon.svg')).headers.get('cache-control')).toBe('public, max-age=3600');
    expect((await get('/assets/old-hash.js')).status).toBe(404);
    expect((await get('/missing.png')).status).toBe(404);
    expect((await get('/%2e%2e/%2e%2e/etc/passwd')).status).not.toBe(500);
    expect((await get('/api/unknown')).status).toBe(401);
    await web.close();
  });
});
