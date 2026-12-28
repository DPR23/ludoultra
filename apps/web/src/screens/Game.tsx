import { BASE_ORIGINS, GRID, RULE_PRESET_INFO, SEAT_COLORS, type Seat, type TokenId } from '@ludo/engine';
import type { AvatarId, ReactionId, SeatInfo } from '@ludo/shared';
import { Ban, Eye, Info, Menu, Smile, Star } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useBlocker, useNavigate } from 'react-router';
import { plural } from '../app/format';
import { useTitle } from '../app/hooks';
import { Avatar } from '../components/art/Avatar';
import { Board } from '../components/board';
import { MatchMenu } from '../components/match/MatchMenu';
import { ReactionPicker } from '../components/match/ReactionPicker';
import { SeatCard } from '../components/match/SeatCard';
import { useGameLayout } from '../components/match/useGameLayout';
import { ruleLines } from '../components/rulesText';
import { ConfirmDialog, IconButton, Modal, Spinner } from '../components/ui';
import { Dice, LoadingScreen, TokenLayer, usePresentation, type Presentation } from '../fx';
import { useMatch } from '../match/store';
import type { MatchController, MatchSnapshot } from '../match/types';
import { useOnline } from '../net/online';
import { useProfile } from '../profile/store';
import { useReducedMotion } from '../stores/settings';

const REACTION_MS = 2800;
const LINK_KEY = 'ludo-ultra:last-link';

/** /match. Restores a match after a reload, otherwise sends people to the mode list. */
export default function Game() {
  const controller = useMatch((s) => s.controller);
  if (controller) return <Table key={controller.getSnapshot().matchId} controller={controller} />;
  return <Restore />;
}

function Restore() {
  const online = useOnline((s) => s.status);
  const [gaveUp, setGaveUp] = useState(false);
  const wasOnline = useMemo(() => { try { return sessionStorage.getItem(LINK_KEY) === 'online'; } catch { return false; } }, []);
  useEffect(() => {
    if (!wasOnline) { if (!useMatch.getState().resume()) setGaveUp(true); return; }
    const id = setTimeout(() => setGaveUp(true), 6000);
    return () => clearTimeout(id);
  }, [wasOnline]);
  useEffect(() => { if (online !== 'online') return; const id = setTimeout(() => setGaveUp(true), 1500); return () => clearTimeout(id); }, [online]);
  if (gaveUp || (wasOnline && online === 'unavailable')) return <Navigate to="/play" replace />;
  return <LoadingScreen label="Getting back to your match" />;
}

function useReactions(controller: MatchController) {
  const [shown, setShown] = useState<Partial<Record<Seat, { reaction: ReactionId; key: number }>>>({});
  useEffect(() => {
    const timers = new Map<Seat, number>();
    let key = 0;
    const stop = controller.onReaction(({ seat, reaction }) => {
      setShown((s) => ({ ...s, [seat]: { reaction, key: ++key } }));
      clearTimeout(timers.get(seat));
      timers.set(seat, window.setTimeout(() => setShown((s) => ({ ...s, [seat]: undefined })), REACTION_MS));
    });
    return () => { stop(); timers.forEach((t) => clearTimeout(t)); };
  }, [controller]);
  return shown;
}

/** What the dock says. Kept to a name and one instruction. */
function turnText(snapshot: MatchSnapshot, view: Presentation): { title: string; hint: string; mine: boolean } {
  const info = snapshot.seats.find((s) => s.seat === view.activeSeat)!;
  const mine = snapshot.controllable.includes(view.activeSeat);
  const title = mine && snapshot.mode !== 'local' ? 'Your turn' : info.name;
  const rolled = view.die.seat === view.activeSeat && !view.die.rolling ? view.die.value : null;
  const hint = view.die.rolling ? 'Rolling' : view.canRoll ? 'Roll the dice' : view.mustMove ? `Rolled ${rolled ?? ''}. Pick a token` : rolled ? `Rolled ${rolled}` : 'Next to roll';
  return { title, hint, mine };
}

function Table({ controller }: { controller: MatchController }) {
  const { snapshot, view } = usePresentation(controller);
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const theme = useProfile((s) => s.profile?.loadout.board ?? 'classic');
  const reactions = useReactions(controller);
  const [ref, layout, vars] = useGameLayout();
  const [menu, setMenu] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [picker, setPicker] = useState(false);
  const [cooling, setCooling] = useState(false);
  const [asking, setAsking] = useState(false);
  const exit = useRef(false);
  const left = useRef(false);
  const { seats, state, mySeat, mode } = snapshot;
  const online = snapshot.link !== 'local';
  const spectating = online && mySeat === null;
  const over = state.phase === 'over';
  const goal = state.rules.tokensToWin;
  const { title, hint, mine } = turnText(snapshot, view);
  const active = seats.find((s) => s.seat === view.activeSeat)!;
  const people = seats.filter((s) => s.kind === 'human').length;
  useTitle(mine && !over ? 'Your turn' : 'Match');

  useEffect(() => { try { sessionStorage.setItem(LINK_KEY, online ? 'online' : 'local'); } catch { /* private mode */ } }, [online]);

  const done = view.finished && snapshot.result !== null;
  useEffect(() => { if (done) { exit.current = true; void navigate('/result', { replace: true }); } }, [done, navigate]);

  // Browser back, or any link, asks first while the match is running.
  const blocker = useBlocker(useCallback(({ nextLocation }: { nextLocation: { pathname: string } }) => !exit.current && nextLocation.pathname !== '/match', []));
  const confirming = asking || blocker.state === 'blocked';
  const stay = () => { setAsking(false); if (blocker.state === 'blocked') blocker.reset(); };
  const leave = () => {
    exit.current = true;
    left.current = true;
    if (online) controller.leave();
    setAsking(false);
    if (blocker.state === 'blocked') blocker.reset();
    void navigate('/', { replace: true });
  };

  // Only once this screen is really gone: clearing earlier would make the route restore the very match being left.
  // Local matches are cleared, never left, which keeps "Continue" on the home screen.
  useEffect(() => () => {
    if (left.current) setTimeout(() => { if (useMatch.getState().controller === controller) useMatch.getState().clear(); }, 0);
  }, [controller]);

  const { select, roll } = view;
  const onSelect = useCallback((t: TokenId) => select(t), [select]);
  const dialogOpen = menu || rulesOpen || picker || confirming;
  useEffect(() => {
    if (dialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const onControl = e.target instanceof HTMLElement && e.target.closest('button, input, a, [role="dialog"]') !== null;
      if ((e.key === ' ' || e.key === 'Enter') && !onControl && view.canRoll) { e.preventDefault(); roll(); }
      const token = Number(e.key) - 1;
      if (token >= 0 && token <= 3 && view.mustMove && view.tokens.some((t) => t.movable && t.token === token)) { e.preventDefault(); select(token as TokenId); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen, view.canRoll, view.mustMove, view.tokens, roll, select]);

  const react = (id: ReactionId) => { controller.react(id); setCooling(true); setTimeout(() => setCooling(false), 1500); };
  const base = BASE_ORIGINS[view.activeSeat]!;
  const handover = mode === 'local' && people > 1 && mine && view.canRoll;
  const small = layout?.compact ? 'sm' : 'md';
  // Never cover the board while a token has to be picked, and drop old news once it is this player's turn.
  const callout = view.callout && !view.mustMove && !(view.canRoll && view.callout.seat !== view.activeSeat) ? view.callout : null;

  return (
    <main ref={ref} className="game" data-mode={layout?.mode} data-compact={layout?.compact || undefined} data-choosing={view.mustMove || undefined} style={vars}>
      <h1 className="sr-only">Ludo match, {RULE_PRESET_INFO[snapshot.rules].name} rules</h1>
      <div className="game-bar-left">
        <IconButton label="Game menu" data-testid="menu-button" size={small} onClick={() => setMenu(true)}><Menu size={24} strokeWidth={3} /></IconButton>
        <span className="game-info"><b>{RULE_PRESET_INFO[snapshot.rules].name}</b><span>{online ? (snapshot.roomCode ? `Room ${snapshot.roomCode}` : 'Quick match') : mode === 'local' ? 'Pass and play' : 'Vs computer'}</span></span>
      </div>
      <div className="game-bar-right">
        {(snapshot.spectators > 0 || spectating) && <span className="pill" style={{ background: 'rgb(2 28 36 / .5)', color: '#FFFBF2', minHeight: 34 }}><Eye size={16} strokeWidth={2.6} aria-hidden="true" />{spectating ? 'Watching' : plural(snapshot.spectators, 'watcher')}</span>}
        {!spectating && <IconButton label="Send a reaction" size={small} disabled={cooling} onClick={() => setPicker(true)}><Smile size={26} strokeWidth={2.6} /></IconButton>}
      </div>

      {layout && (
        <>
          {seats.map((s) => {
            const finished = view.homeCount[s.seat] >= goal;
            const place = finished ? state.ranking.indexOf(s.seat) + 1 : 0;
            const player = state.players.find((p) => p.seat === s.seat);
            return (
              <div key={s.seat} className="game-seat" data-seat={s.seat} data-bubble={reactions[s.seat] ? true : undefined}>
                <SeatCard
                  info={s} active={s.seat === view.activeSeat && !(over && !view.busy)} me={s.seat === mySeat} home={view.homeCount[s.seat]} goal={goal} rank={place > 0 ? place : null} out={player?.status === 'forfeited'}
                  deadline={s.seat === view.activeSeat && !view.busy ? snapshot.deadline : null} turnSeconds={snapshot.turnSeconds} reaction={reactions[s.seat] ?? null} avatar={layout.avatar} compact={layout.compact}
                  bubble={layout.mode === 'stack' && (s.seat === 1 || s.seat === 2) ? 'bottom' : 'top'}
                />
              </div>
            );
          })}

          <div className="game-board">
            <Board theme={theme}>
              <span aria-hidden="true" className="base-glow" data-seat-color={SEAT_COLORS[view.activeSeat]} style={{ left: `${(base.col / GRID) * 100}%`, top: `${(base.row / GRID) * 100}%` }} />
              <TokenLayer view={view} seats={seats} interactive={!spectating} onSelect={onSelect} />
              <AnimatePresence>
                {callout ? (
                  <motion.div
                    key={callout.id} className="callout" data-tone={callout.tone} data-seat-color={SEAT_COLORS[callout.seat]} data-testid="callout"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 520, damping: 26 }}
                  >
                    <CalloutBody tone={callout.tone} text={callout.text} actor={seats.find((x) => x.seat === callout.seat)!} me={callout.seat === mySeat} />
                  </motion.div>
                ) : handover ? <Handover key={`turn-${state.turnNumber}`} name={active.name} avatar={active.avatar} color={active.color} reduced={reduced} /> : null}
              </AnimatePresence>
            </Board>
          </div>

          <div className="dock" data-seat={view.activeSeat} data-seat-color={active.color} data-mine={mine}>
            <div className="dish" data-ready={view.canRoll || undefined}>
              <Dice value={view.die.value} rolling={view.die.rolling} skin={active.diceSkin} size={layout.dice} onRoll={roll} disabled={!view.canRoll} hint={view.canRoll} label={view.canRoll ? `${title}. Roll the dice` : undefined} />
            </div>
            <div className="dock-text">
              {handover && layout.mode === 'stack' && <span className="size-9 shrink-0"><Avatar id={active.avatar} ring="var(--seat)" /></span>}
              <span className="min-w-0"><b className="truncate">{title}</b><span className="truncate">{hint}</span></span>
            </div>
          </div>
        </>
      )}

      <p className="sr-only" aria-live="polite">{(callout && calloutText(callout.text, seats.find((x) => x.seat === callout.seat)!.name, callout.seat === mySeat)) ?? (view.canRoll || view.mustMove ? `${title}. ${hint}` : '')}</p>
      {snapshot.link === 'reconnecting' && <div className="link-banner" role="status"><Spinner size={18} />Reconnecting. A bot plays for you.</div>}

      <MatchMenu open={menu} onClose={() => setMenu(false)} rules={snapshot.rules} canSpeed={!online} onRules={() => { setMenu(false); setRulesOpen(true); }} onLeave={() => { setMenu(false); setAsking(true); }} />
      <ReactionPicker open={picker} onClose={() => setPicker(false)} onPick={react} />
      <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title={`${RULE_PRESET_INFO[snapshot.rules].name} rules`} kind="sheet" width={480}>
        <ul className="space-y-3 text-base">{ruleLines(snapshot.rules).map((l) => <li key={l} className="flex gap-3"><span aria-hidden="true" className="mt-1.5 size-2.5 shrink-0 rounded-full bg-marigold-600" />{l}</li>)}</ul>
      </Modal>
      <ConfirmDialog
        open={confirming} title="Leave this match?" confirmTestId="confirm-leave" confirm={spectating ? 'Stop watching' : 'Leave'} cancel="Keep playing" onCancel={stay} onConfirm={leave}
        body={spectating ? 'You can come back with the same room code while the match is running.' : online ? 'Leaving now forfeits the match. You finish last and earn nothing.' : 'The match is saved on this device. Continue it any time from the home screen.'}
      />
    </main>
  );
}

/** Always says who it is about: "Your" news stays short, everybody else's starts with their name. */
export function calloutText(text: string, name: string, me: boolean): string {
  return me || text.includes(name) ? text : `${name}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

const TONE_ICONS = { good: Star, bad: Ban, info: Info };
/** One neutral pill for everyone. The face says who, the icon says whether it is good news; colour never does. */
function CalloutBody({ tone, text, actor, me }: { tone: 'good' | 'bad' | 'info'; text: string; actor: SeatInfo; me: boolean }) {
  const Icon = TONE_ICONS[tone];
  return (
    <>
      <span className="callout-face"><Avatar id={actor.avatar} ring="var(--seat)" /></span>
      <span className="callout-text">{calloutText(text, actor.name, me)}</span>
      <Icon className="callout-icon" strokeWidth={2.8} fill={tone === 'good' ? 'currentColor' : 'none'} aria-hidden="true" />
    </>
  );
}

/** Pass and play: makes it obvious who takes the device next. Never blocks a quick player. */
function Handover({ name, avatar, color, reduced }: { name: string; avatar: AvatarId; color: string; reduced: boolean }) {
  const [on, setOn] = useState(true);
  useEffect(() => { const id = setTimeout(() => setOn(false), 1300); return () => clearTimeout(id); }, []);
  return (
    <AnimatePresence>
      {on && (
        <motion.div
          className="handover" data-seat-color={color} initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
          transition={reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 460, damping: 26 }}
        >
          <span className="handover-face"><Avatar id={avatar} ring="#FFFBF2" /></span>{name} plays
        </motion.div>
      )}
    </AnimatePresence>
  );
}
