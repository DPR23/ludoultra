import { RULE_PRESET_INFO, SEAT_COLORS, type Seat } from '@ludo/engine';
import { TURN_SECONDS_OPTIONS, type Difficulty, type RoomSettings, type RoomState } from '@ludo/shared';
import { Bot, Check, Copy, Crown, Eye, Play, Share2, UserX, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { DIFFICULTY_NAMES, plural } from '../app/format';
import { useTitle } from '../app/hooks';
import { playSfx } from '../audio';
import { Avatar } from '../components/art/Avatar';
import { ModeArt } from '../components/art/ModeArt';
import { TokenArt } from '../components/art/TokenArt';
import { RulesPicker } from '../components/RulesPicker';
import { SettingRow } from '../components/match/MatchMenu';
import { Button, ConfirmDialog, EmptyState, IconButton, Modal, Panel, Pill, Pressable, SegmentedControl, Toggle, TopBar, cleanCode, cx, toast } from '../components/ui';
import { LoadingScreen } from '../fx';
import { useMatch } from '../match/store';
import { useOnline, type OnlineResult } from '../net/online';
import { OfflineNotice } from './Online';
import { useDraft } from './useDraft';

const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];
/** Leaving is delayed a moment so that a remount or the start of the match does not give up the seat. */
let pendingLeave: number | undefined;

async function report(job: Promise<OnlineResult>): Promise<boolean> {
  const r = await job;
  if (!r.ok) toast(r.message, 'bad');
  return r.ok;
}
const sendSettings = (settings: RoomSettings) => report(useOnline.getState().updateSettings(settings));

async function copy(text: string, done: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); toast(done, 'good'); }
  catch { toast(`Copy it by hand: ${text}`, 'info', 6000); }
}

export default function Room() {
  const { code: raw = '' } = useParams();
  const code = cleanCode(raw);
  const [params] = useSearchParams();
  const watch = params.get('watch') === '1';
  useTitle(`Room ${code}`);
  const navigate = useNavigate();
  const status = useOnline((s) => s.status);
  const room = useOnline((s) => (s.room?.code === code ? s.room : null));
  const [problem, setProblem] = useState<{ error: string; message: string } | null>(null);
  const [joining, setJoining] = useState(false);
  const wasInside = useRef(false);
  const leaving = useRef(false);

  const join = useCallback(async (as: 'player' | 'spectator') => {
    setProblem(null); setJoining(true);
    const r = await useOnline.getState().joinRoom(code, as);
    setJoining(false);
    if (!r.ok) setProblem({ error: r.error, message: r.message });
  }, [code]);

  useEffect(() => {
    clearTimeout(pendingLeave);
    if (useOnline.getState().room?.code !== code) void join(watch ? 'spectator' : 'player');
    return () => {
      // Closing the lobby gives up the seat, unless the match has started or the lobby is only remounting.
      pendingLeave = window.setTimeout(() => {
        const now = useOnline.getState().room;
        if (now?.code === code && now.status === 'lobby' && !useMatch.getState().controller) void useOnline.getState().leaveRoom();
      }, 250);
    };
  }, [code, watch, join]);

  useEffect(() => { if (room) wasInside.current = true; }, [room]);
  const people = room?.members.length ?? 0;
  const seen = useRef(0);
  useEffect(() => { if (people > seen.current && seen.current > 0) playSfx('join'); seen.current = people; }, [people]);

  const leave = () => { leaving.current = true; void useOnline.getState().leaveRoom(); void navigate('/online', { replace: true }); };

  if (room) return <Lobby room={room} onLeave={leave} />;
  if (__STANDALONE__ || (status === 'unavailable' && !joining)) return <main className="page"><TopBar title="Private room" back="/online" /><OfflineNotice onRetry={() => void join(watch ? 'spectator' : 'player')} busy={joining} /></main>;
  if (leaving.current) return <LoadingScreen label="Leaving the room" />;
  if (wasInside.current && !problem) return <Closed title="You are no longer in this room" text="It was closed, or the host removed you." />;
  if (!problem) return <LoadingScreen label={`Joining room ${code}`} />;
  if (problem.error === 'room-full' || problem.error === 'room-in-progress') {
    return (
      <main className="page"><TopBar title={`Room ${code}`} back="/online" />
        <Panel className="mx-auto max-w-lg"><EmptyState art={<ModeArt mode="watch" size={140} />} title={problem.error === 'room-full' ? 'Every seat is taken' : 'This match has already started'} action={<div className="flex flex-wrap justify-center gap-3"><Button icon={<Eye size={22} strokeWidth={2.6} />} busy={joining} onClick={() => void join('spectator')}>Watch instead</Button><Button variant="cream" onClick={() => void navigate('/online')}>Back</Button></div>}>You can still watch from the side.</EmptyState></Panel>
      </main>
    );
  }
  if (problem.error === 'room-not-found') return <Closed title="Room not found" text={`There is no open room with the code ${code || raw}. Rooms close when everybody has left. Check the code, or create a new room.`} />;
  if (problem.error === 'offline' || problem.error === 'timeout') return <main className="page"><TopBar title={`Room ${code}`} back="/online" /><OfflineNotice onRetry={() => void join(watch ? 'spectator' : 'player')} busy={joining} /></main>;
  return <Closed title="This room cannot be joined" text={problem.message} />;
}

function Closed({ title, text }: { title: string; text: string }) {
  const navigate = useNavigate();
  return (
    <main className="page"><TopBar title="Private room" back="/online" />
      <Panel className="mx-auto max-w-lg"><EmptyState art={<ModeArt mode="room" size={140} />} title={title} action={<Button onClick={() => void navigate('/online?tab=room', { replace: true })}>Create or join a room</Button>}>{text}</EmptyState></Panel>
    </main>
  );
}

function Lobby({ room, onLeave }: { room: RoomState; onLeave: () => void }) {
  const me = useOnline((s) => s.playerId);
  const navigate = useNavigate();
  const running = useMatch((s) => s.controller);
  const api = useOnline.getState();
  const mine = room.members.find((m) => m.playerId === me);
  const host = room.hostId === me;
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { value: settings, pending, patch } = useDraft(room.settings, sendSettings);
  const seated = room.members.filter((m) => m.seat !== null);
  const free = room.seats.length - seated.length - room.bots.length;
  const unready = seated.filter((m) => !m.isHost && !m.ready);
  const hint = free > 0 ? `${plural(free, 'seat')} still empty. ${host ? 'Invite someone or add a bot.' : 'Waiting for the host to fill them.'}` : unready.length > 0 ? `Waiting for ${unready.map((m) => (m.playerId === me ? 'you' : m.name)).join(', ')} to be ready.` : host ? 'Everyone is ready.' : 'Waiting for the host to start.';
  const canStart = free === 0 && unready.length === 0 && room.status !== 'playing' && !pending;
  const link = `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/room/${room.code}`;
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Ludo Ultra', text: `Join my Ludo room ${room.code}`, url: link }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    await copy(link, 'Invite link copied');
  };
  const run = async (job: Promise<OnlineResult>) => { setBusy(true); try { await report(job); } finally { setBusy(false); } };

  return (
    <main className="page setup">
      <TopBar title="Private room" onBack={() => (seated.length > 1 && host ? setAsking(true) : onLeave())} coins={false} />
      <div className="lobby">
        <section className="lobby-code" aria-label="Invite">
          <div className="min-w-0"><p className="text-base font-semibold">Room code</p><p className="lobby-letters numerals" data-testid="room-code" aria-label={room.code.split('').join(' ')}>{room.code}</p></div>
          <div className="flex gap-3">
            <Button icon={<Share2 size={20} strokeWidth={2.8} />} onClick={() => void share()}>Invite</Button>
            <IconButton label="Copy the code" variant="cream" className="self-start" onClick={() => void copy(room.code, 'Code copied')}><Copy size={21} strokeWidth={2.6} /></IconButton>
          </div>
        </section>

        <section className="lobby-seats" aria-label="Seats">
          {([1, 2, 0, 3] as const).filter((s) => room.seats.includes(s)).map((seat) => <LobbySeat key={seat} seat={seat} room={room} me={me} host={host} onAdd={() => setAdding(true)} onRemove={() => void report(api.removeSeat(seat))} />)}
        </section>

        <Panel className="lobby-settings" aria-label="Match settings">
          {host ? (
            <>
              <h2 className="text-xl">Match settings</h2>
              <h3 className="mb-1.5 mt-3 text-base">Players</h3>
              <SegmentedControl label="Players" value={settings.playerCount} onChange={(playerCount) => patch({ playerCount })} options={[{ value: 2, label: '2' }, { value: 3, label: '3' }, { value: 4, label: '4' }]} />
              <h3 className="mb-1.5 mt-4 text-base">Rules</h3>
              <RulesPicker compact value={settings.rules} onChange={(rules) => patch({ rules })} />
              <h3 className="mb-1.5 mt-5 text-base">Time per turn</h3>
              <SegmentedControl label="Time per turn" value={settings.turnSeconds} onChange={(turnSeconds) => patch({ turnSeconds })} options={TURN_SECONDS_OPTIONS.map((v) => ({ value: v, label: `${v} s` }))} />
              <div className="mt-2"><SettingRow label="Allow watchers" note="People with the code can look on"><Toggle label="Allow watchers" checked={settings.allowSpectators} onChange={(allowSpectators) => patch({ allowSpectators })} /></SettingRow></div>
            </>
          ) : (
            <>
              <h2 className="text-xl">{RULE_PRESET_INFO[settings.rules].name} rules</h2>
              <p className="mt-1 text-base text-ink-soft">{RULE_PRESET_INFO[settings.rules].blurb} About {RULE_PRESET_INFO[settings.rules].minutes}.</p>
              <div className="mt-4 flex flex-wrap gap-2"><Pill tone="sand">{settings.playerCount} players</Pill><Pill tone="sand">{settings.turnSeconds} s per turn</Pill><Pill tone="sand">{settings.allowSpectators ? 'Watchers allowed' : 'No watchers'}</Pill></div>
              <p className="mt-4 text-sm text-ink-soft">The host chooses the settings.</p>
            </>
          )}
        </Panel>
      </div>
      {room.spectators > 0 && <p className="mt-4 flex items-center gap-2 text-base font-semibold"><Eye size={18} strokeWidth={2.6} aria-hidden="true" />{plural(room.spectators, 'person', 'people')} watching</p>}

      <div className="setup-go flex-col gap-1">
        <p role="status" className="min-h-6 text-center text-base font-semibold">{room.status === 'playing' ? 'The match is running.' : hint}</p>
        {room.status === 'playing' && running ? <Button size="lg" className="w-full max-w-md" onClick={() => void navigate('/match')}>Back to the match</Button>
          : host ? <Button size="xl" className="w-full max-w-md" disabled={!canStart} busy={busy} data-testid="start-room" icon={<Play size={30} fill="currentColor" strokeWidth={0} />} onClick={() => void run(api.startMatch())}>Start match</Button>
            : mine?.seat != null ? <Button size="xl" className="w-full max-w-md" variant={mine.ready ? 'cream' : 'success'} busy={busy} aria-pressed={mine.ready} data-testid="ready-button" icon={<Check size={30} strokeWidth={4} />} onClick={() => void run(api.setReady(!mine.ready))}>{mine.ready ? 'Ready. Tap to undo' : 'I am ready'}</Button>
              : <p className="pb-3 text-lg font-bold">You are watching. The board opens when the match starts.</p>}
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a bot" kind="sheet" width={420}>
        <div className="grid grid-cols-3 gap-3">
          {LEVELS.map((d, i) => (
            <Pressable key={d} className="level-card" onClick={() => { setAdding(false); void report(api.addBot(d)); }}><span className="block h-16 w-14"><TokenArt color={(['green', 'yellow', 'red'] as const)[i]!} skin="robot" /></span><span className="mt-2 font-display text-xl font-extrabold leading-none">{DIFFICULTY_NAMES[d]}</span></Pressable>
          ))}
        </div>
      </Modal>
      <ConfirmDialog open={asking} title="Leave the room?" body="Someone else becomes the host." confirm="Leave" cancel="Stay" onCancel={() => setAsking(false)} onConfirm={onLeave} />
    </main>
  );
}

function LobbySeat({ seat, room, me, host, onAdd, onRemove }: { seat: Seat; room: RoomState; me: string | null; host: boolean; onAdd: () => void; onRemove: () => void }) {
  const member = room.members.find((m) => m.seat === seat);
  const bot = room.bots.find((b) => b.seat === seat);
  const color = SEAT_COLORS[seat];
  if (!member && !bot) {
    return (
      <div className="lobby-seat lobby-seat-empty" data-seat-color={color} data-testid={`seat-${seat}`}>
        <span className="lobby-face opacity-60"><span className="mx-auto block h-full w-[80%]"><TokenArt color={color} skin="classic" /></span></span>
        <span className="min-w-0 flex-1"><b>Empty seat</b><span>Waiting for a player</span></span>
        {host && <Button size="sm" variant="secondary" data-testid="add-bot" icon={<Bot size={19} strokeWidth={2.6} />} onClick={onAdd}>Add bot</Button>}
      </div>
    );
  }
  const name = member?.name ?? bot!.name;
  const ready = !!bot || !!member?.isHost || !!member?.ready;
  const note = bot ? `Bot, ${DIFFICULTY_NAMES[bot.difficulty].toLowerCase()}` : !member!.connected ? 'Lost connection' : member!.isHost ? 'Host' : ready ? 'Ready' : 'Getting ready';
  return (
    <div className={cx('lobby-seat')} data-seat-color={color} data-testid={`seat-${seat}`}>
      <span className="lobby-face"><Avatar id={member?.avatar ?? bot!.avatar} ring="#FFFBF2" />{member?.isHost && <i className="lobby-mark" style={{ background: '#FFC53D', color: '#4A2300' }}><Crown size={15} strokeWidth={3} /></i>}{member && !member.connected ? <i className="lobby-mark" style={{ background: '#B3201C' }}><WifiOff size={14} strokeWidth={3} /></i> : ready && !member?.isHost && <i className="lobby-mark" style={{ background: '#137A36' }}><Check size={16} strokeWidth={4} /></i>}</span>
      <span className="min-w-0 flex-1"><b className="truncate">{name}{member?.playerId === me && ' (you)'}</b><span>{note}{member && `, level ${member.level}`}</span></span>
      {host && member?.playerId !== me && <IconButton label={`Remove ${name}`} size="sm" onClick={onRemove}><UserX size={20} strokeWidth={2.6} /></IconButton>}
    </div>
  );
}
