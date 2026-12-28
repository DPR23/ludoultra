import type { Profile } from '@ludo/shared';
import { create } from 'zustand';
import { useMatch } from '../match/store';
import { setPreferredName } from '../net/api';
import { useOnline } from '../net/online';
import { createDeviceBackend } from './deviceBackend';
import { createServerBackend } from './serverBackend';
import type { ProfileBackend } from './types';

/**
 * Owner: Agent 4. `init()` tries the server (2.5 s budget), otherwise uses the device backend.
 * In the standalone build it goes straight to the device backend.
 */
export interface ProfileStore {
  status: 'loading' | 'ready';
  source: 'device' | 'server';
  profile: Profile | null;
  backend: ProfileBackend | null;
  /** Safe to call again: with a device profile it looks for the server once more. */
  init(): Promise<void>;
  /** Replace the profile after any backend call or a server push. */
  setProfile(profile: Profile): void;
}

export const SERVER_BUDGET_MS = 2_500;
const RETRY_FROM_MS = 5_000;
const RETRY_UP_TO_MS = 60_000;

/** Resolves when no match is running. A match keeps the profile it started with. */
function betweenMatches(): Promise<void> {
  const busy = () => {
    const controller = useMatch.getState().controller;
    return controller !== null && controller.getSnapshot().result === null;
  };
  return new Promise((resolve) => {
    let stopSnapshot = () => {};
    let stopStore = () => {};
    const check = () => {
      stopSnapshot();
      stopSnapshot = () => {};
      if (busy()) { stopSnapshot = useMatch.getState().controller!.subscribe(check); return; }
      stopStore();
      resolve();
    };
    stopStore = useMatch.subscribe(check);
    check();
  });
}

export const useProfile = create<ProfileStore>()((set, get) => {
  let initialising: Promise<void> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = RETRY_FROM_MS;
  let looking = false;

  const adopt = (backend: ProfileBackend, profile: Profile): void => {
    clearTimeout(retryTimer);
    set({ status: 'ready', source: 'server', backend, profile });
    void useOnline.getState().connect();
  };

  /** Looks for the server and moves the profile over when it answers. */
  const lookForServer = async (): Promise<void> => {
    if (looking || get().source === 'server') return;
    looking = true;
    clearTimeout(retryTimer);
    try {
      const backend = createServerBackend();
      await backend.load();
      await betweenMatches();
      adopt(backend, await backend.load());
    } catch {
      retryTimer = setTimeout(() => void lookForServer(), retryDelay);
      retryDelay = Math.min(retryDelay * 2, RETRY_UP_TO_MS);
    } finally {
      looking = false;
    }
  };

  const playOffline = async (): Promise<void> => {
    useOnline.setState({ status: 'unavailable' });
    const backend = createDeviceBackend();
    set({ status: 'ready', source: 'device', backend, profile: await backend.load() });
  };

  const init = async (): Promise<void> => {
    if (__STANDALONE__) return playOffline();
    setPreferredName(() => (get().source === 'device' ? get().profile?.name : undefined));
    const backend = createServerBackend();
    const loading = backend.load();
    const budget = new Promise<null>((resolve) => { setTimeout(() => resolve(null), SERVER_BUDGET_MS); });
    const profile = await Promise.race([loading, budget]).catch(() => null);
    if (profile) return adopt(backend, profile);
    await playOffline();
    retryTimer = setTimeout(() => void lookForServer(), retryDelay);
    window.addEventListener('online', () => void lookForServer());
    // The first request may still succeed after the budget: use it as soon as it does.
    loading.then(() => lookForServer(), () => {});
  };

  return {
    status: 'loading', source: 'device', profile: null, backend: null,
    // Called again while playing with the device profile ("try again"): look for the server right away.
    init: () => (get().status === 'ready' && !__STANDALONE__ ? lookForServer() : initialising ??= init()),
    setProfile: (profile) => set({ profile }),
  };
});
