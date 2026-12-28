import { Minus, Plus } from 'lucide-react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { IconButton, pressFeedback } from './Button';
import { cx } from './cx';

export interface Option<T extends string | number> { value: T; label: string; icon?: ReactNode; disabled?: boolean }

/** Arrow keys move between options, as people expect from radio groups. */
function useRoving(count: number, index: number, pick: (i: number) => void) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta || count === 0) return;
    e.preventDefault();
    let next = index;
    for (let i = 0; i < count; i++) {
      next = (next + delta + count) % count;
      if (!refs.current[next]?.disabled) break;
    }
    pick(next);
    refs.current[next]?.focus();
  };
  return { refs, onKeyDown };
}

export function SegmentedControl<T extends string | number>({ label, value, options, onChange, className, disabled }: {
  label: string; value: T; options: readonly Option<T>[]; onChange: (v: T) => void; className?: string; disabled?: boolean;
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const pick = (i: number) => { const o = options[i]; if (o && !o.disabled && o.value !== value) { pressFeedback('toggle'); onChange(o.value); } };
  const { refs, onKeyDown } = useRoving(options.length, index, pick);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={cx('segments well', className)}>
      {options.map((o, i) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={i === index ? 0 : -1} disabled={disabled || o.disabled}
          ref={(el) => { refs.current[i] = el; }} onClick={() => pick(i)} className="segment"
        >
          {o.icon}<span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Radio group whose options are whole cards. `render` receives the checked state. */
export function RadioCards<T extends string | number>({ label, value, options, onChange, className, cardClassName, disabled, render }: {
  label: string; value: T; options: readonly T[]; onChange: (v: T) => void; className?: string; cardClassName?: string; disabled?: boolean;
  render: (v: T, checked: boolean) => ReactNode;
}) {
  const index = Math.max(0, options.indexOf(value));
  const pick = (i: number) => { const v = options[i]; if (v !== undefined && v !== value) { pressFeedback('toggle'); onChange(v); } };
  const { refs, onKeyDown } = useRoving(options.length, index, pick);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={className}>
      {options.map((v, i) => (
        <button
          key={v} type="button" role="radio" aria-checked={v === value} tabIndex={i === index ? 0 : -1} disabled={disabled}
          ref={(el) => { refs.current[i] = el; }} onClick={() => pick(i)} className={cx('press choice', cardClassName)}
        >
          {render(v, v === value)}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, ...rest }: { checked: boolean; onChange: (v: boolean) => void; label: string; 'data-testid'?: string; 'aria-describedby'?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="toggle" onClick={() => { pressFeedback('toggle'); onChange(!checked); }} {...rest} />
  );
}

export function Slider({ value, min = 0, max = 100, step = 5, label, onChange, onCommit, disabled }: {
  value: number; min?: number; max?: number; step?: number; label: string; onChange: (v: number) => void; onCommit?: () => void; disabled?: boolean;
}) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <input
      type="range" className="slider" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled}
      style={{ '--fill': fill } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit}
    />
  );
}

export function Stepper({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (v: number) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-2">
      <IconButton label={`Decrease ${label.toLowerCase()}`} size="sm" disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={20} strokeWidth={3} /></IconButton>
      <output className="numerals min-w-8 text-center text-2xl">{value}</output>
      <IconButton label={`Increase ${label.toLowerCase()}`} size="sm" disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={20} strokeWidth={3} /></IconButton>
    </div>
  );
}

export function TextField({ label, hideLabel, error, hint, className, ...rest }: {
  label: string; hideLabel?: boolean; error?: string | null; hint?: string; className?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block font-display text-base font-bold'}>{label}</label>
      <input id={id} className="field-input" aria-invalid={!!error} aria-describedby={error || hint ? `${id}-note` : undefined} autoComplete="off" spellCheck={false} {...rest} />
      {(error || hint) && <p id={`${id}-note`} role={error ? 'alert' : undefined} className={cx('mt-1.5 text-sm font-semibold', error ? 'text-[#B3201C]' : 'text-ink-soft')}>{error ?? hint}</p>}
    </div>
  );
}

export function Tabs<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: readonly Option<T>[]; onChange: (v: T) => void; className?: string }) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const pick = (i: number) => { const o = options[i]; if (o && o.value !== value) { pressFeedback('toggle'); onChange(o.value); } };
  const { refs, onKeyDown } = useRoving(options.length, index, pick);
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cx('segments well', className)}>
      {options.map((o, i) => (
        <button
          key={o.value} id={`tab-${o.value}`} type="button" role="tab" aria-selected={o.value === value} aria-controls={`panel-${o.value}`} tabIndex={i === index ? 0 : -1}
          ref={(el) => { refs.current[i] = el; }} onClick={() => pick(i)} className="segment"
        >
          {o.icon}<span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
