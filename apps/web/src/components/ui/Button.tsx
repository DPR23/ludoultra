import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import { haptic, playSfx, type Sfx } from '../../audio';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'cream';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;

/** Every press in the app goes through here, so sound and haptics are never forgotten or doubled. */
export function pressFeedback(sfx: Sfx | null = 'tap'): void {
  if (sfx) playSfx(sfx);
  haptic('light');
}

export interface ButtonProps extends Native {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconEnd?: ReactNode;
  block?: boolean;
  /** Shows a spinner and blocks repeat presses while an action is on its way. */
  busy?: boolean;
  sfx?: Sfx | null;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', icon, iconEnd, block, busy, sfx = 'tap', className, onClick, children, disabled, ...rest }: ButtonProps) {
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (busy) return;
    pressFeedback(sfx);
    onClick?.(e);
  };
  return (
    <button
      type="button" {...rest} onClick={press} disabled={disabled} aria-busy={busy || undefined}
      className={cx('btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'w-full', className)}
    >
      {busy ? <Spinner /> : icon}
      <span className="btn-label">{children}</span>
      {iconEnd}
    </button>
  );
}

export interface IconButtonProps extends Native {
  /** Required: icon-only buttons need a spoken name. */
  label: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  sfx?: Sfx | null;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function IconButton({ label, variant = 'ghost', size = 'md', sfx = 'tap', className, onClick, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button" aria-label={label} title={label} {...rest}
      onClick={(e) => { pressFeedback(sfx); onClick?.(e); }}
      className={cx('btn icon-btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)}
    >
      {children}
    </button>
  );
}

export interface PressableProps extends Native { sfx?: Sfx | null; children: ReactNode; ref?: Ref<HTMLButtonElement> }

/** An unstyled button with press feedback, for cards and tiles that are tappable as a whole. */
export function Pressable({ sfx = 'tap', className, onClick, children, ...rest }: PressableProps) {
  return (
    <button type="button" {...rest} onClick={(e) => { pressFeedback(sfx); onClick?.(e); }} className={cx('press text-left', className)}>
      {children}
    </button>
  );
}

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="4" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
