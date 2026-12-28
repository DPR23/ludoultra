import { engine } from './engine';
import { vibrate } from './haptics';

/* All sound is synthesised with WebAudio; there are no audio files. See docs/integration/agent-3.md. */
export type Sfx =
  | 'tap' | 'back' | 'toggle' | 'error' | 'open' | 'close'
  | 'dice-shake' | 'dice-land' | 'six' | 'release' | 'step' | 'land-safe' | 'capture' | 'home' | 'my-turn' | 'pass' | 'tick'
  | 'coin' | 'level-up' | 'unlock' | 'reaction' | 'join' | 'victory' | 'defeat';
export type MusicTrack = 'menu' | 'match' | null;

/** Plays a one-shot. `step` = index within a hop sequence (pitch climbs); `pan` -1..1. Safe to call before audio is unlocked. */
export function playSfx(name: Sfx, opts?: { step?: number; pan?: number }): void { engine.play(name, opts); }
/** Cross-fades background music. Follows the music setting live. */
export function setMusic(track: MusicTrack): void { engine.setMusic(track); }
/** Call once at startup; resumes the AudioContext on the first user gesture, suspends when the tab is hidden. */
export function initAudio(): void { engine.init(); }
export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'warning';
/** navigator.vibrate patterns; no-op when unsupported or disabled. */
export function haptic(kind: HapticKind): void { vibrate(kind); }
