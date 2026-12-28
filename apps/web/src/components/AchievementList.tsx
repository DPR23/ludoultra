import { ACHIEVEMENTS, achievementProgress, type Profile } from '@ludo/shared';
import { Check } from 'lucide-react';
import { AchievementArt, Coin } from './art/Trinkets';
import { ProgressBar } from './ui';

/** Unlocked first, then whatever is closest to being finished. `next` shows only that many still to win. */
export function AchievementList({ profile, next }: { profile: Profile; next?: number }) {
  const all = ACHIEVEMENTS.map((a) => ({ a, p: achievementProgress(profile, a.id) })).sort((x, y) => Number(y.p.unlocked) - Number(x.p.unlocked) || y.p.value / y.p.goal - x.p.value / x.p.goal);
  const rows = next ? all.filter((r) => !r.p.unlocked).slice(0, next) : all;
  return (
    <ul className={next ? 'grid gap-3' : 'grid gap-3 md:grid-cols-2'}>
      {rows.map(({ a, p }) => (
        <li key={a.id} className="plate flex items-center gap-4 rounded-[22px] px-4 py-3">
          <AchievementArt id={a.id} size={62} locked={!p.unlocked} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-extrabold leading-tight">{a.name}</p>
            <p className="text-[15px] leading-snug text-ink-soft">{a.description}</p>
            {!p.unlocked && p.goal > 1 && <div className="mt-2 flex items-center gap-3"><ProgressBar className="flex-1" value={p.value} max={p.goal} height={11} label={`${a.name}: ${p.value} of ${p.goal}`} /><span className="numerals text-[15px]">{Math.min(p.value, p.goal)}/{p.goal}</span></div>}
          </div>
          {p.unlocked ? <span className="grid size-9 place-items-center rounded-full bg-[#137A36] text-white"><Check size={20} strokeWidth={4} aria-label="Unlocked" /></span> : <span className="numerals flex items-center gap-1 text-lg"><Coin size={23} />{a.coins}</span>}
        </li>
      ))}
    </ul>
  );
}
