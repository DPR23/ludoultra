import { RULE_PRESET_INFO, SEAT_COLORS, SEATS_FOR, type RulePresetId } from '@ludo/engine';
import { RECONNECT_GRACE_MS, ROOM_CODE_LENGTH, type RoomSettings } from '@ludo/shared';
import { Eye, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMe, useTitle } from '../app/hooks';
import { Avatar } from '../components/art/Avatar';
import { ModeArt } from '../components/art/ModeArt';
import { TokenArt } from '../components/art/TokenArt';
import { Board } from '../components/board';
import { Button, CodeInput, Panel, SegmentedControl, Spinner, TopBar, cx, toast } from '../components/ui';
import { useOnline } from '../net/online';

export const DEFAULT_ROOM: RoomSettings = { playerCount: 4, rules: 'classic', turnSeconds: 20, allowSpectators: true };
const PRESETS: RulePresetId[] = ['classic', 'quick', 'blitz', 'fortress'];

/** Shown on every online screen when the server is out of reach. Says what still works. */
export function OfflineNotice({ onRetry, busy }: { onRetry?: () => void; busy?: boolean }) {
  const navigate = useNavigate();
  return (
    <Panel className="mx-auto flex max-w-2xl flex-col items-center gap-2 px-6 py-8 text-center sm:flex-row sm:gap-8 sm:p-10 sm:text-left">
      <div className="size-36 shrink-0 opacity-90 grayscale-[.6]"><ModeArt mode="online" size={144} /></div>
      <div>
        <h2 className="text-3xl">{__STANDALONE__ ? 'Online play is not in this version' : 'The game server is not answering'}</h2>
        <p className="mt-2 text-base text-ink-soft">{__STANDALONE__ ? 'This copy of Ludo Ultra runs without a server, so there is nobody to connect to.' : 'Check your connection and try again.'} You can still play the computer, or friends on this device.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3 sm:justify-start">
          {onRetry && !__STANDALONE__ && <Button busy={busy} icon={<RefreshCw size={20} strokeWidth={3} />} onClick={onRetry}>Try again</Button>}
          <Button variant={__STANDALONE__ ? 'primary' : 'cream'} onClick={() => void navigate('/play/solo')}>Play the computer</Button>
        </div>
      </div>
    </Panel>
  );
}

function Searching() {
  const me = useMe();
  const mm = useOnline((s) => s.matchmaking);
  const cancel = useOnline((s) => s.cancelSearch);
  const [now, setNow] = useState(Date.now);
  const [stopping, setStopping] = useState(false);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id); }, []);
  if (mm.status === 'idle') return null;
  const count = mm.status === 'searching' ? mm.playerCount : 4;
  const found = mm.status === 'searching' ? mm.found : count;
  const left = mm.status === 'searching' ? Math.max(0, Math.ceil((mm.fillsAt - now) / 1000)) : 0;
  const seats = SEATS_FOR[count];
  return (
    <section className="searching" aria-label="Looking for players">
      <div className="searching-board" aria-hidden="true">
        <Board theme="classic" />
        {seats.map((seat, i) => (
          <div key={seat} className={`setup-seat setup-seat-${seat}`} data-seat-color={SEAT_COLORS[seat]}>
            {i === 0 ? <Avatar id={me.loadout.avatar} ring="var(--seat)" /> : <span className={cx('searching-slot', i < found && 'searching-slot-on')}><span><TokenArt color={SEAT_COLORS[seat]} skin="classic" /></span></span>}
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center gap-3 text-center">
        <h2 className="text-4xl" role="status">{mm.status === 'found' ? 'Match found' : found > 1 ? `${found} of ${count} players here` : 'Looking for players'}</h2>
        <p className="flex items-center gap-2 text-lg font-medium">{mm.status === 'found' ? <><Spinner /> Setting up the board</> : left > 0 ? `Bots take the empty seats in ${left} s` : <><Spinner /> Filling the empty seats</>}</p>
        <Button variant="secondary" className="mt-3" busy={stopping} disabled={mm.status === 'found'} data-testid="cancel-search" onClick={() => { setStopping(true); void cancel().finally(() => setStopping(false)); }}>Cancel</Button>
      </div>
    </section>
  );
}

export default function Online() {
  useTitle('Play online');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { status, matchmaking, room, connect, findMatch, createRoom } = useOnline();
  const [players, setPlayers] = useState<2 | 4>(4);
  const [rules, setRules] = useState<RulePresetId>('quick');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'find' | 'create' | 'retry' | null>(null);
  const roomFirst = params.get('tab') === 'room';

  useEffect(() => { if (status === 'idle') void connect(); }, [status, connect]);

  const run = async (what: 'find' | 'create' | 'retry', job: () => Promise<void>) => { setBusy(what); try { await job(); } finally { setBusy(null); } };
  const find = () => run('find', async () => { const r = await findMatch(players, rules); if (!r.ok) toast(r.message, 'bad'); });
  const create = () => run('create', async () => { const r = await createRoom(DEFAULT_ROOM); if (r.ok) void navigate(`/room/${r.code}`, { flushSync: true }); else toast(r.message, 'bad'); });
  const retry = () => run('retry', async () => { if (!(await connect())) toast('Still no answer from the server.', 'bad'); });
  const open = (watch: boolean) => { if (code.length === ROOM_CODE_LENGTH) void navigate(`/room/${code}${watch ? '?watch=1' : ''}`); };

  if (matchmaking.status !== 'idle') return <main className="page"><TopBar title="Quick match" back="/online" onBack={() => { void useOnline.getState().cancelSearch(); void navigate('/play'); }} coins={false} /><Searching /></main>;
  if (__STANDALONE__ || status === 'unavailable') return <main className="page"><TopBar title="Play online" back="/play" /><OfflineNotice onRetry={() => void retry()} busy={busy === 'retry'} /></main>;

  const waiting = status !== 'online';
  const quick = (
    <Panel key="quick" className="online-card" aria-labelledby="quick-title">
      <header className="online-head" data-tone="yellow"><h2 id="quick-title">Quick match</h2><p>Play whoever is waiting. Online wins pay the most.</p><ModeArt mode="online" className="online-art" /></header>
      <div className="online-body">
        <h3>Players</h3>
        <SegmentedControl label="Players in a quick match" value={players} onChange={setPlayers} options={[{ value: 2, label: '2 players' }, { value: 4, label: '4 players' }]} />
        <h3>Rules</h3>
        <SegmentedControl label="Rules for a quick match" className="segments-wrap" value={rules} onChange={setRules} options={PRESETS.map((id) => ({ value: id, label: RULE_PRESET_INFO[id].name }))} />
        <p className="text-base text-ink-soft">{RULE_PRESET_INFO[rules].blurb} About {RULE_PRESET_INFO[rules].minutes}.</p>
        <Button size="lg" block className="mt-auto" busy={busy === 'find'} data-testid="quick-match" icon={<Search size={22} strokeWidth={3.2} />} onClick={() => void find()}>Find players</Button>
      </div>
    </Panel>
  );
  const priv = (
    <Panel key="room" className="online-card" aria-labelledby="room-title">
      <header className="online-head" data-tone="red"><h2 id="room-title">Private room</h2><p>Only people with the code or link can join.</p><ModeArt mode="room" className="online-art" /></header>
      <div className="online-body">
        {room ? <Button size="lg" block variant="success" onClick={() => void navigate(`/room/${room.code}`)}>Back to room {room.code}</Button>
          : <Button size="lg" block busy={busy === 'create'} data-testid="create-room" icon={<Plus size={24} strokeWidth={3.4} />} onClick={() => void create()}>Create a room</Button>}
        <div className="flex items-center gap-3 py-1 text-base font-semibold text-ink-soft"><hr className="rule flex-1" />or join one<hr className="rule flex-1" /></div>
        <CodeInput value={code} onChange={setCode} onSubmit={() => open(false)} />
        <div className="mt-auto flex gap-3 pt-1">
          <Button variant="secondary" className="flex-1" disabled={code.length < ROOM_CODE_LENGTH} data-testid="join-room" onClick={() => open(false)}>Join</Button>
          <Button variant="cream" className="flex-1" disabled={code.length < ROOM_CODE_LENGTH} data-testid="watch-room" icon={<Eye size={21} strokeWidth={2.6} />} onClick={() => open(true)}>Watch</Button>
        </div>
      </div>
    </Panel>
  );
  return (
    <main className="page">
      <TopBar title="Play online" back="/play" />
      {waiting && <p role="status" className="mb-4 flex items-center gap-2 text-base font-semibold"><Spinner />{status === 'reconnecting' ? 'Reconnecting to the server' : 'Connecting to the server'}</p>}
      <div className="grid gap-x-6 gap-y-8 pt-3 md:grid-cols-2">{roomFirst ? [priv, quick] : [quick, priv]}</div>
      <p className="mt-6 text-base">If your connection drops, a bot plays your turns for up to {RECONNECT_GRACE_MS / 1000} seconds while you reconnect.</p>
    </main>
  );
}
