import { STATUS_CODES } from 'node:http';
import { join } from 'node:path';
import compression from 'compression';
import express from 'express';
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';
import type { Rest } from '@ludo/shared';
import { bearerTokenSchema, restSchemas } from '@ludo/shared/schemas';
import type { z } from 'zod';
import type { Config } from '../config';
import { HttpError } from '../errors';
import type { Logger } from '../logger';
import { LIMITS } from '../rateLimit';
import type { RateLimiter } from '../rateLimit';
import type { PlayerService } from '../services/players';
import type { SoloService } from '../services/solo';

type Reply<Route extends keyof Rest> = Rest[Route]['res'];

export interface AppDeps {
  config: Config;
  log: Logger;
  players: PlayerService;
  solo: SoloService;
  limiter: RateLimiter;
  /** Pushes a changed profile to the player's other tabs and lobby. */
  onProfile: (profile: Reply<'GET /api/me'>['profile']) => void;
  /** Rejects while the database is unavailable. */
  ready: () => Promise<void>;
}

/** Validates input; the message names the first offending field and nothing internal. */
function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new HttpError(400, 'bad-request', `${issue?.path.length ? `${issue.path.join('.')}: ` : ''}${issue?.message ?? 'Invalid request.'}`);
}

/** `connect-src 'self'` does not cover WebSockets in older Safari versions, so the own host is spelled out. */
function ownSocketOrigins(req: { headers: { host?: string } }): string {
  const host = req.headers.host ?? '';
  return /^[\w.:[\]-]+$/.test(host) ? `ws://${host} wss://${host}` : "'self'";
}

export function createApp(deps: AppDeps): Express {
  const { config, log, players, solo, limiter } = deps;
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.set('query parser', 'simple');

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        // The motion library and React set inline styles.
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'data:'],
        'media-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'", (req) => ownSocketOrigins(req)],
        'worker-src': ["'self'", 'blob:'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'self'"],
      },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));

  app.use('/api', api());

  if (config.webDir) serveWeb(app, config.webDir);
  app.use((_req, _res, next) => next(new HttpError(404, 'not-found', 'There is nothing here.')));
  app.use(onError);
  return app;

  function api(): RequestHandler {
    const r = express.Router();
    const ip = (req: Request) => req.ip ?? 'unknown';
    const playerOf = (res: Response) => res.locals.playerId as string;

    const limit = (name: keyof typeof LIMITS, who: string) => {
      const waitMs = limiter.take(name, who, LIMITS[name]);
      if (waitMs > 0) throw Object.assign(new HttpError(429, 'rate-limited', 'Too many requests. Please wait a moment.'), { retryAfter: Math.ceil(waitMs / 1000) });
    };

    r.use((req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      const { origin } = req.headers;
      if (origin && config.corsOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        if (req.method === 'OPTIONS') {
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH');
          res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
          res.setHeader('Access-Control-Max-Age', '600');
          return res.status(204).end();
        }
      }
      next();
    });

    r.get('/health', async (_req, res) => {
      await deps.ready();
      res.json({ ok: true, version: config.version } satisfies Reply<'GET /api/health'>);
    });

    r.use((req, _res, next) => { limit('api', ip(req)); next(); });
    r.use(compression());
    // Only solo logs are ever bigger than a few bytes (about 45 bytes per action).
    r.use('/solo/finish', express.json({ limit: '320kb' }));
    r.use(express.json({ limit: '2kb' }));

    r.post('/auth/guest', async (req, res) => {
      const { name } = parse(restSchemas.guest, req.body ?? {});
      limit('guest', ip(req));
      res.status(201).json(await players.createGuest(name) satisfies Reply<'POST /api/auth/guest'>);
    });

    r.use(async (req, res, next) => {
      const [scheme, token] = (req.headers.authorization ?? '').split(' ');
      const known = scheme?.toLowerCase() === 'bearer' && bearerTokenSchema.safeParse(token).success ? await players.authenticate(token!) : null;
      if (known === null) {
        limit('badAuth', ip(req));
        throw new HttpError(401, 'unauthorized', 'Please sign in again.');
      }
      res.locals.playerId = known;
      limit('player', known);
      next();
    });

    r.get('/me', async (_req, res) => {
      res.json({ profile: await players.profile(playerOf(res)) } satisfies Reply<'GET /api/me'>);
    });
    r.patch('/me', async (req, res) => {
      const { name } = parse(restSchemas.rename, req.body);
      const profile = await players.rename(playerOf(res), name);
      deps.onProfile(profile);
      res.json({ profile } satisfies Reply<'PATCH /api/me'>);
    });
    r.post('/me/equip', async (req, res) => {
      const { kind, id } = parse(restSchemas.item, req.body);
      const profile = await players.equip(playerOf(res), kind, id);
      deps.onProfile(profile);
      res.json({ profile } satisfies Reply<'POST /api/me/equip'>);
    });
    r.post('/me/daily', async (req, res) => {
      parse(restSchemas.empty, req.body ?? {});
      const claimed = await players.claimDaily(playerOf(res));
      deps.onProfile(claimed.profile);
      res.json(claimed satisfies Reply<'POST /api/me/daily'>);
    });
    r.get('/me/matches', async (_req, res) => {
      res.json({ matches: await players.history(playerOf(res)) } satisfies Reply<'GET /api/me/matches'>);
    });
    r.post('/shop/buy', async (req, res) => {
      const { kind, id } = parse(restSchemas.item, req.body);
      const profile = await players.buy(playerOf(res), kind, id);
      deps.onProfile(profile);
      res.json({ profile } satisfies Reply<'POST /api/shop/buy'>);
    });
    r.get('/leaderboard', async (req, res) => {
      const { period } = parse(restSchemas.leaderboard, req.query);
      res.json(await players.leaderboard(period, playerOf(res)) satisfies Reply<'GET /api/leaderboard'>);
    });
    r.post('/solo/start', async (req, res) => {
      const setup = parse(restSchemas.soloStart, req.body);
      limit('soloStart', playerOf(res));
      res.status(201).json(await solo.start(playerOf(res), setup) satisfies Reply<'POST /api/solo/start'>);
    });
    r.post('/solo/finish', async (req, res) => {
      const { matchId, actions } = parse(restSchemas.soloFinish, req.body);
      limit('soloFinish', playerOf(res));
      const paid = await solo.finish(playerOf(res), matchId, actions);
      deps.onProfile(paid.profile);
      res.json(paid satisfies Reply<'POST /api/solo/finish'>);
    });

    r.use((_req, _res, next) => next(new HttpError(404, 'not-found', 'Unknown API route.')));
    return r;
  }

  function onError(err: unknown, req: Request, res: Response, next: NextFunction): void {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) {
      const { retryAfter } = err as { retryAfter?: number };
      if (retryAfter) res.setHeader('Retry-After', String(retryAfter));
      if (err.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    // Errors raised by the body parser and router carry a 4xx status; their text may quote the input, so it is replaced.
    const status = Number((err as { status?: unknown }).status);
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: 'bad-request', message: `${STATUS_CODES[status] ?? 'Bad request'}.` });
      return;
    }
    log.error({ err, method: req.method, path: req.path }, 'request failed');
    res.status(500).json({ error: 'server-error', message: 'Something went wrong. Please try again.' });
  }
}

/** Hashed assets are cached for a year, everything else is revalidated; unknown pages get the app shell. */
function serveWeb(app: Express, dir: string): void {
  app.use(compression());
  app.use('/assets', express.static(join(dir, 'assets'), { immutable: true, maxAge: '1y', index: false, redirect: false }));
  app.use('/assets', (_req, _res, next) => next(new HttpError(404, 'not-found', 'There is nothing here.')));
  app.use(express.static(dir, {
    index: 'index.html', redirect: false,
    setHeaders: (res, path) => { res.setHeader('Cache-Control', path.endsWith('.html') ? 'no-cache' : 'public, max-age=3600'); },
  }));
  app.get('/{*page}', (req, res, next) => {
    if (/\.[a-z0-9]{1,8}$/i.test(req.path) || !req.accepts('html')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: dir });
  });
}
