import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { create } from 'zustand';
import { playSfx } from '../../audio';

export type ToastTone = 'info' | 'good' | 'bad';
interface ToastItem { id: number; text: string; tone: ToastTone }

const useToasts = create<{ items: ToastItem[] }>()(() => ({ items: [] }));
let nextId = 1;

/** Fire and forget: `toast('Code copied', 'good')`. Repeating the same text only refreshes it. */
export function toast(text: string, tone: ToastTone = 'info', ms = 3400): void {
  const id = nextId++;
  if (tone === 'bad') playSfx('error');
  useToasts.setState((s) => ({ items: [...s.items.filter((i) => i.text !== text).slice(-2), { id, text, tone }] }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((i) => i.id !== id) })), ms);
}

const ICONS = { info: Info, good: CircleCheck, bad: TriangleAlert };
const ICON_COLOR = { info: '#0F6172', good: '#137A36', bad: '#C4231F' };

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 z-[70] flex flex-col items-center gap-2 px-4" style={{ top: 'calc(var(--safe-t) + 14px)' }}>
      <AnimatePresence>
        {items.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <motion.div
              key={t.id} layout initial={{ opacity: 0, y: -24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ type: 'spring', stiffness: 500, damping: 34 }}
              className="plate flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-base font-semibold"
            >
              <Icon size={22} strokeWidth={2.6} color={ICON_COLOR[t.tone]} aria-hidden="true" />{t.text}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
