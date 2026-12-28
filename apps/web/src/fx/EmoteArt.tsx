import { SEAT_COLORS } from '@ludo/engine';
import type { Seat } from '@ludo/engine';
import type { ReactionId } from '@ludo/shared';
import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useReducedMotion } from '../stores/settings';
import './emotes.css';

/**
 * The emotes are the game's own pawn with a face, in the player's colour: a round head on a collar, viewBox 0 0 64 64.
 * Every feature that moves is its own group with a class; emotes.css does the acting.
 */
export type EmoteId = Extract<ReactionId, 'laugh' | 'cool' | 'cry' | 'angry' | 'love' | 'shock' | 'clap' | 'sleepy'>;

const INK = '#3a1a06';
const line = { fill: 'none', stroke: INK, strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Blush = (): ReactNode => <g fill="var(--e-dark)" opacity=".34"><ellipse cx="18.5" cy="34" rx="4" ry="2.4" /><ellipse cx="45.5" cy="34" rx="4" ry="2.4" /></g>;
const HEART = 'M0 3.2C-1.4-1.9-8-1.6-8 3.2-8 7.4-3 9.6 0 13 3 9.6 8 7.4 8 3.2 8-1.6 1.4-1.9 0 3.2Z';
const Tear = ({ x, className }: { x: number; className: string }): ReactNode => <path className={className} transform={`translate(${x} 0)`} d="M0 0c2.6 3.8 3.6 5.4 3.6 7.2a3.6 3.6 0 0 1-7.200 0C-3.600 5.400-2.600 3.800 0 0Z" fill="#7fd4ff" stroke="#1d7fc4" strokeWidth="1" />;

const FACES: Readonly<Record<EmoteId, ReactNode>> = {
  laugh: (
    <>
      <Blush />
      <path d="M17 24.500q4.500-6 9 0M38 24.500q4.500-6 9 0" {...line} />
      <g className="em-jaw"><path d="M19 31h26c0 9-5 14.500-13 14.500S19 40 19 31Z" fill={INK} /><path d="M21 31h22v3.200H21Z" fill="#fff" /><path d="M23.500 41.500c2-3.600 5-4.600 8.500-4.600s6.500 1 8.500 4.600c-2 2.600-4.800 4-8.500 4s-6.500-1.400-8.500-4Z" fill="#ff6f61" /></g>
      <g><Tear x={14} className="em-joy" /><Tear x={50} className="em-joy em-late" /></g>
    </>
  ),
  cool: (
    <>
      <path d="M23 38.500c6 4.500 14 4 18.500-2.500" {...line} />
      <g className="em-shades">
        <path d="M9.500 22.500 14 20h36l4.500 2.500" fill="none" stroke="#120b16" strokeWidth="3" strokeLinecap="round" />
        <path d="M13.500 20h16.500c.4 8-2.600 12-8 12s-8.700-4.500-8.500-12ZM34 20h16.500c.2 7.500-3.100 12-8.500 12s-8.400-4-8-12Z" fill="#17111f" />
        <path d="M17 22.500h5l-4 6.500c-.8-1.800-1.100-4-1-6.500ZM37.500 22.500h5l-4 6.500c-.8-1.800-1.100-4-1-6.500Z" fill="#8fdcf0" opacity=".85" />
      </g>
      <path className="em-glint" d="M48 12.500l1.500 4 4 1.500-4 1.500-1.500 4-1.500-4-4-1.500 4-1.500Z" fill="#fff" />
    </>
  ),
  cry: (
    <>
      <path d="M17 20.500l8-3.500M47 20.500l-8-3.500" {...line} />
      <g className="em-stream"><path d="M17.500 28.500h7.500v19c0 4-7.500 4-7.500 0ZM39 28.500h7.500v19c0 4-7.500 4-7.500 0Z" fill="#7fd4ff" /><path className="em-flow" d="M21.200 28.500v20M42.800 28.500v20" stroke="#fff" strokeWidth="2" strokeDasharray="4 6" /></g>
      <path d="M16.500 27.500q4.800 4 9.500 0M38 27.500q4.800 4 9.500 0" {...line} />
      <path className="em-lip" d="M26 44c1.500-5.500 10.500-5.500 12 0" {...line} fill="#8d1f22" />
    </>
  ),
  angry: (
    <>
      <circle cx="32" cy="29" r="22" fill="#e5322d" className="em-rage" />
      <g className="em-brows"><path d="M15.500 18.500l11 5.500M48.500 18.500l-11 5.500" {...line} strokeWidth="4" /></g>
      <circle cx="22.500" cy="28.500" r="3" fill={INK} /><circle cx="41.500" cy="28.500" r="3" fill={INK} />
      <path d="M21 38.500h22v6.500H21Z" fill="#fff" stroke={INK} strokeWidth="2.600" strokeLinejoin="round" /><path d="M26.500 38.500V45M32 38.500V45M37.500 38.500V45M21 41.700h22" stroke={INK} strokeWidth="1.400" />
      <g fill="#fffbf2" stroke="#c9b48c" strokeWidth="1"><path className="em-steam" d="M6 24c-4.500 0-6-5-2.500-7C3 13 8 12 9.500 15c3.500-.5 5 4 2 6 .5 2-3 4-5.500 3Z" /><path className="em-steam em-steam-r" d="M58 24c4.500 0 6-5 2.500-7 .5-4-4.500-5-6-2-3.500-.5-5 4-2 6-.5 2 3 4 5.500 3Z" /></g>
    </>
  ),
  love: (
    <>
      <Blush />
      <g fill="#ff2f55" stroke="#8d0a2a" strokeWidth="1.300"><g transform="translate(22 19.500)"><path className="em-heart" d={HEART} /></g><g transform="translate(42 19.500)"><path className="em-heart em-late" d={HEART} /></g></g>
      <path d="M22.500 37c3.500 6.500 15.500 6.500 19 0" {...line} fill="#8d1f22" />
      <g fill="#ff6f8a"><g transform="translate(8 14) scale(.6)"><path className="em-float" d={HEART} /></g><g transform="translate(56 18) scale(.5)"><path className="em-float em-late" d={HEART} /></g></g>
    </>
  ),
  shock: (
    <>
      <g className="em-lift-brows"><path d="M17.500 13.500q4.500-4 9 0M37.500 13.500q4.500-4 9 0" {...line} /></g>
      <g className="em-eyes"><circle cx="22" cy="25" r="6.800" fill="#fff" stroke={INK} strokeWidth="2" /><circle cx="42" cy="25" r="6.800" fill="#fff" stroke={INK} strokeWidth="2" /><circle cx="22" cy="25" r="2.400" fill={INK} /><circle cx="42" cy="25" r="2.400" fill={INK} /></g>
      <ellipse className="em-gasp" cx="32" cy="41" rx="5" ry="6.500" fill="#5a1410" stroke={INK} strokeWidth="2" />
      <g className="em-lines" stroke="var(--e-dark)" strokeWidth="3" strokeLinecap="round"><path d="M32-3v-6M12 3 8-1.500M52 3l4-4.500" /></g>
    </>
  ),
  clap: (
    <>
      <Blush />
      <path d="M17.500 24q4.500-5.500 9 0M37.500 24q4.500-5.500 9 0" {...line} />
      <path d="M23 33c3.500 5 14.500 5 18 0" {...line} />
      <g stroke="var(--e-dark)" strokeWidth="1.800" fill="var(--e-light)">
        {/* Open palms, fingers up, seen from the side they meet on. */}
        <path className="em-hand" d="M14 61c-3-4-3.500-9.500-1.500-14l2.800-7.500c.8-2.200 3.900-1.300 3.400 1l-.7 3.500 3.600-7.200c1.100-2.200 4.200-.8 3.500 1.500l-1.200 3.800 2.500-3.500c1.400-1.900 4.100-.2 3.200 2L25.500 51C24.500 57 20 63.500 14 61Z" />
        <path className="em-hand em-hand-r" d="M50 61c3-4 3.500-9.500 1.500-14l-2.800-7.500c-.8-2.200-3.900-1.300-3.400 1l.7 3.500-3.600-7.200c-1.100-2.200-4.200-.8-3.500 1.500l1.200 3.800-2.500-3.500c-1.400-1.900-4.100-.2-3.200 2L38.500 51C39.500 57 44 63.500 50 61Z" />
      </g>
      <g className="em-smack" stroke="var(--e-dark)" strokeWidth="2.600" strokeLinecap="round"><path d="M32 39v-5M24.500 40l-2.500-4M39.500 40l2.500-4" /></g>
    </>
  ),
  sleepy: (
    <>
      <Blush />
      <path d="M17 26.500q4.500 4 9 0M38 26.500q4.500 4 9 0" {...line} />
      <ellipse className="em-snore" cx="30" cy="39" rx="3.600" ry="3" fill="#5a1410" />
      <circle className="em-bubble" cx="37.500" cy="35" r="7" fill="#dff5ff" fillOpacity=".85" stroke="#6fb8d8" strokeWidth="1.300" />
      <g fill="none" stroke="#177c8e" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path className="em-z" d="M47 9h7l-7 8h7" /><path className="em-z em-late" d="M56-3h5l-5 6h5" /></g>
    </>
  ),
};

export function isEmote(id: ReactionId): id is EmoteId { return id in FACES; }

/** Emote artwork only (picker buttons, bubbles). Unknown and chat ids fall back to the clapping pawn. */
export const EmoteArt = memo(function EmoteArt({ reaction, size, seat, still }: { reaction: ReactionId; size: number; /** Pawn colour; marigold without one. */ seat?: Seat; still?: boolean }): ReactNode {
  const reduced = useReducedMotion();
  const id: EmoteId = isEmote(reaction) ? reaction : 'clap';
  const c = seat === undefined ? null : SEAT_COLORS[seat];
  const style = (c
    ? { '--e': `var(--seat-${c})`, '--e-light': `var(--seat-${c}-light)`, '--e-dark': `var(--seat-${c}-dark)` }
    : { '--e': 'var(--marigold-500, #ffae0d)', '--e-light': 'var(--marigold-300, #ffdb7a)', '--e-dark': 'var(--marigold-700, #b86700)' }) as CSSProperties;
  return (
    <svg className={`em em-${id}`} data-still={still || reduced || undefined} style={style} width={size} height={size} viewBox="-4 -8 72 76" aria-hidden="true">
      <path d="M10 66c1-8 7-12 13-13h18c6 1 12 5 13 13 0 2-44 2-44 0Z" fill="var(--e-dark)" /><path d="M13 63.500c1.500-6 6-8.500 11-9h16c5 .5 9.500 3 11 9Z" fill="var(--e)" />
      <ellipse cx="32" cy="53" rx="14.500" ry="4.200" fill="var(--e-dark)" /><ellipse cx="32" cy="51.600" rx="14.500" ry="3.900" fill="var(--e-light)" />
      <g className="em-head">
        <circle cx="32" cy="29" r="23.500" fill="var(--e-dark)" /><circle cx="32" cy="28.500" r="21.800" fill="var(--e)" />
        <path d="M32 7a21.500 21.500 0 0 1 21.500 21.500c0 3-.6 5.900-1.700 8.500C49 24 40 14 22.500 9.200A21.400 21.400 0 0 1 32 7Z" fill="var(--e-light)" opacity=".5" />
        <ellipse cx="22" cy="13.500" rx="6.500" ry="3.200" transform="rotate(-32 22 13.500)" fill="#fff" opacity=".75" />
        {FACES[id]}
      </g>
    </svg>
  );
});
