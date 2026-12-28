import { pointFor, type Point, type Seat, type Steps, type TokenId } from '@ludo/engine';
import { SEAT_COLORS } from '@ludo/engine';
import type { BoardThemeId } from '@ludo/shared';
import type { ReactNode } from 'react';
import { TokenArt } from '../art/TokenArt';
import { BoardArt, BOARD_FRAME } from './Board';

export interface MiniToken { seat: Seat; token?: TokenId; steps: Steps; ghost?: boolean; dx?: number; at?: Point }

/** A window onto part of the real board, in cells, with pieces standing on it. For rules and tips. */
export function MiniBoard({ col, row, cols, rows, tokens, path, theme = 'classic', children }: { col: number; row: number; cols: number; rows: number; tokens: MiniToken[]; path?: Point[]; theme?: BoardThemeId; children?: ReactNode }) {
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  const inner = 1 - 2 * BOARD_FRAME, full = 15 / inner, edge = full * BOARD_FRAME;
  return (
    <div className="mini-board" style={{ aspectRatio: `${cols} / ${rows}` }} aria-hidden="true">
      <div style={{ position: 'absolute', width: pct(full, cols), aspectRatio: '1', left: pct(-(col + edge), cols), top: pct(-(row + edge), rows) }}><BoardArt theme={theme} /></div>
      {path && path.length > 1 && (
        <svg viewBox={`${col} ${row} ${cols} ${rows}`} className="absolute inset-0 h-full w-full"><polyline points={path.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#03222B" strokeOpacity=".75" strokeWidth=".2" strokeDasharray=".02 .36" strokeLinecap="round" strokeLinejoin="round" /></svg>
      )}
      {tokens.map((t, i) => {
        const p = t.at ?? pointFor(t.seat, t.token ?? 0, t.steps);
        return <span key={i} style={{ position: 'absolute', width: pct(1.02, cols), aspectRatio: '64 / 80', left: pct(p.x + (t.dx ?? 0) - 0.51 - col, cols), top: pct(p.y - 0.85 - row, rows), opacity: t.ghost ? 0.42 : 1 }}><TokenArt color={SEAT_COLORS[t.seat]} skin="classic" /></span>;
      })}
      {children}
    </div>
  );
}
