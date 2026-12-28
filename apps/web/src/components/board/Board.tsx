import {
  BASE_ORIGINS, FIRST_LANE_STEP, GRID, HOME_LANES, LAST_TRACK_STEP, SEATS, SEAT_COLORS, TOKEN_IDS, TRACK,
  globalCell, isStarCell, isStartCell, yardPoint, type Cell, type Seat,
} from '@ludo/engine';
import type { BoardThemeId } from '@ludo/shared';
import { memo, useId, type ReactNode } from 'react';
import { BOARD_THEME_SPECS, type BoardTheme } from './themes';

/** SVG units per cell and the width of the frame around the 15 x 15 field. */
const U = 40;
const FRAME = 26;
const FIELD = GRID * U;
const FULL = FIELD + FRAME * 2;
/** The board object is slightly taller than wide: its front edge shows below the frame. */
export const BOARD_LIP = 14 / FULL;
/** Fraction of the outer size taken by the frame on each side. */
export const BOARD_FRAME = FRAME / FULL;

const px = (c: Cell) => ({ x: c.col * U, y: c.row * U });
const angleOf = (from: Cell, to: Cell) => (Math.atan2(to.row - from.row, to.col - from.col) * 180) / Math.PI;

const STAR = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 6 : 13, a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`);
  }
  return `M${pts.join('L')}z`;
})();

function Defs({ id, t }: { id: string; t: BoardTheme }) {
  const lin = (name: string, a: string, b: string, c?: string) => (
    <linearGradient id={`${id}${name}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset={c ? '.55' : '1'} stopColor={b} />{c && <stop offset="1" stopColor={c} />}</linearGradient>
  );
  return (
    <defs>
      {lin('frame', t.frame.a, t.frame.b, t.frame.c)}{lin('cell', t.cell.a, t.cell.b)}{lin('star', t.star.cellA, t.star.cellB)}{lin('yard', t.yard.a, t.yard.b)}
      <radialGradient id={`${id}medal`} cx=".38" cy=".3" r=".8"><stop offset="0" stopColor={t.medal.a} /><stop offset="1" stopColor={t.medal.b} /></radialGradient>
      {SEAT_COLORS.map((c) => (
        <g key={c}>
          {lin(`cell-${c}`, t.seats[c].a, t.seats[c].b)}
          <linearGradient id={`${id}base-${c}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t.seats[c].a} /><stop offset=".45" stopColor={t.seats[c].b} /><stop offset="1" stopColor={t.seats[c].b} /></linearGradient>
          <radialGradient id={`${id}sock-${c}`} cx=".5" cy=".62" r=".6"><stop offset="0" stopColor={t.seats[c].a} stopOpacity=".55" /><stop offset=".75" stopColor={t.seats[c].b} stopOpacity=".32" /><stop offset="1" stopColor={t.seats[c].c} stopOpacity=".55" /></radialGradient>
        </g>
      ))}
      {/* one moulded tile, reused by every square: darker lip below, light on the upper edge */}
      <g id={`${id}lip`}><rect x="1.200" y="2.400" width="37.600" height="36.800" rx="7" /></g>
      <g id={`${id}top`}><rect x="1.200" y="1" width="37.600" height="35.800" rx="7" /></g>
      <path id={`${id}shine`} d="M7 2.400h26" strokeWidth="1.600" strokeLinecap="round" fill="none" />
      <clipPath id={`${id}field`}><rect width={FIELD} height={FIELD} rx="12" /></clipPath>
      <clipPath id={`${id}frame-clip`}><rect x={-FRAME} y={-FRAME} width={FULL} height={FULL} rx="42" /></clipPath>
    </defs>
  );
}

function Tile({ id, cell, fill, lip, shine, children }: { id: string; cell: Cell; fill: string; lip: string; shine: string; children?: ReactNode }) {
  const { x, y } = px(cell);
  return (
    <g transform={`translate(${x} ${y})`}>
      <use href={`#${id}lip`} fill={lip} /><use href={`#${id}top`} fill={fill} /><use href={`#${id}shine`} stroke={shine} strokeOpacity=".85" />
      {children}
    </g>
  );
}

function Base({ id, seat, t }: { id: string; seat: Seat; t: BoardTheme }) {
  const color = SEAT_COLORS[seat];
  const p = t.seats[color];
  const { x, y } = px(BASE_ORIGINS[seat]!);
  const spots = TOKEN_IDS.map((k) => { const q = yardPoint(seat, k); return { x: q.x * U - x, y: q.y * U - y }; });
  const mid = { x: spots.reduce((s, q) => s + q.x, 0) / 4, y: spots.reduce((s, q) => s + q.y, 0) / 4 };
  const lobes = (r: number, fill: string, dy = 0) => (
    <g fill={fill}>{spots.map((q, i) => <circle key={i} cx={q.x} cy={q.y + dy} r={r} />)}<rect x={mid.x - U} y={mid.y - U + dy} width={U * 2} height={U * 2} /></g>
  );
  // fan of petals growing out of the outer corner of the base
  const corner = { x: x < FIELD / 2 ? 0 : 6 * U, y: y < FIELD / 2 ? 0 : 6 * U };
  const toward = (Math.atan2(mid.y - corner.y, mid.x - corner.x) * 180) / Math.PI;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="2" y="4" width={6 * U - 4} height={6 * U - 5} rx="26" fill={p.line} />
      <rect x="2" y="1.500" width={6 * U - 4} height={6 * U - 8} rx="26" fill={`url(#${id}base-${color})`} />
      <clipPath id={`${id}bc${seat}`}><rect x="2" y="1.500" width={6 * U - 4} height={6 * U - 8} rx="26" /></clipPath>
      <g clipPath={`url(#${id}bc${seat})`} fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="2.200">
        <g transform={`translate(${corner.x} ${corner.y})`}>
          {[-60, -36, -12, 12, 36, 60].map((a) => <path key={a} transform={`rotate(${toward + a})`} d="M26 0C44-15 66-15 84 0 66 15 44 15 26 0z" fill="#fff" fillOpacity=".09" />)}
          <circle r="24" fill="#fff" fillOpacity=".1" /><circle r="94" strokeDasharray="1 9" strokeLinecap="round" strokeWidth="4" />
        </g>
        <g transform={`translate(${6 * U - corner.x} ${6 * U - corner.y})`}><circle r="30" /><circle r="42" strokeDasharray="1 8" strokeLinecap="round" strokeWidth="3.500" /></g>
      </g>
      <path d={`M24 4.500H${6 * U - 26}`} stroke="#fff" strokeOpacity=".6" strokeWidth="3" strokeLinecap="round" />
      {/* a quatrefoil court cradles the four sockets */}
      {lobes(48, p.c, -1)}{lobes(46, t.yard.lip, 2.600)}{lobes(45.500, `url(#${id}yard)`)}
      {spots.map((q, i) => (
        <g key={i} transform={`translate(${q.x} ${q.y})`}>
          <circle cy="1.800" r="31.500" fill={t.yard.lip} /><circle r="31" fill={p.b} /><circle r="25.500" fill={t.yard.socketShade} /><circle cy="2.400" r="24" fill={t.yard.socket} /><circle r="25.500" fill={`url(#${id}sock-${color})`} />
        </g>
      ))}
      <g transform={`translate(${mid.x} ${mid.y})`}>
        {[0, 90, 180, 270].map((a) => <path key={a} transform={`rotate(${a})`} d="M0 0C-7-7-7-14 0-21 7-14 7-7 0 0z" fill={p.b} />)}<circle r="4.500" fill={t.medal.b} />
      </g>
    </g>
  );
}

function Centre({ id, t }: { id: string; t: BoardTheme }) {
  const mid = FIELD / 2, half = 1.5 * U;
  return (
    <g transform={`translate(${mid} ${mid})`}>
      <rect x={-half} y={-half} width={half * 2} height={half * 2} rx="8" fill={t.medal.line} />
      {SEATS.map((seat) => {
        // the lane's innermost cell tells us which side this seat arrives from
        const last = HOME_LANES[seat]!.at(-1)!;
        const a = Math.round((Math.atan2(last.row + 0.5 - GRID / 2, last.col + 0.5 - GRID / 2) * 180) / Math.PI);
        const p = t.seats[SEAT_COLORS[seat]];
        return (
          <g key={seat} transform={`rotate(${a})`}>
            <path d={`M4 0L${half - 1.500} ${-half + 5}V${half - 5}z`} fill={p.b} stroke={t.cell.a} strokeWidth="2.600" strokeLinejoin="round" />
            <path d={`M20 0L${half - 8} ${-half + 22}V${half - 22}z`} fill={p.a} fillOpacity=".5" strokeLinejoin="round" />
            <path d={`M${half - 4} ${-half + 14}V${half - 14}`} stroke={p.c} strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      })}
      <circle cy="1.500" r="18.500" fill={t.medal.line} /><circle r="17.500" fill={`url(#${id}medal)`} stroke={t.medal.line} strokeWidth="1.200" />
      {Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i * 45})`} d="M0-1C-4.500-6-4.500-11 0-15 4.500-11 4.500-6 0-1z" fill="#FFFBF2" stroke={t.medal.line} strokeWidth="1.100" />)}
      <circle r="3.400" fill={t.medal.b} stroke={t.medal.line} strokeWidth="1" />
    </g>
  );
}

function Texture({ t, id }: { t: BoardTheme; id: string }) {
  if (t.texture === 'grain') {
    return (
      <g clipPath={`url(#${id}frame-clip)`} fill="none" stroke="#2C1607" strokeOpacity=".22" strokeWidth="1.800">
        {Array.from({ length: 26 }, (_, i) => { const y = -FRAME + i * 26; return <path key={i} d={`M${-FRAME} ${y}c120 ${8 + (i % 5) * 3} 210 ${-10 - (i % 3) * 5} 330 ${4 + (i % 4) * 3}s200 ${-6 + (i % 5) * 3} 330 ${3 - (i % 3) * 4}`} />; })}
      </g>
    );
  }
  if (t.texture === 'stitch') {
    return <rect x={-FRAME + 18} y={-FRAME + 18} width={FULL - 36} height={FULL - 36} rx="28" fill="none" stroke={t.frame.inlay} strokeWidth="2.200" strokeDasharray="9 6" strokeLinecap="round" />;
  }
  if (t.texture === 'powder') {
    const puffs: [number, number, number, string][] = [[-8, 120, 46, '#FFC21A'], [622, 80, 54, '#35C7C0'], [60, 618, 58, '#35C7C0'], [420, -14, 50, '#8FE05A'], [610, 470, 46, '#FFC21A'], [330, 620, 44, '#FF9A3D'], [-10, 420, 40, '#8FE05A'], [150, -12, 34, '#FF9A3D']];
    return (
      <g clipPath={`url(#${id}frame-clip)`}>
        {puffs.map(([x, y, r, c]) => <g key={`${x}${y}`} fill={c} transform={`translate(${x} ${y})`}><circle r={r} fillOpacity=".35" /><circle r={r * 0.66} fillOpacity=".45" cx={r * 0.15} />{[0, 50, 110, 170, 230, 300].map((a) => <circle key={a} cx={Math.cos(a) * r * 1.15} cy={Math.sin(a) * r * 1.15} r={r * 0.09} fillOpacity=".7" />)}</g>)}
      </g>
    );
  }
  return null;
}

/** The whole board as one static picture. Never re-renders unless the theme changes. */
export const BoardArt = memo(function BoardArt({ theme }: { theme: BoardThemeId }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = BOARD_THEME_SPECS[theme] ?? BOARD_THEME_SPECS.classic;
  return (
    <svg viewBox={`${-FRAME} ${-FRAME} ${FULL} ${FULL}`} width="100%" height="100%" aria-hidden="true" focusable="false" style={{ position: 'absolute', inset: 0, overflow: 'visible', display: 'block' }}>
      <Defs id={id} t={t} />
      {/* frame: a slab with a visible front edge, a lit top lip and an inlaid line */}
      <rect x={-FRAME} y={-FRAME + 14} width={FULL} height={FULL} rx="42" fill={t.frame.edge} />
      <rect x={-FRAME} y={-FRAME + 5} width={FULL} height={FULL} rx="42" fill={t.frame.c} />
      <rect x={-FRAME} y={-FRAME} width={FULL} height={FULL} rx="42" fill={`url(#${id}frame)`} />
      <rect x={-FRAME + 2} y={-FRAME + 2} width={FULL - 4} height={FULL - 4} rx="40" fill="none" stroke="#fff" strokeOpacity=".26" strokeWidth="2.500" />
      <Texture t={t} id={id} />
      <rect x={-FRAME + 10} y={-FRAME + 10} width={FULL - 20} height={FULL - 20} rx="33" fill="none" stroke={t.frame.inlay} strokeWidth="3" strokeOpacity={t.texture === 'stitch' ? 1 : 0.9} />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => (
        <g key={`${sx}${sy}`} transform={`translate(${FIELD / 2 + sx! * (FIELD / 2 + 7)} ${FIELD / 2 + sy! * (FIELD / 2 + 7)})`}><circle cy="1.500" r="6" fill={t.frame.edge} /><circle r="5.500" fill={t.frame.stud} /><circle cx="-1.500" cy="-1.800" r="1.700" fill="#fff" /></g>
      ))}
      <rect x="-5" y="-6" width={FIELD + 10} height={FIELD + 10} rx="16" fill={t.frame.edge} fillOpacity=".75" /><rect x="-3" y="-2" width={FIELD + 6} height={FIELD + 7} rx="15" fill={t.cell.shine} fillOpacity=".35" />
      <g clipPath={`url(#${id}field)`}>
        <rect width={FIELD} height={FIELD} fill={t.field} />
        <path d={`M${6 * U} 0H${9 * U}V${6 * U}H${FIELD}V${9 * U}H${9 * U}V${FIELD}H${6 * U}V${9 * U}H0V${6 * U}H${6 * U}z`} fill={t.groove} />
        {TRACK.map((cell, i) => {
          if (isStartCell(i)) return null;
          if (isStarCell(i)) {
            return (
              <Tile key={i} id={id} cell={cell} fill={`url(#${id}star)`} lip={t.star.lip} shine={t.cell.shine}>
                <g transform="translate(20 20)" strokeLinejoin="round"><path d={STAR} transform="translate(0 1.800)" fill={t.star.line} stroke={t.star.line} strokeWidth="3.500" /><path d={STAR} fill={t.star.fill} stroke={t.star.line} strokeWidth="2" /><path d="M-5-1.500L-1.500-8" stroke="#fff" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" /></g>
              </Tile>
            );
          }
          return <Tile key={i} id={id} cell={cell} fill={`url(#${id}cell)`} lip={t.cell.lip} shine={t.cell.shine} />;
        })}
        {SEATS.map((seat) => {
          const color = SEAT_COLORS[seat], p = t.seats[color], lane = HOME_LANES[seat]!;
          const start = TRACK[globalCell(seat, 0)!]!, next = TRACK[globalCell(seat, 1)!]!;
          const gate = TRACK[globalCell(seat, LAST_TRACK_STEP)!]!;
          return (
            <g key={seat}>
              <Tile id={id} cell={start} fill={`url(#${id}cell-${color})`} lip={p.line} shine="#fff">
                <circle cx="20" cy="19" r="13" fill="#FFF8E9" /><circle cx="20" cy="19" r="13" fill="none" stroke={p.c} strokeWidth="2" />
                <g transform={`translate(20 19) rotate(${angleOf(start, next)})`}><path d="M-6-6L1 0-6 6M1-6L8 0 1 6" fill="none" stroke={p.b} strokeWidth="3.600" strokeLinecap="round" strokeLinejoin="round" /></g>
              </Tile>
              {lane.map((cell, i) => (
                <Tile key={i} id={id} cell={cell} fill={`url(#${id}cell-${color})`} lip={p.line} shine="#fff">
                  <g transform={`translate(20 19) rotate(${angleOf(gate, lane[0]!)})`} opacity={0.34 + i * 0.09}><path d="M-4.500-7L3.500 0-4.500 7" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></g>
                </Tile>
              ))}
              {/* the square where this colour turns off the track */}
              <g transform={`translate(${gate.col * U + 20} ${gate.row * U + 19}) rotate(${angleOf(gate, lane[0]!)})`}><path d="M-12 0H5M-2-8L7 0-2 8" fill="none" stroke={theme === 'midnight' ? p.a : p.b} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></g>
            </g>
          );
        })}
        {SEATS.map((seat) => <Base key={seat} id={id} seat={seat} t={t} />)}
        <Centre id={id} t={t} />
      </g>
    </svg>
  );
});

/**
 * Board object. Fills the width of its parent and stays square; `children` cover the 15 x 15 field exactly
 * (that is where <TokenLayer> goes), so nothing in here needs to re-render while tokens move.
 */
export function Board({ theme, children, shadow = true, className }: { theme: BoardThemeId; children?: ReactNode; shadow?: boolean; className?: string }) {
  return (
    <div className={className} style={{ position: 'relative', width: '100%', aspectRatio: '1 / 1' }}>
      {shadow && <div aria-hidden="true" style={{ position: 'absolute', inset: '3% 1.500% -1%', borderRadius: '7%', boxShadow: '0 28px 50px 6px rgb(0 0 0 / .45), 0 6px 14px rgb(0 0 0 / .35)' }} />}
      <BoardArt theme={theme} />
      <div style={{ position: 'absolute', inset: `${BOARD_FRAME * 100}%` }}>{children}</div>
    </div>
  );
}

/** Steps of a seat's private lane, exported for the rules illustrations. */
export const laneCell = (seat: Seat, steps: number): Cell => HOME_LANES[seat]![steps - FIRST_LANE_STEP]!;
