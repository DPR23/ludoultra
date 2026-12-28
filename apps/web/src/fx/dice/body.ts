import type { DieValue } from '@ludo/engine';

/**
 * The die as a thrown object: orientation, spin, height. Framework- and DOM-free; the component calls `step(dt)` once per
 * frame and draws what it reads. Axes follow CSS: x right, y down, z towards the viewer. Lengths are in die-box sizes.
 */
export type Quat = readonly [w: number, x: number, y: number, z: number];
export type Vec = readonly [x: number, y: number, z: number];

export const multiply = (a: Quat, b: Quat): Quat => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
export function normalize(q: Quat): Quat {
  const n = Math.hypot(...q) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}
export function turn(axis: Vec, radians: number): Quat {
  const n = Math.hypot(...axis) || 1;
  const s = Math.sin(radians / 2) / n;
  return [Math.cos(radians / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}
const conjugate = (q: Quat): Quat => [q[0], -q[1], -q[2], -q[3]];

/** Column vectors of the rotation: where the die's own x, y and z axes point on screen. */
export function axes(q: Quat): readonly [Vec, Vec, Vec] {
  const [w, x, y, z] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
}

const DEG = Math.PI / 180;
/** Opposite faces add up to seven. Each entry is the outward normal of that face in the die's own frame. */
export const FACE_NORMALS: Readonly<Record<DieValue, Vec>> = {
  1: [0, 0, 1], 6: [0, 0, -1], 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 1, 0], 4: [0, -1, 0],
};
/** Turns the given face towards the viewer. */
const TO_FRONT: Readonly<Record<DieValue, Quat>> = {
  1: [1, 0, 0, 0], 6: turn([0, 1, 0], Math.PI), 2: turn([0, 1, 0], -Math.PI / 2), 5: turn([0, 1, 0], Math.PI / 2),
  3: turn([1, 0, 0], Math.PI / 2), 4: turn([1, 0, 0], -Math.PI / 2),
};
/** Seen from above the board: the value looks up at the player, the near side and the right side show their edge. */
const TILT = multiply(turn([1, 0, 0], 25 * DEG), turn([0, 1, 0], -15 * DEG));

/** Resting orientation: `value` up, turned by a quarter `quarter` times and by a small `yaw` so no two throws lie the same. */
export function restPose(value: DieValue, quarter = 0, yaw = 0): Quat {
  return normalize(multiply(TILT, multiply(turn([0, 0, 1], quarter * Math.PI / 2 + yaw), TO_FRONT[value])));
}

/** Which face looks at the viewer the most. */
export function faceUp(q: Quat): DieValue {
  const [ax, ay, az] = axes(q);
  let best: DieValue = 1;
  let most = -Infinity;
  for (const v of [1, 2, 3, 4, 5, 6] as const) {
    const [x, y, z] = FACE_NORMALS[v];
    const facing = ax[2] * x + ay[2] * y + az[2] * z;
    if (facing > most) { most = facing; best = v; }
  }
  return best;
}

const GRAVITY = 15;
const CROUCH_S = 0.07;
/** The final drop: the value is up by the time the die touches the board. */
export const DROP_S = 0.1;
const STIFFNESS = 30 ** 2;
const DAMPING = 2 * 0.42 * 30;

type Mode = 'rest' | 'crouch' | 'tumble' | 'settle';

export class DieBody {
  q: Quat;
  /** Height above the board, sideways drift, and squash (1 = none, <1 flattened). */
  h = 0;
  drift = 0;
  squash = 1;
  private spin: Vec = [0, 0, 0];
  private vh = 0;
  private squashV = 0;
  private target: Quat;
  private mode: Mode = 'rest';
  private clock = 0;
  private bounces = 0;

  constructor(value: DieValue, private readonly random: () => number = Math.random) {
    this.target = restPose(value, 0, -0.05);
    this.q = this.target;
  }

  get resting(): boolean { return this.mode === 'rest'; }
  get tumbling(): boolean { return this.mode === 'crouch' || this.mode === 'tumble'; }

  /** Winds up and leaps. Keeps bouncing until `land`. */
  throwUp(): void {
    if (this.tumbling) return;
    this.mode = 'crouch';
    this.clock = 0;
  }

  /** Comes down showing `value`. */
  land(value: DieValue): void {
    const ahead = this.advance(this.q, this.spin, 0.05);
    const yaw = (this.random() - 0.5) * 0.3;
    // Of the four ways to show the value, take the one the tumble is already heading for.
    let best = restPose(value, 0, yaw);
    let closest = -1;
    for (let quarter = 0; quarter < 4; quarter++) {
      const pose = restPose(value, quarter, yaw);
      const same = Math.abs(ahead[0] * pose[0] + ahead[1] * pose[1] + ahead[2] * pose[2] + ahead[3] * pose[3]);
      if (same > closest) { closest = same; best = pose; }
    }
    this.target = best;
    if (this.mode === 'rest') { this.h = Math.max(this.h, 0.16); }
    this.mode = 'settle';
    this.clock = 0;
    this.bounces = 0;
    this.vh = 0.5 * GRAVITY * DROP_S - this.h / DROP_S;
    this.spin = [this.spin[0] * 0.7, this.spin[1] * 0.7, this.spin[2] * 0.7];
  }

  /** Shows `value` at once. */
  place(value: DieValue): void {
    this.target = restPose(value, 0, -0.05);
    this.rest();
  }

  private rest(): void {
    this.q = this.target;
    this.h = 0; this.vh = 0; this.drift = 0; this.squash = 1; this.squashV = 0;
    this.spin = [0, 0, 0];
    this.mode = 'rest';
  }

  /** Advances the motion. Returns false once the die lies still. */
  step(dt: number): boolean {
    if (this.mode === 'rest') return false;
    // Back from a hidden tab: nothing worth watching is left of this throw.
    if (dt > 0.3) { if (this.mode === 'settle') this.rest(); return this.mode === 'settle' || this.tumbling; }
    for (let left = Math.min(dt, 0.05); left > 1e-6 && !this.resting;) {
      const slice = Math.min(left, 0.004);
      this.advanceSlice(slice);
      left -= slice;
    }
    return !this.resting;
  }

  private advanceSlice(dt: number): void {
    this.clock += dt;
    if (this.mode === 'crouch') {
      this.squash = 1 - 0.16 * Math.sin((Math.min(1, this.clock / CROUCH_S) * Math.PI) / 2);
      if (this.clock >= CROUCH_S) {
        this.mode = 'tumble';
        this.vh = 3.7 + this.random() * 0.5;
        this.kick(19);
        this.squash = 1.08;
      }
      return;
    }

    this.vh -= GRAVITY * dt;
    this.h += this.vh * dt;
    if (this.h <= 0) this.touchDown();

    this.squashV += ((1 - this.squash) * 1400 - this.squashV * 42) * dt;
    this.squash += this.squashV * dt;
    this.drift += (Math.sin(this.clock * 7) * (this.mode === 'tumble' ? 0.07 : 0) - this.drift) * Math.min(1, dt * 14);

    if (this.mode === 'settle') {
      const e = this.errorVector();
      this.spin = [
        this.spin[0] + (STIFFNESS * e[0] - DAMPING * this.spin[0]) * dt,
        this.spin[1] + (STIFFNESS * e[1] - DAMPING * this.spin[1]) * dt,
        this.spin[2] + (STIFFNESS * e[2] - DAMPING * this.spin[2]) * dt,
      ];
      const still = Math.hypot(...e) < 0.006 && Math.hypot(...this.spin) < 0.12 && this.h === 0 && Math.abs(this.squash - 1) < 0.004;
      if (still || this.clock > 1.2) { this.rest(); return; }
    }
    this.q = this.advance(this.q, this.spin, dt);
  }

  private touchDown(): void {
    const impact = -this.vh;
    this.h = 0;
    if (this.mode === 'tumble') {
      this.vh = Math.max(2.1, impact * 0.5);
      this.kick(15 + this.random() * 5);
      this.squashV -= Math.min(5, impact);
      return;
    }
    this.bounces++;
    this.squashV -= Math.min(4.5, impact * 1.4);
    this.vh = this.bounces === 1 ? 0.95 : this.bounces === 2 ? 0.42 : 0;
    // The first contact knocks the die off its pose a little; the spring brings it back: the wobble.
    if (this.bounces === 1) this.spin = [this.spin[0] + 2.4 * (this.random() - 0.2), this.spin[1] - 2.2 * this.random(), this.spin[2] + 2.6 * (this.random() - 0.5)];
  }

  /** New spin after a push: mostly end over end, the axis wandering from bounce to bounce. */
  private kick(speed: number): void {
    const heading = this.random() * Math.PI * 2;
    this.spin = [Math.cos(heading) * speed, Math.sin(heading) * speed, (this.random() - 0.5) * speed * 0.8];
  }

  /** Shortest rotation from here to the target, as axis times angle in screen space. */
  private errorVector(): Vec {
    let [w, x, y, z] = multiply(this.target, conjugate(this.q));
    if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
    const s = Math.hypot(x, y, z);
    if (s < 1e-6) return [0, 0, 0];
    const k = (2 * Math.atan2(s, w)) / s;
    return [x * k, y * k, z * k];
  }

  private advance(q: Quat, spin: Vec, dt: number): Quat {
    const speed = Math.hypot(...spin);
    return speed < 1e-6 ? q : normalize(multiply(turn(spin, speed * dt), q));
  }
}
