import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sfx } from '../src/audio';

const ALL: Sfx[] = [
  'tap', 'back', 'toggle', 'error', 'open', 'close', 'dice-shake', 'dice-land', 'six', 'release', 'step', 'land-safe', 'capture', 'home', 'my-turn', 'pass', 'tick',
  'coin', 'level-up', 'unlock', 'reaction', 'join', 'victory', 'defeat',
];

/** Records what gets scheduled. Every AudioParam value is checked, because browsers throw on non-finite ones. */
function fakeContext() {
  const log = { created: 0, buffers: 0, contexts: 0, gains: [] as { value: number }[], states: [] as string[], problems: [] as string[] };
  const param = (value = 0) => {
    const check = (what: string) => (v: number, t?: number, c?: number) => { if (![v, t ?? 0, c ?? 0].every(Number.isFinite) || (what === 'exp' && v <= 0)) log.problems.push(`${what} ${v} ${t}`); return p; };
    const p = { value, setValueAtTime: check('set'), linearRampToValueAtTime: check('lin'), exponentialRampToValueAtTime: check('exp'), setTargetAtTime: (v: number, t: number, c: number) => { p.value = v; return check('target')(v, t, c); }, cancelScheduledValues: () => p };
    return p;
  };
  const node = (extra: object = {}) => { log.created++; return { connect: (n: unknown) => n, disconnect: () => {}, start: (t = 0) => { if (!(t >= 0)) log.problems.push(`start ${t}`); }, stop: () => {}, ...extra }; };
  class Context {
    state = 'suspended'; currentTime = 0; sampleRate = 8000; destination = {};
    constructor() { log.contexts++; }
    createGain() { const gain = param(1); log.gains.push(gain); return node({ gain }); }
    createOscillator() { return node({ type: 'sine', frequency: param(440), detune: param() }); }
    createBufferSource() { return node({ buffer: null, loop: false, playbackRate: param(1) }); }
    createBiquadFilter() { return node({ type: 'lowpass', frequency: param(350), Q: param(1) }); }
    createStereoPanner() { return node({ pan: param() }); }
    createConvolver() { return node({ buffer: null }); }
    createDynamicsCompressor() { return node({ threshold: param(), ratio: param(), attack: param(), release: param(), knee: param() }); }
    createBuffer(_c: number, length: number) { log.buffers++; const d = new Float32Array(length); return { length, getChannelData: () => d }; }
    resume() { this.state = 'running'; log.states.push('running'); return Promise.resolve(); }
    suspend() { this.state = 'suspended'; log.states.push('suspended'); return Promise.resolve(); }
  }
  return { Context, log };
}

/** Fresh module instances: the engine is a singleton. */
async function load() {
  vi.resetModules();
  const audio = await import('../src/audio');
  const { useSettings } = await import('../src/stores/settings');
  return { audio, useSettings };
}
const gesture = () => window.dispatchEvent(new Event('pointerdown'));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('without WebAudio', () => {
  it('every call is a silent no-op', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { audio } = await load();
    expect(() => {
      for (const s of ALL) audio.playSfx(s, { step: 3, pan: 0.5 });
      audio.initAudio();
      audio.initAudio();
      gesture();
      for (const s of ALL) audio.playSfx(s);
      audio.setMusic('menu'); audio.setMusic('match'); audio.setMusic(null);
      for (const k of ['light', 'medium', 'heavy', 'success', 'warning'] as const) audio.haptic(k);
      vi.advanceTimersByTime(5000);
    }).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('switches itself off when the browser refuses a context', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('blocked by sandbox'); } });
    const { audio } = await load();
    audio.initAudio();
    expect(gesture).not.toThrow();
    expect(() => { audio.playSfx('tap'); audio.setMusic('menu'); gesture(); }).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('with a context', () => {
  it('creates nothing before the first gesture, then plays every sound with valid parameters', async () => {
    const { Context, log } = fakeContext();
    vi.stubGlobal('AudioContext', Context);
    const { audio } = await load();
    audio.initAudio();
    audio.playSfx('tap');
    expect(log.contexts).toBe(0);
    gesture();
    gesture();
    expect(log.contexts).toBe(1);
    for (const s of ALL) {
      const before = log.created;
      const { audio: fresh } = await load();
      fresh.initAudio();
      gesture();
      for (let step = 0; step < 7; step++) fresh.playSfx(s, { step, pan: step / 3 - 1 });
      expect(log.created).toBeGreaterThan(before);
    }
    expect(log.problems).toEqual([]);
  });

  it('writes minutes of both tracks, and stops writing when music is off', async () => {
    const { Context, log } = fakeContext();
    let context: InstanceType<typeof Context> | null = null;
    vi.stubGlobal('AudioContext', class extends Context { constructor() { super(); context = this; } });
    const { audio, useSettings } = await load();
    audio.initAudio();
    gesture();
    for (const track of ['menu', 'match'] as const) {
      audio.setMusic(track);
      vi.advanceTimersByTime(3000);
      // Everything expensive happens in small slices before the first bar; writing bars only starts nodes.
      const prepared = log.buffers;
      for (let i = 0; i < 1200; i++) { context!.currentTime += 0.25; vi.advanceTimersByTime(250); }
      expect(log.buffers).toBe(prepared);
    }
    expect(log.problems).toEqual([]);
    expect(log.created).toBeGreaterThan(5000);
    useSettings.getState().set({ music: false });
    const quiet = log.created;
    for (let i = 0; i < 40; i++) { context!.currentTime += 0.25; vi.advanceTimersByTime(250); }
    expect(log.created).toBe(quiet);
    useSettings.getState().set({ music: true });
    for (let i = 0; i < 40; i++) { context!.currentTime += 0.25; vi.advanceTimersByTime(250); }
    expect(log.created).toBeGreaterThan(quiet);
  });

  it('respects the sound switch and limits how much sounds at once', async () => {
    const { Context, log } = fakeContext();
    vi.stubGlobal('AudioContext', Context);
    const { audio, useSettings } = await load();
    audio.initAudio();
    gesture();
    useSettings.getState().set({ sound: false });
    const before = log.created;
    audio.playSfx('victory');
    expect(log.created).toBe(before);
    useSettings.getState().set({ sound: true });
    audio.playSfx('step');
    const one = log.created - before;
    for (let i = 0; i < 100; i++) audio.playSfx('step');
    expect(log.created - before).toBe(one);
  });

  it('sleeps while the tab is hidden', async () => {
    const { Context, log } = fakeContext();
    vi.stubGlobal('AudioContext', Context);
    const { audio } = await load();
    audio.initAudio();
    gesture();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(log.states.at(-1)).toBe('suspended');
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(log.states.at(-1)).toBe('running');
    hidden.mockRestore();
  });
});

describe('haptics', () => {
  it('vibrates only when the setting allows it', async () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const { audio, useSettings } = await load();
    audio.haptic('heavy');
    expect(vibrate).toHaveBeenCalledTimes(1);
    useSettings.getState().set({ haptics: false });
    audio.haptic('heavy');
    expect(vibrate).toHaveBeenCalledTimes(1);
    useSettings.getState().set({ haptics: true });
    Reflect.deleteProperty(navigator, 'vibrate');
    expect(() => audio.haptic('light')).not.toThrow();
  });
});
