import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { AnimatedNumber } from '../../fx';
import { useProfile } from '../../profile/store';
import { Coin } from '../art/Trinkets';
import { IconButton, pressFeedback } from './Button';
import { cx } from './cx';

/** Coin balance. Tapping it opens the shop, where coins are spent. */
export function CoinPill({ className, static: still }: { className?: string; static?: boolean }) {
  const navigate = useNavigate();
  const coins = useProfile((s) => s.profile?.coins ?? 0);
  const body = <><Coin size={32} className="-ml-1.5" /><span className="numerals pt-0.5 text-xl"><AnimatedNumber value={coins} /></span></>;
  const look = cx('inline-flex h-11 items-center gap-2 rounded-full pl-1 pr-4 text-cream-50', className);
  const style = { background: 'rgb(2 28 36 / .5)', boxShadow: 'inset 0 2px 4px rgb(0 0 0 / .35), inset 0 -1px 0 rgb(255 255 255 / .1)' };
  if (still) return <span className={look} style={style}><span className="sr-only">Coins:</span>{body}</span>;
  return (
    <button type="button" className={cx('press', look)} style={style} aria-label={`${coins} coins. Open shop`} onClick={() => { pressFeedback(); void navigate('/shop'); }}>{body}</button>
  );
}

/** Screen header: back, title, coins. `back` is a fixed destination so deep links never strand anyone. */
export function TopBar({ title, back = '/', onBack, end, coins = true, className }: {
  title: string; back?: string; onBack?: () => void; end?: ReactNode; coins?: boolean; className?: string;
}) {
  const navigate = useNavigate();
  return (
    <header className={cx('mb-5 flex min-h-12 items-center gap-3 md:mb-7', className)}>
      <IconButton label="Back" sfx="back" variant="secondary" onClick={() => (onBack ? onBack() : void navigate(back))}><ArrowLeft size={24} strokeWidth={3} /></IconButton>
      <h1 className="min-w-0 flex-1 truncate pt-1 text-[26px] md:text-4xl">{title}</h1>
      {end}
      {coins && <CoinPill />}
    </header>
  );
}
