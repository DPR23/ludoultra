import { useCallback, useRef, useState } from 'react';

/**
 * Edits to a value that lives on the server. Each change builds on the previous one even when the server has not
 * answered yet; otherwise two quick taps would both start from the old value and the first one would be lost.
 * Shows the edited value at once and returns to the server's as soon as every change has been answered.
 */
export function useDraft<T extends object>(server: T, send: (next: T) => Promise<unknown>): { value: T; pending: boolean; patch: (change: Partial<T>) => void } {
  const [draft, setDraft] = useState<T | null>(null);
  const latest = useRef<T | null>(null);
  const unanswered = useRef(0);

  const patch = useCallback((change: Partial<T>) => {
    const next = { ...(latest.current ?? server), ...change };
    latest.current = next;
    setDraft(next);
    unanswered.current++;
    void send(next).catch(() => {}).then(() => {
      if (--unanswered.current > 0) return;
      latest.current = null;
      setDraft(null);
    });
  }, [server, send]);

  return { value: draft ?? server, pending: draft !== null, patch };
}
