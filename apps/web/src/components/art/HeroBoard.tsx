import { TRACK, pointFor, type Color, type Point, type Seat } from '@ludo/engine';
import type { BoardThemeId, TokenSkinId } from '@ludo/shared';
import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useReducedMotion } from '../../stores/settings';
import { BOARD_FRAME, BoardArt } from '../board/Board';
import { BOARD_THEME_SPECS } from '../board/themes';
import { TokenArt } from './TokenArt';
import { DieArt } from './Trinkets';

/** Camera of the table-top scene. Lengths are fractions of the scene width, so it scales as one picture. */
const TILT = 54, TURN = -38, LENS = 1.9, SIDE = 0.68;
const rad = (d: number) => (d * Math.PI) / 180;

/** Where a board point (cell units, 0..15) lands on screen, relative to the board's centre, and how big things are there. */
function project(p: Point, lift = 0): { x: number; y: number; scale: number } {
  const inner = SIDE * (1 - 2 * BOARD_FRAME);
  const u = (p.x / 15 - 0.5) * inner, v = (p.y / 15 - 0.5) * inner;
  const c = Math.cos(rad(TURN)), s = Math.sin(rad(TURN));
  const x = u * c - v * s, y = u * s + v * c;
  const f = LENS / (LENS - (y * Math.sin(rad(TILT)) + lift * Math.cos(rad(TILT))));
  return { x: x * f, y: (y * Math.cos(rad(TILT)) - lift * Math.sin(rad(TILT))) * f, scale: f };
}
const plane = (depth: number) => `perspective(${LENS * 100}cqw) rotateX(${TILT}deg) rotateZ(${TURN}deg) translateZ(${-depth}cqw)`;
const cq = (n: number) => `${(n * 100).toFixed(3)}cqw`;

function Standing({ at, size, children, moving }: { at: Point; size: number; children: ReactNode; moving?: boolean }) {
  const p = project(at);
  const w = size * p.scale;
  return (
    <div
      style={{
        position: 'absolute', left: `calc(50% + ${cq(p.x - w / 2)})`, top: `calc(var(--cy) + ${cq(p.y - (w * 1.25 * 70) / 80)})`, width: cq(w), height: cq(w * 1.25),
        zIndex: Math.round(500 + p.y * 400), transition: moving ? 'left 260ms linear, top 260ms linear' : undefined,
      }}
    >
      <div aria-hidden="true" style={{ position: 'absolute', left: '4%', right: '-34%', bottom: '3%', height: '19%', borderRadius: '50%', background: 'radial-gradient(closest-side, rgb(0 0 0 / .5), transparent)' }} />
      {children}
    </div>
  );
}

/** A die resting on the table beside the board, placed in scene fractions from the board's centre. */
function Die({ x, y, size, faces, turn }: { x: number; y: number; size: number; faces: [number, number, number]; turn: number }) {
  return (
    <div style={{ position: 'absolute', left: `calc(50% + ${cq(x - size / 2)})`, top: `calc(var(--cy) + ${cq(y - size / 2)})`, width: cq(size), height: cq(size), zIndex: 900 }}>
      <div style={{ position: 'absolute', left: '6%', right: '-40%', bottom: '-6%', height: '38%', borderRadius: '50%', background: 'radial-gradient(closest-side, rgb(0 0 0 / .55), transparent)' }} />
      <div style={{ position: 'absolute', inset: 0, transform: `rotate(${turn}deg)` }}><DieArt top={faces[0]} left={faces[1]} right={faces[2]} /></div>
    </div>
  );
}

const PLACED: { seat: Seat; color: Color; at: Point }[] = [
  ...([1, 2, 3] as const).map((t) => ({ seat: 0 as Seat, color: 'red' as const, at: pointFor(0, t, -1) })),
  { seat: 1, color: 'green', at: pointFor(1, 0, -1) }, { seat: 1, color: 'green', at: pointFor(1, 2, -1) }, { seat: 1, color: 'green', at: pointFor(1, 1, 21) }, { seat: 1, color: 'green', at: pointFor(1, 3, 53) },
  { seat: 2, color: 'yellow', at: pointFor(2, 0, -1) }, { seat: 2, color: 'yellow', at: pointFor(2, 3, -1) }, { seat: 2, color: 'yellow', at: pointFor(2, 1, 30) },
  { seat: 3, color: 'blue', at: pointFor(3, 1, -1) }, { seat: 3, color: 'blue', at: pointFor(3, 3, -1) }, { seat: 3, color: 'blue', at: pointFor(3, 0, 8) }, { seat: 3, color: 'blue', at: pointFor(3, 2, 54) },
];

/** One red pawn keeps strolling round the track: a few hops, a pause, a few more. */
function Stroller({ skin, size }: { skin: TokenSkinId; size: number }) {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(3);
  useEffect(() => {
    if (reduced) return;
    let left = 4, timer = 0;
    const tick = () => {
      if (document.visibilityState === 'visible') setStep((s) => (s + 1) % TRACK.length);
      left--;
      const rest = left <= 0;
      if (rest) left = 2 + Math.floor(Math.random() * 5);
      timer = window.setTimeout(tick, rest ? 1500 : 330);
    };
    timer = window.setTimeout(tick, 1200);
    return () => window.clearTimeout(timer);
  }, [reduced]);
  const cell = TRACK[step]!;
  return (
    <Standing at={{ x: cell.col + 0.5, y: cell.row + 0.5 }} size={size} moving>
      <div key={step} className="hero-hop" style={{ width: '100%', height: '100%' }}><TokenArt color="red" skin={skin} /></div>
    </Standing>
  );
}

/** The board on its table, seen from a player's chair. `cy` is the vertical position of its centre. */
export const HeroBoard = memo(function HeroBoard({ theme = 'classic', skin = 'classic', className, style, cy = '50%', live = true }: {
  theme?: BoardThemeId; skin?: TokenSkinId; className?: string; style?: CSSProperties; cy?: string; live?: boolean;
}) {
  const t = BOARD_THEME_SPECS[theme];
  const size = 0.066;
  const face: CSSProperties = { position: 'absolute', left: `calc(50% - ${cq(SIDE / 2)})`, top: `calc(var(--cy) - ${cq(SIDE / 2)})`, width: cq(SIDE), height: cq(SIDE), borderRadius: '6.500%' };
  const slab = useMemo(() => Array.from({ length: 9 }, (_, i) => i * 0.42 + 0.3).reverse(), []);
  return (
    <div className={className} style={{ containerType: 'inline-size', position: 'relative', '--cy': cy, ...style } as CSSProperties} aria-hidden="true">
      <div style={{ position: 'absolute', inset: 0 }}>
        <div style={{ ...face, transform: `${plane(6)} translate(3%, 5%) scale(1.04)`, background: 'rgb(0 0 0 / .55)', filter: 'blur(2.6cqw)' }} />
        {slab.map((d, i) => <div key={d} style={{ ...face, transform: plane(d), background: i < 2 ? t.frame.edge : t.frame.c }} />)}
        <div style={{ ...face, transform: plane(0) }}><BoardArt theme={theme} /></div>
        {PLACED.map((p, i) => <Standing key={i} at={p.at} size={size}><TokenArt color={p.color} skin={skin} /></Standing>)}
        <Die x={-0.275} y={0.225} size={0.092} faces={[6, 5, 3]} turn={-10} /><Die x={0.29} y={0.235} size={0.105} faces={[1, 4, 2]} turn={9} />
        {live && <Stroller skin={skin} size={size} />}
      </div>
    </div>
  );
});
