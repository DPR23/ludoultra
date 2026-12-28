import { MotionConfig } from 'motion/react';
import { Suspense, useEffect } from 'react';
import { ScrollRestoration, useLocation, useOutlet } from 'react-router';
import { initAudio } from '../audio';
import { RoomBackdrop, roomVars } from '../components/board';
import { Toaster, toast } from '../components/ui';
import { LoadingScreen, ScreenTransition } from '../fx';
import { useOnline } from '../net/online';
import { useProfile } from '../profile/store';
import { useReducedMotion } from '../stores/settings';
import { useFollowOnlineMatch, useMotionAttribute, useMusic } from './hooks';

let booted = false;
/** Once per page load, even under React's development double-mount. */
function boot(): void {
  if (booted) return;
  booted = true;
  initAudio();
  void useProfile.getState().init().then(() => { if (!__STANDALONE__ && useProfile.getState().source === 'server') void useOnline.getState().connect(); });
}

/** The room: backdrop, transitions between screens, toasts. The equipped board theme lights it during a match. */
export function Shell() {
  const { pathname } = useLocation();
  const outlet = useOutlet();
  const ready = useProfile((s) => s.status === 'ready' && s.profile !== null);
  const board = useProfile((s) => s.profile?.loadout.board ?? 'classic');
  const reduced = useReducedMotion();
  const inMatch = pathname === '/match';
  useEffect(boot, []);
  const notice = useOnline((s) => s.notice);
  useEffect(() => { if (notice) toast(notice.text, 'info', 4500); }, [notice]);
  useMotionAttribute();
  useFollowOnlineMatch(pathname);
  useMusic(!ready ? null : inMatch ? 'match' : 'menu');
  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <div className="room" style={roomVars(inMatch ? board : 'classic')}>
        <RoomBackdrop />
        {ready ? <ScreenTransition routeKey={pathname}><Suspense fallback={<LoadingScreen />}>{outlet}</Suspense></ScreenTransition> : <LoadingScreen label="Setting up the board" />}
        <Toaster />
        <ScrollRestoration />
      </div>
    </MotionConfig>
  );
}
