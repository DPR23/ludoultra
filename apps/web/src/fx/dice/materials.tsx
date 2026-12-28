import type { DieValue } from '@ludo/engine';
import type { DiceSkinId } from '@ludo/shared';
import type { ReactNode } from 'react';

type Stops = readonly (readonly [offset: number, color: string])[];

export interface Material {
  /** Face, lit from the top left. */
  face: (value: DieValue) => Stops;
  /** Body seen along the rounded edges. */
  edge: Stops;
  /** Colour the light falls away into. */
  shade: string;
  /** 0..1: how dark the far sides get / how strong the travelling highlight is. */
  shadeStrength: number;
  gloss: number;
  pip: { floor: string; wall: string; rim: string; glow?: string; stops?: Stops };
  /** Drawn on the face, under the pips, clipped to it. `uid` keeps gradient ids apart. */
  texture?: (value: DieValue, uid: string) => ReactNode;
}

const plain = (...stops: [number, string][]) => (): Stops => stops;

const HOLI: Readonly<Record<DieValue, readonly [light: string, main: string, dark: string]>> = {
  1: ['#ff86b8', '#f8327f', '#c10f57'], 2: ['#ffb36a', '#ff7a12', '#cf5200'], 3: ['#74e39a', '#1fb35c', '#0c7a3a'],
  4: ['#7cc0ff', '#1f7cf0', '#0c4fb0'], 5: ['#c79bff', '#8a3df0', '#5a17b3'], 6: ['#ffe37a', '#ffbd0a', '#d08a00'],
};
/** Colours of the neighbouring faces, blown over the edge. */
const HOLI_DUST: Readonly<Record<DieValue, readonly [string, string, string]>> = {
  1: ['#ffd23d', '#2b8cff', '#ff8a1f'], 2: ['#ff3d8b', '#ffe37a', '#9b4dff'], 3: ['#ffe37a', '#2b8cff', '#ff3d8b'],
  4: ['#25c06a', '#ff86b8', '#c79bff'], 5: ['#ff8a1f', '#7cc0ff', '#ff3d8b'], 6: ['#ff3d8b', '#25c06a', '#ff8a1f'],
};

const VEINS: Readonly<Record<DieValue, readonly string[]>> = {
  1: ['M-4 30C16 22 22 44 40 38S66 14 104 22', 'M40 38C48 58 70 60 78 104', 'M-4 82C14 76 20 90 34 104'],
  2: ['M-4 62C20 70 34 46 54 54S84 84 104 74', 'M54 54C58 34 76 26 82 -4', 'M12 -4C16 10 6 18 -4 22'],
  3: ['M20 -4C28 22 14 34 26 54S62 76 60 104', 'M26 54C46 48 60 28 104 34'],
  4: ['M-4 16C24 24 40 12 58 26S78 62 104 58', 'M58 26C52 48 26 62 24 104', 'M70 104C78 92 92 94 104 86'],
  5: ['M-4 48C18 38 36 56 50 48S74 18 104 10', 'M50 48C64 62 58 84 74 104'],
  6: ['M34 -4C30 18 50 30 46 52S14 78 10 104', 'M46 52C66 50 82 66 104 62', 'M80 -4C84 6 96 8 104 6'],
};
const CRACKS: Readonly<Record<DieValue, string>> = {
  1: 'M-2 22L26 30L38 18L60 26M26 30L22 52L8 60M104 70L80 76L70 104', 2: 'M12 -2L20 24L6 40M20 24L46 34M104 40L82 52L88 78L70 104',
  3: 'M-2 70L22 64L36 80L30 104M104 14L84 24L74 8M84 24L88 48', 4: 'M48 -2L40 20L60 34M40 20L16 24M104 84L78 78L60 104',
  5: 'M-2 36L18 42L22 66L-2 78M104 30L78 36L70 14L78 -2', 6: 'M30 104L36 80L18 66M36 80L58 74M66 -2L72 18L96 26M72 18L60 34',
};

const metal = (uid: string): ReactNode => (
  <>
    <linearGradient id={`${uid}-m`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity=".85" /><stop offset=".22" stopColor="#fff" stopOpacity="0" /><stop offset=".45" stopColor="#7a4700" stopOpacity=".38" />
      <stop offset=".58" stopColor="#fff6c9" stopOpacity=".8" /><stop offset=".72" stopColor="#fff6c9" stopOpacity="0" /><stop offset="1" stopColor="#5b3200" stopOpacity=".45" />
    </linearGradient>
    <rect width="100" height="100" fill={`url(#${uid}-m)`} />
    <rect x="9" y="9" width="82" height="82" rx="15" fill="none" stroke="#7a4700" strokeOpacity=".55" strokeWidth="1.6" />
    <rect x="10.4" y="10.4" width="82" height="82" rx="15" fill="none" stroke="#fff6c9" strokeOpacity=".75" strokeWidth="1.1" />
  </>
);

export const MATERIALS: Readonly<Record<DiceSkinId, Material>> = {
  classic: {
    face: plain([0, '#fffdf6'], [0.55, '#fbf0d9'], [1, '#ecd9b4']),
    edge: [[0, '#ffffff'], [0.45, '#f6e6c6'], [1, '#b8935a']],
    shade: '#5b3a14', shadeStrength: 0.5, gloss: 0.55,
    pip: { floor: '#33404a', wall: '#05080b', rim: '#ffffff' },
  },
  ruby: {
    face: plain([0, '#ff4a55'], [0.5, '#d90f26'], [1, '#8d0418']),
    edge: [[0, '#ff9a96'], [0.4, '#e01a30'], [1, '#52000f']],
    shade: '#2c0008', shadeStrength: 0.62, gloss: 0.95,
    pip: { floor: '#ffffff', wall: '#e9c3c6', rim: '#ff8d92' },
    texture: (_v, uid) => (
      <>
        {/* Light enters top left and gathers in the opposite corner, as in tinted acrylic. */}
        <radialGradient id={`${uid}-r`} cx=".8" cy=".86" r=".62"><stop offset="0" stopColor="#ff8a6e" stopOpacity=".95" /><stop offset=".45" stopColor="#ff3f48" stopOpacity=".5" /><stop offset="1" stopColor="#ff3f48" stopOpacity="0" /></radialGradient>
        <rect width="100" height="100" fill={`url(#${uid}-r)`} />
        <path d="M0 0H100L62 38H28L0 66Z" fill="#fff" opacity=".13" />
        <rect x="13" y="13" width="74" height="74" rx="14" fill="none" stroke="#5e0010" strokeOpacity=".3" strokeWidth="2.4" />
      </>
    ),
  },
  marigold: {
    face: plain([0, '#ffd463'], [0.5, '#ffae17'], [1, '#ef8a00']),
    edge: [[0, '#fff0b8'], [0.42, '#ffb524'], [1, '#a14f00']],
    shade: '#5e1f00', shadeStrength: 0.5, gloss: 0.4,
    pip: { floor: '#8c1530', wall: '#430312', rim: '#ffe9a8' },
    texture: () => (
      // A pressed marigold: two rings of petals, barely darker than the paste around them.
      <g fill="#d46a00" opacity=".17">
        {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="50" cy="20" rx="8.5" ry="15" transform={`rotate(${i * 30} 50 50)`} />)}
        {Array.from({ length: 8 }, (_, i) => <ellipse key={`b${i}`} cx="50" cy="34" rx="6" ry="10" transform={`rotate(${i * 45 + 22} 50 50)`} />)}
      </g>
    ),
  },
  glacier: {
    face: plain([0, '#c9f3ff'], [0.45, '#6cc9ea'], [1, '#2787b6']),
    edge: [[0, '#ffffff'], [0.45, '#bfeefb'], [1, '#2c7fa8']],
    shade: '#062f49', shadeStrength: 0.48, gloss: 0.85,
    pip: { floor: '#ffffff', wall: '#cfeaf5', rim: '#0f5f8a' },
    texture: (v, uid) => (
      <>
        <radialGradient id={`${uid}-f`} cx=".5" cy=".5" r=".72"><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".95" /></radialGradient>
        <path d={CRACKS[v]} fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.5" strokeLinejoin="round" />
        <path d={CRACKS[v]} fill="none" stroke="#0d5b86" strokeOpacity=".35" strokeWidth="1" transform="translate(1.2 1.4)" />
        <rect width="100" height="100" fill={`url(#${uid}-f)`} />
      </>
    ),
  },
  marble: {
    face: plain([0, '#ffffff'], [0.55, '#f1eee9'], [1, '#d3cdc4']),
    edge: [[0, '#ffffff'], [0.45, '#e8e4dd'], [1, '#8d857b']],
    shade: '#2e2a2a', shadeStrength: 0.52, gloss: 0.7,
    pip: { floor: '#e2a526', wall: '#6b4300', rim: '#ffffff', stops: [[0, '#8a5a05'], [0.45, '#d89a1c'], [0.78, '#ffe08a'], [1, '#fff3c4']] },
    texture: (v) => (
      <g fill="none" strokeLinecap="round">
        {VEINS[v].map((d, i) => <path key={i} d={d} stroke="#8b8f98" strokeOpacity={0.24} strokeWidth={6 - i} />)}
        {VEINS[v].map((d, i) => <path key={`l${i}`} d={d} stroke="#5f6570" strokeOpacity={0.62 - i * 0.1} strokeWidth={1.5 - i * 0.3} />)}
        <path d={VEINS[v][0]} stroke="#c79a3a" strokeOpacity=".55" strokeWidth=".9" transform="translate(2 3)" />
      </g>
    ),
  },
  midnight: {
    face: plain([0, '#39435c'], [0.38, '#141a2a'], [1, '#04060c']),
    edge: [[0, '#8ea2c8'], [0.32, '#232c44'], [1, '#010205']],
    shade: '#000000', shadeStrength: 0.55, gloss: 1,
    pip: { floor: '#7dfff0', wall: '#e6fffb', rim: '#0b1220', glow: '#25e6d0' },
    texture: () => (
      <>
        <path d="M0 0H100V16C66 20 30 40 14 100H0Z" fill="#fff" opacity=".1" />
        <rect x="7.5" y="7.5" width="85" height="85" rx="16" fill="none" stroke="#25e6d0" strokeOpacity=".34" strokeWidth="1.2" />
      </>
    ),
  },
  holi: {
    face: (v) => [[0, HOLI[v][0]], [0.5, HOLI[v][1]], [1, HOLI[v][2]]],
    edge: [[0, '#ffffff'], [0.5, '#fff1e2'], [1, '#c79fb4']],
    shade: '#2a0b33', shadeStrength: 0.42, gloss: 0.35,
    pip: { floor: '#ffffff', wall: '#e4dbe6', rim: '#ffffff' },
    texture: (v, uid) => (
      <>
        {HOLI_DUST[v].map((c, i) => (
          <radialGradient key={i} id={`${uid}-h${i}`}><stop offset="0" stopColor={c} stopOpacity=".95" /><stop offset=".55" stopColor={c} stopOpacity=".5" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>
        ))}
        <circle cx="8" cy={v * 9 + 28} r="33" fill={`url(#${uid}-h0)`} /><circle cx="96" cy={94 - v * 5} r="38" fill={`url(#${uid}-h1)`} /><circle cx={30 + v * 8} cy="2" r="27" fill={`url(#${uid}-h2)`} />
        {Array.from({ length: 22 }, (_, i) => {
          const a = (i * 137.5 + v * 40) * (Math.PI / 180);
          const r = 22 + ((i * 37 + v * 11) % 30);
          return <circle key={i} cx={50 + Math.cos(a) * r} cy={50 + Math.sin(a) * r} r={0.7 + ((i * 7) % 5) * 0.32} fill={i % 3 === 0 ? '#fff' : HOLI_DUST[v][i % 3]} opacity=".85" />;
        })}
      </>
    ),
  },
  royal: {
    face: plain([0, '#ffe58a'], [0.5, '#efb52c'], [1, '#c17f0c']),
    edge: [[0, '#fffbe0'], [0.3, '#ffd65a'], [0.62, '#b87508'], [1, '#5a3200']],
    shade: '#3b1d00', shadeStrength: 0.6, gloss: 1,
    pip: { floor: '#7c1020', wall: '#2e0208', rim: '#fff3b8', stops: [[0, '#38030b'], [0.5, '#8f1226'], [0.85, '#e2455a'], [1, '#ff9aa4']] },
    texture: (_v, uid) => metal(uid),
  },
};

const L = 27;
const R = 73;
const M = 50;
export const PIPS: Readonly<Record<DieValue, readonly (readonly [x: number, y: number])[]>> = {
  1: [[M, M]], 2: [[L, L], [R, R]], 3: [[L, L], [M, M], [R, R]], 4: [[L, L], [R, L], [L, R], [R, R]],
  5: [[L, L], [R, L], [M, M], [L, R], [R, R]], 6: [[L, L], [R, L], [L, M], [R, M], [L, R], [R, R]],
};

/** Artwork of one face on a 100 x 100 sheet: material, texture, soft bevel and drilled pips. */
export function FaceArt({ value, material, uid }: { value: DieValue; material: Material; uid: string }): ReactNode {
  const { pip } = material;
  const r = value === 1 ? 13 : 9.6;
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={`${uid}-face`} x1=".1" y1="0" x2=".9" y2="1">
          {material.face(value).map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
        </linearGradient>
        {/* A dent: its near wall is in shadow, the far wall catches the light. */}
        <linearGradient id={`${uid}-pip`} x1=".15" y1=".05" x2=".85" y2=".95">
          {(pip.stops ?? [[0, pip.wall], [0.55, pip.floor], [1, pip.floor]] as Stops).map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1=".2" y1=".1" x2=".8" y2=".9">
          <stop offset=".45" stopColor={pip.rim} stopOpacity="0" /><stop offset="1" stopColor={pip.rim} stopOpacity=".95" />
        </linearGradient>
        <linearGradient id={`${uid}-bevel`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset=".4" stopColor="#fff" stopOpacity=".1" /><stop offset=".6" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".24" />
        </linearGradient>
        <clipPath id={`${uid}-clip`}><rect width="100" height="100" rx="21" /></clipPath>
        {pip.glow && <radialGradient id={`${uid}-glow`}><stop offset=".3" stopColor={pip.glow} stopOpacity=".85" /><stop offset="1" stopColor={pip.glow} stopOpacity="0" /></radialGradient>}
      </defs>
      <g clipPath={`url(#${uid}-clip)`}>
        <rect width="100" height="100" fill={`url(#${uid}-face)`} />
        {material.texture?.(value, uid)}
        <rect x="1.5" y="1.5" width="97" height="97" rx="19.5" fill="none" stroke={`url(#${uid}-bevel)`} strokeWidth="3" />
      </g>
      {PIPS[value].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          {pip.glow && <circle cx={x} cy={y} r={r * 2} fill={`url(#${uid}-glow)`} />}
          <circle cx={x} cy={y} r={r + 1.5} fill={`url(#${uid}-rim)`} />
          <circle cx={x} cy={y} r={r} fill={`url(#${uid}-pip)`} />
          {!pip.glow && <path d={`M${x - r * 0.72} ${y - r * 0.5}A${r * 0.88} ${r * 0.88} 0 0 1 ${x + r * 0.5} ${y - r * 0.72}A${r * 1.05} ${r * 1.05} 0 0 0 ${x - r * 0.72} ${y - r * 0.5}Z`} fill="#000" opacity=".28" />}
        </g>
      ))}
    </svg>
  );
}
