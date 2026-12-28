import { buildGraph, loudness } from '../../audio/graph';
import { createPiece } from '../../audio/music';
import type { Track } from '../../audio/music';
import { LENGTH, RECIPES, TRIM } from '../../audio/sfx';
import type { Sfx } from '../../audio';
import { DEFAULT_SETTINGS } from '../../stores/settings';

/** Dev only: renders sounds through the real graph and measures them. */
export interface Level { name: string; peakDb: number; rmsDb: number; loudestDb: number; clipped: number; silentTail: boolean }
const toDb = (x: number): number => Math.round(200 * Math.log10(Math.max(1e-6, x))) / 10;

export async function render(seconds: number, write: (ctx: OfflineAudioContext, graph: ReturnType<typeof buildGraph>) => void, volumes = { sfx: loudness(DEFAULT_SETTINGS.soundVolume), music: loudness(DEFAULT_SETTINGS.musicVolume) }): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  write(ctx, buildGraph(ctx, volumes));
  return ctx.startRendering();
}

export function measure(name: string, buffer: AudioBuffer): Level {
  const window = Math.floor(buffer.sampleRate * 0.05);
  let peak = 0; let sum = 0; let loudest = 0; let clipped = 0; let tail = 0;
  const n = buffer.length;
  const l = buffer.getChannelData(0); const r = buffer.getChannelData(1);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const m = Math.max(Math.abs(l[i]!), Math.abs(r[i]!));
    if (m > peak) peak = m;
    if (m >= 0.999) clipped++;
    const e = (l[i]! ** 2 + r[i]! ** 2) / 2;
    sum += e; acc += e;
    if ((i + 1) % window === 0) { loudest = Math.max(loudest, Math.sqrt(acc / window)); if (i > n * 0.97) tail = Math.sqrt(acc / window); acc = 0; }
  }
  return { name, peakDb: toDb(peak), rmsDb: toDb(Math.sqrt(sum / n)), loudestDb: toDb(loudest), clipped, silentTail: tail < 0.004 };
}

export async function sfxLevels(volume?: number): Promise<Level[]> {
  const out: Level[] = [];
  for (const name of Object.keys(RECIPES) as Sfx[]) {
    const buffer = await render(LENGTH[name] + 0.7, (ctx, graph) => {
      const g = ctx.createGain(); g.gain.value = TRIM[name]; g.connect(graph.sfx);
      RECIPES[name]({ ctx, out: g, t: 0.3, rand: Math.random }, { step: 3 });
    }, volume === undefined ? undefined : { sfx: volume, music: volume });
    out.push(measure(name, buffer));
  }
  return out;
}

export async function musicBuffer(track: Track, seconds: number, volume?: number): Promise<AudioBuffer> {
  return render(seconds, (ctx, graph) => {
    const piece = createPiece(track, Math.random);
    const level = ctx.createGain(); level.gain.value = piece.level; level.connect(graph.music);
    for (let i = 0; i * piece.bar < seconds; i++) piece.write({ ctx, out: level, t: 0.3 + i * piece.bar, rand: Math.random }, i);
  }, volume === undefined ? undefined : { sfx: volume, music: volume });
}
