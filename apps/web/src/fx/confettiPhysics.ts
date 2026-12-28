/** Paper in air: heavy drag along the flat side, little along the edge, so pieces swing and flutter instead of falling like stones. */
export interface Piece {
  x: number; y: number; vx: number; vy: number;
  /** rotation in the plane, and tumbling around the paper's own axis */
  angle: number; spin: number; roll: number; rollSpeed: number;
  sway: number; swaySpeed: number;
  size: number; shape: 'paper' | 'petal' | 'dot' | 'ribbon'; color: string; back: string;
  /** seconds until it appears */
  wait: number;
}
export interface Stage { width: number; height: number }

const GRAVITY = 1150;
const TERMINAL = 210;

function shade(hex: string): string {
  const n = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!n) return hex;
  const v = parseInt(n, 16);
  const d = (c: number): number => Math.round(c * 0.68);
  return `rgb(${d(v >> 16)} ${d((v >> 8) & 255)} ${d(v & 255)})`;
}

/** Two cannons in the lower corners and a light shower from above. */
export function launch(stage: Stage, colors: readonly string[], random: () => number = Math.random): Piece[] {
  const { width, height } = stage;
  const count = Math.round(Math.min(190, 70 + (width * height) / 9000));
  const reach = Math.sqrt(2 * GRAVITY * height) * 1.12;
  return Array.from({ length: count }, (_, i): Piece => {
    const group = i % 5;
    const color = colors[Math.floor(random() * colors.length)] ?? '#FFAE0D';
    const base = {
      angle: random() * Math.PI * 2, spin: (random() - 0.5) * 9, roll: random() * Math.PI * 2, rollSpeed: 5 + random() * 9,
      sway: random() * Math.PI * 2, swaySpeed: 1.6 + random() * 2.4, size: 6 + random() * 6, color, back: shade(color),
      shape: (['paper', 'paper', 'petal', 'dot', 'ribbon'] as const)[Math.floor(random() * 5)]!,
    };
    if (group === 4) return { ...base, x: random() * width, y: -20 - random() * height * 0.2, vx: (random() - 0.5) * 60, vy: 60 + random() * 80, wait: 0.3 + random() * 1.6 };
    const left = group % 2 === 0;
    const lean = (0.12 + random() * 0.5) * (left ? 1 : -1);
    const speed = reach * (0.62 + random() * 0.5);
    return { ...base, x: left ? -8 : width + 8, y: height * (0.86 + random() * 0.1), vx: Math.sin(lean) * speed, vy: -Math.cos(lean) * speed, wait: (group < 2 ? 0 : 0.5) + random() * 0.14 };
  });
}

/** Moves every piece; drops those that left the stage. Returns the survivors. */
export function drift(pieces: readonly Piece[], stage: Stage, dt: number): Piece[] {
  const alive: Piece[] = [];
  for (const p of pieces) {
    if (p.wait > 0) { p.wait -= dt; alive.push(p); continue; }
    // Broadside paper catches the air: drag follows how flat it lies.
    const flat = 0.35 + 0.65 * Math.abs(Math.cos(p.roll));
    p.sway += p.swaySpeed * dt;
    p.vx += (Math.cos(p.sway) * 70 * flat - p.vx * 1.7) * dt;
    p.vy += GRAVITY * dt;
    if (p.vy > 0) p.vy -= (p.vy - TERMINAL / (0.6 + flat * 0.7)) * Math.min(1, (3.2 + flat * 5) * dt) + GRAVITY * dt * 0.55 * flat;
    else p.vy -= p.vy * 0.55 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
    p.roll += p.rollSpeed * dt;
    if (p.y < stage.height + 30 && p.x > -80 && p.x < stage.width + 80) alive.push(p);
  }
  return alive;
}
