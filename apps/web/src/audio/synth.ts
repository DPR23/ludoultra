/**
 * Building blocks for every sound in the game. All functions take the context and a start time, so the same code runs live
 * and in an OfflineAudioContext (used to check levels). No samples: noise, resonators, FM and plucked-string models.
 */
export type Ctx = BaseAudioContext;
export interface Voice { ctx: Ctx; out: AudioNode; t: number; rand: () => number }

export const midi = (note: number): number => 440 * 2 ** ((note - 69) / 12);
export const db = (value: number): number => 10 ** (value / 20);

/* ---------- Shared buffers ---------- */

const noiseCache = new WeakMap<Ctx, AudioBuffer>();
export function noise(ctx: Ctx): AudioBuffer {
  let buffer = noiseCache.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buffer);
  }
  return buffer;
}

/** Small wooden room: a few early reflections and a short, darkening tail. */
export function room(ctx: Ctx, seconds: number, damping: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const open = 1 - t * damping;
      low += (Math.random() * 2 - 1 - low) * Math.max(0.05, open * open);
      data[i] = low * (1 - t) ** 3.2;
    }
    for (const ms of ch === 0 ? [7, 13, 23, 37] : [9, 16, 27, 41]) data[Math.floor(ctx.sampleRate * ms / 1000)]! += 0.5 * (1 - ms / 60);
  }
  return buffer;
}

/* ---------- Envelopes and nodes ---------- */

/** Gain that jumps to `peak` within `attack` and dies away exponentially. */
export function pluckGain(v: Voice, at: number, peak: number, attack: number, decay: number, to: AudioNode = v.out): GainNode {
  const g = v.ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(to);
  return g;
}

export function osc(v: Voice, at: number, type: OscillatorType, freq: number, length: number, to: AudioNode, glideTo?: number, glide = length): OscillatorNode {
  const o = v.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + glide);
  o.connect(to);
  o.start(at);
  o.stop(at + length);
  return o;
}

export interface NoiseShape { type: BiquadFilterType; freq: number; to?: number; q?: number; peak: number; attack?: number; decay: number }
/** Burst of filtered noise; `to` sweeps the filter. */
export function hiss(v: Voice, at: number, s: NoiseShape, out: AudioNode = v.out): void {
  const attack = s.attack ?? 0.001;
  const source = v.ctx.createBufferSource();
  source.buffer = noise(v.ctx);
  source.loop = true;
  const filter = v.ctx.createBiquadFilter();
  filter.type = s.type;
  filter.Q.value = s.q ?? 0.8;
  filter.frequency.setValueAtTime(s.freq, at);
  if (s.to) filter.frequency.exponentialRampToValueAtTime(s.to, at + attack + s.decay);
  source.connect(filter).connect(pluckGain(v, at, s.peak, attack, s.decay, out));
  source.start(at, v.rand() * 1.5);
  source.stop(at + attack + s.decay + 0.02);
}

/** Struck object: decaying partials given as [ratio, level, decay]. */
export function struck(v: Voice, at: number, freq: number, peak: number, partials: readonly (readonly [number, number, number])[], out: AudioNode = v.out): void {
  for (const [ratio, level, decay] of partials) {
    const f = freq * ratio;
    if (f > v.ctx.sampleRate * 0.45) continue;
    osc(v, at, 'sine', f, decay + 0.03, pluckGain(v, at, peak * level, 0.0015, decay, out));
  }
}

/* ---------- Instruments ---------- */

/** A die hitting wood: click, two or three body modes, a trace of low thump. `size` 0..1 = how hard. */
export function clack(v: Voice, at: number, size: number, tone = 1, out: AudioNode = v.out): void {
  const f = (1150 + v.rand() * 420) * tone;
  hiss(v, at, { type: 'bandpass', freq: 3400 * tone, q: 0.9, peak: 0.42 * size, decay: 0.018 }, out);
  struck(v, at, f, 0.3 * size, [[1, 1, 0.045], [1.62 + v.rand() * 0.1, 0.55, 0.032], [2.71, 0.3, 0.02]], out);
  struck(v, at, 210 * tone, 0.34 * size, [[1, 1, 0.055]], out);
}

/** Rosewood bar over a tuned tube, with a soft mallet. */
export function marimba(v: Voice, at: number, note: number, peak: number, decay = 0.42, out: AudioNode = v.out): void {
  const f = midi(note);
  struck(v, at, f, peak, [[1, 1, decay], [3.93, 0.22, decay * 0.28], [9.6, 0.07, 0.04]], out);
  hiss(v, at, { type: 'lowpass', freq: 1600, peak: peak * 0.22, decay: 0.014 }, out);
}

/** Thumb piano: a little metal in the attack, long clear tail. */
export function kalimba(v: Voice, at: number, note: number, peak: number, decay = 0.9, out: AudioNode = v.out): void {
  const f = midi(note);
  struck(v, at, f, peak, [[1, 1, decay], [2.01, 0.16, decay * 0.5], [5.42, 0.14, 0.09], [8.9, 0.05, 0.035]], out);
}

/** Small temple bell; slightly detuned pairs make it shimmer. */
export function bell(v: Voice, at: number, note: number, peak: number, decay = 1.6, out: AudioNode = v.out): void {
  const f = midi(note);
  struck(v, at, f, peak, [[1, 1, decay], [1.004, 0.6, decay], [2.0, 0.4, decay * 0.6], [2.76, 0.32, decay * 0.45], [5.4, 0.16, decay * 0.2]], out);
}

/** Skin drum with a falling pitch: thumps, tabla bass, dhol. */
export function drum(v: Voice, at: number, freq: number, peak: number, decay: number, bend = 1.7, out: AudioNode = v.out): void {
  osc(v, at, 'sine', freq * bend, decay + 0.05, pluckGain(v, at, peak, 0.002, decay, out), freq, 0.05);
}

/* ---------- Plucked strings (Karplus-Strong, rendered once per pitch region and cached) ---------- */

export interface StringSpec { /** 0..1 brightness of the pluck */ bright: number; /** loop loss: closer to 1 rings longer */ sustain: number; /** 0..1 buzzing bridge */ buzz: number; seconds: number }
export const SANTOOR: StringSpec = { bright: 0.85, sustain: 0.9965, buzz: 0.06, seconds: 1.8 };
export const SITAR: StringSpec = { bright: 0.65, sustain: 0.9972, buzz: 0.42, seconds: 2.2 };
export const TANPURA: StringSpec = { bright: 0.42, sustain: 0.9992, buzz: 0.5, seconds: 4.5 };
export const BASS: StringSpec = { bright: 0.2, sustain: 0.996, buzz: 0, seconds: 1.4 };

const strings = new WeakMap<Ctx, Map<string, AudioBuffer>>();
function stringBuffer(ctx: Ctx, spec: StringSpec, note: number): AudioBuffer {
  let cache = strings.get(ctx);
  if (!cache) strings.set(ctx, cache = new Map());
  const id = `${spec.bright}|${spec.buzz}|${spec.seconds}|${note}`;
  let buffer = cache.get(id);
  if (!buffer) { buffer = renderString(ctx, spec, midi(note)); cache.set(id, buffer); }
  return buffer;
}

export function renderString(ctx: Ctx, spec: StringSpec, freq: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * spec.seconds);
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  const period = rate / freq;
  const size = Math.max(2, Math.floor(period - 0.5));
  // Fractional delay by a one-pole allpass keeps the pitch true.
  const frac = period - 0.5 - size;
  const allpass = (1 - frac) / (1 + frac);
  const line = new Float32Array(size);
  let low = 0;
  for (let i = 0; i < size; i++) { low += (Math.random() * 2 - 1 - low) * (0.12 + spec.bright * 0.8); line[i] = low; }
  // Plucked a seventh of the way along: that harmonic and its multiples are missing.
  const comb = Math.max(1, Math.floor(size / 7));
  const picked = line.map((x, i) => x - 0.9 * line[(i + comb) % size]!);
  line.set(picked);
  let mean = 0;
  for (const x of line) mean += x / size;
  for (let i = 0; i < size; i++) line[i]! -= mean;
  let previous = 0;
  let apIn = 0;
  let apOut = 0;
  let peak = 0;
  const stretch = spec.sustain ** (freq / 220);
  for (let i = 0, p = 0; i < length; i++, p = p + 1 === size ? 0 : p + 1) {
    const x = line[p]!;
    const mixed = (x * 0.5 + previous * 0.5) * stretch;
    previous = x;
    const y = allpass * (mixed - apOut) + apIn;
    apIn = mixed;
    apOut = y;
    line[p] = y;
    // Curved bridge: the string touches it on one side only, which keeps feeding overtones into the tail.
    const bridge = spec.buzz > 0 ? x + spec.buzz * Math.tanh(Math.max(0, x) * 7) * 0.4 : x;
    data[i] = bridge;
    peak = Math.max(peak, Math.abs(bridge));
  }
  const fade = Math.min(length, Math.floor(rate * 0.25));
  let dc = 0;
  for (let i = 0; i < length; i++) {
    const s = data[i]! / (peak || 1);
    dc += (s - dc) * 0.002;
    data[i] = (s - dc) * (i > length - fade ? (length - i) / fade : 1);
  }
  return buffer;
}

export interface PluckOptions { peak: number; pan?: number; /** seconds until damped */ hold?: number; /** semitones to slide from (meend) */ slide?: number }
/** One buffer covers three semitones; the rest is playback rate. */
const regionOf = (note: number): number => Math.round(note / 3) * 3;
/** Renders the buffer for a note ahead of time. */
export function prepareString(ctx: Ctx, spec: StringSpec, note: number): void { stringBuffer(ctx, spec, regionOf(note)); }

export function string(v: Voice, at: number, spec: StringSpec, note: number, o: PluckOptions): void {
  const base = regionOf(note);
  const source = v.ctx.createBufferSource();
  source.buffer = stringBuffer(v.ctx, spec, base);
  const rate = 2 ** ((note - base) / 12);
  source.playbackRate.setValueAtTime(o.slide ? rate * 2 ** (o.slide / 12) : rate, at);
  if (o.slide) source.playbackRate.exponentialRampToValueAtTime(rate, at + 0.11);
  const length = Math.min(o.hold ?? spec.seconds, spec.seconds / rate - 0.02);
  const g = v.ctx.createGain();
  g.gain.setValueAtTime(o.peak, at);
  g.gain.setValueAtTime(o.peak, at + Math.max(0.01, length - 0.12));
  g.gain.linearRampToValueAtTime(0, at + length);
  source.connect(g).connect(panned(v, o.pan));
  source.start(at);
  source.stop(at + length + 0.02);
}

export function panned(v: Voice, pan: number | undefined): AudioNode {
  if (!pan || typeof v.ctx.createStereoPanner !== 'function') return v.out;
  const p = v.ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(v.out);
  return p;
}
