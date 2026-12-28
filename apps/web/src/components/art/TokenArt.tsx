import type { Color } from '@ludo/engine';
import type { TokenSkinId } from '@ludo/shared';
import { memo, useId, type ReactNode } from 'react';

/** Material ramp per colour. `deep` outlines the piece so it still reads on a square of its own colour. */
const RAMP: Record<Color, { hi: string; light: string; mid: string; dark: string; deep: string }> = {
  red: { hi: '#FFC2B4', light: '#FF7A66', mid: '#E5322D', dark: '#A3161B', deep: '#5E070C' },
  green: { hi: '#C6F7C6', light: '#6FDC7E', mid: '#1FA548', dark: '#0C6B32', deep: '#043A1B' },
  yellow: { hi: '#FFF6CF', light: '#FFE27A', mid: '#FFC21A', dark: '#C98800', deep: '#6B4300' },
  blue: { hi: '#CFE2FF', light: '#7FB0FF', mid: '#2468E8', dark: '#123F9E', deep: '#071F56' },
};
type Ramp = (typeof RAMP)[Color];
interface Ctx { r: Ramp; u: (name: string) => string }

const GOLD = { hi: '#FFF3C4', light: '#FFDB7A', mid: '#F2A81D', dark: '#B86700', deep: '#6E3B00' };

export interface TokenArtProps { color: Color; skin: TokenSkinId; assist?: boolean }

/** SVG game piece. viewBox 0 0 64 80, the foot of the piece is centred at (32, 70). Fills its container. */
export const TokenArt = memo(function TokenArt({ color, skin, assist }: TokenArtProps): ReactNode {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const r = RAMP[color];
  const ctx: Ctx = { r, u: (n) => `url(#${id}${n})` };
  const Skin = SKINS[skin] ?? Pawn;
  return (
    <svg viewBox="0 0 64 80" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        {/* side-lit body: light from the upper left, a thin bounce on the right edge */}
        <linearGradient id={`${id}body`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={r.mid} /><stop offset=".26" stopColor={r.light} /><stop offset=".52" stopColor={r.mid} /><stop offset=".88" stopColor={r.dark} /><stop offset="1" stopColor={r.mid} />
        </linearGradient>
        <radialGradient id={`${id}ball`} cx=".36" cy=".3" r=".78">
          <stop offset="0" stopColor={r.hi} /><stop offset=".28" stopColor={r.light} /><stop offset=".62" stopColor={r.mid} /><stop offset="1" stopColor={r.dark} />
        </radialGradient>
        <radialGradient id={`${id}glow`}><stop offset="0" stopColor="#FFD54A" stopOpacity=".75" /><stop offset="1" stopColor="#FFB01A" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}gold`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={GOLD.mid} /><stop offset=".28" stopColor={GOLD.hi} /><stop offset=".6" stopColor={GOLD.mid} /><stop offset="1" stopColor={GOLD.dark} />
        </linearGradient>
        <linearGradient id={`${id}cream`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#E6CC9C" /><stop offset=".3" stopColor="#FFFFFF" /><stop offset=".65" stopColor="#F6E4C3" /><stop offset="1" stopColor="#CDAE74" />
        </linearGradient>
      </defs>
      <Foot ctx={ctx} />
      <Skin ctx={ctx} />
      {assist && <AssistMark color={color} />}
    </svg>
  );
});

/** Every piece stands on the same cream-rimmed disc: contrast on any square, and a shared footprint. */
function Foot({ ctx: { r, u } }: { ctx: Ctx }) {
  return (
    <g>
      <path d="M10 66v4c0 5.2 9.8 9 22 9s22-3.800 22-9v-4z" fill={u('cream')} stroke={r.deep} strokeWidth="1.8" strokeLinejoin="round" />
      <ellipse cx="32" cy="66" rx="22" ry="9" fill={u('cream')} stroke={r.deep} strokeWidth="1.8" />
      <ellipse cx="32" cy="65.400" rx="17.600" ry="6.600" fill={r.dark} />
    </g>
  );
}

function Pawn({ ctx: { r, u } }: { ctx: Ctx }) {
  return (
    <g>
      <path d="M15 64.500c0-3 3.500-5.500 6-9.500 3-5 4.500-12 4.500-20h13c0 8 1.500 15 4.500 20 2.500 4 6 6.500 6 9.500 0 3.500-7.600 6-17 6s-17-2.500-17-6z" fill={u('body')} stroke={r.deep} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M22.400 58.500c3.300-5.400 5-12.500 5.300-20.500" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2.600" strokeLinecap="round" />
      <ellipse cx="32" cy="36" rx="11.500" ry="4.800" fill={u('body')} stroke={r.deep} strokeWidth="1.800" />
      <circle cx="32" cy="20" r="15.200" fill={u('ball')} stroke={r.deep} strokeWidth="1.800" />
      <ellipse cx="26" cy="13" rx="5.400" ry="3.700" fill="#fff" fillOpacity=".88" transform="rotate(-34 26 13)" />
      <path d="M43.200 25.500a12.600 12.600 0 0 1-8 6.800" fill="none" stroke={r.light} strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

function Gem({ ctx: { r, u } }: { ctx: Ctx }) {
  return (
    <g>
      {/* gold setting with four claws */}
      <path d="M17 62c0-3.500 5-5 7-9h16c2 4 7 5.500 7 9 0 3.300-6.700 5.600-15 5.600S17 65.300 17 62z" fill={u('gold')} stroke={GOLD.deep} strokeWidth="1.600" strokeLinejoin="round" />
      <path d="M20 61.500c3 2 7.500 3 12 3s9-1 12-3" fill="none" stroke={GOLD.dark} strokeWidth="1.500" strokeLinecap="round" />
      {/* brilliant cut */}
      <g stroke={r.deep} strokeWidth="1.800" strokeLinejoin="round">
        <path d="M18 7h28l11 15-25 36L7 22z" fill={r.mid} />
      </g>
      <path d="M18 7l5 15H7z" fill={r.light} /><path d="M18 7h14l-9 15z" fill={r.hi} /><path d="M32 7h14l-5 15z" fill={r.light} />
      <path d="M32 7l9 15H23z" fill={r.mid} fillOpacity=".55" /><path d="M46 7l11 15H41z" fill={r.dark} />
      <path d="M7 22h16l9 36z" fill={r.light} fillOpacity=".75" /><path d="M23 22h18l-9 36z" fill={r.mid} /><path d="M41 22h16L32 58z" fill={r.dark} />
      <path d="M23 22l9 36 1.800-7L27 22z" fill="#fff" fillOpacity=".35" />
      <path d="M7 22h50M18 7l5 15M46 7l-5 15" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.200" />
      <path d="M12.500 19L19 9.800h8" fill="none" stroke="#fff" strokeOpacity=".95" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22 50l3 6.500M42 50l-3 6.500" stroke={u('gold')} strokeWidth="3.600" strokeLinecap="round" />
      <path d="M50 2.500l1.300 3.200 3.200 1.300-3.200 1.300L50 11.500l-1.300-3.200L45.500 7l3.200-1.300z" fill="#fff" />
    </g>
  );
}

function Lotus({ ctx: { r, u } }: { ctx: Ctx }) {
  const petal = (d: string, fill: string) => <path d={d} fill={fill} stroke={r.deep} strokeWidth="1.700" strokeLinejoin="round" />;
  return (
    <g>
      <path d="M14 63c5-5 11-6.500 18-6.500S45 58 50 63c-4 3-10 4.600-18 4.600S18 66 14 63z" fill="#1E7F54" stroke="#063B26" strokeWidth="1.600" strokeLinejoin="round" />
      {petal('M32 60C14 58 5 46 4 31c11 1 21 9 26 21z', r.dark)}
      {petal('M32 60c18-2 27-14 28-29-11 1-21 9-26 21z', r.dark)}
      {petal('M32 60C20 53 13.500 38 17 18c10 7 16 20 16 36z', u('body'))}
      {petal('M32 60c12-7 18.500-22 15-42-10 7-16 20-16 36z', r.mid)}
      <circle cx="32" cy="17" r="6.500" fill={GOLD.light} stroke={GOLD.deep} strokeWidth="1.500" />
      <path d="M32 6v5M24 9l3 4.500M40 9l-3 4.500" stroke={GOLD.mid} strokeWidth="2.200" strokeLinecap="round" />
      {petal('M32 62C22 51 21 33 32 15c11 18 10 36 0 47z', u('ball'))}
      <path d="M28.200 47c-2-8.500-.6-16.500 2.600-23.500" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="2.400" strokeLinecap="round" />
      <path d="M8.500 35.500c5 1.500 9.500 5 13 9.500M55.500 35.500c-3 1-6 2.600-8.500 4.800" fill="none" stroke={r.light} strokeOpacity=".9" strokeWidth="1.800" strokeLinecap="round" />
    </g>
  );
}

function Crown({ ctx: { r, u } }: { ctx: Ctx }) {
  return (
    <g>
      {/* cushion */}
      <path d="M13 60c-1-6 3.500-9 7-9h24c3.500 0 8 3 7 9-.8 4.800-8 7.600-19 7.600S13.800 64.800 13 60z" fill={u('body')} stroke={r.deep} strokeWidth="1.800" strokeLinejoin="round" />
      <path d="M18 58.500c1-2.500 2.500-3.500 5-3.800" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="2.200" strokeLinecap="round" />
      {/* velvet inside */}
      <path d="M14 26c4 7 9 9 18 9s14-2 18-9v22H14z" fill={r.dark} />
      {/* gold crown */}
      <path d="M8 21l10 11 14-22 14 22 10-11-5 30c-4.500 3-11 4.500-19 4.500S17.500 54 13 51z" fill={u('gold')} stroke={GOLD.deep} strokeWidth="1.800" strokeLinejoin="round" />
      <path d="M13.500 44.500c5 2.600 11 3.800 18.500 3.800s13.500-1.200 18.500-3.800" fill="none" stroke={GOLD.dark} strokeWidth="1.800" strokeLinecap="round" />
      <path d="M12.500 28l3.200 17" stroke="#fff" strokeOpacity=".7" strokeWidth="2.200" strokeLinecap="round" />
      {/* stones in the seat colour do the identifying */}
      <g stroke={r.deep} strokeWidth="1.500">
        <circle cx="32" cy="8.500" r="6" fill={u('ball')} /><circle cx="7.500" cy="19" r="4.800" fill={u('ball')} /><circle cx="56.500" cy="19" r="4.800" fill={u('ball')} />
        <path d="M32 27l8 8.500-8 8.500-8-8.500z" fill={u('ball')} strokeLinejoin="round" />
      </g>
      <circle cx="30.200" cy="6.600" r="1.800" fill="#fff" /><path d="M28 35l4-4.500" stroke="#fff" strokeWidth="1.800" strokeLinecap="round" />
    </g>
  );
}

function Robot({ ctx: { r, u } }: { ctx: Ctx }) {
  return (
    <g>
      <path d="M32 11V5" stroke={r.deep} strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="4.500" r="4" fill={GOLD.light} stroke={GOLD.deep} strokeWidth="1.500" />
      {/* body */}
      <path d="M17 50h30l3 11c-2 4-9 6.600-18 6.600S16 65 14 61z" fill={u('body')} stroke={r.deep} strokeWidth="1.800" strokeLinejoin="round" />
      <circle cx="32" cy="58.500" r="4.200" fill="#FFF4DF" stroke={r.deep} strokeWidth="1.400" /><circle cx="32" cy="58.500" r="1.800" fill={r.mid} />
      {/* ears */}
      <rect x="4" y="25" width="9" height="15" rx="4.500" fill={r.dark} stroke={r.deep} strokeWidth="1.700" /><rect x="51" y="25" width="9" height="15" rx="4.500" fill={r.dark} stroke={r.deep} strokeWidth="1.700" />
      {/* head */}
      <rect x="9" y="11" width="46" height="41" rx="17" fill={u('ball')} stroke={r.deep} strokeWidth="1.800" />
      <rect x="15.500" y="22" width="33" height="21" rx="10.500" fill="#0B2530" stroke={r.deep} strokeWidth="1.500" />
      <circle cx="24.500" cy="31.500" r="4.300" fill="#8DF5FF" /><circle cx="39.500" cy="31.500" r="4.300" fill="#8DF5FF" />
      <circle cx="23.200" cy="30" r="1.500" fill="#fff" /><circle cx="38.200" cy="30" r="1.500" fill="#fff" />
      <path d="M28.500 38c1 1.200 2.200 1.700 3.500 1.700s2.500-.5 3.500-1.700" fill="none" stroke="#8DF5FF" strokeWidth="1.800" strokeLinecap="round" />
      <path d="M16.500 20.500c2.500-3.500 6-5.300 10.500-5.500" fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

function Diya({ ctx: { r, u } }: { ctx: Ctx }) {
  return (
    <g>
      {/* flame */}
      <g className="diya-flame">
        <ellipse cx="32" cy="22" rx="25" ry="27" fill={u('glow')} />
        <path d="M32 0c3 9 12 14 12 25a12 12 0 0 1-24 0c0-6 4-9 6-14 1 3 2 4.500 3.500 5C31 11 30.500 5 32 0z" fill="#FF8A1F" stroke="#8A3200" strokeWidth="1.500" strokeLinejoin="round" />
        <path d="M32 12c2 6 7 8.500 7 14.500a7 7 0 0 1-14 0c0-4.500 5-8 7-14.500z" fill="#FFD54A" /><path d="M32 22c1 3 3.500 4 3.500 7a3.500 3.500 0 0 1-7 0c0-2.500 2.500-4 3.500-7z" fill="#FFFBE6" />
      </g>
      <path d="M32 34v8" stroke="#5B3A1A" strokeWidth="3" strokeLinecap="round" />
      {/* bowl */}
      <path d="M5 40c0 15 11 27.600 27 27.600S59 55 59 40z" fill={u('body')} stroke={r.deep} strokeWidth="1.800" strokeLinejoin="round" />
      <path d="M9 49c3 2.500 5.500 2.500 8 0 2.500 2.500 5 2.500 7.500 0 2.500 2.500 5 2.500 7.500 0 2.500 2.500 5 2.500 7.500 0 2.500 2.500 5 2.500 7.500 0 2.500 2.500 5 2.500 8 0" fill="none" stroke={GOLD.light} strokeWidth="2.400" strokeLinecap="round" />
      <g fill={GOLD.light}><circle cx="21" cy="57" r="1.900" /><circle cx="32" cy="59.500" r="2.300" /><circle cx="43" cy="57" r="1.900" /></g>
      <ellipse cx="32" cy="40" rx="27" ry="6.200" fill={u('gold')} stroke={GOLD.deep} strokeWidth="1.600" />
      <ellipse cx="32" cy="40.500" rx="21" ry="3.700" fill="#6B3500" /><ellipse cx="32" cy="41.200" rx="17" ry="2.300" fill="#F2A81D" />
      <path d="M10 46c1 4 2.500 7 5 10" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2.200" strokeLinecap="round" />
    </g>
  );
}

/** Shape cue for people who cannot rely on colour: triangle, circle, square, diamond. */
function AssistMark({ color }: { color: Color }) {
  const shape = {
    red: <path d="M32 40.500l7.600 13H24.400z" />,
    green: <circle cx="32" cy="48.500" r="6.600" />,
    yellow: <rect x="25.800" y="42.300" width="12.400" height="12.400" rx="1.200" />,
    blue: <path d="M32 39.800l8 8.700-8 8.700-8-8.700z" />,
  }[color];
  return (
    <g>
      <circle cx="32" cy="48.500" r="13" fill="#FFFBF2" stroke={RAMP[color].deep} strokeWidth="2" />
      <g fill={RAMP[color].deep} strokeLinejoin="round">{shape}</g>
    </g>
  );
}

const SKINS: Record<TokenSkinId, (p: { ctx: Ctx }) => ReactNode> = { classic: Pawn, gem: Gem, lotus: Lotus, crown: Crown, robot: Robot, diya: Diya };
