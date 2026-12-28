import type { DieValue } from '@ludo/engine';
import type { DiceSkinId } from '@ludo/shared';
import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../../stores/settings';
import { offerFocus } from '../input';
import '../fx.css';
import { DieBody, FACE_NORMALS, axes, faceUp } from './body';
import type { Vec } from './body';
import { useSvgId } from './DiceFace';
import { FaceArt, MATERIALS } from './materials';
import { silhouette } from './silhouette';

const VALUES = [1, 2, 3, 4, 5, 6] as const;
/** Edge length relative to the box, so that the tilted, resting die just fits. */
const EDGE = 0.66;
/** Ball radius of the rounded edges, in half edges, and the flat plates that lie on the body. */
const ROUND = 0.32;
const PLATE = 0.9;
const PLATE_DEPTH = 0.975;
const FACE_TRANSFORM: Readonly<Record<DieValue, string>> = {
  1: '', 6: 'rotateY(180deg)', 2: 'rotateY(90deg)', 5: 'rotateY(-90deg)', 3: 'rotateX(-90deg)', 4: 'rotateX(90deg)',
};
const unit = (v: Vec): Vec => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n]; };
/** Lamp up and to the left of the board, as everywhere in the game. */
const LIGHT = unit([-0.42, -0.72, 0.95]);
const HALFWAY = unit([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface DiceProps {
  value: DieValue | null; rolling: boolean; skin: DiceSkinId; size: number;
  onRoll?: () => void; disabled?: boolean;
  /** Pulse to invite a tap. */
  hint?: boolean;
  label?: string;
}

/** 3D die. Tumbles while `rolling`, settles on `value`. With value null it keeps lying as it fell. */
export function Dice({ value, rolling, skin, size, onRoll, disabled = false, hint = false, label }: DiceProps): ReactNode {
  const button = useRef<HTMLButtonElement>(null);
  const ready = Boolean(onRoll) && !disabled && !rolling;
  useEffect(() => { if (ready) offerFocus(button.current); }, [ready]);

  const inside = <Cube value={value} rolling={rolling} skin={skin} size={size} />;
  const style = { width: size, height: size };
  const spoken = rolling ? 'Rolling' : value ? `Die shows ${value}` : 'Die';
  if (!onRoll) return <span className="fx-dice" style={style} role="img" aria-label={label ?? spoken}>{inside}</span>;
  return (
    <button
      ref={button} type="button" className="fx-dice fx-dice-button" style={style} disabled={disabled || rolling}
      onClick={onRoll} aria-label={label ?? (ready ? 'Roll the die' : spoken)}
      data-testid="roll-dice" data-hint={(hint && ready) || undefined} data-rolling={rolling || undefined} data-value={value ?? undefined}
    >
      <span className="fx-dice-halo" />
      <span className="fx-dice-press">{inside}</span>
    </button>
  );
}

const Cube = memo(function Cube({ value, rolling, skin, size }: { value: DieValue | null; rolling: boolean; skin: DiceSkinId; size: number }): ReactNode {
  const uid = useSvgId();
  const reduced = useReducedMotion();
  const material = MATERIALS[skin] ?? MATERIALS.classic;
  const root = useRef<HTMLSpanElement>(null);
  const body = useRef<DieBody | null>(null);
  body.current ??= new DieBody(value ?? 1);
  const half = (size * EDGE) / 2;

  /* Everything that changes per frame is written straight to the elements: transforms, opacities and one short path. */
  const draw = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const el = root.current!;
    const find = (name: string): HTMLElement => el.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
    const fly = find('fly');
    const spin = find('spin');
    const shadow = find('shadow');
    const outlines = [...el.querySelectorAll<SVGPathElement>('[data-part="outline"]')];
    const shades = VALUES.map((v) => find(`shade-${v}`));
    const glosses = VALUES.map((v) => find(`gloss-${v}`));
    draw.current = () => {
      const die = body.current!;
      const [ax, ay, az] = axes(die.q);
      const grow = 1 + die.h * 0.16;
      fly.style.transform = `translate3d(${(die.drift * size).toFixed(2)}px, ${(-die.h * size).toFixed(2)}px, 0) scale(${(grow * (2 - die.squash)).toFixed(4)}, ${(grow * die.squash).toFixed(4)})`;
      spin.style.transform = `matrix3d(${ax.map((n) => n.toFixed(5)).join()},0,${ay.map((n) => n.toFixed(5)).join()},0,${az.map((n) => n.toFixed(5)).join()},0,0,0,0,1)`;
      const outline = silhouette(die.q, { half, radius: half * ROUND });
      for (const path of outlines) path.setAttribute('d', outline);
      const near = 1 / (1 + die.h * 2.6);
      shadow.style.transform = `translate3d(${(die.drift * size * 0.8).toFixed(2)}px, ${(die.h * size * 0.1).toFixed(2)}px, 0) scale(${(0.72 + near * 0.28).toFixed(3)})`;
      shadow.style.opacity = (0.25 + near * 0.75).toFixed(3);
      VALUES.forEach((v, i) => {
        const [x, y, z] = FACE_NORMALS[v];
        const n: Vec = [ax[0] * x + ay[0] * y + az[0] * z, ax[1] * x + ay[1] * y + az[1] * z, ax[2] * x + ay[2] * y + az[2] * z];
        const lit = Math.max(0, dot(n, LIGHT));
        shades[i]!.style.opacity = (material.shadeStrength * (1 - lit) ** 1.25).toFixed(3);
        glosses[i]!.style.opacity = (material.gloss * Math.max(0, dot(n, HALFWAY)) ** 26).toFixed(3);
      });
    };
    draw.current();
  }, [size, half, material]);

  const frame = useRef(0);
  const first = useRef(true);
  useLayoutEffect(() => {
    const die = body.current!;
    const run = (): void => {
      if (frame.current || typeof requestAnimationFrame !== 'function') return;
      let before = performance.now();
      const tick = (now: number): void => {
        const moving = die.step(Math.max(0, now - before) / 1000);
        before = now;
        draw.current();
        frame.current = moving ? requestAnimationFrame(tick) : 0;
        if (!moving) delete root.current?.dataset.moving;
      };
      if (root.current) root.current.dataset.moving = '';
      frame.current = requestAnimationFrame(tick);
    };
    if (first.current && !rolling) { if (value) { die.place(value); draw.current(); } }
    else if (reduced) { if (!rolling) { die.place(value ?? 1); draw.current(); } }
    else if (rolling) { die.throwUp(); run(); }
    else if (die.tumbling) { die.land(value ?? 1); run(); }
    else if (value && die.resting && value !== faceUp(die.q)) { die.land(value); run(); }
    first.current = false;
  }, [rolling, value, reduced]);
  useEffect(() => () => { if (frame.current) cancelAnimationFrame(frame.current); frame.current = 0; }, []);

  const face = half * 2 * PLATE;
  return (
    <span ref={root} className="fx-die" data-reduced-roll={(reduced && rolling) || undefined}>
      <span data-part="shadow" className="fx-die-shadow" />
      <span data-part="fly" className="fx-die-fly">
        <svg className="fx-die-body" viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} width={size} height={size} aria-hidden="true">
          <linearGradient id={`${uid}-edge`} gradientUnits="userSpaceOnUse" x1={-half * 0.9} y1={-half * 1.1} x2={half * 0.7} y2={half * 1.25}>
            {material.edge.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
          </linearGradient>
          <path data-part="outline" fill={`url(#${uid}-edge)`} />
        </svg>
        {/* No CSS perspective: Chromium paints faces under one at 1x density, which looks soft on every phone. */}
        <span data-part="spin" className="fx-die-spin">
          {VALUES.map((v) => (
              <span
                key={v} className="fx-die-side"
                style={{ width: face, height: face, margin: -face / 2, borderRadius: face * 0.21, transform: `${FACE_TRANSFORM[v]} translateZ(${half * PLATE_DEPTH}px)` }}
              >
                <FaceArt value={v} material={material} uid={`${uid}-${v}`} />
                <span data-part={`shade-${v}`} className="fx-die-light" style={{ background: material.shade }} />
                <span data-part={`gloss-${v}`} className="fx-die-light fx-die-gloss" />
              </span>
          ))}
        </span>
      </span>
    </span>
  );
});
