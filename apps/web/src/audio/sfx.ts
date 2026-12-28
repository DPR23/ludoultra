import type { Sfx } from './index';
import { bell, clack, drum, hiss, kalimba, marimba, osc, panned, pluckGain, struck } from './synth';
import type { Voice } from './synth';

export interface SfxOptions { step?: number; pan?: number }
type Recipe = (v: Voice, o: SfxOptions) => void;

/* Everything is tuned to D: hops climb D major pentatonic, the music loops share the tonic, so nothing ever clashes. */
const D4 = 62;
const PENTA = [0, 2, 4, 7, 9];
const penta = (degree: number): number => D4 + Math.floor(degree / 5) * 12 + PENTA[((degree % 5) + 5) % 5]!;

/** Per-sound output trim, set from the offline level report so that peaks and loudness sit where they belong. */
export const TRIM: Readonly<Record<Sfx, number>> = {
  tap: 0.7, back: 0.7, toggle: 0.7, error: 0.7, open: 0.6, close: 0.6,
  'dice-shake': 0.8, 'dice-land': 1, six: 0.6, release: 0.8, step: 0.7, 'land-safe': 0.65, capture: 1, home: 0.7,
  'my-turn': 0.6, pass: 0.6, tick: 0.5, coin: 0.5, 'level-up': 0.7, unlock: 0.7, reaction: 0.6, join: 0.6, victory: 0.85, defeat: 0.75,
};

/** Seconds each recipe may sound; used by the level report and to size the voice budget. */
export const LENGTH: Readonly<Record<Sfx, number>> = {
  tap: 0.15, back: 0.2, toggle: 0.2, error: 0.4, open: 0.5, close: 0.4,
  'dice-shake': 0.7, 'dice-land': 0.7, six: 1.4, release: 0.7, step: 0.5, 'land-safe': 1.2, capture: 1.1, home: 2,
  'my-turn': 1.3, pass: 0.6, tick: 0.1, coin: 0.9, 'level-up': 2.6, unlock: 2.2, reaction: 0.4, join: 1, victory: 4.6, defeat: 3.6,
};

export const RECIPES: Readonly<Record<Sfx, Recipe>> = {
  /* ---------- Interface: small wooden and felt sounds ---------- */
  tap: (v) => { struck(v, v.t, 720 + v.rand() * 60, 0.34, [[1, 1, 0.04], [2.3, 0.35, 0.02]]); hiss(v, v.t, { type: 'bandpass', freq: 2600, peak: 0.16, decay: 0.012 }); },
  back: (v) => { struck(v, v.t, 560, 0.3, [[1, 1, 0.05], [2.2, 0.3, 0.02]]); struck(v, v.t + 0.055, 400, 0.26, [[1, 1, 0.06], [2.2, 0.25, 0.02]]); },
  toggle: (v) => { struck(v, v.t, 520, 0.28, [[1, 1, 0.03], [2.6, 0.4, 0.02]]); struck(v, v.t + 0.045, 880, 0.3, [[1, 1, 0.05], [2.6, 0.3, 0.02]]); },
  error: (v) => { for (const [i, n] of [54, 53].entries()) { marimba(v, v.t + i * 0.11, n, 0.42, 0.16); struck(v, v.t + i * 0.11, 118, 0.3, [[1, 1, 0.09]]); } },
  open: (v) => { hiss(v, v.t, { type: 'bandpass', freq: 500, to: 2400, q: 0.7, peak: 0.13, attack: 0.05, decay: 0.16 }); kalimba(v, v.t + 0.03, penta(5), 0.22, 0.3); kalimba(v, v.t + 0.09, penta(7), 0.2, 0.35); },
  close: (v) => { hiss(v, v.t, { type: 'bandpass', freq: 2000, to: 450, q: 0.7, peak: 0.12, attack: 0.03, decay: 0.14 }); kalimba(v, v.t + 0.02, penta(6), 0.2, 0.25); kalimba(v, v.t + 0.08, penta(4), 0.18, 0.3); },

  /* ---------- Dice: rattle in cupped hands, then wood on wood ---------- */
  'dice-shake': (v, o) => {
    const out = panned(v, o.pan);
    let at = v.t;
    for (let i = 0; i < 9; i++) {
      clack(v, at, 0.3 + 0.35 * v.rand() + (i === 0 ? 0.25 : 0), 1.12 + v.rand() * 0.3, out);
      at += 0.036 + v.rand() * 0.032;
    }
    hiss(v, v.t, { type: 'bandpass', freq: 900, to: 2200, q: 0.6, peak: 0.07, attack: 0.18, decay: 0.24 }, out);
  },
  'dice-land': (v, o) => {
    // The die meets the board 0.1 s after the value is known (DROP_S), then bounces twice.
    const out = panned(v, o.pan);
    const hit = v.t + 0.085;
    clack(v, hit, 1.05, 0.82, out);
    drum(v, hit, 96, 0.5, 0.1, 1.6, out);
    clack(v, hit + 0.125 + v.rand() * 0.012, 0.5, 0.95, out);
    clack(v, hit + 0.19 + v.rand() * 0.012, 0.24, 1.05, out);
  },
  six: (v) => { [7, 9, 12].forEach((d, i) => kalimba(v, v.t + 0.12 + i * 0.075, penta(d), 0.3 + i * 0.04, 0.55 + i * 0.25)); bell(v, v.t + 0.3, penta(15), 0.1, 0.9); },

  /* ---------- Pieces: lacquered wood, pitched ---------- */
  release: (v, o) => {
    const out = panned(v, o.pan);
    // A cork leaving the bottle, a whirr up, a landing on the tonic.
    osc(v, v.t + 0.06, 'sine', 180, 0.13, pluckGain(v, v.t + 0.06, 0.5, 0.004, 0.1, out), 760, 0.07);
    hiss(v, v.t + 0.07, { type: 'bandpass', freq: 700, to: 3000, q: 1.2, peak: 0.1, attack: 0.05, decay: 0.2 }, out);
    marimba(v, v.t + 0.37, D4, 0.5, 0.4, out);
    marimba(v, v.t + 0.37, D4 + 12, 0.22, 0.3, out);
  },
  step: (v, o) => {
    const out = panned(v, o.pan);
    const detune = (v.rand() - 0.5) * 0.12;
    marimba(v, v.t, penta(o.step ?? 0) + detune, 0.44 + v.rand() * 0.05, 0.26, out);
    struck(v, v.t, 1500 + v.rand() * 200, 0.06, [[1, 1, 0.018]], out);
  },
  'land-safe': (v, o) => {
    const out = panned(v, o.pan);
    marimba(v, v.t, D4, 0.4, 0.3, out);
    kalimba(v, v.t + 0.01, D4 + 12, 0.24, 0.8, out);
    kalimba(v, v.t + 0.07, D4 + 19, 0.18, 0.9, out);
  },
  capture: (v, o) => {
    const out = panned(v, o.pan);
    // Impact: low skin, cracked wood, a bright slap. Then the victim whistles home.
    drum(v, v.t, 62, 0.95, 0.26, 2.6, out);
    clack(v, v.t, 1.1, 0.62, out);
    hiss(v, v.t, { type: 'lowpass', freq: 5200, to: 380, peak: 0.42, decay: 0.13 }, out);
    hiss(v, v.t + 0.13, { type: 'bandpass', freq: 650, to: 2900, q: 1.6, peak: 0.24, attack: 0.13, decay: 0.28 }, out);
    osc(v, v.t + 0.14, 'triangle', 920, 0.42, pluckGain(v, v.t + 0.14, 0.1, 0.08, 0.32, out), 300, 0.38);
    marimba(v, v.t + 0.56, D4 - 12, 0.32, 0.2, out);
  },
  home: (v, o) => {
    const out = panned(v, o.pan);
    [5, 7, 9, 10].forEach((d, i) => kalimba(v, v.t + i * 0.07, penta(d), 0.3, 0.7 + i * 0.15, out));
    bell(v, v.t + 0.28, penta(15), 0.13, 1.5, out);
    for (let i = 0; i < 5; i++) bell(v, v.t + 0.34 + i * 0.06 + v.rand() * 0.02, penta(15 + Math.floor(v.rand() * 6)), 0.028, 0.5, out);
  },

  /* ---------- Turns ---------- */
  'my-turn': (v) => { bell(v, v.t, D4 + 12, 0.17, 0.9); bell(v, v.t + 0.13, D4 + 19, 0.19, 1.1); },
  pass: (v) => { marimba(v, v.t, D4 - 5, 0.38, 0.22); marimba(v, v.t + 0.13, D4 - 8, 0.34, 0.3); },
  tick: (v) => { struck(v, v.t, 1250, 0.28, [[1, 1, 0.025], [2.4, 0.3, 0.012]]); },

  /* ---------- Rewards ---------- */
  coin: (v) => {
    const f = 2150 + v.rand() * 180;
    for (const [at, k] of [[0, 1], [0.07, 1.335]] as const) struck(v, v.t + at, f * k, 0.2, [[1, 1, at ? 0.5 : 0.09], [1.51, 0.5, at ? 0.3 : 0.06], [2.62, 0.25, 0.08]]);
    hiss(v, v.t, { type: 'highpass', freq: 6500, peak: 0.07, decay: 0.02 });
  },
  'level-up': (v) => {
    [0, 2, 4, 5, 7, 9, 10].forEach((d, i) => { kalimba(v, v.t + i * 0.085, penta(d + 2), 0.24, 0.6); if (i % 2 === 0) marimba(v, v.t + i * 0.085, penta(d) - 12, 0.24, 0.4); });
    for (const n of [0, 4, 7, 12]) bell(v, v.t + 0.66, D4 + 12 + n, 0.085, 1.8);
    drum(v, v.t + 0.66, 73, 0.4, 0.3);
    hiss(v, v.t + 0.3, { type: 'highpass', freq: 3500, to: 9000, peak: 0.05, attack: 0.35, decay: 0.5 });
  },
  unlock: (v) => {
    clack(v, v.t, 0.6, 0.9); clack(v, v.t + 0.09, 0.75, 1.1);
    [7, 10, 12].forEach((d, i) => bell(v, v.t + 0.2 + i * 0.09, penta(d), 0.15, 1.2 + i * 0.2));
  },
  reaction: (v) => { osc(v, v.t, 'sine', 420, 0.14, pluckGain(v, v.t, 0.32, 0.006, 0.11), 900, 0.08); osc(v, v.t + 0.09, 'sine', 640, 0.16, pluckGain(v, v.t + 0.09, 0.26, 0.006, 0.12), 1250, 0.08); },
  join: (v) => { kalimba(v, v.t, D4 + 7, 0.28, 0.4); kalimba(v, v.t + 0.1, D4 + 12, 0.3, 0.7); },

  /* ---------- Endings ---------- */
  victory: (v) => {
    // Dhol and bells: a rising call, answered by a held D major with the sixth on top.
    const beat = 0.14;
    const call = [0, 2, 4, 5, 4, 5, 7, 10];
    call.forEach((d, i) => {
      const at = v.t + i * beat;
      marimba(v, at, penta(d), 0.34, 0.4);
      kalimba(v, at, penta(d + 5), 0.17, 0.5);
      drum(v, at, i % 2 === 0 ? 72 : 108, i % 2 === 0 ? 0.42 : 0.24, 0.16);
    });
    const top = v.t + call.length * beat + 0.04;
    for (const [i, n] of [-12, 0, 4, 7, 12, 16].entries()) { bell(v, top + i * 0.014, D4 + n, 0.12, 2.4); marimba(v, top + i * 0.014, D4 + n, 0.15, 0.9); }
    drum(v, top, 55, 0.7, 0.5, 2.2);
    hiss(v, top, { type: 'highpass', freq: 5200, peak: 0.1, decay: 0.9 });
    [10, 12, 14, 12, 15].forEach((d, i) => bell(v, top + 0.3 + i * 0.16, penta(d), 0.09, 1.1));
    for (let i = 0; i < 9; i++) bell(v, top + 0.5 + i * 0.17 + v.rand() * 0.08, penta(15 + Math.floor(v.rand() * 7)), 0.022, 0.6);
  },
  defeat: (v) => {
    // A falling phrase that comes to rest warmly on the tonic: "next time", not "you lose".
    ([[74, 0, 0.5], [71, 0.3, 0.5], [69, 0.6, 0.6], [66, 0.95, 0.8], [64, 1.35, 0.7], [62, 1.8, 1.6]] as const).forEach(([n, at, len]) => {
      marimba(v, v.t + at, n - 12, 0.4, len);
      kalimba(v, v.t + at, n, 0.13, len);
    });
    for (const n of [50, 57, 62, 66]) kalimba(v, v.t + 1.82, n, 0.14, 1.7);
    drum(v, v.t + 1.8, 60, 0.34, 0.35);
  },
};
