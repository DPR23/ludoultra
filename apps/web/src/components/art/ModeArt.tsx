import { memo } from 'react';
import { TokenArt } from './TokenArt';
import { Trophy } from './Trinkets';

export type ModeId = 'solo' | 'local' | 'online' | 'room' | 'code' | 'tournament' | 'watch';

const Piece = ({ x, y, w, color, skin = 'classic', rotate = 0 }: { x: number; y: number; w: number; color: 'red' | 'green' | 'yellow' | 'blue'; skin?: 'classic' | 'robot'; rotate?: number }) => (
  <svg x={x} y={y} width={w} height={w * 1.25} style={{ overflow: 'visible' }}><g transform={`rotate(${rotate} ${w / 2} ${w})`}><svg width={w} height={w * 1.25} style={{ overflow: 'visible' }}><TokenArt color={color} skin={skin} /></svg></g></svg>
);
const Shade = ({ cx, w, y = 100 }: { cx: number; w: number; y?: number }) => <ellipse cx={cx} cy={y} rx={w} ry={w * 0.22} fill="#000" fillOpacity=".28" />;

/** Small scenes that sell each way of playing. 112 x 112, drawn to overlap the edge of their card. */
export const ModeArt = memo(function ModeArt({ mode, className, size }: { mode: ModeId; className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 112 112" width={size} height={size} className={className} aria-hidden="true" style={{ overflow: 'visible' }}>
      {SCENES[mode]}
    </svg>
  );
});

const SCENES: Record<ModeId, React.ReactNode> = {
  solo: <><Shade cx={40} w={24} y={98} /><Piece x={12} y={36} w={52} color="red" /><Shade cx={76} w={30} y={104} /><Piece x={42} y={20} w={68} color="yellow" skin="robot" /></>,
  local: (
    <>
      <Shade cx={56} w={46} y={102} />
      <g transform="rotate(-9 56 84)">
        <rect x="16" y="66" width="80" height="42" rx="10" fill="#04212A" /><rect x="16" y="63" width="80" height="41" rx="10" fill="#123A46" /><rect x="24" y="67.500" width="64" height="32" rx="4" fill="#FFF4DF" />
        <g><rect x="27" y="70" width="12" height="12" rx="2.500" fill="#1FA548" /><rect x="73" y="70" width="12" height="12" rx="2.500" fill="#FFC21A" /><rect x="27" y="85" width="12" height="12" rx="2.500" fill="#E5322D" /><rect x="73" y="85" width="12" height="12" rx="2.500" fill="#2468E8" /></g>
      </g>
      <Piece x={16} y={18} w={48} color="red" rotate={-7} /><Piece x={52} y={14} w={48} color="yellow" rotate={6} />
    </>
  ),
  online: (
    <>
      <Shade cx={56} w={38} y={106} />
      <circle cx="56" cy="57" r="44" fill="#0A3E8F" /><circle cx="56" cy="54" r="44" fill="#2A7BEE" />
      <g fill="#46C567"><path d="M18 36c10-14 22-20 34-22 6 6-2 12-6 16 4 8-6 14-12 12-4 6-10 8-16 6-3-4-2-8 0-12z" /><path d="M64 44c8-6 22-6 32 0 6 14 2 28-10 40-8-2-10-10-8-18-8-4-16-10-14-22z" /><path d="M34 66c10-2 18 4 20 10 0 8-6 14-10 20-12-4-20-12-24-20 2-6 8-9 14-10z" /></g>
      <path d="M19 38a40 40 0 0 1 24-22" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="5" strokeLinecap="round" /><path d="M96 64a42 42 0 0 1-40 32" fill="none" stroke="#0A3E8F" strokeOpacity=".5" strokeWidth="6" strokeLinecap="round" />
      <Piece x={10} y={30} w={34} color="red" /><Piece x={62} y={8} w={34} color="yellow" /><Piece x={56} y={52} w={34} color="green" />
    </>
  ),
  room: (
    <>
      <Shade cx={56} w={36} y={106} />
      <path d="M22 104V44a34 34 0 0 1 68 0v60z" fill="#3E1408" /><path d="M22 101V41a34 34 0 0 1 68 0v60z" fill="#FFC53D" /><path d="M30 101V43a26 26 0 0 1 52 0v58z" fill="#0A3B47" />
      <path d="M34 101V44a22 22 0 0 1 21-22v79zM78 101V44a22 22 0 0 0-21-22v79z" fill="#17859A" /><path d="M39 60h11v32H39zM62 60h11v32H62z" fill="#0F6172" /><path d="M39 55V46a13 13 0 0 1 11-12v21zM73 55V46a13 13 0 0 0-11-12v21z" fill="#0F6172" />
      <circle cx="51" cy="66" r="3.600" fill="#FFDB7A" /><circle cx="61" cy="66" r="3.600" fill="#FFDB7A" />
      <g transform="translate(70 58) rotate(24)"><path d="M14 12v40h12v-7h-6v-5h6v-7h-6V12z" fill="#FFDB7A" stroke="#7A3E00" strokeWidth="2.500" strokeLinejoin="round" /><circle cx="16" cy="4" r="14" fill="#FFC53D" stroke="#7A3E00" strokeWidth="2.500" /><circle cx="16" cy="4" r="5.500" fill="#E5322D" stroke="#7A3E00" strokeWidth="2.500" /><path d="M6-1a11 11 0 0 1 7-5" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" /></g>
    </>
  ),
  code: (
    <>
      <Shade cx={56} w={42} y={92} />
      <g transform="rotate(-10 56 58)">
        <path d="M8 36a6 6 0 0 1 6-6h84a6 6 0 0 1 6 6v13a10 10 0 0 0 0 20v13a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V69a10 10 0 0 0 0-20z" fill="#B9975A" transform="translate(0 4)" />
        <path d="M8 36a6 6 0 0 1 6-6h84a6 6 0 0 1 6 6v13a10 10 0 0 0 0 20v13a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V69a10 10 0 0 0 0-20z" fill="#FFF4DF" />
        <path d="M33 34v52" stroke="#B9975A" strokeWidth="2.500" strokeDasharray="3 5" strokeLinecap="round" /><circle cx="21" cy="59" r="6" fill="#E5322D" />
        <text x="68" y="69" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="27" letterSpacing="2" fill="#12303A">K7P</text>
      </g>
    </>
  ),
  watch: (
    <>
      <Shade cx={56} w={40} y={88} />
      <path d="M6 58c12-20 30-30 50-30s38 10 50 30c-12 20-30 30-50 30S18 78 6 58z" fill="#0A3B47" stroke="#0A3B47" strokeWidth="6" strokeLinejoin="round" transform="translate(0 4)" /><path d="M6 56c12-20 30-30 50-30s38 10 50 30c-12 20-30 30-50 30S18 76 6 56z" fill="#FFFFFF" stroke="#0A3B47" strokeWidth="6" strokeLinejoin="round" />
      <circle cx="56" cy="56" r="22" fill="#17859A" /><circle cx="56" cy="56" r="11" fill="#04212A" /><circle cx="49" cy="48" r="5.500" fill="#fff" />
    </>
  ),
  tournament: <><Shade cx={56} w={34} y={106} /><svg x="6" y="4" width="100" height="100" style={{ overflow: 'visible' }}><Trophy size={100} /></svg></>,
};
