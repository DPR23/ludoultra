import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from '../lib/storage';

export type MotionPreference = 'system' | 'full' | 'reduced';
export type GameSpeed = 'relaxed' | 'normal' | 'fast';

export interface Settings {
  music: boolean; musicVolume: number;
  sound: boolean; soundVolume: number;
  haptics: boolean;
  motion: MotionPreference;
  speed: GameSpeed;
  /** Moves automatically when exactly one token can move. */
  autoMove: boolean;
  /** Draws shapes on tokens so colours are not the only cue. */
  colorAssist: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  music: true, musicVolume: 0.45, sound: true, soundVolume: 0.8, haptics: true, motion: 'system', speed: 'normal', autoMove: true, colorAssist: false,
};

export const useSettings = create<Settings & { set: (patch: Partial<Settings>) => void; reset: () => void }>()(
  persist((set) => ({ ...DEFAULT_SETTINGS, set: (patch) => set(patch), reset: () => set(DEFAULT_SETTINGS) }), {
    name: 'ludo-ultra:settings', version: 1, storage: createJSONStorage(() => safeStorage),
  }),
);

const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** Resolved reduced-motion flag: the in-app setting wins over the OS. */
export function useReducedMotion(): boolean {
  const pref = useSettings((s) => s.motion);
  const system = useSyncExternalStore(
    (cb) => { query?.addEventListener('change', cb); return () => query?.removeEventListener('change', cb); },
    () => query?.matches ?? false, () => false);
  return pref === 'reduced' || (pref === 'system' && system);
}
export function isReducedMotion(): boolean {
  const pref = useSettings.getState().motion;
  return pref === 'reduced' || (pref === 'system' && (query?.matches ?? false));
}
