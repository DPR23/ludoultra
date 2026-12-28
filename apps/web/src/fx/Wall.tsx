import { SEAT_COLORS, TRACK } from '@ludo/engine';
import type { Seat } from '@ludo/engine';
import { memo } from 'react';
import type { ReactNode } from 'react';
import { CELL } from './tokenMotion';

const MERLONS = 10;

/** Fortress rules: a little rampart in the owner's colour around two tokens nobody else may pass. */
export const Wall = memo(function Wall({ seat, cell }: { seat: Seat; cell: number }): ReactNode {
  const { col, row } = TRACK[cell]!;
  const c = `var(--seat-${SEAT_COLORS[seat]}`;
  return (
    <svg
      className="fx-wall" viewBox="-80 -80 160 160" aria-hidden="true" data-testid={`wall-${seat}-${cell}`}
      style={{ left: `${(col + 0.5 - 0.8) * CELL}%`, top: `${(row + 0.5 - 0.8) * CELL}%`, width: `${1.6 * CELL}%`, height: `${1.6 * CELL}%` }}
    >
      <circle cy="5" r="60" fill="none" stroke="rgb(30 14 4 / .35)" strokeWidth="18" />
      {Array.from({ length: MERLONS }, (_, i) => (
        <g key={i} transform={`rotate(${(i + 0.5) * (360 / MERLONS)})`}>
          <rect x="-11" y="-76" width="22" height="20" rx="4" fill={`${c}-dark)`} />
          <rect x="-8" y="-73.5" width="16" height="12" rx="3" fill={`${c}-light)`} />
        </g>
      ))}
      <circle r="58" fill="none" stroke={`${c}-dark)`} strokeWidth="15" />
      <circle r="58" fill="none" stroke={`${c})`} strokeWidth="9" />
      <circle r="60.5" fill="none" stroke={`${c}-light)`} strokeWidth="2" strokeDasharray="24 14" />
    </svg>
  );
});
