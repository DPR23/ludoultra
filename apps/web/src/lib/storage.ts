import type { StateStorage } from 'zustand/middleware';

/** localStorage that never throws (private mode, sandboxed frames). Falls back to memory. */
const memory = new Map<string, string>();
export const safeStorage: StateStorage = {
  getItem(key) { try { return localStorage.getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; } },
  setItem(key, value) { memory.set(key, value); try { localStorage.setItem(key, value); } catch { /* memory copy is enough */ } },
  removeItem(key) { memory.delete(key); try { localStorage.removeItem(key); } catch { /* ignore */ } },
};
