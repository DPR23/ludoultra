import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../stores/settings';

const group = (n: number): string => Math.round(n).toLocaleString('en-US');

export interface AnimatedNumberProps {
  value: number;
  /** Start here on mount instead of showing the value at once. */
  from?: number;
  ms?: number;
  format?: (n: number) => string;
  className?: string;
}

/** Number that runs to its new value and lands with a small bounce. Writes text directly, so parents never re-render for it. */
export function AnimatedNumber({ value, from, ms = 700, format = group, className }: AnimatedNumberProps): ReactNode {
  const el = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const [initial] = useState(() => format(from ?? value));
  const shown = useRef(from ?? value);
  const formatter = useRef(format);
  useLayoutEffect(() => { formatter.current = format; });

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const start = shown.current;
    const write = (n: number): void => { shown.current = n; node.textContent = formatter.current(n); };
    if (start === value || reduced || typeof requestAnimationFrame !== 'function') { write(value); return; }
    let frame = 0;
    let began = 0;
    const tick = (now: number): void => {
      began ||= now;
      const t = Math.min(1, (now - began) / ms);
      write(t === 1 ? value : start + (value - start) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
      else node.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms, reduced]);

  return <span ref={el} className={className} style={{ display: 'inline-block', fontVariantNumeric: 'tabular-nums' }}>{initial}</span>;
}
