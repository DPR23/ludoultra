import { HOME, SEAT_COLORS, YARD, blockadeCells, previewMove } from '@ludo/engine';
import type { GameState, MovePreview, PlayerState, Seat, TokenId } from '@ludo/engine';
import type { SeatInfo, TokenSkinId } from '@ludo/shared';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { TokenArt } from '../components/art/TokenArt';
import { useReducedMotion, useSettings } from '../stores/settings';
import { BurstArt } from './BurstArt';
import { PathPreview } from './PathPreview';
import { Wall } from './Wall';
import { offerFocus } from './input';
import { hitBoxes, stackLayout } from './stackLayout';
import type { HitBox, Placement } from './stackLayout';
import { isStageToken, keyOf } from './stage';
import type { MotionKind, StageView, TokenMotion } from './stage';
import { LANDING, at, tokenFrames } from './tokenMotion';
import type { DisplayToken, Presentation } from './types';
import './fx.css';

const PAINTED_BELOW = new Set(['puff', 'release']);
const SHUFFLE_MS = 170;

export interface TokenLayerProps {
  view: Presentation;
  seats: SeatInfo[];
  /** Overrides view.tokens (tutorials, replays). */
  tokens?: DisplayToken[];
  interactive: boolean;
  onSelect: (t: TokenId) => void;
  /** State used for move previews. Defaults to the one carried by usePresentation's view. */
  state?: GameState;
}

export function TokenLayer({ view, seats, tokens: override, interactive, onSelect, state }: TokenLayerProps): ReactNode {
  const stage = view as Partial<StageView>;
  const tokens = override ?? view.tokens;
  const assist = useSettings((s) => s.colorAssist);
  const systemReduced = useReducedMotion();
  const reduced = stage.reduced ?? systemReduced;
  const root = useRef<HTMLDivElement>(null);
  const cellPx = useCellSize(root);
  const [aimed, setAimed] = useState<TokenId | null>(null);

  const layout = useMemo(() => stackLayout(tokens), [tokens]);
  const movable = useMemo(() => (interactive ? tokens.filter((t) => t.movable) : []), [tokens, interactive]);
  const boxes = useMemo(() => {
    const cut = hitBoxes(movable.map((t) => layout.get(keyOf(t))!), cellPx);
    return new Map(movable.map((t, i) => [keyOf(t), cut[i]!]));
  }, [movable, layout, cellPx]);

  const game = state ?? stage.state;
  const previews = useMemo(() => new Map(movable.map((t) => [t.token, previewFor(game, t, view.die.value)])), [movable, game, view.die.value]);
  const target = movable.find((t) => t.token === aimed);
  const preview = target ? previews.get(target.token) : undefined;

  const walls = useMemo(() => wallsOnScreen(game, tokens), [game, tokens]);

  // The newest callback without re-rendering sixteen memoised tokens.
  const select = useRef(onSelect);
  useLayoutEffect(() => { select.current = onSelect; });
  const handleSelect = useCallback((t: TokenId) => { setAimed(null); select.current(t); }, []);
  const handleAim = useCallback((t: TokenId, on: boolean) => setAimed((now) => (on ? t : now === t ? null : now)), []);

  // Keyboard players land on the first token they may move.
  const firstMovable = movable[0] ? keyOf(movable[0]) : null;
  useLayoutEffect(() => {
    if (firstMovable) offerFocus(root.current?.querySelector<HTMLElement>(`[data-testid="token-${firstMovable}"]`) ?? null);
  }, [firstMovable]);

  const bursts = stage.bursts ?? [];
  return (
    <div ref={root} className="fx-tokens" data-testid="token-layer" data-reduced={reduced || undefined}>
      {walls.map((w) => <Wall key={`${w.seat}-${w.cell}`} seat={w.seat} cell={w.cell} />)}
      {target && preview && <PathPreview preview={preview} seat={target.seat} state={game} />}
      {bursts.filter((b) => PAINTED_BELOW.has(b.kind)).map((b) => <BurstArt key={b.id} burst={b} reduced={reduced} />)}
      {tokens.map((t) => {
        const key = keyOf(t);
        const info = seats.find((s) => s.seat === t.seat);
        const place = layout.get(key)!;
        const can = interactive && t.movable;
        return (
          <Token
            key={key} seat={t.seat} token={t.token} steps={t.steps} skin={info?.tokenSkin ?? 'classic'} assist={assist}
            x={place.x} y={place.y} scale={place.scale} z={place.z}
            motion={isStageToken(t) ? t.motion : null} plain={!isStageToken(t)} airborne={isStageToken(t) && t.airborne} cut={stage.cut ?? 0}
            movable={can} chosen={stage.chosen === t.token && view.activeSeat === t.seat} reduced={reduced}
            hit={boxes.get(key) ?? null} label={describe(t, can ? previews.get(t.token) : undefined)}
            onSelect={handleSelect} onAim={handleAim}
          />
        );
      })}
      {bursts.filter((b) => !PAINTED_BELOW.has(b.kind)).map((b) => <BurstArt key={b.id} burst={b} reduced={reduced} />)}
    </div>
  );
}

/* ---------- One token ---------- */

interface TokenProps extends Pick<Placement, 'x' | 'y' | 'scale' | 'z'> {
  seat: Seat; token: TokenId; steps: number; skin: TokenSkinId; assist: boolean;
  motion: TokenMotion | null; airborne: boolean; cut: number;
  /** No motion data at all: work it out from the change of steps. */
  plain: boolean;
  movable: boolean; chosen: boolean; reduced: boolean; hit: HitBox | null; label: string;
  onSelect: (t: TokenId) => void; onAim: (t: TokenId, on: boolean) => void;
}

const Token = memo(function Token(p: TokenProps): ReactNode {
  const { seat, token, x, y, movable, hit } = p;
  const ground = useRef<HTMLButtonElement>(null);
  const lift = useRef<HTMLSpanElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  useTokenAnimation(p, ground, lift, shadow);

  return (
    <button
      ref={ground} type="button" className="fx-token" disabled={!movable} aria-label={p.label}
      data-testid={`token-${seat}-${token}`} data-movable={movable ? 'true' : 'false'} data-steps={p.steps} data-chosen={p.chosen || undefined}
      style={{ transform: at({ x, y }), zIndex: p.z }}
      onClick={() => onlyIf(movable, () => p.onSelect(token))}
      onPointerEnter={() => onlyIf(movable, () => p.onAim(token, true))}
      onPointerDown={() => onlyIf(movable, () => p.onAim(token, true))}
      onPointerLeave={() => p.onAim(token, false)}
      onPointerCancel={() => p.onAim(token, false)}
      onFocus={() => onlyIf(movable, () => p.onAim(token, true))}
      onBlur={() => p.onAim(token, false)}
    >
      <span className="fx-slot" style={{ transform: `scale(${p.scale})` }}>
        <span ref={shadow} className="fx-shadow" />
        {movable && <span className="fx-ring" style={{ '--seat': `var(--seat-${SEAT_COLORS[seat]})` } as React.CSSProperties}><i /><i /></span>}
        <span ref={lift} className="fx-lift">
          {/* Out of step with its neighbours, so a row of movable pieces ripples instead of marching. */}
          <span className="fx-bob" style={{ animationDelay: `${token * -170}ms` }}>
            <TokenArt color={SEAT_COLORS[seat]} skin={p.skin} assist={p.assist} />
          </span>
          {movable && <span className="fx-key" aria-hidden="true">{token + 1}</span>}
        </span>
      </span>
      {hit && <span className="fx-hit" style={{ width: hit.half * 2, height: hit.half * 2, clipPath: hit.clip ?? undefined }} />}
    </button>
  );
});

function onlyIf(ok: boolean, fn: () => void): void { if (ok) fn(); }

/** Starts the animation that explains how the token got from its previous props to the current ones. */
function useTokenAnimation(
  p: TokenProps,
  ground: React.RefObject<HTMLElement | null>, lift: React.RefObject<HTMLElement | null>, shadow: React.RefObject<HTMLElement | null>,
): void {
  const last = useRef<{ x: number; y: number; steps: number; motion: number; airborne: boolean; cut: number } | null>(null);
  const running = useRef<Animation[]>([]);
  const { x, y, steps, motion, plain, airborne, cut, reduced } = p;

  useLayoutEffect(() => {
    const prev = last.current;
    last.current = { x, y, steps, motion: motion?.id ?? 0, airborne, cut };
    const g = ground.current;
    const l = lift.current;
    const s = shadow.current;
    if (!prev || !g || !l || !s || typeof g.animate !== 'function') return;
    const stopAll = (): void => { for (const a of running.current) a.cancel(); running.current = []; };
    if (prev.cut !== cut) { stopAll(); return; }

    const moved = prev.x !== x || prev.y !== y;
    const play = motion && motion.id !== prev.motion ? motion : plain && prev.steps !== steps ? inferred(prev.steps, steps, reduced) : null;
    if (play) {
      stopAll();
      const frames = tokenFrames(play.kind, prev, { x, y });
      // Finishes a frame early: the queue's timer and the browser's frame clock never agree to the millisecond.
      const timing: KeyframeAnimationOptions = { duration: Math.max(40, play.ms - 10), delay: play.delay, fill: 'both' };
      running.current = [g.animate(frames.ground, timing), l.animate(frames.lift, timing), s.animate(frames.shadow, timing)];
      for (const a of running.current) a.onfinish = () => a.cancel();
      return;
    }
    if (moved) running.current.push(g.animate([{ transform: at(prev) }, { transform: at({ x, y }) }], { duration: reduced ? 1 : SHUFFLE_MS, easing: 'cubic-bezier(.3,.7,.3,1)' }));
    if (prev.airborne && !airborne && !reduced) running.current.push(l.animate(LANDING, { duration: 260 }));
  });
}

/** Plain Presentation objects carry no motion; the change of steps tells enough. */
function inferred(from: number, to: number, reduced: boolean): Omit<TokenMotion, 'id'> | null {
  const kind: MotionKind | null = reduced ? 'fade'
    : to === YARD ? 'captured' : from === YARD ? 'release' : to >= HOME ? 'home' : to === from + 1 ? 'hop' : null;
  if (!kind) return null;
  return { kind, ms: { hop: 150, release: 380, home: 440, captured: 600, recall: 420, glide: 380, fade: 200 }[kind], delay: 0 };
}

/* ---------- Helpers ---------- */

/** Fortress walls as displayed: a pair counts once both pieces stand, and falls when one takes off. */
function wallsOnScreen(state: GameState | undefined, tokens: readonly DisplayToken[]): { seat: Seat; cell: number }[] {
  if (!state?.rules.blockades) return [];
  const players = state.players.map((p) => {
    const shown: PlayerState['tokens'] = [YARD, YARD, YARD, YARD];
    for (const t of tokens) if (t.seat === p.seat && !(isStageToken(t) && t.airborne)) shown[t.token] = t.steps;
    return { ...p, tokens: shown };
  });
  return blockadeCells({ ...state, players });
}

function useCellSize(root: React.RefObject<HTMLElement | null>): number {
  const [px, setPx] = useState(24);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = (): void => { if (el.offsetWidth > 0) setPx(Math.round((el.offsetWidth / 15) * 10) / 10); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);
  return px;
}

function previewFor(state: GameState | undefined, t: DisplayToken, die: number | null): MovePreview | undefined {
  const exact = state && state.turn === t.seat ? previewMove(state, t.token) : null;
  if (exact) return exact;
  if (die === null) return undefined;
  const path = t.steps === YARD ? [0] : Array.from({ length: die }, (_, i) => t.steps + 1 + i).filter((s) => s <= HOME);
  const to = path.at(-1) ?? t.steps;
  return {
    token: t.token, from: t.steps, to, path, releases: t.steps === YARD, captures: [], reachesHome: to === HOME,
    entersHomeLane: false, landsOnSafe: false, grantsExtraTurn: false,
  };
}

const NAMES = ['Red', 'Green', 'Yellow', 'Blue'] as const;
function describe(t: DisplayToken, move?: MovePreview): string {
  const where = t.steps === YARD ? 'in the yard' : t.steps >= HOME ? 'home' : t.steps > 50 ? `in the home lane, ${HOME - t.steps} from home` : `on square ${t.steps + 1} of 51`;
  const base = `${NAMES[t.seat]} token ${t.token + 1}, ${where}`;
  if (!move) return base;
  const victims = [...new Set(move.captures.map((c) => NAMES[c.seat]))].join(' and ');
  const what = move.releases ? 'Bring it out' : move.reachesHome ? 'Move it home' : `Move ${move.path.length} ${move.path.length === 1 ? 'square' : 'squares'}`;
  const extra = victims ? `, captures ${victims}` : move.landsOnSafe && !move.reachesHome ? ', safe square' : '';
  return `${base}. ${what}${extra}`;
}

