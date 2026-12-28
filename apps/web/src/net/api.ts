import type { Rest, RestError } from '@ludo/shared';
import { safeStorage } from '../lib/storage';

/** Any failed request. `status` 0 = the server could not be reached (or did not answer in time). */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
  get offline(): boolean { return this.status === 0; }
}

const TOKEN_KEY = 'ludo-ultra:guest-token';
const TIMEOUT_MS = 8_000;
/** Replaying a long match against Hard opponents takes the server a moment. */
const SLOW_TIMEOUT_MS = 30_000;

interface RequestOptions<R extends keyof Rest> {
  body?: Rest[R] extends { body: infer B } ? B : never;
  query?: Rest[R] extends { query: infer Q } ? Q : never;
  /** Overrides the default time limit. */
  timeoutMs?: number;
}

async function send<R extends keyof Rest>(route: R, token: string | null, o: RequestOptions<R>): Promise<Rest[R]['res']> {
  const [method, path] = route.split(' ') as [string, string];
  const query = o.query ? `?${new URLSearchParams(o.query as Record<string, string>)}` : '';
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${path}${query}`, {
      method, headers, signal: AbortSignal.timeout(o.timeoutMs ?? (route === 'POST /api/solo/finish' ? SLOW_TIMEOUT_MS : TIMEOUT_MS)),
      ...(method === 'GET' ? {} : { body: JSON.stringify(o.body ?? {}) }),
    });
    body = await response.json();
  } catch {
    // No connection, time-out, or a proxy answering with something that is not our API.
    throw new ApiError(0, 'offline', 'The server cannot be reached.');
  }
  if (response.ok) return body as Rest[R]['res'];
  const { error = 'server-error', message = 'Something went wrong.' } = (body ?? {}) as Partial<RestError>;
  throw new ApiError(response.status, error, message);
}

/* ---------- Guest identity ---------- */

let creating: Promise<string> | null = null;
let preferredName: () => string | undefined = () => undefined;

/** Name for a new guest, so somebody who played offline first keeps theirs. */
export function setPreferredName(name: () => string | undefined): void { preferredName = name; }

export const currentToken = (): string | null => safeStorage.getItem(TOKEN_KEY) as string | null;

/** The stored guest token, or a new guest. Concurrent callers share one request. */
export function ensureToken(timeoutMs?: number): Promise<string> {
  const token = currentToken();
  if (token) return Promise.resolve(token);
  creating ??= createGuest(timeoutMs).finally(() => { creating = null; });
  return creating;
}

async function createGuest(timeoutMs?: number): Promise<string> {
  const name = preferredName();
  const options = { ...(timeoutMs === undefined ? {} : { timeoutMs }) };
  const { token } = await send('POST /api/auth/guest', null, { ...options, body: name ? { name } : {} })
    .catch((err: unknown) => {
      if (err instanceof ApiError && err.code === 'invalid-name') return send('POST /api/auth/guest', null, { ...options, body: {} });
      throw err;
    });
  // Another tab may have signed up in the meantime: both should be the same player.
  const other = currentToken();
  if (other) return other;
  safeStorage.setItem(TOKEN_KEY, token);
  return token;
}

/** Forgets a token the server no longer accepts. Does nothing when it was replaced already. */
export function rejectToken(token: string): void {
  if (currentToken() === token) safeStorage.removeItem(TOKEN_KEY);
}

/** Authenticated request. A rejected token is replaced by a new guest once. */
export async function api<R extends keyof Rest>(route: R, options: RequestOptions<R> = {}): Promise<Rest[R]['res']> {
  const token = await ensureToken(options.timeoutMs);
  try {
    return await send(route, token, options);
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    rejectToken(token);
    return send(route, await ensureToken(options.timeoutMs), options);
  }
}
