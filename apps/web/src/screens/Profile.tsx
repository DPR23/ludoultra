import { RULE_PRESET_INFO } from '@ludo/engine';
import { cleanName, levelFor, type HistoryEntry } from '@ludo/shared';
import { History, Medal, Pencil, Shapes, ShoppingBag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ConnectionPill } from '../app/ConnectionPill';
import { MODE_NAMES, ago, ordinal, plural } from '../app/format';
import { applyProfileChange, useMe, useTitle } from '../app/hooks';
import { AchievementList } from '../components/AchievementList';
import { Avatar } from '../components/art/Avatar';
import { TokenArt } from '../components/art/TokenArt';
import { Coin, LevelBadge, RankBadge } from '../components/art/Trinkets';
import { BoardArt } from '../components/board';
import { AvatarPicker } from '../components/AvatarPicker';
import { Button, EmptyState, IconButton, Modal, Panel, Pressable, ProgressBar, Skeleton, Tabs, TextField, TopBar, toast } from '../components/ui';
import { DiceFace } from '../fx';
import { useProfile } from '../profile/store';

function RenameModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const [name, setName] = useState(me.name);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setName(me.name); }, [open, me.name]);
  const clean = cleanName(name);
  const save = async () => {
    if (!clean) return;
    if (clean === me.name) { onClose(); return; }
    setBusy(true);
    const ok = await applyProfileChange(() => useProfile.getState().backend!.rename(clean));
    setBusy(false);
    if (ok) { toast('Name saved', 'good'); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Change your name" kind="sheet">
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <TextField label="Name" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} data-autofocus error={name.trim() && !clean ? 'Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores.' : null} hint="Other players see this name." />
        <Button type="submit" block size="lg" className="mt-5" busy={busy} disabled={!clean}>Save</Button>
      </form>
    </Modal>
  );
}

function Statistics() {
  const { stats } = useMe();
  const rate = stats.matches ? Math.round((stats.wins / stats.matches) * 100) : 0;
  const small = [['Best streak', stats.bestWinStreak], ['Online wins', stats.onlineWins], ['Captures', stats.captures], ['Times captured', stats.timesCaptured], ['Tokens home', stats.tokensHome], ['Sixes rolled', stats.sixes]] as const;
  return (
    <Panel className="stat-board">
      <div className="stat-main">
        <svg viewBox="0 0 120 120" className="stat-ring" role="img" aria-label={`Win rate ${rate} percent`}>
          <circle cx="60" cy="60" r="50" fill="none" stroke="rgb(120 88 30 / .2)" strokeWidth="15" />{rate > 0 && <circle cx="60" cy="60" r="50" fill="none" stroke="#1FA548" strokeWidth="15" strokeLinecap={rate < 100 ? 'round' : 'butt'} pathLength={100} strokeDasharray={`${rate} 100`} transform="rotate(-90 60 60)" />}
          <text x="60" y="64" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="32" fill="#12303A">{rate}%</text><text x="60" y="80" textAnchor="middle" fontFamily="var(--font-body)" fontWeight="600" fontSize="12.500" fill="#5A5240">win rate</text>
        </svg>
        <dl className="flex flex-1 justify-around gap-3 text-center"><div><dd className="numerals text-5xl">{stats.matches}</dd><dt className="font-semibold text-ink-soft">Matches</dt></div><div><dd className="numerals text-5xl text-[#137A36]">{stats.wins}</dd><dt className="font-semibold text-ink-soft">Wins</dt></div></dl>
      </div>
      <dl className="stat-list">{small.map(([label, v]) => <div key={label}><dt>{label}</dt><dd className="numerals">{v.toLocaleString('en')}</dd></div>)}</dl>
    </Panel>
  );
}

type Rows = HistoryEntry[] | 'error' | null;
function useHistory(): Rows {
  const backend = useProfile((s) => s.backend);
  const [rows, setRows] = useState<Rows>(null);
  useEffect(() => { let live = true; setRows(null); backend?.history().then((r) => { if (live) setRows(r); }, () => { if (live) setRows('error'); }); return () => { live = false; }; }, [backend]);
  return rows;
}

function MatchList({ rows, limit, single }: { rows: Rows; limit?: number; single?: boolean }) {
  const navigate = useNavigate();
  if (rows === null) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} style={{ height: 78, borderRadius: 22 }} />)}</div>;
  if (rows === 'error') return <Panel><EmptyState title="Matches could not be loaded">Check your connection and open this page again.</EmptyState></Panel>;
  if (rows.length === 0) return <Panel><EmptyState art={<span className="flex h-24 items-end"><span className="h-24 w-20"><TokenArt color="red" skin="classic" /></span><span className="-ml-6 h-24 w-20"><TokenArt color="blue" skin="classic" /></span></span>} title="No matches yet" action={<Button onClick={() => void navigate('/play')}>Play your first match</Button>}>Finished matches against the computer and online appear here.</EmptyState></Panel>;
  return (
    <ul className={single ? 'grid gap-3' : 'grid gap-3 md:grid-cols-2'}>
      {rows.slice(0, limit).map((m) => (
        <li key={m.matchId} className="plate flex items-center gap-3 rounded-[22px] px-4 py-3">
          <RankBadge rank={m.rank} size={52} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-extrabold leading-tight">{m.forfeited ? 'Left early' : m.rank === 1 ? 'Won' : `Came ${ordinal(m.rank)}`}</p>
            <p className="truncate text-sm font-medium text-ink-soft">{MODE_NAMES[m.mode]}, {RULE_PRESET_INFO[m.rules].name}, {ago(m.finishedAt)}</p>
          </div>
          <span className="flex -space-x-3" role="img" aria-label={`Against ${m.opponents.map((o) => o.name).join(', ')}`}>{m.opponents.map((o, i) => <span key={i} className="size-9"><Avatar id={o.avatar} ring="#FFFBF2" /></span>)}</span>
          <span className="numerals flex w-16 items-center justify-end gap-1 text-lg">{m.coins > 0 && <><Coin size={20} />{m.coins}</>}</span>
        </li>
      ))}
    </ul>
  );
}

/** Wide screens show the last matches and the closest awards beside the numbers; on phones those have their own tabs. */
function Overview({ rows, onAll }: { rows: Rows; onAll: (t: Tab) => void }) {
  const me = useMe();
  return (
    <div className="overview">
      <div><div className="overview-head overview-only"><h2>Career</h2></div><Statistics /></div>
      <div className="overview-side">
        <div className="overview-head"><h2>Recent matches</h2>{Array.isArray(rows) && rows.length > 3 && <Button size="sm" variant="ghost" onClick={() => onAll('history')}>See all</Button>}</div>
        <MatchList rows={rows} limit={3} single />
        <div className="overview-head mt-6"><h2>Next awards</h2><Button size="sm" variant="ghost" onClick={() => onAll('achievements')}>See all</Button></div>
        <AchievementList profile={me} next={2} />
      </div>
    </div>
  );
}

type Tab = 'stats' | 'history' | 'achievements';
export default function ProfileScreen() {
  useTitle('Profile');
  const me = useMe();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('stats');
  const [renaming, setRenaming] = useState(false);
  const [picking, setPicking] = useState(false);
  const { level, intoLevel, needed } = levelFor(me.xp);
  const history = useHistory();
  return (
    <main className="page">
      <TopBar title="Profile" end={<ConnectionPill className="max-sm:hidden" />} />
      <section className="profile-hero">
        <Pressable className="profile-face" onClick={() => setPicking(true)} aria-label="Change avatar"><Avatar id={me.loadout.avatar} ring="#FFC53D" /><span className="profile-edit"><Pencil size={18} strokeWidth={2.8} aria-hidden="true" /></span></Pressable>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><h2 className="min-w-0 text-[clamp(25px,7.6vw,34px)] leading-none [overflow-wrap:anywhere] md:text-5xl">{me.name}</h2><IconButton label="Change name" size="sm" onClick={() => setRenaming(true)}><Pencil size={19} strokeWidth={2.8} /></IconButton></div>
          <div className="mt-2 flex items-center gap-3"><LevelBadge level={level} size={46} /><div className="flex-1"><ProgressBar value={intoLevel} max={needed} height={16} label={`${intoLevel} of ${needed} XP`} /><p className="mt-1 text-sm font-semibold">{(needed - intoLevel).toLocaleString('en')} XP to level {level + 1}</p></div></div>
        </div>
        <Pressable className="profile-kit" onClick={() => void navigate('/shop')} aria-label="Your dice, tokens and board. Open the shop">
          <span className="kit-slot"><DiceFace value={5} skin={me.loadout.dice} size={44} /></span><span className="kit-slot"><span className="h-[52px] w-[42px]"><TokenArt color="red" skin={me.loadout.token} /></span></span><span className="kit-slot"><span className="relative size-12"><BoardArt theme={me.loadout.board} /></span></span>
          <ShoppingBag size={22} strokeWidth={2.6} className="ml-1 shrink-0" aria-hidden="true" />
        </Pressable>
      </section>
      <Tabs label="Profile sections" className="mb-5 mt-7 max-w-xl" value={tab} onChange={setTab} options={[{ value: 'stats', label: 'Stats', icon: <Shapes size={18} strokeWidth={2.6} /> }, { value: 'history', label: 'Matches', icon: <History size={18} strokeWidth={2.6} /> }, { value: 'achievements', label: 'Awards', icon: <Medal size={18} strokeWidth={2.6} /> }]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'stats' && <Overview rows={history} onAll={setTab} />}{tab === 'history' && <MatchList rows={history} />}{tab === 'achievements' && <><p className="mb-3 text-base font-semibold">{plural(Object.keys(me.achievements).length, 'award')} unlocked</p><AchievementList profile={me} /></>}
      </div>
      <RenameModal open={renaming} onClose={() => setRenaming(false)} />
      <AvatarPicker open={picking} value={me.loadout.avatar} onClose={() => setPicking(false)} onPick={(id) => { void applyProfileChange(() => useProfile.getState().backend!.equip('avatar', id)); }} />
    </main>
  );
}
