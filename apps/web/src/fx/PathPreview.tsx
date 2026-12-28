import { SEAT_COLORS, YARD, playerAt, pointFor } from '@ludo/engine';
import type { GameState, MovePreview, Seat } from '@ludo/engine';
import type { ReactNode } from 'react';

/** Footsteps to the destination of the token under the finger, a landing mark, and a target on everyone it would hit. */
export function PathPreview({ preview, seat, state }: { preview: MovePreview; seat: Seat; state: GameState | undefined }): ReactNode {
  const { token, path, to, captures } = preview;
  const end = pointFor(seat, token, to);
  const color = `var(--seat-${SEAT_COLORS[seat]})`;
  return (
    <svg className="fx-preview" viewBox="0 0 15 15" aria-hidden="true" data-testid="move-preview">
      {path.slice(0, -1).map((steps, i) => {
        const p = pointFor(seat, token, steps);
        return (
          <g key={steps} className="fx-dot" style={{ animationDelay: `${i * 35}ms` }}>
            <circle cx={p.x} cy={p.y} r={0.21} fill="#fffbf2" /><circle cx={p.x} cy={p.y} r={0.145} fill={color} />
          </g>
        );
      })}
      <g transform={`translate(${end.x} ${end.y})`}>
        <g className="fx-target">
          <circle r={0.46} fill={color} opacity={0.28} />
          <circle r={0.43} fill="none" stroke="#fffbf2" strokeWidth={0.15} />
          <circle className="fx-target-dash" r={0.43} fill="none" stroke={captures.length > 0 ? 'var(--seat-red-dark, #A3161B)' : color} strokeWidth={0.09} strokeDasharray="0.45 0.225" />
        </g>
        {captures.length > 0 && (
          <g className="fx-cross" stroke="#fffbf2" strokeWidth={0.26} strokeLinecap="round">
            <path d="M-.78 0h.2M.58 0h.2M0-.78v.2M0 .58v.2" /><path d="M-.78 0h.2M.58 0h.2M0-.78v.2M0 .58v.2" stroke="var(--seat-red-dark, #A3161B)" strokeWidth={0.13} />
          </g>
        )}
      </g>
      {captures.map((c) => {
        const steps = state ? playerAt(state, c.seat)?.tokens[c.token] ?? YARD : YARD;
        if (steps === YARD) return null;
        const home = pointFor(c.seat, c.token, YARD);
        return <circle key={`${c.seat}-${c.token}`} className="fx-dot" cx={home.x} cy={home.y} r={0.62} fill="none" stroke={`var(--seat-${SEAT_COLORS[c.seat]}-dark, #333)`} strokeWidth={0.09} strokeDasharray="0.3 0.2" />;
      })}
    </svg>
  );
}
