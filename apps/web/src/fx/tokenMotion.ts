import type { MotionKind } from './stage';

/**
 * Keyframes for one token. Three nested parts move separately: `ground` (position on the board), `lift` (height, squash,
 * spin of the piece) and `shadow` (stays on the board, shrinks while the piece is up). Only transform and opacity.
 * Lengths use `cqw`, a hundredth of the board's width, so a resize in mid-air changes nothing.
 */
export interface Spot { x: number; y: number }
export interface TokenFrames { ground: Keyframe[]; lift: Keyframe[]; shadow: Keyframe[] }

export const CELL = 100 / 15;
const cq = (cells: number): string => `${(cells * CELL).toFixed(3)}cqw`;
/** Tokens are one-cell boxes, positioned by their centre. */
export const at = (p: Spot): string => `translate3d(${cq(p.x - 0.5)}, ${cq(p.y - 0.5)}, 0)`;

/** The origin is the foot. `pivot` moves the centre of rotation up the piece, for spins. Same function list everywhere, so frames interpolate. */
function lift(height: number, sx: number, sy: number, turn = 0, pivot = 0): string {
  return `translateY(${cq(-height - pivot)}) rotate(${turn}deg) translateY(${cq(pivot)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

function hop(from: Spot, to: Spot): TokenFrames {
  const lean = Math.sign(to.x - from.x) * 5;
  return {
    ground: [{ transform: at(from), easing: 'cubic-bezier(.3,.05,.6,.95)' }, { transform: at(to) }],
    lift: [
      { transform: lift(0, 1.13, 0.84), easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: lift(0.42, 0.93, 1.1, lean), offset: 0.28, easing: 'cubic-bezier(.3,.6,.5,1)' },
      { transform: lift(0.56, 0.98, 1.03, lean * 0.6), offset: 0.52, easing: 'cubic-bezier(.5,0,.8,.4)' },
      { transform: lift(0.3, 0.94, 1.09, 0), offset: 0.82, easing: 'cubic-bezier(.5,.2,.8,.6)' },
      { transform: lift(0, 1.13, 0.84) },
    ],
    shadow: shadowUnder(0.62, 0.5),
  };
}

function shadowUnder(scale: number, opacity: number, up = 0.45, down = 0.55): Keyframe[] {
  return [
    { transform: 'scale(1)', opacity: 1, easing: 'ease-out' },
    { transform: `scale(${scale})`, opacity, offset: up },
    { transform: `scale(${scale})`, opacity, offset: down, easing: 'ease-in' },
    { transform: 'scale(1)', opacity: 1 },
  ];
}

/** Crouch, spring out of the yard, land on the start square. */
function release(from: Spot, to: Spot): TokenFrames {
  const lean = Math.sign(to.x - from.x) * 14;
  return {
    ground: [
      { transform: at(from), offset: 0 },
      { transform: at(from), offset: 0.2, easing: 'cubic-bezier(.3,.1,.6,.95)' },
      { transform: at(to), offset: 1 },
    ],
    lift: [
      { transform: lift(0, 1, 1), easing: 'ease-out' },
      { transform: lift(0, 1.24, 0.68), offset: 0.18, easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: lift(1.05, 0.84, 1.22, lean), offset: 0.42, easing: 'cubic-bezier(.2,.6,.5,1)' },
      { transform: lift(1.35, 0.98, 1.04, lean * 0.4), offset: 0.6, easing: 'cubic-bezier(.6,0,.9,.5)' },
      { transform: lift(0, 0.9, 1.14), offset: 0.97 },
      { transform: lift(0, 1.13, 0.84) },
    ],
    shadow: [
      { transform: 'scale(1.1)', opacity: 1 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.18, easing: 'ease-out' },
      { transform: 'scale(.42)', opacity: 0.35, offset: 0.6, easing: 'ease-in' }, { transform: 'scale(1)', opacity: 1 },
    ],
  };
}

/** One leap that winds around the centre and drops into the triangle. */
function home(from: Spot, to: Spot): TokenFrames {
  const STEPS = 14;
  const start = Math.atan2(from.y - to.y, from.x - to.x);
  const radius = Math.hypot(from.x - to.x, from.y - to.y);
  const ground: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const eased = 1 - (1 - t) ** 1.7;
    const angle = start + eased * Math.PI * 2;
    const r = radius * (1 - eased) + Math.sin(t * Math.PI) * 0.5;
    ground.push({ transform: at({ x: to.x + Math.cos(angle) * r, y: to.y + Math.sin(angle) * r }), offset: t });
  }
  return {
    ground,
    lift: [
      { transform: lift(0, 1.16, 0.8), easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: lift(0.95, 0.9, 1.14, 0), offset: 0.3, easing: 'ease-in-out' },
      { transform: lift(1.25, 1, 1, 10), offset: 0.55, easing: 'cubic-bezier(.6,0,.9,.5)' },
      { transform: lift(0, 0.88, 1.16, 0), offset: 0.95 },
      { transform: lift(0, 1.18, 0.78) },
    ],
    shadow: shadowUnder(0.45, 0.35, 0.4, 0.6),
  };
}

/** Flattened by the hit, then flung home along a curve, spinning. */
function captured(from: Spot, to: Spot): TokenFrames {
  const HIT = 0.2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  const bend = Math.min(2.2, distance * 0.24) * (dx * dy >= 0 ? 1 : -1);
  const spin = dx >= 0 ? 1 : -1;
  const height = Math.min(2.6, 1 + distance * 0.17);
  const ground: Keyframe[] = [
    { transform: at(from), offset: 0 },
    { transform: at({ x: from.x - 0.07, y: from.y + 0.02 }), offset: HIT * 0.35 },
    { transform: at({ x: from.x + 0.07, y: from.y }), offset: HIT * 0.7 },
  ];
  const lifts: Keyframe[] = [
    { transform: lift(0, 1, 1), offset: 0, easing: 'cubic-bezier(.1,.9,.3,1)' },
    { transform: lift(0, 1.42, 0.42), offset: HIT * 0.4, easing: 'ease-in-out' },
    { transform: lift(0, 1.3, 0.55), offset: HIT, easing: 'ease-in' },
  ];
  const STEPS = 12;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const go = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
    const side = Math.sin(go * Math.PI) * bend;
    const offset = mix(HIT, 0.93, t);
    ground.push({ transform: at({ x: from.x + dx * go - (dy / distance) * side, y: from.y + dy * go + (dx / distance) * side }), offset });
    if (i > 0) lifts.push({ transform: lift(Math.sin(Math.min(1, go) * Math.PI) * height, mix(0.92, 1, t), mix(1.1, 1, t), go * 720 * spin, 0.45), offset });
  }
  ground.push({ transform: at(to), offset: 1 });
  lifts.push({ transform: lift(0, 1.22, 0.74, 720 * spin, 0.45), offset: 0.96 }, { transform: lift(0, 1, 1, 720 * spin, 0.45), offset: 1 });
  return {
    ground, lift: lifts,
    shadow: [
      { transform: 'scale(1)', opacity: 1, offset: 0 }, { transform: 'scale(1.2)', opacity: 1, offset: HIT },
      { transform: 'scale(.4)', opacity: 0.25, offset: 0.55 }, { transform: 'scale(1)', opacity: 1, offset: 0.94 }, { transform: 'scale(1)', opacity: 1, offset: 1 },
    ],
  };
}

function recall(from: Spot, to: Spot): TokenFrames {
  return {
    ground: [{ transform: at(from), easing: 'cubic-bezier(.5,0,.2,1)' }, { transform: at(to) }],
    lift: [
      { transform: lift(0, 1, 1), opacity: 1 }, { transform: lift(0.3, 0.7, 0.7), opacity: 0.35, offset: 0.5 }, { transform: lift(0, 1, 1), opacity: 1 },
    ],
    shadow: shadowUnder(0.5, 0.2),
  };
}

function glide(from: Spot, to: Spot): TokenFrames {
  const flat: Keyframe[] = [{ transform: 'none' }, { transform: 'none' }];
  return { ground: [{ transform: at(from), easing: 'cubic-bezier(.45,0,.35,1)' }, { transform: at(to) }], lift: flat, shadow: flat };
}

function fade(_from: Spot, to: Spot): TokenFrames {
  const appear: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
  return { ground: [{ transform: at(to) }, { transform: at(to) }], lift: appear, shadow: appear };
}

const BUILD: Readonly<Record<MotionKind, (from: Spot, to: Spot) => TokenFrames>> = { hop, release, home, captured, recall, glide, fade };
export function tokenFrames(kind: MotionKind, from: Spot, to: Spot): TokenFrames { return BUILD[kind](from, to); }

/** Follow-through after the last touch-down. */
export const LANDING: Keyframe[] = [
  { transform: lift(0, 1.16, 0.8), easing: 'cubic-bezier(.2,.7,.3,1)' },
  { transform: lift(0.09, 0.95, 1.08), offset: 0.4, easing: 'ease-in-out' },
  { transform: lift(0, 1.04, 0.95), offset: 0.72, easing: 'ease-in-out' },
  { transform: lift(0, 1, 1) },
];
