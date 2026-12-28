import { axes } from './body';
import type { Quat, Vec } from './body';

/**
 * Outline of a cube with ball-rounded edges and corners, seen without perspective: the hull of its eight corner balls.
 * Six flat faces alone leave see-through notches at every corner; this shape sits behind them as the solid body.
 */
export interface Shape { /** half edge */ half: number; radius: number }

const CORNERS: readonly Vec[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Vec => [x, y, z])));

export function silhouette(q: Quat, { half, radius }: Shape): string {
  const [ax, ay, az] = axes(q);
  const inner = half - radius;
  const hull = convexHull(CORNERS.map(([cx, cy, cz]) => ({
    x: (ax[0] * cx + ay[0] * cy + az[0] * cz) * inner,
    y: (ax[1] * cx + ay[1] * cy + az[1] * cz) * inner,
  })));
  const r = radius.toFixed(2);
  const sides = hull.map((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Clockwise on a y-down screen: the outside is on the left of the direction of travel.
    const nx = ((b.y - a.y) / len) * radius;
    const ny = (-(b.x - a.x) / len) * radius;
    return { from: `${(a.x + nx).toFixed(2)} ${(a.y + ny).toFixed(2)}`, to: `${(b.x + nx).toFixed(2)} ${(b.y + ny).toFixed(2)}` };
  });
  const arcs = sides.map(({ to }, i) => `L${to}A${r} ${r} 0 0 1 ${sides[(i + 1) % sides.length]!.from}`);
  return `M${sides[0]!.from}${arcs.join('')}Z`;
}

/** Andrew's monotone chain, clockwise on a y-down screen. */
export function convexHull<T extends { x: number; y: number }>(points: readonly T[]): T[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: T[]): T[] => {
    const out: T[] = [];
    for (const p of list) {
      while (out.length >= 2) {
        const a = out[out.length - 2]!;
        const b = out[out.length - 1]!;
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 1e-9) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
