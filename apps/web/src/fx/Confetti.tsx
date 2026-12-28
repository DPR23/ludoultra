import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../stores/settings';
import { drift, launch } from './confettiPhysics';
import type { Piece } from './confettiPhysics';
import './fx.css';

const COLORS = ['#FFAE0D', '#FFC53D', '#E5322D', '#1FA548', '#2468E8', '#FFFBF2', '#FF7A66'];
const VOLLEYS_MS = [0, 1500, 3200];

/** Full-screen confetti on a canvas. Fires three volleys when `active` turns on, then stops by itself. Nothing under reduced motion. */
export function Confetti({ active, colors = COLORS }: { active: boolean; colors?: string[] }): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const palette = useRef(colors);
  useEffect(() => { palette.current = colors; });

  useEffect(() => {
    const el = canvas.current;
    if (!active || reduced || !el || typeof requestAnimationFrame !== 'function') return;
    const paint = el.getContext('2d');
    if (!paint) return;
    const stage = { width: 0, height: 0 };
    const fit = (): void => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      stage.width = window.innerWidth;
      stage.height = window.innerHeight;
      el.width = Math.round(stage.width * dpr);
      el.height = Math.round(stage.height * dpr);
      paint.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener('resize', fit);

    let pieces: Piece[] = [];
    let frame = 0;
    let before = 0;
    let played = 0;
    let volleys = [...VOLLEYS_MS];
    const tick = (now: number): void => {
      // A hidden tab gets no frames; the clamp makes the shower continue where it stopped.
      const dt = before ? Math.min(0.034, (now - before) / 1000) : 0;
      before = now;
      played += dt * 1000;
      while (volleys.length > 0 && volleys[0]! <= played) { volleys = volleys.slice(1); pieces.push(...launch(stage, palette.current)); }
      pieces = drift(pieces, stage, dt);
      paint.clearRect(0, 0, stage.width, stage.height);
      for (const p of pieces) if (p.wait <= 0) draw(paint, p);
      frame = pieces.length > 0 || volleys.length > 0 ? requestAnimationFrame(tick) : 0;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', fit);
      paint.clearRect(0, 0, stage.width, stage.height);
    };
  }, [active, reduced]);

  return active && !reduced ? <canvas ref={canvas} className="fx-confetti" aria-hidden="true" data-testid="confetti" /> : null;
}

function draw(paint: CanvasRenderingContext2D, p: Piece): void {
  const facing = Math.cos(p.roll);
  const cos = Math.cos(p.angle);
  const sin = Math.sin(p.angle);
  paint.save();
  paint.translate(p.x, p.y);
  paint.transform(cos, sin, -sin * facing, cos * facing, 0, 0);
  paint.fillStyle = facing > 0 ? p.color : p.back;
  const s = p.size;
  paint.beginPath();
  if (p.shape === 'paper') paint.rect(-s / 2, -s * 0.75, s, s * 1.5);
  else if (p.shape === 'dot') paint.arc(0, 0, s * 0.5, 0, Math.PI * 2);
  else if (p.shape === 'petal') { paint.moveTo(0, s); paint.bezierCurveTo(-s, s * 0.3, -s * 0.8, -s, 0, -s * 0.8); paint.bezierCurveTo(s * 0.8, -s, s, s * 0.3, 0, s); }
  else { paint.moveTo(-s * 0.2, -s * 1.6); paint.quadraticCurveTo(s, -s * 0.5, -s * 0.2, 0); paint.quadraticCurveTo(-s, s * 0.6, s * 0.2, s * 1.6); paint.lineTo(s * 0.55, s * 1.4); paint.quadraticCurveTo(-s * 0.5, s * 0.6, s * 0.2, 0); paint.quadraticCurveTo(s * 1.4, -s * 0.6, s * 0.2, -s * 1.7); }
  paint.fill();
  paint.restore();
}
