import type { Server as HttpServer } from 'node:http';
import { bearerTokenSchema, socketSchemas } from '@ludo/shared/schemas';
import type { ClientToServer, ErrorCode, ServerToClient } from '@ludo/shared';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import type { Config } from '../config';
import { HttpError, IntentError } from '../errors';
import { isAllowedOrigin } from '../http/origin';
import type { Logger } from '../logger';
import { LIMITS } from '../rateLimit';
import type { RateLimiter } from '../rateLimit';
import type { PlayerService } from '../services/players';
import type { Hub } from './hub';
import type { Matchmaking } from './matchmaking';
import type { Outbox } from './outbox';

interface SocketData { playerId: string }
type IO = Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>;
type Client = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;
type EventName = keyof ClientToServer;
type Payload<E extends EventName> = Parameters<ClientToServer[E]>[0];
/** What a handler hands to the acknowledgement besides `ok: true`. */
type Reply = object | void;

const playerRoom = (id: string) => `p:${id}`;

/** Which tabs are open per player. The newest one is in control of the match; all of them see everything. */
export class Presence {
  private readonly tabs = new Map<string, string[]>();

  add(playerId: string, socketId: string): boolean {
    const list = this.tabs.get(playerId) ?? [];
    this.tabs.set(playerId, [...list, socketId]);
    return list.length === 0;
  }

  /** Returns true when that was the last open tab. */
  remove(playerId: string, socketId: string): boolean {
    const list = (this.tabs.get(playerId) ?? []).filter((s) => s !== socketId);
    if (list.length > 0) { this.tabs.set(playerId, list); return false; }
    return this.tabs.delete(playerId);
  }

  isOnline(playerId: string): boolean { return this.tabs.has(playerId); }
  controls(playerId: string, socketId: string): boolean { return this.tabs.get(playerId)?.at(-1) === socketId; }
}

export function createSocketServer(http: HttpServer, config: Config): IO {
  return new Server(http, {
    serveClient: false,
    // Nothing a client legitimately sends is larger than a few hundred bytes.
    maxHttpBufferSize: 8 * 1024,
    pingInterval: 15_000,
    pingTimeout: 12_000,
    connectTimeout: 10_000,
    cors: config.corsOrigins.length > 0 ? { origin: config.corsOrigins } : undefined,
    allowRequest: (req, done) => done(null, isAllowedOrigin(req.headers.origin, req.headers, config)),
  });
}

export const outboxFor = (io: IO): Outbox => ({
  send(playerIds, event, ...payload) {
    const rooms = Array.from(playerIds, playerRoom);
    if (rooms.length > 0) (io.to(rooms) as { emit(event: string, ...args: unknown[]): boolean }).emit(event, ...payload);
  },
});

/** Address used for rate limits; honours X-Forwarded-For only as far as the configured proxies vouch for it. */
export function clientIp(headers: Record<string, string | string[] | undefined>, remote: string, trustProxy: number): string {
  const forwarded = String(headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return trustProxy > 0 && forwarded.length > 0 ? forwarded[Math.max(0, forwarded.length - trustProxy)]! : remote;
}

export function startGateway(io: IO, deps: {
  config: Config; log: Logger; players: PlayerService; hub: Hub; matchmaking: Matchmaking; presence: Presence; limiter: RateLimiter;
}): void {
  const { config, log, players, hub, matchmaking, presence, limiter } = deps;

  const refuse = (code: ErrorCode, message: string) => Object.assign(new Error(message), { data: { code } });

  io.use((socket, next) => {
    const ip = clientIp(socket.handshake.headers, socket.handshake.address, config.trustProxy);
    if (limiter.take('connect', ip, LIMITS.connect) > 0) return next(refuse('rate-limited', 'Too many connections. Please wait a moment.'));
    const token = bearerTokenSchema.safeParse(socket.handshake.auth.token);
    if (!token.success) return next(refuse('unauthorized', 'Please sign in again.'));
    players.authenticate(token.data).then((playerId) => {
      if (playerId === null) return next(refuse('unauthorized', 'Please sign in again.'));
      socket.data.playerId = playerId;
      next();
    }, (err: unknown) => {
      log.error({ err }, 'socket authentication failed');
      next(refuse('server-error', 'Something went wrong. Please try again.'));
    });
  });

  io.on('connection', (socket) => {
    const { playerId } = socket.data;
    presence.add(playerId, socket.id);
    void socket.join(playerRoom(playerId));
    register(socket);
    socket.on('disconnect', () => {
      if (!presence.remove(playerId, socket.id)) return;
      matchmaking.cancel(playerId);
      hub.disconnected(playerId);
    });
    players.profile(playerId).then((profile) => {
      if (!socket.connected) return;
      const { room, match } = hub.connected(profile);
      socket.emit('session', { profile, room, match });
      const search = matchmaking.stateFor(playerId);
      if (search.status !== 'idle') socket.emit('mm:state', search);
    }).catch((err: unknown) => {
      log.error({ err, playerId }, 'could not restore a session');
      socket.disconnect(true);
    });
  });

  function register(socket: Client): void {
    const { playerId } = socket.data;

    /** Validation, rate limit, error mapping and acknowledgement for one event. */
    const on = <E extends EventName>(event: E, handle: (payload: Payload<E>) => Reply | Promise<Reply>): void => {
      const schema = socketSchemas[event];
      const listener = async (raw: unknown, ack: unknown): Promise<void> => {
        const answer = typeof ack === 'function' ? (ack as (r: object) => void) : () => {};
        const fail = (error: ErrorCode, message: string) => answer({ ok: false, error, message });
        if (limiter.take('intent', playerId, LIMITS.intent) > 0) return fail('rate-limited', 'Slow down a little.');
        const parsed = schema.safeParse(raw);
        if (!parsed.success) return fail('bad-request', parsed.error.issues[0]?.message ?? 'That request is not valid.');
        try {
          answer({ ok: true, ...((await handle(parsed.data as Payload<E>)) ?? {}) });
        } catch (err) {
          if (err instanceof IntentError) return fail(err.code, err.message);
          if (err instanceof HttpError) return fail('bad-request', err.message);
          log.error({ err, event, playerId }, 'socket handler failed');
          fail('server-error', 'Something went wrong. Please try again.');
        }
      };
      (socket as unknown as { on(e: string, l: (...args: unknown[]) => void): void }).on(event, (...args) => { void listener(args[0], args[1]); });
    };

    /** Same player, two tabs: only the newest one plays, so two hands can never fight over one seat. */
    const inControl = () => {
      if (!presence.controls(playerId, socket.id)) throw new IntentError('bad-request', 'You are playing in another tab.');
    };
    const limited = (name: 'roomCreate' | 'reaction') => {
      if (limiter.take(name, playerId, LIMITS[name]) > 0) throw new IntentError('rate-limited', 'Slow down a little.');
    };

    on('room:create', async ({ settings }) => {
      limited('roomCreate');
      hub.assertFree(playerId);
      const profile = await players.profile(playerId);
      matchmaking.cancel(playerId);
      return { room: hub.create(profile, settings) };
    });
    on('room:join', async ({ code, as }) => {
      if (limiter.peek('wrongCode', playerId, LIMITS.wrongCode) > 0) throw new IntentError('rate-limited', 'Too many wrong codes. Please wait a minute.');
      const profile = await players.profile(playerId);
      try {
        const joined = hub.join(profile, code, as);
        matchmaking.cancel(playerId);
        return joined;
      } catch (err) {
        if (err instanceof IntentError && err.code === 'room-not-found') limiter.take('wrongCode', playerId, LIMITS.wrongCode);
        throw err;
      }
    });
    on('room:leave', () => { hub.leave(playerId); });
    on('room:ready', ({ ready }) => { hub.setReady(playerId, ready); });
    on('room:settings', ({ settings }) => { hub.configure(playerId, settings); });
    on('room:add-bot', ({ difficulty }) => { hub.addBot(playerId, difficulty); });
    on('room:remove-seat', ({ seat }) => { hub.clearSeat(playerId, seat); });
    on('room:start', () => hub.start(playerId));
    on('mm:join', ({ playerCount, rules }) => {
      hub.assertFree(playerId);
      hub.leave(playerId);
      matchmaking.join(playerId, playerCount, rules);
    });
    on('mm:cancel', () => { matchmaking.cancel(playerId); });
    on('match:roll', ({ matchId, seq }) => { inControl(); hub.roll(playerId, matchId, seq); });
    on('match:move', ({ matchId, seq, token }) => { inControl(); hub.move(playerId, matchId, seq, token); });
    on('match:react', ({ matchId, reaction }) => { inControl(); limited('reaction'); hub.react(playerId, matchId, reaction); });
    on('match:leave', ({ matchId }) => { inControl(); hub.leaveMatch(playerId, matchId); });
    on('match:sync', ({ matchId }) => ({ match: hub.sync(playerId, matchId) }));
    on('match:rematch', ({ matchId }) => { inControl(); hub.rematch(playerId, matchId); });
  }
}
