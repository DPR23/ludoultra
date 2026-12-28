import { SEAT_COLORS } from '@ludo/engine';
import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Burst } from './stage';
import { CELL } from './tokenMotion';

/** Deterministic scatter: the same burst looks the same on every render, two bursts never look alike. */
function scatter(seed: number, count: number): { angle: number; reach: number; size: number }[] {
  let s = seed * 9301 + 49297;
  const next = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  return Array.from({ length: count }, (_, i) => ({ angle: ((i + next() * 0.7) / count) * 360, reach: 0.65 + next() * 0.5, size: 0.7 + next() * 0.6 }));
}

const COUNT = { capture: 14, home: 12, puff: 7, release: 8 } as const;

/** One-shot particles drawn with CSS animations; each piece ends invisible, the queue forgets the burst later. */
export const BurstArt = memo(function BurstArt({ burst, reduced }: { burst: Burst; reduced: boolean }): ReactNode {
  const { kind, seat, x, y, id } = burst;
  const color = SEAT_COLORS[seat];
  const style = {
    left: `${x * CELL}%`, top: `${y * CELL}%`,
    '--c': `var(--seat-${color})`, '--c-light': `var(--seat-${color}-light)`, '--c-dark': `var(--seat-${color}-dark)`,
  } as CSSProperties;
  return (
    <span className={`fx-burst fx-burst-${kind}`} style={style} aria-hidden="true">
      <b />
      {kind !== 'puff' && <u />}
      {!reduced && scatter(id, COUNT[kind]).map((p, i) => (
        <i key={i} style={{ '--a': `${p.angle}deg`, '--r': p.reach, '--s': p.size } as CSSProperties} data-i={i % 3} />
      ))}
    </span>
  );
});
