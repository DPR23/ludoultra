import type { AchievementId } from '@ludo/shared';
import { memo, useId } from 'react';

type SizeProps = { size?: number; className?: string };

/** The game's coin: a marigold flower struck in gold. */
export const Coin = memo(function Coin({ size = 28, className }: SizeProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFF0B3" /><stop offset=".5" stopColor="#FFC02E" /><stop offset="1" stopColor="#E08600" /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F7A81B" /><stop offset="1" stopColor="#FFD862" /></linearGradient>
      </defs>
      <circle cx="24" cy="26" r="20" fill="#9A5200" />
      <circle cx="24" cy="23" r="20" fill={`url(#${id}a)`} stroke="#8A4800" strokeWidth="1.500" />
      <circle cx="24" cy="23" r="15.500" fill={`url(#${id}b)`} />
      <g fill="#FFF3C4" stroke="#C27400" strokeWidth="1">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M24 23c-3.600-4-3.600-8.500 0-12 3.600 3.500 3.600 8 0 12z" transform={`rotate(${a} 24 23)`} />)}
      </g>
      <circle cx="24" cy="23" r="3.400" fill="#E88C00" />
      <path d="M9.500 18A15.500 15.500 0 0 1 19 8.500" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
  );
});

const METALS = {
  1: { a: '#FFF0B3', b: '#FFB91F', c: '#C97500', ink: '#6E3B00', ribbon: '#E5322D', ribbonDark: '#A3161B' },
  2: { a: '#FFFFFF', b: '#C3D3DA', c: '#7D95A0', ink: '#2F4650', ribbon: '#2468E8', ribbonDark: '#123F9E' },
  3: { a: '#FFD9B8', b: '#DE8B4E', c: '#97501F', ink: '#5A2A08', ribbon: '#1FA548', ribbonDark: '#0C6B32' },
  4: { a: '#D6EBE8', b: '#5FA3AA', c: '#2B6A74', ink: '#0B3640', ribbon: '#0F6172', ribbonDark: '#063642' },
} as const;

/** Finishing position: 1 gold, 2 silver, 3 bronze, 4 and below teal. */
export const RankBadge = memo(function RankBadge({ rank, size = 40, className }: { rank: number } & SizeProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const m = METALS[(rank >= 1 && rank <= 3 ? rank : 4) as 1 | 2 | 3 | 4];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} role="img" aria-label={`Rank ${rank}`}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={m.a} /><stop offset=".5" stopColor={m.b} /><stop offset="1" stopColor={m.c} /></linearGradient></defs>
      <path d="M12 26L5 45l8-2.500 5 5.500 6-14 6 14 5-5.500 8 2.500-7-19z" fill={m.ribbon} /><path d="M12 26l-2.700 7.500L20 40l4-6 4 6 10.700-6.500L36 26z" fill={m.ribbonDark} />
      <circle cx="24" cy="20.500" r="18" fill={m.c} /><circle cx="24" cy="19" r="18" fill={`url(#${id})`} />
      <circle cx="24" cy="19" r="13.500" fill={m.b} stroke={m.c} strokeOpacity=".55" strokeWidth="1.500" />
      <text x="24" y="26.200" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize={rank > 99 ? 13 : rank > 9 ? 17 : 21} fill={m.ink}>{rank}</text>
      <path d="M10.500 14A14.500 14.500 0 0 1 18 6.500" fill="none" stroke="#fff" strokeWidth="2.400" strokeLinecap="round" />
    </svg>
  );
});

export const Trophy = memo(function Trophy({ size = 96, className }: SizeProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#F2A81D" /><stop offset=".25" stopColor="#FFF3C4" /><stop offset=".55" stopColor="#FFBE2E" /><stop offset="1" stopColor="#B86700" /></linearGradient>
        <linearGradient id={`${id}w`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#A3161B" /><stop offset=".3" stopColor="#F4584B" /><stop offset="1" stopColor="#7C0E12" /></linearGradient>
      </defs>
      <path d="M22 20H8c-1 16 6 27 20 29M74 20h14c1 16-6 27-20 29" fill="none" stroke="#8A4800" strokeWidth="10" strokeLinecap="round" />
      <path d="M22 20H8c-1 16 6 27 20 29M74 20h14c1 16-6 27-20 29" fill="none" stroke="#FFC53D" strokeWidth="6" strokeLinecap="round" />
      <path d="M41 58h14v14H41z" fill={`url(#${id}g)`} stroke="#8A4800" strokeWidth="2" /><path d="M32 70h32l4 9H28z" fill={`url(#${id}g)`} stroke="#8A4800" strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 78h48a4 4 0 0 1 4 4v7a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3v-7a4 4 0 0 1 4-4z" fill={`url(#${id}w)`} stroke="#5E070C" strokeWidth="2" />
      <path d="M20 10h56c1 28-9 51-28 51S19 38 20 10z" fill={`url(#${id}g)`} stroke="#8A4800" strokeWidth="2.500" strokeLinejoin="round" />
      <ellipse cx="48" cy="10.500" rx="28" ry="5.500" fill="#8A4800" /><ellipse cx="48" cy="11.500" rx="23.500" ry="3.500" fill="#C97500" />
      <path d="M28 20c.6 13 4 24 9 30" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="4" strokeLinecap="round" />
      <path d="M48 21l4.200 8.500 9.400 1.400-6.800 6.600 1.600 9.300-8.400-4.400-8.400 4.400 1.600-9.300-6.800-6.600 9.400-1.400z" fill="#E5322D" stroke="#7C0E12" strokeWidth="1.800" strokeLinejoin="round" />
    </svg>
  );
});

/** Daily reward chest. `open` lifts the lid and lets the coins glow. */
export const Chest = memo(function Chest({ size = 96, open = false, className }: SizeProps & { open?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" className={className} aria-hidden="true" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`${id}r`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#F4584B" /><stop offset="1" stopColor="#A81A1C" /></linearGradient>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#FFE9A3" /><stop offset=".6" stopColor="#FFB91F" /><stop offset="1" stopColor="#C97500" /></linearGradient>
        <radialGradient id={`${id}l`} cx=".5" cy=".9" r=".9"><stop offset="0" stopColor="#FFF3C4" /><stop offset=".5" stopColor="#FFC53D" stopOpacity=".5" /><stop offset="1" stopColor="#FFC53D" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="48" cy="88" rx="38" ry="6" fill="#000" fillOpacity=".25" />
      {open ? (
        <>
          <ellipse cx="48" cy="40" rx="52" ry="40" fill={`url(#${id}l)`} />
          <path d="M12 34c0-14 8-24 22-26l28 0c14 2 22 12 22 26l-5 6H17z" fill="#7C0E12" stroke="#5E070C" strokeWidth="2.500" strokeLinejoin="round" />
          <path d="M12 34c0-14 8-24 22-26M84 34c0-14-8-24-22-26" fill="none" stroke={`url(#${id}g)`} strokeWidth="7" strokeLinecap="round" />
          <g stroke="#8A4800" strokeWidth="1.500">
            {[[26, 44], [38, 38], [51, 36], [63, 40], [72, 45], [33, 48], [46, 46], [58, 48]].map(([x, y]) => <g key={`${x}-${y}`}><circle cx={x} cy={y} r="9" fill="#FFC02E" /><circle cx={x} cy={y} r="5" fill="#FFE08A" /></g>)}
          </g>
        </>
      ) : (
        <>
          <path d="M10 46V36c0-14 9-23 23-23h30c14 0 23 9 23 23v10z" fill={`url(#${id}r)`} stroke="#5E070C" strokeWidth="2.500" strokeLinejoin="round" />
          <path d="M22 46V15.500M74 46V15.500" stroke={`url(#${id}g)`} strokeWidth="9" /><path d="M18 34c0-8 4-13 11-14.500" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      <path d="M8 46h80v34a7 7 0 0 1-7 7H15a7 7 0 0 1-7-7z" fill={`url(#${id}r)`} stroke="#5E070C" strokeWidth="2.500" strokeLinejoin="round" />
      <path d="M17 50h10v36H17zM69 50h10v36H69z" fill={`url(#${id}g)`} stroke="#8A4800" strokeWidth="1.500" />
      <path d="M5 44h86a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3z" fill={`url(#${id}g)`} stroke="#8A4800" strokeWidth="2" />
      <path d="M38 42h20v18c0 7-4 11-10 11s-10-4-10-11z" fill={`url(#${id}g)`} stroke="#8A4800" strokeWidth="2.500" strokeLinejoin="round" />
      <circle cx="48" cy="54" r="4.200" fill="#6E3B00" /><path d="M46 55h4l1.500 9h-7z" fill="#6E3B00" />
    </svg>
  );
});

/** Level shield for profile chips. */
export const LevelBadge = memo(function LevelBadge({ level, size = 30, className }: { level: number } & SizeProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} role="img" aria-label={`Level ${level}`}>
      <path d="M20 2l5.500 4 6.800.2 2.300 6.400L40 17l-2 6.500 1 6.800-6 3-3 6-6.800-1L20 40l-3.200-1.700-6.800 1-3-6-6-3 1-6.800L0 17l5.400-4.400L7.700 6.200l6.800-.2z" transform="translate(1.500 .5) scale(.92)" fill="#B86700" />
      <circle cx="20" cy="19.500" r="14.500" fill="#FFB91F" /><circle cx="20" cy="19" r="12" fill="#FFD767" />
      <text x="20" y={level > 99 ? 23.500 : 25} textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize={level > 99 ? 13 : 17} fill="#4A2300">{level}</text>
    </svg>
  );
});

/** A die drawn from its corner: three faces, real thickness. Used in scenes and on cards. */
export const DieArt = memo(function DieArt({ size, className, top = 6, left = 5, right = 3 }: SizeProps & { top?: number; left?: number; right?: number }) {
  const pips = (n: number): [number, number][] => ({
    1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]], 4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
    5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]], 6: [[.27, .23], [.73, .23], [.27, .5], [.73, .5], [.27, .77], [.73, .77]],
  } as Record<number, [number, number][]>)[n] ?? [];
  // each face is a unit square mapped onto a rhombus
  const face = (m: string, n: number, fill: string, ink: string) => (
    <g transform={m}>
      <rect x=".015" y=".015" width=".97" height=".97" rx=".16" fill={fill} />
      {pips(n).map(([x, y], i) => <circle key={i} cx={x} cy={y} r={n === 1 ? .15 : .092} fill={ink} />)}
    </g>
  );
  return (
    <svg width={size ?? '100%'} height={size ?? '100%'} viewBox="0 0 100 104" className={className} aria-hidden="true" style={{ overflow: 'visible' }}>
      <path d="M50 3Q54 3 58 5L90 21Q96 24 96 31V72Q96 79 90 82L58 100Q50 104 42 100L10 82Q4 79 4 72V31Q4 24 10 21L42 5Q46 3 50 3z" fill="#D9BC85" />
      {face('matrix(46 23 -46 23 50 4)', top, '#FFFDF7', '#A3161B')}
      {face('matrix(46 23 0 50 4 28)', left, '#F6E4C3', '#7C0E12')}
      {face('matrix(46 -23 0 50 50 51)', right, '#E3C894', '#6A0C10')}
      <path d="M14 26L46 10.500Q50 8.500 54 10.500" fill="none" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" />
    </svg>
  );
});

/** Achievement medallion: one pictogram each, dimmed until unlocked. */
export const AchievementArt = memo(function AchievementArt({ id, size = 56, locked = false }: { id: AchievementId; size?: number; locked?: boolean }) {
  const tone = locked ? { rim: '#A08F6C', face: '#CFC0A0', ink: '#7D6E4E' } : { ...ACH_TONES[id] };
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" style={{ filter: locked ? 'grayscale(.8)' : undefined }}>
      <circle cx="28" cy="30" r="25" fill={locked ? '#8A7A58' : '#8A4800'} /><circle cx="28" cy="27.500" r="25" fill={tone.rim} /><circle cx="28" cy="27.500" r="20" fill={tone.face} />
      <path d="M10 21a19.500 19.500 0 0 1 9-10" fill="none" stroke="#fff" strokeOpacity={locked ? .4 : .8} strokeWidth="2.600" strokeLinecap="round" />
      <g fill={tone.ink} stroke={tone.ink} strokeWidth="0" strokeLinejoin="round" strokeLinecap="round">{ACH_SHAPES[id]}</g>
    </svg>
  );
});
const G = '#FFC53D';
const ACH_TONES: Record<AchievementId, { rim: string; face: string; ink: string }> = {
  'first-win': { rim: G, face: '#E5322D', ink: '#FFF4DF' }, 'first-capture': { rim: G, face: '#2468E8', ink: '#FFF4DF' }, hunter: { rim: G, face: '#0F6172', ink: '#FFDB7A' },
  homebody: { rim: G, face: '#1FA548', ink: '#FFF4DF' }, 'lucky-six': { rim: G, face: '#B51E22', ink: '#FFF4DF' }, untouchable: { rim: G, face: '#123F9E', ink: '#CFE2FF' },
  'bot-slayer': { rim: G, face: '#4B5F68', ink: '#8DF5FF' }, social: { rim: G, face: '#D9531E', ink: '#FFF4DF' }, regular: { rim: G, face: '#0C6B32', ink: '#FFE27A' },
  veteran: { rim: G, face: '#6B3500', ink: '#FFDB7A' }, 'streak-3': { rim: G, face: '#7C0E12', ink: '#FF9A3D' }, champion: { rim: '#FFDB7A', face: '#063642', ink: '#FFC53D' },
};
const ACH_SHAPES: Record<AchievementId, React.ReactNode> = {
  'first-win': <path d="M19 40V14.500l19 6.500-16 7v12z" strokeWidth="2" />,
  'first-capture': <><circle cx="28" cy="27.500" r="11" fill="none" strokeWidth="3.500" /><circle cx="28" cy="27.500" r="3.800" /><path d="M28 12v6M28 37v6M12.500 27.500h6M37.500 27.500h6" strokeWidth="3.500" /></>,
  hunter: <><path d="M16 39c12-2 21-11 23-23M15 28.500L27 40" fill="none" strokeWidth="3.500" /><path d="M43 12l-9 2.500 6.500 6.500z" strokeWidth="2" /><path d="M41 14L17 38" strokeWidth="3" /></>,
  homebody: <path d="M28 13L13.500 26.500H18V40h7.500v-8h5v8H38V26.500h4.500z" strokeWidth="2" />,
  'lucky-six': <><rect x="16" y="15.500" width="24" height="24" rx="6" /><g fill="#B51E22"><circle cx="23" cy="21" r="2.500" /><circle cx="33" cy="21" r="2.500" /><circle cx="23" cy="27.500" r="2.500" /><circle cx="33" cy="27.500" r="2.500" /><circle cx="23" cy="34" r="2.500" /><circle cx="33" cy="34" r="2.500" /></g></>,
  untouchable: <path d="M28 12.500l13 4.500c0 13-4 20-13 25-9-5-13-12-13-25z" strokeWidth="2" />,
  'bot-slayer': <><rect x="16.500" y="19" width="23" height="18" rx="7" /><path d="M28 18v-5" strokeWidth="3" /><circle cx="28" cy="12.500" r="2.600" /><path d="M21.500 25l4 4M25.500 25l-4 4M30.500 25l4 4M34.500 25l-4 4" stroke="#22323A" strokeWidth="2.600" /></>,
  social: <><circle cx="21.500" cy="22" r="5.500" /><circle cx="35" cy="22" r="5.500" /><path d="M12.500 39c0-6 4-9.500 9-9.500 3 0 5.200 1 6.700 3 1.500-2 3.800-3 6.800-3 5 0 9 3.500 9 9.500z" strokeWidth="1" /></>,
  regular: <><rect x="16" y="17" width="24" height="22" rx="4" /><path d="M22 13.500v6M34 13.500v6" strokeWidth="3.500" /><path d="M22.500 29.500l4 4 7.500-8" fill="none" stroke="#0C6B32" strokeWidth="3.500" /></>,
  veteran: <path d="M28 12.500l4.400 9.200 10.100 1.300-7.400 7 1.900 10L28 35.100 19 40l1.900-10-7.400-7 10.100-1.300z" strokeWidth="2" />,
  'streak-3': <path d="M29 11c2.500 8 11 11.500 11 20a12 12 0 0 1-24 0c0-5.500 3.500-8.500 5-13 1.500 2.500 2.500 4 4.500 4.500C26 18.500 26.500 15 29 11z" strokeWidth="1" />,
  champion: <><path d="M14 20l7 7 7-12 7 12 7-7-3 19H17z" strokeWidth="2.500" /><circle cx="28" cy="14" r="3" /></>,
};
