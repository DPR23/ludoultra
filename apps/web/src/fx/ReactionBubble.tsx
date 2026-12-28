import { REACTIONS } from '@ludo/shared';
import type { ReactionId } from '@ludo/shared';
import type { Seat } from '@ludo/engine';
import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../stores/settings';
import { EmoteArt, isEmote } from './EmoteArt';

/** How long a bubble lives, pop to fade. Remove it from the tree no earlier than this. */
export const BUBBLE_MS = 2500;
const EDGE_PX = 8;

/** Animated emote or chat bubble. Put it in a zero-size, positioned anchor; it opens towards `side` and stays on screen. */
export function ReactionBubble({ reaction, seat, side }: { reaction: ReactionId; seat?: Seat; side: 'top' | 'bottom' }): ReactNode {
  const box = useRef<HTMLSpanElement>(null);
  const nudge = useRef<HTMLSpanElement>(null);
  const tail = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();
  const emote = isEmote(reaction);
  const text = REACTIONS.find((r) => r.id === reaction)?.text ?? '';

  // Seats sit close to the screen edge: slide the bubble back in and keep the tail on its owner.
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const shift = Math.max(EDGE_PX - rect.left, Math.min(0, document.documentElement.clientWidth - EDGE_PX - rect.right));
    const limited = Math.max(-rect.width / 2 + 20, Math.min(rect.width / 2 - 20, shift));
    if (nudge.current) nudge.current.style.left = `${limited}px`;
    if (tail.current) tail.current.style.transform = `translateX(${-limited}px)${side === 'bottom' ? ' scaleY(-1)' : ''}`;
  }, [reaction, side]);

  return (
    <span ref={box} className="fx-bubble" data-side={side} data-testid="reaction-bubble">
      <span ref={nudge} className="fx-bubble-nudge">
        <span className="fx-bubble-body" data-kind={emote ? 'emote' : 'chat'} data-reduced={reduced || undefined} role="status" aria-label={text}>
          {emote ? <EmoteArt reaction={reaction} size={64} seat={seat} /> : text}
          <svg ref={tail} className="fx-bubble-tail" viewBox="0 0 18 11" aria-hidden="true"><path d="M0 0h18c-5 1-7 5-9 11C7 5 5 1 0 0Z" fill="#fff4df" /></svg>
        </span>
      </span>
    </span>
  );
}
