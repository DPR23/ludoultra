import { useSettings } from '../stores/settings';
import type { HapticKind } from './index';

/** Short and dry: motors take ~20 ms to spin up, and long buzzes feel like a phone call. */
const PATTERNS: Readonly<Record<HapticKind, number | number[]>> = {
  light: 10, medium: 20, heavy: [35, 25, 20], success: [15, 45, 15, 45, 35], warning: [30, 60, 30],
};

export function vibrate(kind: HapticKind): void {
  if (!useSettings.getState().haptics || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  // Browsers refuse (and log) vibration before the first gesture.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate(PATTERNS[kind]); } catch { /* sandboxed frame */ }
}
