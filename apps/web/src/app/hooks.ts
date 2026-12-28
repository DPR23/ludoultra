import type { Profile } from '@ludo/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import { haptic, setMusic, type MusicTrack } from '../audio';
import { toast } from '../components/ui';
import { useMatch } from '../match/store';
import type { MatchController, MatchSnapshot } from '../match/types';
import type { ProfileError } from '../profile/types';
import { useProfile } from '../profile/store';
import { useReducedMotion, useSettings } from '../stores/settings';

/** The profile is guaranteed once the shell has rendered its first screen. */
export function useMe(): Profile {
  const profile = useProfile((s) => s.profile);
  if (!profile) throw new Error('Screen rendered before the profile was ready');
  return profile;
}

export function useTitle(title?: string): void {
  useEffect(() => { document.title = title ? `${title} - Ludo Ultra` : 'Ludo Ultra'; }, [title]);
}

export function useMusic(track: MusicTrack): void {
  useEffect(() => { setMusic(track); }, [track]);
}

const noSubscription = () => () => undefined;
export function useSnapshot(controller: MatchController | null): MatchSnapshot | null {
  return useSyncExternalStore(controller ? (cb) => controller.subscribe(cb) : noSubscription, () => controller?.getSnapshot() ?? null);
}

/** Mirrors the motion setting onto <html>, so CSS animations follow the in-app switch and not only the OS. */
export function useMotionAttribute(): void {
  const preference = useSettings((s) => s.motion);
  const reduced = useReducedMotion();
  useEffect(() => { document.documentElement.dataset.motion = reduced ? 'reduced' : preference; }, [reduced, preference]);
}

/** Online matches begin (or resume after a reload) by a controller being attached: follow it to the board. */
export function useFollowOnlineMatch(pathname: string): void {
  const controller = useMatch((s) => s.controller);
  const navigate = useNavigate();
  useEffect(() => {
    if (!controller || pathname === '/match') return;
    const snap = controller.getSnapshot();
    if (snap.link !== 'local' && !snap.result) void navigate('/match', { replace: pathname.startsWith('/room/') || pathname === '/result' });
    // only when a new controller arrives, not on every navigation: leaving the board must stay possible
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller]);
}

const ERROR_TEXT: Record<ProfileError, string> = {
  'not-found': 'That item no longer exists.', 'already-owned': 'You already own this.', 'not-enough-coins': 'You need more coins for that.', locked: 'This is still locked.',
  'not-owned': 'Buy this first, then use it.', 'already-claimed': 'Already claimed today.', 'invalid-name': 'Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores.',
  offline: 'No connection. Try again in a moment.', 'server-error': 'Something went wrong on our side. Try again.',
};
export const profileErrorText = (e: ProfileError): string => ERROR_TEXT[e] ?? ERROR_TEXT['server-error'];

/** Runs a profile change, stores the new profile, and explains failures. Resolves to true when it worked. */
export async function applyProfileChange<T extends { ok: true; profile: Profile }>(run: () => Promise<T | { ok: false; error: ProfileError }>): Promise<T | null> {
  try {
    const res = await run();
    if (res.ok) { useProfile.getState().setProfile(res.profile); haptic('success'); return res; }
    toast(profileErrorText(res.error), 'bad');
  } catch { toast(ERROR_TEXT.offline, 'bad'); }
  return null;
}
