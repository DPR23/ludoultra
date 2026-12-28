import type { MusicTrack } from './index';
import { BASS, SANTOOR, SITAR, TANPURA, drum, hiss, kalimba, midi, panned, pluckGain, string, struck } from './synth';
import type { StringSpec, Voice } from './synth';

/**
 * Two generative loops around D. A piece is written bar by bar: each bar only needs its number and the piece's memory
 * (current motif, mood), so it can run for hours without repeating exactly and be scheduled just ahead of time.
 */
export interface Piece {
  /** Seconds per bar. */
  readonly bar: number;
  /** Trim that puts both pieces at the same loudness. */
  readonly level: number;
  /** Plucked strings the piece needs, so they can be rendered before it starts. */
  readonly strings: readonly (readonly [StringSpec, readonly number[]])[];
  write(v: Voice, bar: number): void;
}
export type Track = NonNullable<MusicTrack>;

const SA = 62;
type Phrase = readonly { at: number; degree: number; length: number; slide?: number }[];

const pick = <T>(list: readonly T[], rand: () => number): T => list[Math.floor(rand() * list.length) % list.length]!;
/** Scale degree (may be negative or above the octave) to midi note. */
const noteOf = (scale: readonly number[], degree: number): number => {
  const n = scale.length;
  return SA + Math.floor(degree / n) * 12 + scale[((degree % n) + n) % n]!;
};

/* ---------- Percussion: tabla strokes, tuned to D ---------- */

const tabla = {
  /** Ringing rim stroke. */
  na(v: Voice, at: number, level: number): void {
    const out = panned(v, 0.18);
    struck(v, at, 293.7, 0.2 * level, [[1, 0.35, 0.1], [2, 1, 0.13], [3, 0.6, 0.09], [4.02, 0.3, 0.05]], out);
    hiss(v, at, { type: 'bandpass', freq: 3100, q: 1.2, peak: 0.12 * level, decay: 0.014 }, out);
  },
  /** Open, softer, longer. */
  tin(v: Voice, at: number, level: number): void {
    struck(v, at, 293.7, 0.19 * level, [[1, 1, 0.24], [2.01, 0.4, 0.14], [3, 0.16, 0.07]], panned(v, 0.18));
  },
  /** Dry finger tap. */
  te(v: Voice, at: number, level: number): void {
    hiss(v, at, { type: 'bandpass', freq: 1500 + v.rand() * 300, q: 1.6, peak: 0.13 * level, decay: 0.026 }, panned(v, 0.18));
  },
  /** Bass drum bending upwards under the palm. */
  ge(v: Voice, at: number, level: number): void {
    const g = pluckGain(v, at, 0.44 * level, 0.004, 0.26, panned(v, -0.12));
    const o = v.ctx.createOscillator();
    o.frequency.setValueAtTime(118, at);
    o.frequency.exponentialRampToValueAtTime(76, at + 0.035);
    o.frequency.exponentialRampToValueAtTime(97, at + 0.2);
    o.connect(g);
    o.start(at);
    o.stop(at + 0.32);
  },
  /** Muted slap on the bass drum. */
  ka(v: Voice, at: number, level: number): void {
    hiss(v, at, { type: 'lowpass', freq: 700, peak: 0.22 * level, decay: 0.03 }, panned(v, -0.12));
  },
};
type Bol = 'dha' | 'dhin' | 'na' | 'tin' | 'te' | 'ge' | 'ka' | '-';
function stroke(v: Voice, bol: Bol, at: number, level: number): void {
  const l = level * (0.88 + v.rand() * 0.2);
  switch (bol) {
    case 'dha': tabla.na(v, at, l); tabla.ge(v, at, l); break;
    case 'dhin': tabla.tin(v, at, l); tabla.ge(v, at, l * 0.9); break;
    case 'na': tabla.na(v, at, l); break;
    case 'tin': tabla.tin(v, at, l); break;
    case 'te': tabla.te(v, at, l); break;
    case 'ge': tabla.ge(v, at, l); break;
    case 'ka': tabla.ka(v, at, l); break;
    case '-': break;
  }
}
function groove(v: Voice, bols: readonly Bol[], unit: number, level: number, swing = 0): void {
  bols.forEach((b, i) => stroke(v, b, v.t + i * unit + (i % 2 ? swing * unit : 0) + v.rand() * 0.004, level * (i % 4 === 0 ? 1 : 0.78)));
}

/* ---------- Bansuri: one breath per phrase, sliding between notes ---------- */

function flute(v: Voice, scale: readonly number[], phrase: Phrase, unit: number, level: number, pan: number): void {
  const first = phrase[0];
  const last = phrase[phrase.length - 1];
  if (!first || !last) return;
  const { ctx } = v;
  const start = v.t + first.at * unit;
  const end = v.t + (last.at + last.length) * unit;
  const out = panned(v, pan);
  const breath = ctx.createGain();
  breath.connect(out);
  const tone = ctx.createOscillator();
  const body = ctx.createOscillator();
  tone.type = 'sine';
  body.type = 'triangle';
  const bodyGain = ctx.createGain();
  bodyGain.gain.value = 0.16;
  tone.connect(breath);
  body.connect(bodyGain).connect(breath);
  const vibrato = ctx.createOscillator();
  const depth = ctx.createGain();
  vibrato.frequency.value = 4.8 + v.rand() * 0.6;
  depth.gain.setValueAtTime(0, start);
  depth.gain.linearRampToValueAtTime(14, start + 0.7);
  vibrato.connect(depth);
  depth.connect(tone.detune);
  depth.connect(body.detune);

  breath.gain.setValueAtTime(0.0001, start);
  phrase.forEach((n, i) => {
    const at = v.t + n.at * unit;
    const f = midi(noteOf(scale, n.degree) + 12);
    for (const o of [tone, body]) {
      if (i === 0) { o.frequency.setValueAtTime(f * 0.97, at); o.frequency.exponentialRampToValueAtTime(f, at + 0.08); }
      else o.frequency.setTargetAtTime(f, at - 0.02, 0.022);
    }
    // Leans into each note and relaxes.
    breath.gain.setTargetAtTime(level, at, 0.05);
    breath.gain.setTargetAtTime(level * 0.72, at + 0.16, 0.18);
  });
  breath.gain.setTargetAtTime(0.0001, end - 0.08, 0.09);
  hiss(v, start, { type: 'bandpass', freq: midi(noteOf(scale, first.degree) + 24), q: 1.4, peak: level * 0.14, attack: 0.05, decay: Math.max(0.2, end - start) }, out);
  for (const o of [tone, body, vibrato]) { o.start(start); o.stop(end + 0.5); }
}

/* ---------- Melody memory ---------- */

/** Rhythms in eighths of a bar. The gaps matter as much as the notes. */
const CALM: readonly (readonly number[])[] = [[0, 3, 4, 6], [0, 2, 5], [1, 3, 4], [0, 4, 5, 6], [0, 6]];
const LIVELY: readonly (readonly number[])[] = [[0, 2, 3, 5, 6], [0, 1.5, 3, 4.5, 6], [0, 3, 4, 6, 7], [1, 2, 4, 5], [0, 2, 3.5, 5]];

/** A walk along the scale that likes small steps and comes home. */
function motif(rand: () => number, rhythms: readonly (readonly number[])[], low: number, high: number, rest: number): Phrase {
  const times = pick(rhythms, rand);
  let degree = rest + pick([0, 2, 3, 4], rand);
  return times.map((at, i) => {
    const last = i === times.length - 1;
    if (i > 0) degree += pick([-2, -1, -1, 1, 1, 2], rand);
    if (degree > high) degree -= 2;
    if (degree < low) degree += 2;
    const near = [rest, rest + 3, rest + 5].filter((d) => Math.abs(d - degree) <= 2);
    if (last && near.length > 0 && rand() < 0.7) degree = pick(near, rand);
    return { at, degree, length: (times[i + 1] ?? 8) - at, slide: rand() < 0.22 ? pick([-2, -1, 2], rand) : undefined };
  });
}
const shifted = (p: Phrase, by: number): Phrase => p.map((n) => ({ ...n, degree: n.degree + by }));
/** Same rhythm, new ending: an answer to the question. */
const answered = (p: Phrase, rest: number): Phrase => p.map((n, i) => (i === p.length - 1 ? { ...n, degree: rest } : n));

function tanpura(v: Voice, unit: number, level: number): void {
  // Pa, Sa, Sa, low Sa: the four strings, one after the other, always overlapping.
  ([[0, 57], [2, 62], [4, 62], [6, 50]] as const).forEach(([at, note]) => string(v, v.t + at * unit + v.rand() * 0.02, TANPURA, note, { peak: level * (note === 50 ? 1.1 : 0.8), pan: note === 57 ? -0.35 : note === 50 ? 0 : 0.35 }));
}

/* ---------- Menu: lamplight, no hurry (raga Bhoopali) ---------- */

function menuPiece(rand: () => number): Piece {
  const scale = [0, 2, 4, 7, 9];
  const bar = (60 / 74) * 4;
  const unit = bar / 8;
  let tune = motif(rand, CALM, 0, 9, 0);
  /** What plays in each eight-bar section; neighbours differ, and one in five breathes. */
  const moods = ['santoor', 'flute', 'groove', 'both', 'air'] as const;
  let mood: (typeof moods)[number] = 'santoor';

  return {
    bar, level: 2.7,
    strings: [[TANPURA, [50, 57, 62]], [SANTOOR, [62, 65, 68, 71, 74, 77, 80, 83, 86, 89, 92, 95, 98]]],
    write(v, index) {
      const inSection = index % 8;
      if (inSection === 0) {
        if (index > 0) mood = pick(moods.filter((m) => m !== mood), rand);
        tune = motif(rand, CALM, 0, 9, 0);
      }
      if (index % 2 === 0) tanpura(v, unit * 2, 0.1);

      // Santoor ripples: broken fifths and sixths, each bar a little different.
      if (mood !== 'air' || inSection % 2 === 0) {
        const base = pick([0, 0, 2, 3], rand);
        const roll = pick([[0, 2, 3, 5], [0, 3, 5, 7], [0, 2, 5, 3]] as const, rand);
        const density = mood === 'flute' || mood === 'air' ? 4 : 8;
        for (let i = 0; i < density; i++) {
          if (rand() < 0.16 && i > 0) continue;
          const at = v.t + i * (bar / density) + rand() * 0.012;
          string(v, at, SANTOOR, noteOf(scale, base + roll[i % 4]!) + (i >= 4 && density === 8 && rand() < 0.3 ? 12 : 0), { peak: (i % 4 === 0 ? 0.15 : 0.095) * (0.85 + rand() * 0.3), pan: i % 2 ? 0.32 : -0.28 });
        }
      }
      if ((mood === 'flute' || mood === 'both') && inSection % 4 < 3) {
        const line = inSection % 4 === 1 ? answered(tune, 3) : inSection % 4 === 2 ? answered(shifted(tune, 1), 0) : tune;
        flute(v, scale, line, unit, 0.075, 0.12);
      }
      if (mood === 'groove' || mood === 'both') {
        const fill = inSection === 7;
        groove(v, fill ? ['dha', 'te', 'na', 'te', 'dha', 'te', 'dhin', 'na'] : pick([['dha', '-', 'na', 'te', '-', 'ge', 'na', '-'], ['dhin', '-', '-', 'na', 'tin', '-', 'na', '-'], ['dha', '-', 'tin', '-', 'na', 'ge', 'tin', '-']] as const, rand), unit, 0.42, 0.06);
      }
      if (inSection === 0) kalimba(v, v.t, SA + 24, 0.05, 2.4);
      if (mood === 'groove' && inSection % 4 === 3) tune.forEach((n) => kalimba(v, v.t + n.at * unit, noteOf(scale, n.degree) + 12, 0.07, 1));
    },
  };
}

/* ---------- Match: a light walking groove that leaves room to think (Khamaj colours) ---------- */

function matchPiece(rand: () => number): Piece {
  const scale = [0, 2, 4, 5, 7, 9, 10];
  const safe = [0, 4, 7, 9, 12];
  const bar = (60 / 102) * 4;
  const unit = bar / 8;
  const beats: readonly (readonly Bol[])[] = [
    ['dha', 'ge', 'na', 'tin', 'na', 'ka', 'dhin', 'na'],
    ['dha', '-', 'na', 'ge', 'na', 'ka', 'dhin', '-'],
    ['dhin', 'te', 'na', '-', 'tin', 'ka', 'na', 'ge'],
  ];
  const lines: readonly (readonly (readonly [at: number, note: number])[])[] = [
    [[0, 38], [3, 45], [6, 38]], [[0, 38], [4, 43], [6, 45]], [[0, 38], [2.5, 38], [5, 45], [7, 48]], [[0, 43], [4, 45], [7, 40]],
  ];
  let tune = motif(rand, LIVELY, 0, 11, 0);
  let beat = beats[0]!;
  let line = lines[0]!;
  let mood: 'walk' | 'sitar' | 'kalimba' | 'talk' = 'walk';

  return {
    bar, level: 0.85,
    strings: [[BASS, [38, 40, 43, 45, 48]], [TANPURA, [50, 57]], [SITAR, [59, 62, 65, 68, 71, 74, 77, 80]], [SANTOOR, [62, 66, 69, 71, 74]]],
    write(v, index) {
      const inSection = index % 8;
      if (inSection === 0) {
        if (index > 0) mood = pick((['walk', 'sitar', 'kalimba', 'talk'] as const).filter((m) => m !== mood), rand);
        tune = motif(rand, LIVELY, 0, 11, 0);
        beat = pick(beats, rand);
        line = pick(lines, rand);
      }
      const cadence = inSection === 7;
      // A tihai closes each section: the same strokes three times, landing on the next downbeat.
      groove(v, cadence ? ['dha', 'te', 'dha', '-', 'dha', 'te', 'dha', 'te'] : beat, unit, 0.5, 0.1);
      if (!cadence) for (let i = 1; i < 8; i += 2) hiss(v, v.t + (i + 0.1) * unit, { type: 'highpass', freq: 7200, peak: 0.018 + rand() * 0.01, decay: 0.03 }, panned(v, 0.4));

      if (inSection % 4 === 3) string(v, v.t, BASS, 38, { peak: 0.3, hold: bar * 0.8 });
      else for (const [at, note] of line) string(v, v.t + (at % 1 ? at + 0.05 : at) * unit, BASS, note, { peak: at === 0 ? 0.32 : 0.24, hold: unit * 2.2 });

      if (index % 4 === 0) string(v, v.t, TANPURA, 50, { peak: 0.06, pan: -0.3 });
      if (index % 4 === 2) string(v, v.t, TANPURA, 57, { peak: 0.045, pan: 0.3 });

      const sings = (mood === 'sitar' && inSection % 4 < 2) || (mood === 'talk' && inSection % 4 === 0);
      if (sings) {
        const phrase = inSection % 4 === 1 ? answered(shifted(tune, -1), 0) : tune;
        phrase.forEach((n) => string(v, v.t + (n.at + (n.at % 2 === 1 ? 0.1 : 0)) * unit, SITAR, noteOf(scale, n.degree), { peak: 0.105, pan: -0.25, slide: n.slide, hold: Math.min(1.2, n.length * unit + 0.35) }));
      }
      if ((mood === 'kalimba' && inSection % 4 < 3) || (mood === 'talk' && inSection % 4 === 2)) {
        tune.forEach((n, i) => { if (inSection % 4 !== 1 || i % 2 === 0) kalimba(v, v.t + n.at * unit, noteOf(scale, n.degree) + 12, 0.055, 0.7, panned(v, 0.28)); });
      }
      if (mood === 'walk' && inSection % 2 === 1) {
        for (const at of [2, 3.1, 6]) if (rand() < 0.7) string(v, v.t + at * unit, SANTOOR, SA + pick(safe, rand), { peak: 0.06, pan: 0.3, hold: 0.7 });
      }
      if (inSection === 0 && index > 0) drum(v, v.t, 73, 0.16, 0.35, 1.5);
    },
  };
}

export function createPiece(track: Track, rand: () => number): Piece {
  return track === 'menu' ? menuPiece(rand) : matchPiece(rand);
}
