import { safeStorage } from '../lib/storage';

/** Parsed value, or null when nothing (readable) is stored. The shape is unknown on purpose: callers must check it. */
export function readJson(key: string): unknown {
  const raw = safeStorage.getItem(key);
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function writeJson(key: string, value: unknown): void {
  void safeStorage.setItem(key, JSON.stringify(value));
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
