import { HOME, YARD, pointFor } from '@ludo/engine';
import type { DisplayToken } from './types';
import { isStageToken, keyOf } from './stage';
import type { TokenKey } from './stage';

/** Where a token is drawn: centre in cell units (0..15), size factor and paint order. */
export interface Placement { x: number; y: number; scale: number; z: number; /** Tokens sharing the square, itself included. */ count: number }

type Spot = readonly [dx: number, dy: number];
interface Fan { scale: number; spots: readonly Spot[] }

/** Hand-placed fans for the common cases; back row first, so later spots overlap earlier ones naturally. */
const FANS: Readonly<Record<number, Fan>> = {
  1: { scale: 1, spots: [[0, 0]] },
  2: { scale: 0.8, spots: [[-0.21, 0], [0.21, 0]] },
  3: { scale: 0.71, spots: [[0, -0.17], [-0.25, 0.1], [0.25, 0.1]] },
  4: { scale: 0.64, spots: [[-0.23, -0.17], [0.23, -0.17], [-0.23, 0.14], [0.23, 0.14]] },
};

/** Up to 16 tokens can share one safe square: rows of three or four, shrinking as they grow. */
function grid(count: number): Fan {
  const cols = count <= 9 ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const spots: Spot[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const dx = ((i % cols) - (inRow - 1) / 2) * (0.84 / cols);
    const dy = rows === 1 ? 0 : (row / (rows - 1) - 0.5) * 0.52;
    spots.push([dx, dy]);
  }
  return { scale: cols === 3 ? 0.54 : 0.44, spots };
}
const fanFor = (count: number): Fan => FANS[count] ?? grid(count);

const YARD_SCALE = 1.22;
const HOME_SCALE = 0.66;
/** A square with a choice on it opens wider, so each piece is easy to hit. */
const CHOICE_SPREAD = 1.3;

/** Pure: display tokens in, placement for each one out. Airborne tokens keep the middle of their square. */
export function stackLayout(tokens: readonly DisplayToken[]): Map<TokenKey, Placement> {
  const out = new Map<TokenKey, Placement>();
  const squares = new Map<string, DisplayToken[]>();
  for (const t of tokens) {
    const p = pointFor(t.seat, t.token, t.steps);
    const airborne = isStageToken(t) && t.airborne;
    if (t.steps === YARD || t.steps >= HOME || airborne) {
      const scale = t.steps === YARD ? YARD_SCALE : t.steps >= HOME ? HOME_SCALE : 1;
      out.set(keyOf(t), { ...p, scale, z: Math.round(p.y * 10) + (airborne ? 400 : t.movable ? 200 : 0), count: 1 });
    } else {
      const id = `${p.x},${p.y}`;
      const square = squares.get(id);
      if (square) square.push(t); else squares.set(id, [t]);
    }
  }
  for (const square of squares.values()) {
    // Same colours stand together, whatever order they arrived in.
    square.sort((a, b) => a.seat - b.seat || a.token - b.token);
    const fan = fanFor(square.length);
    const spread = square.length <= 4 && square.filter((t) => t.movable).length > 1 ? CHOICE_SPREAD : 1;
    square.forEach((t, i) => {
      const p = pointFor(t.seat, t.token, t.steps);
      const [dx, dy] = fan.spots[i]!;
      const y = p.y + dy * spread;
      out.set(keyOf(t), { x: p.x + dx * spread, y, scale: fan.scale, z: Math.round(y * 10) + (t.movable ? 200 : 0), count: square.length });
    });
  }
  return out;
}

export interface HitBox { /** Half size in px. */ half: number; /** CSS polygon in px, relative to the box, or null when nothing overlaps. */ clip: string | null }

/**
 * Touch areas are at least `min` px wide even on a 23 px cell, so neighbours overlap. Each area is cut along the line
 * halfway to every other movable token (a Voronoi cell), which keeps all of them tappable at their centre.
 */
export function hitBoxes(centres: readonly { x: number; y: number }[], cellPx: number, min = 44): HitBox[] {
  const half = Math.max(min, cellPx * 1.15) / 2;
  return centres.map((c, i) => {
    let poly: [number, number][] = [[-half, -half], [half, -half], [half, half], [-half, half]];
    let cut = false;
    centres.forEach((o, j) => {
      if (i === j) return;
      const nx = (o.x - c.x) * cellPx;
      const ny = (o.y - c.y) * cellPx;
      const dist = Math.hypot(nx, ny);
      if (dist < 1 || (Math.abs(nx) >= half * 2 || Math.abs(ny) >= half * 2)) return;
      const next = clipHalfPlane(poly, nx / dist, ny / dist, dist / 2);
      if (next.length >= 3) { poly = next; cut = true; }
    });
    return { half, clip: cut ? `polygon(${poly.map(([x, y]) => `${(x + half).toFixed(1)}px ${(y + half).toFixed(1)}px`).join(', ')})` : null };
  });
}

/** Keeps the part of a convex polygon where p . n <= d. */
function clipHalfPlane(poly: [number, number][], nx: number, ny: number, d: number): [number, number][] {
  const out: [number, number][] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    const da = a[0] * nx + a[1] * ny - d;
    const db = b[0] * nx + b[1] * ny - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}
