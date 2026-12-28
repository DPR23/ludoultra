import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { playSfx } from '../../audio';
import { useReducedMotion } from '../../stores/settings';
import { Button, IconButton } from './Button';
import { cx } from './cx';

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Keeps focus inside, closes on Escape, gives focus back afterwards. */
function useDialogFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node;
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) { e.preventDefault(); return; }
      const a = items[0]!, z = items[items.length - 1]!, now = document.activeElement;
      if (e.shiftKey && (now === a || now === node)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && now === z) { e.preventDefault(); a.focus(); }
      else if (!node.contains(now)) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [open]);
  return ref;
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  hideTitle?: boolean;
  /** Art that sits on the top edge of the card and breaks its outline. */
  crest?: ReactNode;
  /** `sheet` hugs the bottom edge on phones; `dialog` is always centred. */
  kind?: 'sheet' | 'dialog';
  width?: number;
  children: ReactNode;
}

export function Modal({ open, onClose, title, hideTitle, crest, kind = 'dialog', width = 440, children }: ModalProps) {
  const ref = useDialogFocus(open, onClose);
  const id = useId();
  const reduced = useReducedMotion();
  useEffect(() => { if (open) playSfx('open'); }, [open]);
  const dismiss = () => { playSfx('close'); onClose(); };
  const from = reduced ? { opacity: 0 } : kind === 'sheet' ? { opacity: 0, y: 80 } : { opacity: 0, y: 24, scale: 0.92 };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={cx('fixed inset-0 z-50 flex justify-center overflow-hidden', kind === 'sheet' ? 'items-end sm:items-center' : 'items-center p-4')}>
          <motion.div
            className="absolute inset-0 bg-[rgb(2_20_26/.72)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
            onClick={dismiss} aria-hidden="true"
          />
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
            initial={from} animate={{ opacity: 1, y: 0, scale: 1 }} exit={from} transition={reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 420, damping: 32 }}
            className={cx('plate relative flex max-h-[calc(100dvh-24px)] w-full flex-col outline-none', kind === 'sheet' && 'max-sm:rounded-b-none max-sm:shadow-[inset_0_2px_0_#fff,0_-10px_40px_rgb(0_0_0/.4)]')}
            style={{ maxWidth: width }}
          >
            {crest && <div className="pointer-events-none relative z-10 -mt-14 flex justify-center">{crest}</div>}
            <div className={cx('flex items-center gap-3 px-5', crest ? 'pt-1' : 'pt-4', hideTitle && 'sr-only')}>
              <h2 id={id} className={cx('flex-1 text-2xl', crest && 'pl-11 text-center')}>{title}</h2>
              <IconButton label="Close" size="sm" sfx={null} onClick={dismiss}><X size={22} strokeWidth={3} /></IconButton>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pt-3" style={{ paddingBottom: 'calc(var(--safe-b) + 24px)' }}>{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Two clear choices. The safe one gets focus. */
export function ConfirmDialog({ open, title, body, confirm, cancel, tone = 'danger', onConfirm, onCancel, confirmTestId, crest, busy }: {
  open: boolean; title: string; body: ReactNode; confirm: string; cancel: string; tone?: 'danger' | 'primary';
  onConfirm: () => void; onCancel: () => void; confirmTestId?: string; crest?: ReactNode; busy?: boolean;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} width={400} crest={crest}>
      <div className="text-base text-ink-soft">{body}</div>
      <div className="mt-6 flex gap-3">
        <Button variant={tone === 'danger' ? 'primary' : 'cream'} className="flex-1" onClick={onCancel} data-autofocus>{cancel}</Button>
        <Button variant={tone} className="flex-1" onClick={onConfirm} data-testid={confirmTestId} busy={busy}>{confirm}</Button>
      </div>
    </Modal>
  );
}
