import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { haptic, playSfx } from '../audio';
import type { MatchController, MatchSnapshot } from '../match/types';
import { isReducedMotion, useReducedMotion, useSettings } from '../stores/settings';
import { PresentationQueue } from './PresentationQueue';
import type { StageView } from './stage';

/** Plays a controller's steps as timed animation. Safe under StrictMode, remounts and a changing controller. */
export function usePresentation(controller: MatchController): { snapshot: MatchSnapshot; view: StageView } {
  const queue = useMemo(() => new PresentationQueue(controller, {
    tuning: () => {
      const { speed, autoMove } = useSettings.getState();
      return { speed, autoMove, reduced: isReducedMotion() };
    },
    sfx: playSfx,
    haptic,
  }), [controller]);

  useEffect(() => {
    queue.start();
    return () => queue.stop();
  }, [queue]);

  // Subscribes this component to the preference, so the board follows it without waiting for the next step.
  const reduced = useReducedMotion();
  // Controllers may be classes, so their methods are never passed around unbound.
  const [subscribe, getSnapshot] = useMemo(() => [
    (cb: () => void) => controller.subscribe(cb),
    () => controller.getSnapshot(),
  ] as const, [controller]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const view = useSyncExternalStore(queue.subscribe, queue.getView, queue.getView);
  return useMemo(() => ({ snapshot, view: view.reduced === reduced ? view : { ...view, reduced } }), [snapshot, view, reduced]);
}
