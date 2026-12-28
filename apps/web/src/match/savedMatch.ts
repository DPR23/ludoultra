import { RULE_PRESETS, SEATS, replay } from '@ludo/engine';
import type { GameAction, GameState } from '@ludo/engine';
import { DIFFICULTIES } from '@ludo/ai';
import { findItem } from '@ludo/shared';
import { safeStorage } from '../lib/storage';
import type { ProfileBackend } from '../profile/types';
import { isRecord, readJson, writeJson } from './json';
import type { LocalMatchRequest } from './setup';
import type { LocalConfig, SoloConfig } from './store';

export const SAVED_MATCH_KEY = 'ludo-ultra:match';
const VERSION = 1;

export interface SavedMatch {
  version: typeof VERSION;
  matchId: string;
  seed: string;
  /** Who issued the seed and will pay the rewards; null = nobody (started while the server was unreachable). */
  issuer: ProfileBackend['source'] | null;
  request: LocalMatchRequest;
  actions: readonly GameAction[];
  elapsedMs: number;
  savedAt: number;
}

const isOneOf = (allowed: readonly unknown[], value: unknown): boolean => allowed.includes(value);
const isRules = (value: unknown): boolean => typeof value === 'string' && Object.hasOwn(RULE_PRESETS, value);

function isSoloConfig(value: unknown): value is SoloConfig {
  return isRecord(value) && isOneOf([2, 3, 4], value.playerCount) && isRules(value.rules) && isOneOf(DIFFICULTIES, value.difficulty);
}

function isLocalConfig(value: unknown): value is LocalConfig {
  return isRecord(value) && isRules(value.rules) && Array.isArray(value.players) && value.players.every((p) => isRecord(p)
    && isOneOf(SEATS, p.seat) && typeof p.name === 'string' && typeof p.avatar === 'string' && findItem('avatar', p.avatar) !== undefined
    && isOneOf(['human', 'bot'], p.kind) && (p.difficulty === undefined || isOneOf(DIFFICULTIES, p.difficulty)));
}

function isRequest(value: unknown): value is LocalMatchRequest {
  if (!isRecord(value)) return false;
  return value.mode === 'solo' ? isSoloConfig(value.config) : value.mode === 'local' && isLocalConfig(value.config);
}

export function loadMatch(): SavedMatch | null {
  const raw = readJson(SAVED_MATCH_KEY);
  if (!isRecord(raw) || raw.version !== VERSION || !isRequest(raw.request) || !Array.isArray(raw.actions)) return null;
  if (typeof raw.matchId !== 'string' || typeof raw.seed !== 'string' || raw.seed === '') return null;
  if (!isOneOf(['device', 'server', null], raw.issuer) || !Number.isFinite(raw.elapsedMs) || !Number.isFinite(raw.savedAt)) return null;
  return raw as unknown as SavedMatch;
}

export function saveMatch(match: Omit<SavedMatch, 'version'>): void {
  writeJson(SAVED_MATCH_KEY, { version: VERSION, ...match });
}

export function forgetMatch(): void {
  void safeStorage.removeItem(SAVED_MATCH_KEY);
}

/** State the log leads to, or null when it is damaged or there is nothing left to play. */
export function rebuildState(config: Parameters<typeof replay>[0], actions: readonly GameAction[]): GameState | null {
  try {
    const result = replay(config, actions);
    return result.ok && result.state.phase !== 'over' ? result.state : null;
  } catch {
    return null;
  }
}
