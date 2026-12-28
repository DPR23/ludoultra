import { BASE_ORIGINS, HOME_LANES, SEAT_COLORS, START_CELLS, STAR_CELLS, TRACK, yardPoint } from '@ludo/engine';
import type { DieValue, Seat } from '@ludo/engine';
import { DICE_SKINS, REACTIONS } from '@ludo/shared';
import type { RewardBreakdown } from '@ludo/shared';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/baloo-2';
import '@fontsource-variable/figtree';
import '../../styles/tokens.css';
import { initAudio } from '../../audio';
import { Confetti, Dice, DiceFace, EmoteArt, LoadingScreen, ReactionBubble, RewardReveal, ScreenTransition, TokenLayer, usePresentation } from '../index';
import * as audioLab from './audioLab';
import { DemoController } from './DemoController';
import type { DemoOptions } from './DemoController';

/* Dev only - never imported by the app. ?view=board|dice|... plus JSON options in ?o= */
const params = new URLSearchParams(location.search);
const view = params.get('view') ?? 'board';
const options = JSON.parse(params.get('o') ?? '{}') as DemoOptions & { size?: number; hold?: boolean; skin?: string };

/** Plain board so the layer can be judged without the game screen. */
function TestBoard() {
  return (
    <svg viewBox="0 0 15 15" style={{ position: 'absolute', inset: 0 }}>
      <rect width="15" height="15" rx=".4" fill="#fff4df" />
      {BASE_ORIGINS.map((o, s) => <rect key={s} x={o.col + 0.15} y={o.row + 0.15} width="5.7" height="5.7" rx=".7" fill={`var(--seat-${SEAT_COLORS[s as Seat]})`} />)}
      {BASE_ORIGINS.map((o, s) => <rect key={s} x={o.col + 1} y={o.row + 1} width="4" height="4" rx=".6" fill="#fffbf2" />)}
      {([0, 1, 2, 3] as const).flatMap((s) => ([0, 1, 2, 3] as const).map((t) => { const p = yardPoint(s, t); return <circle key={`${s}${t}`} cx={p.x} cy={p.y} r=".62" fill={`var(--seat-${SEAT_COLORS[s]})`} opacity=".3" />; }))}
      {TRACK.map((c, i) => {
        const start = START_CELLS.indexOf(i);
        return <g key={i}><rect x={c.col + 0.04} y={c.row + 0.04} width=".92" height=".92" rx=".14" fill={start >= 0 ? `var(--seat-${SEAT_COLORS[start as Seat]})` : '#fffbf2'} stroke="#e6cc9c" strokeWidth=".05" />
          {STAR_CELLS.includes(i) && <circle cx={c.col + 0.5} cy={c.row + 0.5} r=".3" fill="none" stroke="#c98800" strokeWidth=".08" />}</g>;
      })}
      {HOME_LANES.flatMap((lane, s) => lane.map((c) => <rect key={`${s}-${c.col}-${c.row}`} x={c.col + 0.04} y={c.row + 0.04} width=".92" height=".92" rx=".14" fill={`var(--seat-${SEAT_COLORS[s as Seat]})`} />))}
      <path d="M6 9L7.5 7.5L9 9Z" fill="var(--seat-red)" /><path d="M6 6L7.5 7.5L6 9Z" fill="var(--seat-green)" /><path d="M6 6L7.5 7.5L9 6Z" fill="var(--seat-yellow)" /><path d="M9 6L7.5 7.5L9 9Z" fill="var(--seat-blue)" />
    </svg>
  );
}

function BoardView() {
  const controller = useMemo(() => new DemoController(options), []);
  const { snapshot, view: v } = usePresentation(controller);
  useEffect(() => {
    Object.assign(window, { __c: controller, __v: () => v });
  });
  useEffect(() => { if (!options.hold) controller.begin(); return () => controller.dispose(); }, [controller]);
  const size = options.size ?? 340;
  const seat = snapshot.seats.find((s) => s.seat === v.activeSeat)!;
  return (
    <div style={{ padding: 16, width: size + 32 }}>
      <div style={{ position: 'relative', width: size, height: size, borderRadius: 12 }} id="board">
        <TestBoard />
        <TokenLayer view={v} seats={snapshot.seats} interactive onSelect={v.select} />
      </div>
      <div style={{ display: 'flex', gap: 24, alignItems: 'center', height: 130, color: '#fff4df' }}>
        <Dice value={v.die.value} rolling={v.die.rolling} skin={seat.diceSkin} size={84} onRoll={v.roll} disabled={!v.canRoll} hint={v.canRoll} />
        <div id="status">{seat.name} {v.busy ? 'busy' : 'idle'}<br />{v.callout?.text}</div>
      </div>
    </div>
  );
}

function DiceView() {
  const [n, setN] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [value, setValue] = useState<DieValue>(5);
  useEffect(() => { Object.assign(window, { __roll: (to: DieValue, ms = 520) => { setRolling(true); setTimeout(() => { setValue(to); setRolling(false); setN((x) => x + 1); }, ms); }, __set: setValue }); });
  const size = options.size ?? 96;
  const skins = options.skin ? DICE_SKINS.filter((s) => s.id === options.skin) : DICE_SKINS;
  return (
    <div style={{ padding: 30, width: 'fit-content' }} data-n={n}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(4, skins.length)}, auto)`, gap: size * 0.45 }}>
        {skins.map((s, i) => <Dice key={s.id} skin={s.id} size={size} value={((value + i - 1) % 6 + 1) as DieValue} rolling={rolling} onRoll={() => {}} hint={false} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, auto)', gap: 14, marginTop: size * 0.5, width: 'fit-content' }}>
        {!options.skin && DICE_SKINS.map((s) => ([1, 2, 3, 4, 5, 6] as const).map((v) => <DiceFace key={`${s.id}${v}`} skin={s.id} value={v} size={44} />))}
      </div>
    </div>
  );
}

function EmoteView() {
  const emotes = REACTIONS.filter((r) => r.kind === 'emote');
  return (
    <div style={{ padding: 24, color: '#fff4df' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 150px)', gap: 14 }}>
        {emotes.map((r) => <div key={r.id} data-emote={r.id} style={{ background: '#fff4df', borderRadius: 20, display: 'grid', placeItems: 'center', height: 150 }}><EmoteArt reaction={r.id} size={options.size ?? 120} /></div>)}
      </div>
      <div style={{ display: 'flex', gap: 80, margin: '150px 0 0 20px' }}>
        {(['laugh', 'nice-move', 'love', 'well-played', 'angry'] as const).map((r, i) => (
          <span key={r} style={{ position: 'relative', width: 56, height: 56, borderRadius: 28, background: '#0f6172' }}>
            <span style={{ position: 'absolute', left: '50%', top: '50%' }}><ReactionBubble reaction={r} seat={(i % 4) as Seat} side={i % 2 ? 'bottom' : 'top'} /></span>
          </span>
        ))}
      </div>
    </div>
  );
}

const REWARD: RewardBreakdown = {
  coins: 238, xp: 210, levelBefore: 3, levelAfter: 4, unlocked: ['first-win', 'untouchable'],
  lines: [{ label: '1st place', coins: 150, xp: 100 }, { label: '4 captures', coins: 8, xp: 8 }, { label: 'First Victory', coins: 80, xp: 102 }],
};
function RewardView() {
  return (
    <div style={{ display: 'flex', gap: 24, padding: 24, alignItems: 'start' }}>
      {['#fff4df', '#0b4e5d'].map((bg, i) => <div key={bg} style={{ width: 330, padding: 20, borderRadius: 24, background: bg, color: i ? '#fffbf2' : '#12303a' }}><RewardReveal rewards={REWARD} xpAfter={480} /></div>)}
    </div>
  );
}
function ConfettiView() {
  return <><Confetti active /><div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: '#fff' }}>You won</div></>;
}
function ScreenView() {
  const [key, setKey] = useState('/a');
  useEffect(() => { Object.assign(window, { __go: setKey }); });
  return <ScreenTransition routeKey={key}><div style={{ height: 400, margin: 40, borderRadius: 24, background: key === '/a' ? '#177c8e' : '#e88c00', color: '#fff', fontSize: 60 }}><button>{key}</button></div></ScreenTransition>;
}

initAudio();
Object.assign(window, { __audio: audioLab });
const views: Record<string, () => React.ReactNode> = { board: BoardView, dice: DiceView, emotes: EmoteView, reward: RewardView, confetti: ConfettiView, screen: ScreenView, loading: () => <LoadingScreen label="Setting up the board" /> };
const View = views[view]!;
document.documentElement.style.setProperty('--font-display', "'Baloo 2 Variable'");
document.documentElement.style.setProperty('--font-body', "'Figtree Variable'");
document.body.style.cssText = 'margin:0;background:#0a4a58;min-height:100vh;font-family:sans-serif';
createRoot(document.getElementById('root')!).render(<StrictMode><View /></StrictMode>);
