import { HOME, YARD, pointFor } from '@ludo/engine';
import type { Seat, TokenId } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { DieBody, faceUp, restPose } from '../src/fx/dice/body';
import { convexHull, silhouette } from '../src/fx/dice/silhouette';
import { drift, launch } from '../src/fx/confettiPhysics';
import { levelFills } from '../src/fx/RewardReveal';
import { hitBoxes, stackLayout } from '../src/fx/stackLayout';
import type { StageToken } from '../src/fx/stage';
import { tokenFrames } from '../src/fx/tokenMotion';
import type { DisplayToken } from '../src/fx/types';

const token = (seat: Seat, id: TokenId, steps: number, more: Partial<StageToken> = {}): DisplayToken => ({ seat, token: id, steps, movable: false, motion: null, airborne: false, ...more }) as DisplayToken;
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) / 0x800000; };

describe('stackLayout', () => {
  it('puts a lone token in the middle of its square, larger in the yard, smaller at home', () => {
    const out = stackLayout([token(0, 0, 5), token(0, 1, YARD), token(0, 2, HOME)]);
    expect(out.get('0-0')).toMatchObject({ ...pointFor(0, 0, 5), scale: 1, count: 1 });
    expect(out.get('0-1')).toMatchObject(pointFor(0, 1, YARD));
    expect(out.get('0-1')!.scale).toBeGreaterThan(1);
    expect(out.get('0-2')!.scale).toBeLessThan(1);
  });

  it('fans out every stack size, mixed colours included, without two tokens on one spot or outside the square', () => {
    // Global square 8 is a star: red step 8, green step 47, yellow step 34, blue step 21.
    const all = ([[0, 8], [1, 47], [2, 34], [3, 21]] as const).flatMap(([seat, steps]) => ([0, 1, 2, 3] as const).map((t) => token(seat, t, steps)));
    const centre = pointFor(0, 0, 8);
    for (let n = 2; n <= 16; n++) {
      const out = [...stackLayout(all.slice(0, n)).values()];
      expect(new Set(out.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size).toBe(n);
      for (const p of out) {
        expect(p.count).toBe(n);
        expect(Math.abs(p.x - centre.x)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(p.y - centre.y)).toBeLessThanOrEqual(0.5);
      }
      const gap = Math.min(...out.flatMap((a, i) => out.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
      expect(gap).toBeGreaterThan(0.12);
    }
  });

  it('gives the same picture whatever order the tokens come in', () => {
    const list = [token(2, 1, 34), token(0, 3, 8), token(0, 0, 8), token(3, 2, 21)];
    const a = stackLayout(list);
    const b = stackLayout([...list].reverse());
    for (const [k, v] of a) expect(b.get(k)).toEqual(v);
  });

  it('leaves tokens in flight out of the stack and paints them on top', () => {
    const out = stackLayout([token(0, 0, 8), token(0, 1, 8, { airborne: true }), token(2, 0, 34)]);
    expect(out.get('0-0')!.count).toBe(2);
    expect(out.get('0-1')).toMatchObject({ ...pointFor(0, 1, 8), count: 1 });
    expect(out.get('0-1')!.z).toBeGreaterThan(Math.max(out.get('0-0')!.z, out.get('2-0')!.z));
  });

  it('spreads wider when there is a choice on the square', () => {
    const calm = stackLayout([token(0, 0, 8), token(0, 1, 8)]);
    const choice = stackLayout([token(0, 0, 8, { movable: true }), token(0, 1, 8, { movable: true })]);
    const gap = (m: typeof calm) => m.get('0-1')!.x - m.get('0-0')!.x;
    expect(gap(choice)).toBeGreaterThan(gap(calm));
  });
});

describe('hitBoxes', () => {
  /** Ray casting on the clip polygon, in px relative to the box centre. */
  const inside = (box: ReturnType<typeof hitBoxes>[number], x: number, y: number): boolean => {
    if (Math.abs(x) > box.half || Math.abs(y) > box.half) return false;
    if (!box.clip) return true;
    const pts = [...box.clip.matchAll(/(-?[\d.]+)px (-?[\d.]+)px/g)].map((m) => [Number(m[1]) - box.half, Number(m[2]) - box.half] as const);
    return pts.reduce((hit, [ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]!; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit; }, false);
  };

  it('is at least 44 px on a phone and grows with the board', () => {
    expect(hitBoxes([{ x: 3, y: 3 }], 23)[0]).toEqual({ half: 22, clip: null });
    expect(hitBoxes([{ x: 3, y: 3 }], 60)[0]!.half).toBeGreaterThan(30);
  });

  it('never overlaps, and every token can be hit at its centre, even on neighbouring 23 px squares', () => {
    const centres = [{ x: 3.29, y: 8.5 }, { x: 3.71, y: 8.5 }, { x: 4.5, y: 8.5 }, { x: 4.5, y: 9.5 }];
    const boxes = hitBoxes(centres, 23);
    centres.forEach((c, i) => boxes.forEach((b, j) => expect(inside(b, (c.x - centres[j]!.x) * 23, (c.y - centres[j]!.y) * 23)).toBe(i === j)));
    const rand = seeded(3);
    for (let n = 0; n < 2000; n++) {
      const x = 2 + rand() * 4;
      const y = 7 + rand() * 4;
      expect(centres.filter((c, i) => inside(boxes[i]!, (x - c.x) * 23, (y - c.y) * 23)).length).toBeLessThanOrEqual(1);
    }
  });
});

describe('token keyframes', () => {
  it('start and end where they should, use only transform and opacity, and keep offsets in order', () => {
    for (const kind of ['hop', 'release', 'home', 'captured', 'recall', 'glide', 'fade'] as const) {
      const from = { x: 3.5, y: 8.5 };
      const to = { x: 11, y: 2 };
      const f = tokenFrames(kind, from, to);
      expect(f.ground.at(-1)!.transform).toBe(tokenFrames('fade', from, to).ground.at(-1)!.transform);
      for (const part of [f.ground, f.lift, f.shadow]) {
        for (const k of part) expect(Object.keys(k).filter((p) => !['transform', 'opacity', 'offset', 'easing'].includes(p))).toEqual([]);
        const offsets = part.map((k) => k.offset).filter((o): o is number => typeof o === 'number');
        expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
        expect(offsets.every((o) => o >= 0 && o <= 1)).toBe(true);
      }
      expect(JSON.stringify(f)).not.toContain('NaN');
    }
  });
});

describe('the die', () => {
  it('rests with the right face up in every pose', () => {
    for (const v of [1, 2, 3, 4, 5, 6] as const) for (let q = 0; q < 4; q++) for (const yaw of [-0.15, 0, 0.15]) expect(faceUp(restPose(v, q, yaw))).toBe(v);
  });

  it('always lands on the called value, quickly, whenever the call comes', () => {
    const rand = seeded(99);
    for (let n = 0; n < 300; n++) {
      const value = (Math.floor(rand() * 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6;
      const die = new DieBody(1, rand);
      die.throwUp();
      const air = Math.floor(rand() * 150);
      for (let i = 0; i < air; i++) die.step(1 / 60);
      die.land(value);
      let frames = 0;
      while (die.step(1 / 60)) { frames++; if (frames === 15) expect(faceUp(die.q)).toBe(value); expect(frames).toBeLessThan(80); }
      expect(faceUp(die.q)).toBe(value);
      expect([die.h, die.drift, die.squash]).toEqual([0, 0, 1]);
    }
  });

  it('keeps tumbling as long as no value is known and survives long gaps between frames', () => {
    const die = new DieBody(3, seeded(5));
    die.throwUp();
    let highest = 0;
    for (let i = 0; i < 1200; i++) { expect(die.step(1 / 60)).toBe(true); highest = Math.max(highest, die.h); expect(die.h).toBeGreaterThanOrEqual(0); }
    expect(highest).toBeLessThan(0.8);
    expect(die.step(30)).toBe(true);
    die.land(2);
    expect(die.step(30)).toBe(false);
    expect(faceUp(die.q)).toBe(2);
  });

  it('has a closed outline in any orientation', () => {
    const rand = seeded(1);
    for (let n = 0; n < 200; n++) {
      const q = [rand() - 0.5, rand() - 0.5, rand() - 0.5, rand() - 0.5].map((x) => x || 0.1) as [number, number, number, number];
      const len = Math.hypot(...q);
      const d = silhouette([q[0] / len, q[1] / len, q[2] / len, q[3] / len], { half: 30, radius: 9 });
      expect(d).toMatch(/^M.*Z$/);
      expect(d).not.toContain('NaN');
    }
    expect(convexHull([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 1, y: 1 }])).toHaveLength(4);
  });
});

describe('confetti', () => {
  it('rises, comes down and ends by itself', () => {
    const stage = { width: 390, height: 800 };
    let pieces = launch(stage, ['#FFAE0D'], seeded(8));
    expect(pieces.length).toBeGreaterThan(60);
    let top = stage.height;
    let seconds = 0;
    while (pieces.length > 0 && seconds < 30) { pieces = drift(pieces, stage, 1 / 60); seconds += 1 / 60; for (const p of pieces) if (p.wait <= 0) top = Math.min(top, p.y); }
    expect(pieces).toEqual([]);
    expect(top).toBeLessThan(stage.height * 0.35);
    expect(seconds).toBeGreaterThan(2);
    expect(seconds).toBeLessThan(15);
  });
});

describe('level bar', () => {
  it('fills once per level passed', () => {
    expect(levelFills(0, 50)).toEqual([{ level: 1, from: 0, to: 0.5 }]);
    const two = levelFills(90, 120);
    expect(two.map((f) => f.level)).toEqual([1, 2]);
    expect(two[0]).toMatchObject({ from: 0.9, to: 1 });
    expect(two[1]!.from).toBe(0);
    expect(levelFills(0, 1000).length).toBeGreaterThan(4);
  });
});
