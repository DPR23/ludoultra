import { ACHIEVEMENTS, DAILY_REWARDS, dailyStatus, type AchievementId, type DailyReward } from '@ludo/shared';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { countdown, plural } from '../app/format';
import { applyProfileChange, useMe, useTitle } from '../app/hooks';
import { playSfx } from '../audio';
import { AchievementList } from '../components/AchievementList';
import { AchievementArt, Chest, Coin } from '../components/art/Trinkets';
import { Button, Modal, TopBar, cx } from '../components/ui';
import { Confetti } from '../fx';
import { useProfile } from '../profile/store';

export default function Rewards() {
  useTitle('Rewards');
  const me = useMe();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState<{ reward: DailyReward; unlocked: AchievementId[] } | null>(null);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(id); }, []);
  const daily = dailyStatus(me, now);
  // After claiming day 7 the next position is 0 again, but today's row should still show seven ticks.
  const claimed = daily.claimable ? daily.streak : daily.streak === 0 ? 7 : daily.streak;
  const claim = async () => {
    setBusy(true);
    const res = await applyProfileChange(() => useProfile.getState().backend!.claimDaily());
    setBusy(false); setNow(Date.now());
    if (res) { playSfx('coin'); setWon({ reward: res.reward, unlocked: res.unlocked }); }
  };
  return (
    <main className="page">
      <TopBar title="Rewards" />
      <section className="daily" aria-labelledby="daily-title">
        <div className="daily-lead">
          <Chest size={150} open={daily.claimable} className={cx('daily-big', daily.claimable && 'daily-chest')} />
          <div className="min-w-0">
            <h2 id="daily-title" className="text-3xl md:text-4xl">Daily reward</h2>
            <p className="mt-1 text-base font-medium">{daily.claimable ? 'A new one every day. Seven days in a row fill the row below.' : `Come back in ${countdown(daily.resetsAt - now)} for day ${daily.next.day}.`}</p>
            <Button size="lg" className="mt-3" disabled={!daily.claimable} busy={busy} onClick={() => void claim()} data-testid="claim-daily">{daily.claimable ? `Claim ${daily.next.coins} coins` : 'Claimed today'}</Button>
          </div>
        </div>
        <ol className="days">
          {DAILY_REWARDS.map((d, i) => {
            const done = i < claimed, today = daily.claimable && i === daily.streak;
            return (
              <li key={d.day} className="day" data-state={done ? 'done' : today ? 'today' : 'later'} data-last={i === 6 || undefined}>
                <span className="day-name">{today ? 'Today' : `Day ${d.day}`}</span>
                {i === 6 ? <Chest size={64} /> : <Coin size={42} />}
                <span className="numerals text-xl">{d.coins}</span><span className="text-[13px] font-semibold">{d.xp} XP</span>
                {done && <span className="day-tick"><Check size={18} strokeWidth={4} aria-label="Claimed" /></span>}
              </li>
            );
          })}
        </ol>
      </section>
      <div className="mb-3 mt-9 flex items-baseline justify-between gap-3"><h2 className="text-2xl md:text-3xl">Achievements</h2><p className="text-base font-semibold">{Object.keys(me.achievements).length} of {ACHIEVEMENTS.length}</p></div>
      <AchievementList profile={me} />

      <Confetti active={won !== null} />
      <Modal open={won !== null} onClose={() => setWon(null)} title={won ? `Day ${won.reward.day} reward` : 'Reward'} width={380} crest={<Chest size={130} open />}>
        {won && (
          <div className="text-center">
            <p className="numerals mt-2 flex items-center justify-center gap-3 text-6xl"><Coin size={62} />{won.reward.coins}</p>
            <p className="mt-2 text-lg font-bold text-ink-soft">and {plural(won.reward.xp, 'XP', 'XP')}</p>
            {won.unlocked.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id)!; return <p key={id} className="mt-4 flex items-center justify-center gap-3 text-left"><AchievementArt id={id} size={48} /><span><b className="block font-display text-lg leading-tight">{a.name}</b><span className="text-sm">{a.description} {a.coins} coins</span></span></p>; })}
            <Button size="lg" block className="mt-6" onClick={() => setWon(null)} data-autofocus>Collect</Button>
          </div>
        )}
      </Modal>
    </main>
  );
}
