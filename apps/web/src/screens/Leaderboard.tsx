import type { LeaderboardEntry, LeaderboardPeriod } from '@ludo/shared';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { plural } from '../app/format';
import { useMe, useTitle } from '../app/hooks';
import { levelFor } from '@ludo/shared';
import { Avatar } from '../components/art/Avatar';
import { LevelBadge, RankBadge, Trophy } from '../components/art/Trinkets';
import { Button, EmptyState, Panel, Skeleton, Tabs, TopBar, cx } from '../components/ui';
import { useProfile } from '../profile/store';

type Board = { entries: LeaderboardEntry[]; me: LeaderboardEntry | null };

function Row({ e, pinned }: { e: LeaderboardEntry; pinned?: boolean }) {
  return (
    <li className={cx('rank-row', e.isMe && 'rank-row-me', pinned && 'rank-row-pinned')}>
      <span className="numerals w-10 shrink-0 text-center text-xl">{e.rank}</span>
      <span className="relative size-12 shrink-0"><Avatar id={e.avatar} ring={e.isMe ? '#FFFBF2' : '#E6CC9C'} /><LevelBadge level={e.level} size={23} className="absolute -bottom-1 -right-1.5" /></span>
      <span className="min-w-0 flex-1 truncate font-display text-lg font-bold">{e.name}{e.isMe && ' (you)'}</span>
      <span className="text-right"><b className="numerals block text-xl">{plural(e.wins, 'win')}</b><span className="text-[13px] font-semibold opacity-85">of {plural(e.matches, 'match', 'matches')}</span></span>
    </li>
  );
}

/** Where I stand and what it takes to move up. Fills the side of the page on wide screens. */
function Standing({ me: entry, entries, period, offline }: { me: LeaderboardEntry | null; entries: LeaderboardEntry[]; period: LeaderboardPeriod; offline: boolean }) {
  const me = useMe();
  const navigate = useNavigate();
  const wins = entry?.wins ?? 0, matches = entry?.matches ?? 0;
  const above = entry && !offline ? entries.find((e) => e.rank === entry.rank - 1) : undefined;
  const gap = above ? Math.max(1, above.wins - wins) : 0;
  const line = offline ? 'Counted on this device only.' : !entry || matches === 0 ? 'Finish a match to get a place.' : entry.rank === 1 ? 'You are in first place.' : above ? `${plural(gap, 'more win')} to catch ${above.name}.` : 'Win more matches to climb.';
  return (
    <Panel className="standing" aria-label="Your standing">
      <span className="standing-face"><Avatar id={me.loadout.avatar} ring="#FFC53D" /><LevelBadge level={levelFor(me.xp).level} size={46} className="absolute -bottom-1 -right-1" /></span>
      <h2 className="mt-3 text-3xl [overflow-wrap:anywhere]">{me.name}</h2>
      <p className="text-base font-semibold text-ink-soft">{period === 'week' ? 'This week' : 'All time'}</p>
      <dl className="standing-numbers">
        <div><dd className="numerals">{entry && !offline && matches > 0 ? entry.rank : '-'}</dd><dt>Place</dt></div><div><dd className="numerals">{wins}</dd><dt>Wins</dt></div><div><dd className="numerals">{matches}</dd><dt>Matches</dt></div>
      </dl>
      <p className="mt-4 text-base font-semibold">{line}</p>
      {!offline && entries.length > 0 && <Button block className="mt-4" onClick={() => void navigate('/play')}>Play a match</Button>}
    </Panel>
  );
}

export default function Leaderboard() {
  useTitle('Leaderboard');
  const { backend, source } = useProfile();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [data, setData] = useState<Board | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
    backend?.leaderboard(period).then((d) => { if (live) setData(d); }, () => { if (live) setData('error'); });
    return () => { live = false; };
  }, [backend, period, attempt]);
  const offline = source === 'device';
  const loaded = data !== null && data !== 'error' ? data : null;
  const top = loaded?.entries.slice(0, 3) ?? [], rest = loaded?.entries.slice(3) ?? [];
  const pinned = loaded?.me && !loaded.entries.some((e) => e.isMe) ? loaded.me : null;
  return (
    <main className="page">
      <TopBar title="Leaderboard" coins={false} />
      <Tabs label="Period" className="mx-auto mb-6 max-w-md" value={period} onChange={setPeriod} options={[{ value: 'all', label: 'All time' }, { value: 'week', label: 'This week' }]} />
      <div role="tabpanel" id={`panel-${period}`} aria-labelledby={`tab-${period}`} className="ranks">
        <div className="ranks-main">
        {data === null && <div className="space-y-3"><Skeleton style={{ height: 230, borderRadius: 26 }} />{[0, 1, 2, 3].map((i) => <Skeleton key={i} style={{ height: 66, borderRadius: 20 }} />)}</div>}
        {data === 'error' && <Panel><EmptyState art={<Trophy size={110} />} title="Ranks could not be loaded" action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>The server did not answer.</EmptyState></Panel>}
        {loaded && offline && (
          <Panel><EmptyState art={<Trophy size={120} />} title="Ranks need the game server" action={<Button onClick={() => void navigate('/play/solo')}>Play the computer</Button>}>
            <p>{__STANDALONE__ ? 'This version runs without a server, so there is nobody to compare with.' : 'You are offline, so there is nobody to compare with right now.'}{loaded.me && loaded.me.matches > 0 && ` On this device you have won ${loaded.me.wins} of ${plural(loaded.me.matches, 'match', 'matches')}${period === 'week' ? ' this week' : ''}.`}</p>
          </EmptyState></Panel>
        )}
        {loaded && !offline && loaded.entries.length === 0 && <Panel><EmptyState art={<Trophy size={120} />} title={period === 'week' ? 'Nobody has won this week yet' : 'No winners yet'} action={<Button onClick={() => void navigate('/play')}>Play a match</Button>}>Win a match against the computer or online to take first place.</EmptyState></Panel>}
        {loaded && !offline && top.length > 0 && (
          <>
            <ol className="podium leader-podium" data-count={top.length}>
              {(top.length > 2 ? [1, 0, 2] : top.length === 2 ? [0, 1] : [0]).map((i) => { const e = top[i]!; return (
                <li key={e.playerId} className="podium-step" data-rank={i + 1} data-seat-color={(['yellow', 'blue', 'green'] as const)[i]}>
                  <span className="podium-face"><Avatar id={e.avatar} ring={i === 0 ? '#FFC53D' : '#FFF4DF'} /><LevelBadge level={e.level} size={i === 0 ? 38 : 30} className="absolute -bottom-1 -right-1" /></span>
                  <span className="podium-name">{e.isMe ? 'You' : e.name}</span><span className="text-[15px] font-semibold">{plural(e.wins, 'win')}</span>
                  <span className="podium-block mt-2"><RankBadge rank={i + 1} size={i === 0 ? 74 : 56} /></span>
                </li>
              ); })}
            </ol>
            {rest.length > 0 && <ol className="mt-7 space-y-2.5" start={4}>{rest.map((e) => <Row key={e.playerId} e={e} />)}</ol>}
            {pinned && <ol className="sticky bottom-3 z-10 mt-4" aria-label="Your position"><Row e={pinned} pinned /></ol>}
          </>
        )}
        </div>
        {loaded && <Standing me={loaded.me} entries={loaded.entries} period={period} offline={offline} />}
      </div>
    </main>
  );
}
