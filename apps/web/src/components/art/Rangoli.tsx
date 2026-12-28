import { memo } from 'react';

/** Peacock-feather rangoli. Sits behind everything at very low contrast; `currentColor` is the ink. */
export const Rangoli = memo(function Rangoli({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const ring = (n: number, fn: (a: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => fn((i * 360) / n));
  return (
    <svg viewBox="-400 -400 800 800" className={className} style={style} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3">
      {ring(16, (a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d="M0-150C-46-220-52-300 0-385C52-300 46-220 0-150z" /><path d="M0-205C-24-248-27-292 0-338C27-292 24-248 0-205z" /><ellipse cy="-280" rx="11" ry="17" fill="currentColor" /><path d="M0-150v-50" />
        </g>
      ))}
      {ring(16, (a) => <g key={a} transform={`rotate(${a + 11.25})`}><path d="M0-250C-15-290-15-330 0-366C15-330 15-290 0-250z" fill="currentColor" fillOpacity=".5" stroke="none" /><circle cy="-388" r="6" fill="currentColor" stroke="none" /></g>)}
      <circle r="140" /><circle r="128" strokeDasharray="2 12" strokeLinecap="round" strokeWidth="6" />
      {ring(12, (a) => <path key={a} transform={`rotate(${a})`} d="M0-40C-26-66-26-96 0-120C26-96 26-66 0-40z" />)}
      {ring(12, (a) => <circle key={a} transform={`rotate(${a + 15})`} cy="-108" r="5" fill="currentColor" stroke="none" />)}
      <circle r="34" /><circle r="14" fill="currentColor" stroke="none" />
    </svg>
  );
});
