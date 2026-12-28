import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../stores/settings';
import './fx.css';

/**
 * The old screen leaves the document in the same commit, so there are never two sets of buttons; only the arrival of the
 * new one is animated, from the side it comes from. Going back to the previous key plays it the other way round.
 */
const MS = 260;

export function ScreenTransition({ routeKey, children }: { routeKey: string; children: ReactNode }): ReactNode {
  const el = useRef<HTMLDivElement>(null);
  const trail = useRef<string[]>([routeKey]);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const keys = trail.current;
    if (keys[keys.length - 1] === routeKey) return;
    const seen = keys.lastIndexOf(routeKey);
    const back = seen >= 0;
    trail.current = back ? keys.slice(0, seen + 1) : [...keys, routeKey].slice(-24);
    const node = el.current;
    if (!node || typeof node.animate !== 'function') return;
    const from = back ? -1 : 1;
    // `transform` only while it runs: a lingering one would trap position: fixed children.
    const run = reduced
      ? node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' })
      : node.animate([
        { opacity: 0, transform: `translate3d(${from * 34}px, 0, 0) scale(.985)` },
        { opacity: 1, offset: 0.45 },
        { opacity: 1, transform: 'none' },
      ], { duration: MS, easing: 'cubic-bezier(.16, .84, .3, 1)' });
    return () => run.cancel();
  }, [routeKey, reduced]);

  return <div ref={el} key={routeKey} className="fx-screen">{children}</div>;
}
