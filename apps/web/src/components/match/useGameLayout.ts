import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

export interface GameLayout { mode: 'stack' | 'side'; board: number; seat: number; avatar: number; dice: number; side: number; compact: boolean }

/** Front edge of the board, below its square. */
const LIP = 1.028;
const clamp = (min: number, v: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * The board gets every pixel the seats and the dice do not need. Upright screens stack; wide ones put the
 * players beside the board. Pure, so the fit can be tested without a browser.
 */
export function gameLayout(w: number, h: number): GameLayout {
  if (w / h > 1.12) {
    const compact = h < 520;
    const minSide = clamp(158, w * 0.19, 270);
    const board = Math.floor(Math.min((h - (compact ? 4 : 12)) / LIP, w - 2 * minSide - 32));
    const side = Math.floor(Math.min((w - board) / 2 - 16, compact ? 250 : 330));
    const seat = compact ? 58 : clamp(76, h * 0.115, 104);
    return { mode: 'side', board, seat, avatar: compact ? 44 : seat * 0.76, dice: compact ? 64 : clamp(84, h * 0.13, 128), side, compact };
  }
  const compact = h < 700;
  const header = 50, gaps = compact ? 26 : 44;
  // Nearly square screens: seats and dice give way, up to a quarter of their size, before the board gets narrower.
  let seat = 0, dock = 0, board = 0;
  for (let k = 1; k >= 0.74 && board < w; k -= 0.04) {
    seat = Math.round(compact ? 52 : Math.max(56, clamp(60, h * 0.078, 92) * k));
    dock = Math.round(compact ? 86 : Math.max(96, clamp(108, h * 0.135, 164) * k));
    board = Math.floor(Math.min(w, (h - header - 2 * seat - dock - gaps) / LIP));
  }
  // whatever is left over makes the dice bigger, within reason
  const spare = Math.max(0, h - header - 2 * seat - dock - gaps - board * LIP);
  return { mode: 'stack', board, seat, avatar: seat - 8, dice: Math.floor(Math.min(dock * 0.78 + spare * 0.25, 132)), side: Math.floor(w / 2), compact };
}

export function useGameLayout(): [RefObject<HTMLDivElement | null>, GameLayout | null, CSSProperties] {
  const ref = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<GameLayout | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const s = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), h = el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
      if (w > 0 && h > 0) setLayout(gameLayout(w, h));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const vars = layout ? { '--board': `${layout.board}px`, '--seat-h': `${layout.seat}px`, '--dice': `${layout.dice}px`, '--side': `${layout.side}px` } as CSSProperties : {};
  return [ref, layout, vars];
}
