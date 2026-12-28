import type { AvatarId } from '@ludo/shared';
import { memo, useId, type CSSProperties, type ReactNode } from 'react';

/* Twelve animals, one construction: light from the upper left, a crescent of shade on the lower right,
 * the same glossy eyes, ears that break out of the medallion. Drawn on a 100 x 100 grid. */

const DARK = '#2A1710';

function Blob({ id, cx, cy, rx, ry, base, shade, dx = 4, dy = 5 }: { id: string; cx: number; cy: number; rx: number; ry: number; base: string; shade: string; dx?: number; dy?: number }) {
  return (
    <g>
      <clipPath id={id}><ellipse cx={cx} cy={cy} rx={rx} ry={ry} /></clipPath>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={shade} />
      <g clipPath={`url(#${id})`}><ellipse cx={cx - dx} cy={cy - dy} rx={rx} ry={ry} fill={base} /></g>
    </g>
  );
}
const Eye = ({ x, y, r = 5.2 }: { x: number; y: number; r?: number }) => (
  <g><ellipse cx={x} cy={y} rx={r} ry={r * 1.15} fill={DARK} /><circle cx={x - r * 0.32} cy={y - r * 0.42} r={r * 0.4} fill="#fff" /><circle cx={x + r * 0.38} cy={y + r * 0.5} r={r * 0.18} fill="#fff" fillOpacity=".8" /></g>
);
const Eyes = ({ x = 14, y, r }: { x?: number; y: number; r?: number }) => <><Eye x={50 - x} y={y} r={r} /><Eye x={50 + x} y={y} r={r} /></>;
const Blush = ({ x = 24, y, c = '#FF6B6B' }: { x?: number; y: number; c?: string }) => <g fill={c} fillOpacity=".38"><ellipse cx={50 - x} cy={y} rx="5.500" ry="3.600" /><ellipse cx={50 + x} cy={y} rx="5.500" ry="3.600" /></g>;
const Smile = ({ y, w = 7, c = DARK, s = 2.6 }: { y: number; w?: number; c?: string; s?: number }) => <path d={`M50 ${y - 4}v4M${50 - w} ${y}q${w / 2} ${w * 0.75} ${w} 0q${w / 2} ${w * 0.75} ${w} 0`} fill="none" stroke={c} strokeWidth={s} strokeLinecap="round" strokeLinejoin="round" />;
const Nose = ({ y, c }: { y: number; c: string }) => <><path d={`M43.500 ${y - 3}q6.500-3.200 13 0q1.500 1.200-.5 3.400l-4 3.600q-2 1.600-4 0l-4-3.600q-2-2.200-.5-3.400z`} fill={c} /><ellipse cx="47" cy={y - 2} rx="2.400" ry="1.100" fill="#fff" fillOpacity=".55" /></>;
/** Mirrors a left-hand part to the right. */
const Pair = ({ children }: { children: ReactNode }) => <>{children}<g transform="translate(100 0) scale(-1 1)">{children}</g></>;

type Draw = (id: string) => ReactNode;

const ANIMALS: Record<AvatarId, { bg: [string, string]; draw: Draw }> = {
  tiger: {
    bg: ['#4FC3CF', '#127B8D'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="104" rx="37" ry="24" fill="#E87613" /><ellipse cx="50" cy="104" rx="20" ry="20" fill="#FFF1DA" />
        <Pair><circle cx="23" cy="26" r="13" fill="#E87613" /><circle cx="24" cy="27" r="7.500" fill="#FFD9C7" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={50} rx={35} ry={32} base="#FF9A26" shade="#E2700E" />
        <Pair><ellipse cx="36" cy="36" rx="7" ry="5.500" fill="#FFF1DA" /><path d="M14.500 45q7-1 13 3.500q-7 2-12.500 1.500zM17 58q6-1.500 11 1q-4 3-8.500 4.500z" fill="#3A1B0C" /><ellipse cx="38" cy="64" rx="15" ry="12.500" fill="#FFF8EC" /></Pair>
        <ellipse cx="50" cy="71" rx="13" ry="10" fill="#FFF8EC" />
        <path d="M50 17q4.500 0 5 2l-5 15l-5-15q.5-2 5-2zM37.500 20.500q2-1.800 4-1.700l2.500 9zM62.500 20.500q-2-1.800-4-1.700l-2.500 9z" fill="#3A1B0C" />
        <Eyes y={48} /><Nose y={59} c="#E4576A" /><Smile y={68} />
      </>
    ),
  },
  elephant: {
    bg: ['#FFB38A', '#EE6C45'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="106" rx="34" ry="22" fill="#7E9CBA" />
        <Pair><path d="M34 26C16 12 0 26 1 48c1 18 14 30 27 24 8-4 10-14 10-24z" fill="#8AA7C4" /><path d="M31 34C19 25 8 33 9 49c1 13 10 20 18 16 6-3 8-10 8-18z" fill="#F7B3AB" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={44} rx={28} ry={30} base="#AFC7DE" shade="#83A0BE" />
        <Pair><path d="M39 63c-3 6-8 8-12 6 1-5 4-9 8-11z" fill="#FFF8EC" stroke="#CDB98F" strokeWidth="1" /></Pair>
        <path d="M50 52c-1 14-3 24 4 30 6 5 15 2 15-5" fill="none" stroke="#83A0BE" strokeWidth="17" strokeLinecap="round" /><path d="M49 50c-1 14-3 25 4 31 5 4 13 2 14.500-4" fill="none" stroke="#AFC7DE" strokeWidth="13" strokeLinecap="round" />
        <path d="M43 62q6 2.500 12 0M43 70q6 2.500 12-.500M47 79q5 1 9-3" fill="none" stroke="#83A0BE" strokeWidth="2.200" strokeLinecap="round" />
        <path d="M30 22Q50 8 70 22Q60 26 50 43Q40 26 30 22z" fill="#D8292A" stroke="#FFC53D" strokeWidth="3.200" strokeLinejoin="round" /><circle cx="50" cy="25" r="4.600" fill="#FFC53D" /><circle cx="50" cy="25" r="2" fill="#0F6172" />
        <Eyes x={16} y={49} r={4.8} /><Blush x={21} y={58} />
      </>
    ),
  },
  peacock: {
    bg: ['#FFE58F', '#F5B021'],
    draw: (i) => (
      <>
        {[-78, -52, -26, 0, 26, 52, 78].map((a) => (
          <g key={a} transform={`rotate(${a} 50 68)`}>
            <path d="M50 68C38 40 36 18 50 5c14 13 12 35 0 63z" fill={a % 52 === 0 ? '#15927A' : '#0E7A68'} />
            <ellipse cx="50" cy="20" rx="8" ry="10.500" fill="#8FE08A" /><ellipse cx="50" cy="21" rx="5.600" ry="7.600" fill="#F2A81D" /><ellipse cx="50" cy="22.500" rx="3.800" ry="5" fill="#123F9E" />
          </g>
        ))}
        <path d="M37 52c0 20-8 30-12 52h50c-4-22-12-32-12-52z" fill="#1559C9" /><path d="M37 52c0 20-8 30-12 52h20c-1-20 2-34 2-52z" fill="#2F7DEB" />
        <path d="M50 30V14M43 31L37 17M57 31l6-14" stroke="#0E4AA8" strokeWidth="2.200" strokeLinecap="round" /><g fill="#2FC3C9" stroke="#0E4AA8" strokeWidth="1"><circle cx="50" cy="12.500" r="3.800" /><circle cx="36" cy="15.500" r="3.500" /><circle cx="64" cy="15.500" r="3.500" /></g>
        <Blob id={`${i}h`} cx={50} cy={47} rx={20} ry={19} base="#3C8BF5" shade="#1559C9" />
        <Pair><ellipse cx="41" cy="45" rx="7.600" ry="8.400" fill="#fff" /></Pair><Eyes x={8.4} y={46} r={4.6} />
        <path d="M50 50c4 0 6.500 2.500 6.500 5.500L50 65l-6.500-9.500C43.500 52.500 46 50 50 50z" fill="#FFC53D" stroke="#C97500" strokeWidth="1.400" strokeLinejoin="round" />
      </>
    ),
  },
  fox: {
    bg: ['#B9F0DD', '#4DB79A'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="106" rx="34" ry="24" fill="#E2591B" /><path d="M36 88q14 8 28 0l-6 18H42z" fill="#FFF8EC" />
        <Pair><path d="M15 6Q12 5 12 9L15 44L44 28Q30 12 15 6z" fill="#E2591B" /><path d="M15 6Q12 5 12 9L13.300 24L28 14.500Q21 9 15 6z" fill="#3A1B0C" /><path d="M20 20L21 38L35 29Q28 23 20 20z" fill="#FFD9C7" /></Pair>
        <clipPath id={`${i}c`}><path d="M50 22c22 0 37 13 36 31-1 14-22 33-36 35-14-2-35-21-36-35-1-18 14-31 36-31z" /></clipPath>
        <g clipPath={`url(#${i}c)`}><rect width="100" height="100" fill="#D94E14" /><ellipse cx="46" cy="48" rx="37" ry="36" fill="#FF7A2B" /><Pair><path d="M8 50c14-4 30 2 36 18l6 24H0z" fill="#FFF8EC" /></Pair></g>
        <Eyes x={15} y={51} /><path d="M43 74q7-3.500 14 0q1 2.500-2 5l-5 4-5-4q-3-2.500-2-5z" fill={DARK} /><ellipse cx="47.500" cy="75.200" rx="2.400" ry="1" fill="#fff" fillOpacity=".6" /><Blush x={26} y={62} c="#FF9A6B" />
      </>
    ),
  },
  panda: {
    bg: ['#FFC2CB', '#EB6F88'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="106" rx="36" ry="24" fill="#2C3136" /><Pair><circle cx="22" cy="25" r="14" fill="#2C3136" /><circle cx="23" cy="26" r="7" fill="#4B535A" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={52} rx={37} ry={33} base="#FFFFFF" shade="#D3DCDA" />
        <Pair><ellipse cx="33.500" cy="51" rx="10.500" ry="13.500" fill="#2C3136" transform="rotate(28 33.500 51)" /></Pair>
        <g><circle cx="35.500" cy="49.500" r="5.800" fill="#fff" /><circle cx="64.500" cy="49.500" r="5.800" fill="#fff" /></g><Eyes y={49.8} r={4.7} />
        <Nose y={63} c="#2C3136" /><Smile y={71.500} w={6} /><Blush x={27} y={68} />
        <g stroke="#1B6E3A" strokeWidth="1"><path d="M62 98C66 84 74 78 90 74c0 12-10 22-28 24z" fill="#3FB56B" /><path d="M64 94c-1-12 3-20 11-27 6 8 3 20-11 27z" fill="#63CF86" /></g>
      </>
    ),
  },
  owl: {
    bg: ['#7D9BE8', '#2C4FAE'],
    draw: (i) => (
      <>
        <Pair><path d="M16 8Q12 6 13 11L18 40L44 26Q30 12 16 8z" fill="#7A4A26" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={62} rx={39} ry={46} base="#A66B3B" shade="#7A4A26" />
        <ellipse cx="50" cy="90" rx="25" ry="24" fill="#F3D3A0" /><path d="M36 80q4 5 8 0q4 5 8 0q4 5 8 0q4 5 6 0M40 90q4 5 8 0q4 5 8 0q4 5 6 0" fill="none" stroke="#A66B3B" strokeWidth="2.600" strokeLinecap="round" />
        <Pair><circle cx="33" cy="47" r="18" fill="#FFF1DA" /><circle cx="34" cy="47" r="12" fill="#FFB01A" /><circle cx="35" cy="47" r="7.800" fill={DARK} /></Pair>
        <g fill="#fff"><circle cx="32" cy="43.500" r="3.200" /><circle cx="62.500" cy="43.500" r="3.200" /></g>
        <path d="M50 52c4 0 6 2 6 5l-6 12-6-12c0-3 2-5 6-5z" fill="#FF9A26" stroke="#B4580B" strokeWidth="1.500" strokeLinejoin="round" /><path d="M15 32q16-8 33 6M85 32q-16-8-33 6" fill="none" stroke="#5E3517" strokeWidth="4.600" strokeLinecap="round" />
      </>
    ),
  },
  monkey: {
    bg: ['#FFE08A', '#F0A51C'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="106" rx="34" ry="22" fill="#7A4527" /><Pair><circle cx="13" cy="50" r="12.500" fill="#7A4527" /><circle cx="14.500" cy="50" r="7.500" fill="#F7C99A" /></Pair>
        <path d="M50 20q-14-2-12-14q6 6 9 5q-1-6 4-10q1 8 5 9q3-1 6-4q1 12-12 14z" fill="#7A4527" />
        <Blob id={`${i}h`} cx={50} cy={48} rx={36} ry={34} base="#9C5E37" shade="#7A4527" />
        <Pair><circle cx="37" cy="45" r="14.500" fill="#FBD6A8" /></Pair><ellipse cx="50" cy="64" rx="27" ry="19" fill="#FBD6A8" />
        <Eyes x={13} y={46} /><path d="M46.500 57.500v.1M53.500 57.500v.1" stroke="#7A4527" strokeWidth="4" strokeLinecap="round" />
        <path d="M34 65q16 5 32 0q-3 13-16 13T34 65z" fill="#8E1D22" /><path d="M41 74q9-4 18 0q-4 4-9 4t-9-4z" fill="#FF7E86" /><Blush x={24} y={60} />
      </>
    ),
  },
  rhino: {
    bg: ['#FFC29B', '#E8623A'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="108" rx="38" ry="26" fill="#74809A" /><Pair><path d="M26 30C14 26 12 12 18 5c10 2 17 10 17 20z" fill="#8995AE" /><path d="M25 25c-5-3-7-9-5-14 5 2 9 7 9 12z" fill="#F0ACA8" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={46} rx={31} ry={30} base="#A9B4CA" shade="#808CA6" /><Blob id={`${i}m`} cx={50} cy={71} rx={32} ry={20} base="#BFC9DB" shade="#929EB7" />
        <path d="M50 22c7 10 11 24 11 34q-11 6-22 0c0-10 4-24 11-34z" fill="#FFF1DA" stroke="#C9AE7A" strokeWidth="1.600" strokeLinejoin="round" /><path d="M50 22c-4 9-6 22-6 36q-3-.6-5-2c0-10 4-24 11-34z" fill="#fff" /><path d="M41 49q9 4 18 0M43.500 41q6.500 3 13 0" fill="none" stroke="#C9AE7A" strokeWidth="1.800" strokeLinecap="round" />
        <Eyes x={21} y={47} r={4.8} /><Pair><ellipse cx="35" cy="68" rx="3" ry="3.800" fill="#5A657F" transform="rotate(-18 35 68)" /></Pair><path d="M38 79q12 7 24 0" fill="none" stroke="#5A657F" strokeWidth="2.800" strokeLinecap="round" />
      </>
    ),
  },
  cobra: {
    bg: ['#FFD9A0', '#EE9130'],
    draw: (i) => (
      <>
        <path d="M50 6C80 6 97 28 90 54c-4 16-20 24-22 50H32c-2-26-18-34-22-50C3 28 20 6 50 6z" fill="#157A4C" /><path d="M48 8C24 8 10 28 14 52c3 15 19 24 21 52h15z" fill="#22985F" />
        <path d="M38 58c0 20-3 30-4 46h32c-1-16-4-26-4-46z" fill="#FBE3A9" /><path d="M37 72h26M36 82h28M35 92h30" stroke="#DDB765" strokeWidth="2.600" strokeLinecap="round" />
        <Pair><circle cx="21" cy="46" r="7" fill="#FFC53D" stroke="#0B4E30" strokeWidth="2.500" /><circle cx="21" cy="46" r="2.600" fill="#0B4E30" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={40} rx={25} ry={24} base="#4CC988" shade="#22985F" />
        <path d="M50 18l5 6-5 7-5-7z" fill="#FFC53D" stroke="#0B4E30" strokeWidth="1.500" strokeLinejoin="round" />
        <Eyes x={11.5} y={39} r={5.4} /><path d="M50 57v9M50 66l-4.500 6M50 66l4.500 6" stroke="#D8292A" strokeWidth="2.800" strokeLinecap="round" fill="none" />
        <path d="M37 53q13 8 26 0" fill="none" stroke="#0B4E30" strokeWidth="2.800" strokeLinecap="round" /><path d="M41 55l2 5 2.500-4M59 55l-2 5-2.500-4" fill="#fff" /><Blush x={19} y={48} c="#FFD54A" />
      </>
    ),
  },
  lion: {
    bg: ['#F2695D', '#B51E22'],
    draw: (i) => (
      <>
        {Array.from({ length: 12 }, (_, k) => <circle key={k} cx={50 + Math.cos((k * Math.PI) / 6) * 33} cy={50 + Math.sin((k * Math.PI) / 6) * 32} r="13" fill="#A94A12" />)}
        {Array.from({ length: 11 }, (_, k) => <circle key={k} cx={49 + Math.cos((k * Math.PI * 2) / 11 + 0.3) * 27} cy={49 + Math.sin((k * Math.PI * 2) / 11 + 0.3) * 27} r="11" fill="#DB7418" />)}
        <Pair><circle cx="29" cy="29" r="9" fill="#F2A83C" /><circle cx="30" cy="30" r="5" fill="#FFD9C7" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={52} rx={28} ry={27} base="#FFC863" shade="#EF9F2C" />
        <Pair><ellipse cx="41" cy="64" rx="11.500" ry="9.500" fill="#FFF8EC" /></Pair><ellipse cx="50" cy="70" rx="9" ry="8" fill="#FFF8EC" />
        <Eyes x={13} y={49} /><Nose y={59} c="#8E3B1B" /><Smile y={67} w={6} /><Blush x={21} y={59} />
        <path d="M37 38q4-4 8-1M63 38q-4-4-8-1" fill="none" stroke="#A94A12" strokeWidth="2.600" strokeLinecap="round" />
      </>
    ),
  },
  parrot: {
    bg: ['#FFF0C2', '#F4B95A'],
    draw: (i) => (
      <>
        <path d="M22 60c-4 16-4 30-2 46h60c2-16 2-30-2-46z" fill="#168A3C" /><path d="M20 74c-3 10-3 20-1 32h15c-6-10-10-20-14-32z" fill="#1F57C4" /><path d="M80 74c3 10 3 20 1 32H66c6-10 10-20 14-32z" fill="#1F57C4" />
        <path d="M50 24C40 20 38 8 42-1c4 4 6 6 8 11 2-5 4-7 8-11 4 9 2 21-8 25z" fill="#E5322D" /><path d="M42 24c-8 0-14-6-15-14 8 0 14 4 17 12zM58 24c8 0 14-6 15-14-8 0-14 4-17 12z" fill="#FFC21A" />
        <Blob id={`${i}h`} cx={50} cy={50} rx={33} ry={32} base="#44C463" shade="#168A3C" />
        <Pair><ellipse cx="32" cy="48" rx="13" ry="13.500" fill="#FFFBF2" /><ellipse cx="25" cy="64" rx="6.500" ry="4.600" fill="#FFC21A" /></Pair><Eyes x={16} y={48} r={5.8} />
        <path d="M50 38c13 0 18 8 16 19-2 10-10 18-16 23-6-5-14-13-16-23-2-11 3-19 16-19z" fill="#D8421B" /><path d="M48 39.500C38 41 34 48 35.500 57c1 6 4 11 8 15.500C40 60 41 48 48 39.500z" fill="#FF7A3D" /><path d="M41 63q9 6 18 0" fill="none" stroke="#8F2408" strokeWidth="2.600" strokeLinecap="round" /><path d="M45.500 48.500v.1M54.500 48.500v.1" stroke="#8F2408" strokeWidth="3.400" strokeLinecap="round" />
      </>
    ),
  },
  yak: {
    bg: ['#BDE6FA', '#4E9FD0'],
    draw: (i) => (
      <>
        <ellipse cx="50" cy="106" rx="42" ry="28" fill="#4E301F" />
        <Pair><path d="M30 34C8 36-2 20 5 4c4-3 7-1 7 3 0 10 8 14 22 14z" fill="#FFF1DA" stroke="#C9AE7A" strokeWidth="1.600" strokeLinejoin="round" /><path d="M26 42c-10-2-18 2-21 10 8 6 17 5 24-1z" fill="#6B4630" /></Pair>
        <Blob id={`${i}h`} cx={50} cy={54} rx={31} ry={37} base="#805539" shade="#5E3C27" />
        <Blob id={`${i}m`} cx={50} cy={75} rx={23} ry={15} base="#F0CBA6" shade="#D3A47B" /><Pair><ellipse cx="42" cy="72" rx="3.200" ry="2.600" fill="#7A4527" /></Pair><path d="M42 80q8 5 16 0" fill="none" stroke="#7A4527" strokeWidth="2.600" strokeLinecap="round" />
        <Eyes x={16} y={53} r={5} />
        <path d="M50 12c16-1 29 9 31 25l-7-3 1 13-9-8-2 11-8-9-6 10-6-10-8 9-2-11-9 8 1-13-7 3C21 21 34 11 50 12z" fill="#3E2415" /><path d="M46 15c-11 1-19 7-21 15l6-2 1 7 8-6 3 8 5-8z" fill="#5B3823" />
        <path d="M12 74c4 10 4 20 2 30h10zM88 74c-4 10-4 20-2 30H76z" fill="#3E2415" />
      </>
    ),
  },
};

export interface AvatarProps { id: AvatarId; size?: number; /** Ring colour; any CSS colour. */ ring?: string; className?: string; style?: CSSProperties; title?: string; dim?: boolean }

export const Avatar = memo(function Avatar({ id, size, ring = '#FFF4DF', className, style, title, dim }: AvatarProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const animal = ANIMALS[id] ?? ANIMALS.tiger;
  return (
    <svg
      viewBox="-4 -6 108 112" width={size ?? '100%'} height={size ?? '100%'} className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}
      style={{ display: 'block', overflow: 'visible', filter: dim ? 'grayscale(.9) brightness(.75)' : undefined, ...style }}
    >
      <defs>
        <radialGradient id={`${uid}bg`} cx=".38" cy=".28" r=".85"><stop offset="0" stopColor={animal.bg[0]} /><stop offset="1" stopColor={animal.bg[1]} /></radialGradient>
        {/* open at the top so ears, horns and crests break out of the ring */}
        <clipPath id={`${uid}open`}><path d="M3.500 50a46.500 46.500 0 0 0 93 0V-8h-93z" /></clipPath>
        <clipPath id={`${uid}low`}><path d="M-4 52h108v60H-4z" /></clipPath>
      </defs>
      <circle cx="50" cy="53" r="50" fill="#000" fillOpacity=".28" />
      <circle cx="50" cy="50" r="50" fill={ring} /><circle cx="50" cy="50" r="45" fill={`url(#${uid}bg)`} />
      <g clipPath={`url(#${uid}open)`}>{animal.draw(uid)}</g>
      {/* the front half of the ring passes over the shoulders */}
      <circle cx="50" cy="50" r="47.500" fill="none" stroke={ring} strokeWidth="5" clipPath={`url(#${uid}low)`} />
    </svg>
  );
});
