import { memo, useId } from 'react';

/**
 * LUDO ULTRA. Four letters, four seats: each letter is a moulded piece in a player colour.
 * The O is a die showing one, with a pawn standing on top of it.
 */
const L = 'M34 34V122H80';
const U = 'M120 34V88a34 34 0 0 0 68 0V34';
const D = 'M230 34H254a44 44 0 0 1 0 88H230z';
const LETTERS = [
  { d: L, light: '#FF8A73', mid: '#EE3B33', dark: '#8E1015' },
  { d: U, light: '#74E286', mid: '#22AC4D', dark: '#075327' },
  { d: D, light: '#FFE98F', mid: '#FFC21A', dark: '#A86B00' },
] as const;

export const Logo = memo(function Logo({ className, title = 'Ludo Ultra' }: { className?: string; title?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const stroke = { fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <svg viewBox="-4 -58 430 280" className={className} role="img" aria-label={title} style={{ overflow: 'visible' }}>
      <defs>
        {LETTERS.map((l, i) => (
          <linearGradient key={l.mid} id={`${id}${i}`} gradientUnits="userSpaceOnUse" x1="0" y1="18" x2="0" y2="140"><stop offset="0" stopColor={l.light} /><stop offset=".5" stopColor={l.mid} /><stop offset="1" stopColor={l.mid} /></linearGradient>
        ))}
        <linearGradient id={`${id}o`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7DB2FF" /><stop offset=".55" stopColor="#2A6EF0" /><stop offset="1" stopColor="#1F5BD6" /></linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE08A" /><stop offset="1" stopColor="#FFA90A" /></linearGradient>
        <radialGradient id={`${id}p`} cx=".36" cy=".3" r=".75"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor="#FFF1D2" /><stop offset="1" stopColor="#E0BE80" /></radialGradient>
        <linearGradient id={`${id}q`} x1="0" x2="1"><stop offset="0" stopColor="#F6E4C3" /><stop offset=".3" stopColor="#fff" /><stop offset="1" stopColor="#D3AF6D" /></linearGradient>
      </defs>

      {/* one dark lacquer backing holds the word together on any background */}
      <g transform="translate(0 10)" stroke="#021A21" strokeWidth="58" {...stroke}>
        {LETTERS.map((l) => <path key={l.d} d={l.d} />)}<rect x="316" y="36" width="82" height="86" rx="20" fill="#021A21" />
      </g>
      <g stroke="#04303C" strokeWidth="56" {...stroke}>
        {LETTERS.map((l) => <path key={l.d} d={l.d} />)}<rect x="316" y="36" width="82" height="86" rx="20" fill="#04303C" />
      </g>

      <path d="M357-55a24 24 0 0 1 10 45l8 34h-36l8-34a24 24 0 0 1 10-45z" fill="#04303C" stroke="#04303C" strokeWidth="14" strokeLinejoin="round" />

      {LETTERS.map((l, i) => (
        <g key={l.d} {...stroke}>
          {/* thickness */}
          {[13, 10, 7, 4].map((y) => <path key={y} d={l.d} transform={`translate(0 ${y})`} stroke={l.dark} strokeWidth="36" />)}
          <path d={l.d} stroke={`url(#${id}${i})`} strokeWidth="36" />
          {/* bevel: light catches the upper left of every stroke */}
          <path d={l.d} transform="translate(-1.500 -2.500)" stroke="#fff" strokeOpacity=".32" strokeWidth="27" /><path d={l.d} transform="translate(.6 .8)" stroke={`url(#${id}${i})`} strokeWidth="26" />
        </g>
      ))}
      {/* glints */}
      <g stroke="#fff" strokeOpacity=".9" strokeWidth="5" strokeLinecap="round" fill="none"><path d="M25 32v22" /><path d="M111 32v26" /><path d="M222 27h22" /></g>

      {/* O: a die showing one */}
      <g>
        <rect x="300" y="33" width="114" height="118" rx="33" fill="#0B2C75" /><rect x="300" y="18" width="114" height="120" rx="33" fill={`url(#${id}o)`} />
        <rect x="306" y="23" width="102" height="107" rx="28" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="4" />
        <circle cx="357" cy="78" r="27" fill="#0B2C75" /><circle cx="357" cy="80.500" r="26" fill="#FFF4DF" /><path d="M331.500 76a26 26 0 0 1 51 0 30 30 0 0 0-51 0z" fill="#C9A15A" />
        <path d="M312 50q3-19 22-22" fill="none" stroke="#fff" strokeOpacity=".95" strokeWidth="6" strokeLinecap="round" />
      </g>

      {/* the pawn on the die */}
      <g transform="translate(357 30) scale(1.06)">
        <ellipse cx="0" cy="0" rx="21" ry="7.500" fill="#071F56" fillOpacity=".6" />
        <path d="M-19-5c0-4 5-7 8-13 4-7 5-15 5-24H6c0 9 1 17 5 24 3 6 8 9 8 13 0 5-9 8-19 8S-19 0-19-5z" fill={`url(#${id}q)`} stroke="#5E3A08" strokeWidth="3" strokeLinejoin="round" />
        <ellipse cx="0" cy="-41" rx="13.500" ry="5" fill={`url(#${id}q)`} stroke="#5E3A08" strokeWidth="3" /><circle cx="0" cy="-60" r="19" fill={`url(#${id}p)`} stroke="#5E3A08" strokeWidth="3" /><ellipse cx="-7" cy="-68" rx="6" ry="4" fill="#fff" transform="rotate(-34 -7 -68)" />
      </g>

      {/* ULTRA on a marigold sash */}
      <g transform="translate(0 4)">
        <path d="M66 166L38 172L52 192L38 214L84 208zM358 166l28 6-14 20 14 22-46-6z" fill="#9A5200" />
        <path d="M70 160Q212 146 354 160a8 8 0 0 1 7 8v36a6 6 0 0 1-7 6Q212 196 70 210a6 6 0 0 1-7-6v-36a8 8 0 0 1 7-8z" fill="#9A5200" transform="translate(0 7)" />
        <path d="M70 158Q212 144 354 158a8 8 0 0 1 7 8v36a6 6 0 0 1-7 6Q212 194 70 208a6 6 0 0 1-7-6v-36a8 8 0 0 1 7-8z" fill={`url(#${id}r)`} />
        <path d="M74 163.500Q212 150 350 163.500" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" />
        <g fill="none" stroke="#5A2400" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M104 169.500v14.500a11 11 0 0 0 22 -1.500v-14.500" /><path d="M152 165.500v27l18-1.200" /><path d="M188 164.200l26-.6M201 164v26" />
          <path d="M236 190.500v-26.500l12 .4a8 8 0 0 1 0 16l-12-.4M249 181l9 10" /><path d="M280 193.500l12-26.500 12 28.500M285 185.500l14 .8" />
        </g>
      </g>
    </svg>
  );
});
