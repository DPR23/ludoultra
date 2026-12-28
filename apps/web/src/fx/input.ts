/** Remembers whether the player is on the keyboard, so focus is only moved for people who navigate by focus. */
let keyboard = false;
/** Mirrored on <html data-input> so CSS can show key hints only to people who use keys. */
function remember(isKeyboard: boolean): void {
  keyboard = isKeyboard;
  document.documentElement.dataset.input = isKeyboard ? 'keys' : 'pointer';
}
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) remember(true); }, true);
  window.addEventListener('pointerdown', () => remember(false), true);
}
export function usingKeyboard(): boolean { return keyboard; }

/** Focuses `el` for keyboard players when focus was lost (the element holding it got disabled or removed). */
export function offerFocus(el: HTMLElement | null): void {
  if (!el || !keyboard) return;
  const active = document.activeElement as (HTMLElement & { disabled?: boolean }) | null;
  if (!active || active === document.body || active.disabled) el.focus({ preventScroll: true });
}
