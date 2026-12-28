import type { EconomyError } from '@ludo/shared';
import { ApiError, api } from '../net/api';
import type { ProfileBackend, ProfileError, Result } from './types';

const ECONOMY_ERRORS: readonly EconomyError[] = ['not-found', 'already-owned', 'not-enough-coins', 'locked', 'not-owned', 'already-claimed', 'invalid-name'];

function toProfileError(err: unknown): ProfileError {
  if (!(err instanceof ApiError)) return 'server-error';
  if (err.offline) return 'offline';
  return ECONOMY_ERRORS.find((e) => e === err.code) ?? 'server-error';
}

async function attempt<T extends object>(request: Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await request) };
  } catch (err) {
    return { ok: false, error: toProfileError(err) };
  }
}

/** Profile kept by the server. Reads reject with ApiError; changes resolve to a Result. */
export function createServerBackend(): ProfileBackend {
  return {
    source: 'server',
    load: () => api('GET /api/me').then((r) => r.profile),
    rename: (name) => attempt(api('PATCH /api/me', { body: { name } })),
    equip: (kind, id) => attempt(api('POST /api/me/equip', { body: { kind, id } })),
    buy: (kind, id) => attempt(api('POST /api/shop/buy', { body: { kind, id } })),
    claimDaily: () => attempt(api('POST /api/me/daily', { body: {} })),
    history: () => api('GET /api/me/matches').then((r) => r.matches),
    leaderboard: (period) => api('GET /api/leaderboard', { query: { period } }),
    beginSolo: ({ playerCount, rules, difficulty }) => api('POST /api/solo/start', { body: { playerCount, rules, difficulty } }),
    // The outcome computed by the browser is ignored on purpose: the server derives its own from the action log.
    finishSolo: (matchId, actions) => attempt(api('POST /api/solo/finish', { body: { matchId, actions } })),
  };
}
