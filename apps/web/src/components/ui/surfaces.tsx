import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

/** `plate` is a cream card for reading and controls, `tray` is lacquered teal for grouping. */
export function Panel({ tone = 'plate', className, ...rest }: { tone?: 'plate' | 'tray' } & HTMLAttributes<HTMLElement>) {
  return <section className={cx(tone, className)} {...rest} />;
}

const PILL_TONES = {
  gold: { background: 'linear-gradient(180deg,#FFD767,#FFB01A)', color: '#4A2300' },
  green: { background: '#137A36', color: '#fff' },
  red: { background: '#C4231F', color: '#fff' },
  blue: { background: '#1F57C4', color: '#fff' },
  dark: { background: 'rgb(2 28 36 / .5)', color: 'var(--cream-50)' },
  sand: { background: 'rgb(120 88 30 / .16)', color: 'var(--ink)' },
} satisfies Record<string, CSSProperties>;

export function Pill({ tone = 'dark', className, children, style, ...rest }: { tone?: keyof typeof PILL_TONES } & HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx('pill', className)} style={{ ...PILL_TONES[tone], ...style }} {...rest}>{children}</span>;
}

/** Unread / claimable marker for the corner of a button. */
export function Dot({ label }: { label: string }) {
  return (
    <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-[#E5322D] shadow-[0_0_0_3px_#063642]">
      <span className="size-1.5 rounded-full bg-white" /><span className="sr-only">{label}</span>
    </span>
  );
}

export function ProgressBar({ value, max, label, height = 12, className }: { value: number; max: number; label: string; height?: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} className={cx('progress', className)} style={{ height }}>
      <i style={{ width: pct > 0 ? `max(${pct}%, ${height}px)` : 0 }} />
    </div>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" className={cx('skeleton', className)} style={style} />;
}

export function EmptyState({ art, title, children, action }: { art?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {art}
      <h2 className="mt-4 text-2xl">{title}</h2>
      {children && <div className="mt-2 max-w-sm text-base opacity-90">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
