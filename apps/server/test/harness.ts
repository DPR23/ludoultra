import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { ClientToServer, ErrorCode, MatchUpdate, MatchView, Profile, Rest, RoomSettings, RoomState, ServerToClient } from '@ludo/shared';
import { afterAll } from 'vitest';
import { configFromEnv } from '../src/config';
import type { Config, SoloLimits, Timers } from '../src/config';
import type { Database } from '../src/db/database';
import { createServer } from '../src/server';
import type { LudoServer } from '../src/server';

/** Same rules, no waiting. Single tests override what they are about. */
export const FAST: Timers = {
  matchmakingFillMs: 150, reconnectGraceMs: 60_000, hostMigrateMs: 60_000, emptyRoomMs: 60_000, idleRoomMs: 600_000,
  turnScale: 1, animationScale: 0, botDelayMs: 0, autopilotDelayMs: 0,
};

export function testConfig(o: { timers?: Partial<Timers>; solo?: Partial<SoloLimits>; config?: Partial<Config> } = {}): Config {
  const base = configFromEnv({ NODE_ENV: 'test', PORT: '0', HOST: '127.0.0.1', LOG_LEVEL: process.env.TEST_LOG ?? 'silent', PGLITE_DIR: 'memory://' });
  return { ...base, webDir: null, rateLimitScale: 1000, timers: { ...FAST, ...o.timers }, solo: { ...base.solo, minMsPerAction: 0, ...o.solo }, ...o.config };
}

/** With TEST_DATABASE_URL every server gets a database of its own on that PostgreSQL; otherwise null = PGlite in memory. */
export async function freshDatabaseUrl(): Promise<string | null> {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) return null;
  const name = `ludo_test_${randomBytes(6).toString('hex')}`;
  await administer(base, `CREATE DATABASE ${name}`);
  created.push(name);
  return Object.assign(new URL(base), { pathname: `/${name}` }).toString();
}
const created: string[] = [];
async function administer(url: string, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try { await client.query(sql); } finally { await client.end(); }
}
afterAll(async () => { for (const name of created.splice(0)) await administer(process.env.TEST_DATABASE_URL!, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); });

export const startServer = async (o: Parameters<typeof testConfig>[0] & { db?: Database } = {}): Promise<LudoServer> =>
  (o.db ? createServer(testConfig(o), { db: o.db }) : createServer({ ...testConfig(o), databaseUrl: await freshDatabaseUrl() }));

/* ---------- REST ---------- */

export interface Answer<T = Record<string, unknown>> { status: number; body: T & { error?: string; message?: string }; headers: Headers }

export async function rest<R extends keyof Rest>(server: Pick<LudoServer, 'port'>, route: R, o: { token?: string; body?: unknown; query?: string; raw?: string; headers?: Record<string, string> } = {}): Promise<Answer<Rest[R]['res']>> {
  const [method, path] = route.split(' ') as [string, string];
  const res = await fetch(`http://127.0.0.1:${server.port}${path}${o.query ?? ''}`, {
    method,
    headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...o.headers },
    ...(method === 'GET' ? {} : { body: o.raw ?? JSON.stringify(o.body ?? {}) }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {}, headers: res.headers };
}

export async function guest(server: Pick<LudoServer, 'port'>, name?: string): Promise<{ token: string; profile: Profile }> {
  const res = await rest(server, 'POST /api/auth/guest', { body: name ? { name } : {} });
  if (res.status !== 201) throw new Error(`guest failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

/* ---------- Sockets ---------- */

export const until = async (what: string, check: () => unknown, ms = 10_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 4));
  }
};
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Sent<E extends keyof ClientToServer> = Parameters<ClientToServer[E]>[0];
type Answered<E extends keyof ClientToServer> = Extract<Parameters<Parameters<ClientToServer[E]>[1]>[0], { ok: true }>;
export type Outcome<E extends keyof ClientToServer> = Answered<E> | { ok: false; error: ErrorCode; message: string };

/** A player with a real socket who remembers everything the server said. */
export class TestPlayer {
  readonly socket: Socket<ServerToClient, ClientToServer>;
  profile: Profile;
  room: RoomState | null = null;
  match: MatchView | null = null;
  updates: MatchUpdate[] = [];
  sessions: Parameters<ServerToClient['session']>[0][] = [];
  log: { event: string; payload: unknown }[] = [];
  /** Plays random legal moves as soon as it is this player's turn. */
  autoplay = false;
  gaps = 0;

  constructor(private readonly port: number, readonly token: string, profile: Profile) {
    this.profile = profile;
    this.socket = io(`http://127.0.0.1:${port}`, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
    this.socket.onAny((event: string, payload: unknown) => this.log.push({ event, payload }));
    this.socket.on('session', (s) => { this.sessions.push(s); this.profile = s.profile; this.room = s.room; this.setMatch(s.match); });
    this.socket.on('profile', (p) => { this.profile = p; });
    this.socket.on('room:state', (r) => { this.room = r; });
    this.socket.on('room:closed', () => { this.room = null; });
    this.socket.on('match:start', (m) => { this.updates = []; this.setMatch(m); });
    this.socket.on('match:seats', (s) => { if (this.match) this.match = { ...this.match, seats: s.seats, spectators: s.spectators }; });
    this.socket.on('match:over', ({ result }) => { if (this.match) this.match = { ...this.match, result }; });
    this.socket.on('match:update', (u) => {
      if (!this.match || u.matchId !== this.match.matchId) return;
      if (u.seq !== this.match.seq + 1) this.gaps++;
      this.updates.push(u);
      this.setMatch({ ...this.match, state: u.state, seq: u.seq, deadline: u.deadline });
    });
  }

  get id(): string { return this.profile.id; }
  get myTurn(): boolean { return !!this.match && this.match.mySeat !== null && this.match.state.turn === this.match.mySeat && this.match.state.phase !== 'over'; }

  private setMatch(m: MatchView | null): void {
    this.match = m;
    if (this.autoplay) this.playTurn();
  }

  startAutoplay(): this { this.autoplay = true; this.playTurn(); return this; }

  playTurn(): void {
    const { match } = this;
    if (!match || !this.myTurn) return;
    const { state, matchId, seq } = match;
    if (state.phase === 'roll') void this.send('match:roll', { matchId, seq });
    else void this.send('match:move', { matchId, seq, token: state.movable[Math.floor(Math.random() * state.movable.length)]! });
  }

  send<E extends keyof ClientToServer>(event: E, payload: Sent<E>): Promise<Outcome<E>> { return this.sendRaw(event, payload) as Promise<Outcome<E>>; }

  sendRaw(event: string, payload: unknown): Promise<{ ok: boolean; error?: string; message?: string }> {
    return new Promise((resolve, reject) => {
      const done = (r: { ok: boolean; error?: string }) => { clearTimeout(timer); this.socket.off('disconnect', gone); resolve(r); };
      const gone = () => done({ ok: false, error: 'closed by the test' });
      const timer = setTimeout(() => reject(new Error(`no answer to ${event}`)), 5_000);
      if (!this.socket.connected) return gone();
      this.socket.once('disconnect', gone);
      (this.socket as unknown as { emit(e: string, p: unknown, ack: typeof done): void }).emit(event, payload, done);
    });
  }

  async ready(): Promise<this> { await until('session', () => this.sessions.length > 0); return this; }

  /** Another connection of the same player (second tab, or coming back). */
  again(): Promise<TestPlayer> { return new TestPlayer(this.port, this.token, this.profile).ready(); }

  close(): void { this.socket.disconnect(); }
}

export async function join(server: LudoServer, name?: string): Promise<TestPlayer> {
  const { token, profile } = await guest(server, name);
  return new TestPlayer(server.port, token, profile).ready();
}

export const SETTINGS: RoomSettings = { playerCount: 2, rules: 'blitz', turnSeconds: 15, allowSpectators: true };

/** Opens a room, seats everybody and starts. Returns once every client has the match. */
export async function startRoomMatch(server: LudoServer, people: number, settings: Partial<RoomSettings> = {}, bots = 0): Promise<TestPlayer[]> {
  const players = await Promise.all(Array.from({ length: people }, (_, i) => join(server, `Player ${i + 1}`)));
  const [host, ...others] = players as [TestPlayer, ...TestPlayer[]];
  const created = await host.send('room:create', { settings: { ...SETTINGS, ...settings } });
  if (!created.ok) throw new Error(created.message);
  for (const p of others) {
    const joined = await p.send('room:join', { code: created.room.code, as: 'player' });
    if (!joined.ok) throw new Error(joined.message);
    await p.send('room:ready', { ready: true });
  }
  for (let i = 0; i < bots; i++) await host.send('room:add-bot', { difficulty: 'easy' });
  const started = await host.send('room:start', {});
  if (!started.ok) throw new Error(started.message);
  await until('match start', () => players.every((p) => p.match));
  return players;
}
