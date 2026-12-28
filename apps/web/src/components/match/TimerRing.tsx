import { useEffect, useRef, useState } from 'react';
import { playSfx } from '../../audio';

/** Drains around the avatar until the turn plays itself. Ticks out loud in the last five seconds of my own turn. */
export function TimerRing({ deadline, total, mine }: { deadline: number; total: number; mine: boolean }) {
  const [left, setLeft] = useState(() => deadline - Date.now());
  const ticked = useRef(6);
  useEffect(() => {
    ticked.current = 6;
    const update = () => {
      const ms = deadline - Date.now();
      setLeft(ms);
      const s = Math.ceil(ms / 1000);
      if (mine && s > 0 && s < ticked.current && s <= 5) { ticked.current = s; playSfx('tick'); }
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [deadline, mine]);
  const f = Math.max(0, Math.min(1, left / (total * 1000)));
  const seconds = Math.max(0, Math.ceil(left / 1000));
  const urgent = seconds <= 5;
  return (
    <span className="timer-ring" role="timer" aria-label={`${seconds} seconds left`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="46" fill="none" stroke="rgb(0 0 0 / .4)" strokeWidth="8" />
        <circle cx="50" cy="50" r="46" fill="none" stroke={urgent ? '#FF4B3E' : '#FFFBF2'} strokeWidth="8" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - f} transform="rotate(-90 50 50)" style={{ transition: 'stroke-dashoffset 250ms linear' }} />
      </svg>
      {urgent && <b className="numerals">{seconds}</b>}
    </span>
  );
}
