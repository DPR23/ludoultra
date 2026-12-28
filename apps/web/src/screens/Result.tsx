import { SEAT_COLORS, playerAt, type DieValue, type Seat } from '@ludo/engine';
import { verifyDice, type MatchResult, type SeatInfo } from '@ludo/shared';
import { CircleCheck, House, RotateCcw, ShieldCheck, Swords, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { MODE_NAMES, duration, ordinal, plural } from '../app/format';
import { useSnapshot, useTitle } from '../app/hooks';
import { Avatar } from '../components/art/Avatar';
import { RankBadge } from '../components/art/Trinkets';
import { Button, Modal, Panel, cx } from '../components/ui';
import { Confetti, RewardReveal } from '../fx';
import { useMatch } from '../match/store';
import type { MatchSnapshot } from '../match/types';
import { useOnline } from '../net/online';

const SEAT_HEX = { red: ['#E5322D', '#FF7A66'], green: ['#1FA548', '#6FDC7E'], yellow: ['#FFC21A', '#FFE27A'], blue: ['#2468E8', '#7FB0FF'] } as const;

export default function Result() {
  const controller = useMatch((s) => s.controller);
  const snapshot = useSnapshot(controller);
  const leaving = useLeaving();
  if (!controller || !snapshot) return leaving.current ? null : <Navigate to="/" replace />;
  if (!snapshot.result) return <Navigate to="/match" replace />;
  return <Finished snapshot={snapshot} result={snapshot.result} rematch={() => controller.rematch()} onExit={() => { leaving.current = true; }} />;
}
function useLeaving() { return useState(() => ({ current: false }))[0]; }

function headline(snapshot: MatchSnapshot, result: MatchResult): { title: string; note: string; mood: 'win' | 'lose' | 'neutral' } {
  const winner = snapshot.seats.find((s) => s.seat === result.ranking[0]);
  const mine = snapshot.mySeat === null ? 0 : result.ranking.indexOf(snapshot.mySeat) + 1;
  if (mine === 1) return { title: 'You won!', note: `First of ${snapshot.seats.length} in ${duration(result.durationMs)}`, mood: 'win' };
  if (mine > 1) {
    const forfeited = playerAt(snapshot.state, snapshot.mySeat!)?.status === 'forfeited';
    return { title: forfeited ? 'You left the match' : `You came ${ordinal(mine)}`, note: `${winner?.name ?? 'Someone'} won in ${duration(result.durationMs)}`, mood: 'lose' };
  }
  return { title: `${winner?.name ?? 'Nobody'} wins`, note: `${MODE_NAMES[snapshot.mode]}, ${duration(result.durationMs)}`, mood: 'neutral' };
}

function Finished({ snapshot, result, rematch, onExit }: { snapshot: MatchSnapshot; result: MatchResult; rematch: () => void; onExit: () => void }) {
  const navigate = useNavigate();
  const { title, note, mood } = headline(snapshot, result);
  useTitle(title);
  const [verifying, setVerifying] = useState(false);
  const ranked = result.ranking.map((seat) => snapshot.seats.find((s) => s.seat === seat)!).filter(Boolean);
  const winnerColor = SEAT_COLORS[result.ranking[0] ?? 0]!;
  const vote = snapshot.rematch;
  const online = snapshot.link !== 'local';

  const exit = (to: string) => {
    onExit();
    if (online && snapshot.mode === 'room' && !to.startsWith('/room/')) void useOnline.getState().leaveRoom();
    void navigate(to, { replace: true });
    setTimeout(() => { const s = useMatch.getState(); if (s.controller?.getSnapshot().matchId === snapshot.matchId) s.clear(); }, 400);
  };
  const again = snapshot.mode === 'solo' ? '/play/solo' : snapshot.mode === 'local' ? '/play/local' : '/online';

  return (
    <main className="page result" data-mood={mood} data-testid="result-screen">
      <Confetti active={mood !== 'lose'} colors={[...SEAT_HEX[winnerColor], '#FFC53D', '#FFF4DF']} />
      <div className="result-grid">
        <section className="result-stage" aria-label="Final places">
          <h1 className="result-title">{title}</h1>
          <p className="text-lg font-semibold">{note}</p>
          <Podium ranked={ranked} mySeat={snapshot.mySeat} />
        </section>

        <div className="result-side">
          {result.rewards ? (
            <Panel className="px-5 py-5">
              <RewardReveal rewards={result.rewards} />
              {!result.verified && <p className="mt-3 text-sm text-ink-soft">Saved to the offline profile on this device.</p>}
            </Panel>
          ) : snapshot.mode === 'solo' ? (
            <Panel className="flex items-start gap-3 px-5 py-4"><TriangleAlert size={24} strokeWidth={2.6} color="#B86700" className="mt-0.5" aria-hidden="true" /><p className="text-base"><b>No reward for this match.</b> The server could not confirm the result, so no coins or XP were added.</p></Panel>
          ) : null}
          <Panel className="px-3 py-4 sm:px-5"><Stats snapshot={snapshot} ranked={ranked} /></Panel>
          {result.fairness && <Button variant="ghost" icon={<ShieldCheck size={21} strokeWidth={2.6} />} onClick={() => setVerifying(true)} data-testid="verify-dice">Verify dice</Button>}
        </div>
      </div>

      <div className="setup-go result-actions">
        <Button variant="secondary" size="lg" icon={<House size={22} strokeWidth={2.8} />} onClick={() => exit('/')}>Home</Button>
        {snapshot.mode === 'room' && snapshot.roomCode && snapshot.mySeat !== null
          ? <Button variant="cream" size="lg" onClick={() => exit(`/room/${snapshot.roomCode}`)}>To the room</Button>
          : <Button variant="cream" size="lg" icon={<Swords size={22} strokeWidth={2.8} />} onClick={() => exit(again)}>New game</Button>}
        {vote && <Button size="lg" className="result-rematch" busy={vote.requested} icon={<RotateCcw size={22} strokeWidth={3.2} />} onClick={rematch} data-testid="rematch-button">{vote.requested ? (vote.needed > 1 ? `Waiting, ${vote.votes} of ${vote.needed}` : 'Starting') : vote.votes > 0 ? `Rematch (${vote.votes} of ${vote.needed})` : 'Rematch'}</Button>}
      </div>
      {result.fairness && <VerifyDice open={verifying} onClose={() => setVerifying(false)} fairness={result.fairness} online={online} />}
    </main>
  );
}

function Podium({ ranked, mySeat }: { ranked: SeatInfo[]; mySeat: Seat | null }) {
  // second, first, third: the winner stands in the middle
  const order = ranked.length > 2 ? [1, 0, 2] : [0, 1];
  return (
    <div className="podium-wrap">
      <ol className="podium" data-count={Math.min(ranked.length, 3)}>
        {order.map((i) => {
          const s = ranked[i];
          if (!s) return null;
          return (
            <li key={s.seat} className="podium-step" data-rank={i + 1} data-seat-color={s.color}>
              <span className="podium-face"><Avatar id={s.avatar} ring={i === 0 ? '#FFC53D' : '#FFF4DF'} />{i === 0 && <Crown />}</span>
              <span className="podium-name">{s.seat === mySeat ? 'You' : s.name}</span>
              <span className="podium-block"><RankBadge rank={i + 1} size={i === 0 ? 74 : 58} /></span>
            </li>
          );
        })}
      </ol>
      {ranked[3] && (
        <div className="podium-fourth" data-seat-color={ranked[3].color}><span className="size-12 shrink-0"><Avatar id={ranked[3].avatar} ring="var(--seat)" /></span><span className="flex-1 truncate font-display text-lg font-bold">{ranked[3].seat === mySeat ? 'You' : ranked[3].name}</span><RankBadge rank={4} size={40} /></div>
      )}
    </div>
  );
}
const Crown = () => (
  <svg viewBox="0 0 64 44" className="podium-crown" aria-hidden="true"><path d="M6 12l14 12L32 4l12 20 14-12-6 28H12z" fill="#FFC53D" stroke="#7A3E00" strokeWidth="3" strokeLinejoin="round" /><path d="M13 35h38" stroke="#B86700" strokeWidth="3" strokeLinecap="round" /><g stroke="#7A3E00" strokeWidth="2"><circle cx="6" cy="11" r="4.500" fill="#E5322D" /><circle cx="32" cy="5" r="4.500" fill="#2468E8" /><circle cx="58" cy="11" r="4.500" fill="#1FA548" /></g></svg>
);

function Stats({ snapshot, ranked }: { snapshot: MatchSnapshot; ranked: SeatInfo[] }) {
  const rows = ranked.map((s) => ({ s, stats: playerAt(snapshot.state, s.seat)!.stats }));
  const cols = [['Captures', 'captures'], ['Lost', 'timesCaptured'], ['Sixes', 'sixes'], ['Home', 'tokensHome']] as const;
  const best = Object.fromEntries(cols.map(([, k]) => [k, Math.max(...rows.map((r) => r.stats[k]))]));
  return (
    <table className="stats-table">
      <caption className="sr-only">Statistics per player</caption>
      <thead><tr><th scope="col" className="text-left!">Player</th>{cols.map(([label]) => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ s, stats }) => (
          <tr key={s.seat} data-me={s.seat === snapshot.mySeat || undefined}>
            <th scope="row"><span className="flex min-w-0 items-center gap-2"><span className="size-9 shrink-0" data-seat-color={s.color}><Avatar id={s.avatar} ring="var(--seat)" /></span><span className="truncate">{s.seat === snapshot.mySeat ? 'You' : s.name}</span></span></th>
            {cols.map(([label, k]) => <td key={label} className={cx('numerals', k !== 'timesCaptured' && stats[k] > 0 && stats[k] === best[k] && 'stats-best')}>{stats[k]}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function VerifyDice({ open, onClose, fairness, online }: { open: boolean; onClose: () => void; fairness: NonNullable<MatchResult['fairness']>; online: boolean }) {
  const ok = useMemo(() => open && verifyDice(fairness.seed, fairness.commitment, fairness.rolls as DieValue[]), [open, fairness]);
  const counts = [1, 2, 3, 4, 5, 6].map((v) => fairness.rolls.filter((r) => r === v).length);
  const top = Math.max(1, ...counts);
  return (
    <Modal open={open} onClose={onClose} title="Verify dice" kind="sheet" width={500}>
      <p className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 text-lg font-bold text-white', ok ? 'bg-[#137A36]' : 'bg-[#B3201C]')} role="status">{ok ? <CircleCheck size={26} strokeWidth={2.8} /> : <TriangleAlert size={26} strokeWidth={2.8} />}{ok ? `All ${plural(fairness.rolls.length, 'roll')} check out` : 'These rolls do not match the seed'}</p>
      <p className="mt-4 text-base">{online ? 'The server published a fingerprint of its secret number before the first roll' : 'The match fixed one secret number before the first roll'}, and every die is calculated from that number, so nobody could change a roll later.</p>
      <h3 className="mb-2 mt-5 text-lg">Rolls in this match</h3>
      <div className="flex h-28 items-end gap-2" role="img" aria-label={counts.map((c, i) => `${i + 1}: ${c}`).join(', ')}>
        {counts.map((c, i) => <div key={i} className="flex flex-1 flex-col items-center gap-1"><span className="numerals text-base">{c}</span><span className="w-full rounded-t-lg bg-peacock-600" style={{ height: `${(c / top) * 60}px` }} /><span className="numerals text-base text-ink-soft">{i + 1}</span></div>)}
      </div>
      <details className="mt-5 text-base"><summary className="min-h-11 cursor-pointer py-2 font-bold">Show the numbers</summary>
        <dl className="space-y-3 text-[13px]"><div><dt className="font-bold">Secret number (seed)</dt><dd className="font-mono break-all">{fairness.seed}</dd></div><div><dt className="font-bold">Fingerprint (SHA-256 of the seed)</dt><dd className="font-mono break-all">{fairness.commitment}</dd></div></dl>
      </details>
    </Modal>
  );
}
