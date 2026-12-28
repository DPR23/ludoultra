import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@ludo/shared';
import { useState } from 'react';
import { cx } from './cx';

/** Upper-cases and drops characters that never appear in a code, so pasted links and lower case both work. */
export function cleanCode(raw: string): string {
  const fromLink = /room\/([^/?#\s]+)/i.exec(raw)?.[1] ?? raw;
  return [...fromLink.toUpperCase()].filter((ch) => ROOM_CODE_ALPHABET.includes(ch)).join('').slice(0, ROOM_CODE_LENGTH);
}

/** One real input under six moulded slots, so paste, autofill and screen readers behave normally. */
export function CodeInput({ value, onChange, onSubmit, invalid, autoFocus, id }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; invalid?: boolean; autoFocus?: boolean; id?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative">
      <div aria-hidden="true" className="flex gap-1.5 sm:gap-2">
        {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => {
          const active = focused && i === Math.min(value.length, ROOM_CODE_LENGTH - 1);
          return (
            <span key={i} className={cx('code-slot numerals', active && 'code-slot-active', invalid && 'code-slot-bad', !!value[i] && 'code-slot-full')}>
              {value[i] ?? ''}
            </span>
          );
        })}
      </div>
      <input
        id={id} data-testid="join-code-input" aria-label="Room code, 6 characters" aria-invalid={invalid} value={value} autoFocus={autoFocus}
        inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
        onChange={(e) => onChange(cleanCode(e.target.value))} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onKeyDown={(e) => { if (e.key === 'Enter') onSubmit?.(); }}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent outline-none! selection:bg-transparent"
      />
    </div>
  );
}
