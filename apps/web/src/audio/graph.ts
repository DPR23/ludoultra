import { room } from './synth';
import type { Ctx } from './synth';

/**
 * sfx   -> dry + small room  -> sound volume -\
 *                                              glue compressor -> limiter -> trim -> out
 * music -> dry + larger room -> duck -> music volume -/
 */
export interface Graph {
  sfx: GainNode; music: GainNode;
  sfxVolume: GainNode; musicVolume: GainNode;
  /** Lowered for a moment while a fanfare plays. */
  duck: GainNode;
}

const gain = (ctx: Ctx, value: number): GainNode => { const g = ctx.createGain(); g.gain.value = value; return g; };

function squeeze(ctx: Ctx, threshold: number, ratio: number, attack: number, release: number, knee: number): DynamicsCompressorNode {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = threshold; c.ratio.value = ratio; c.attack.value = attack; c.release.value = release; c.knee.value = knee;
  return c;
}

function withRoom(ctx: Ctx, input: AudioNode, out: AudioNode, seconds: number, wet: number, damping: number): void {
  input.connect(out);
  const reverb = ctx.createConvolver();
  reverb.buffer = room(ctx, seconds, damping);
  input.connect(reverb).connect(gain(ctx, wet)).connect(out);
}

export function buildGraph(ctx: Ctx, volumes: { sfx: number; music: number }): Graph {
  const glue = squeeze(ctx, -16, 2.5, 0.006, 0.18, 12);
  const limiter = squeeze(ctx, -5, 20, 0.001, 0.07, 0);
  // Browsers add make-up gain to compressors; the trim takes it back so full-scale stays out of reach.
  const trim = gain(ctx, 0.74);
  glue.connect(limiter).connect(trim).connect(ctx.destination);

  const sfxVolume = gain(ctx, volumes.sfx);
  const musicVolume = gain(ctx, volumes.music);
  sfxVolume.connect(glue);
  musicVolume.connect(glue);
  const duck = gain(ctx, 1);
  duck.connect(musicVolume);

  const sfx = gain(ctx, 1);
  const music = gain(ctx, 1);
  withRoom(ctx, sfx, sfxVolume, 0.32, 0.3, 0.75);
  withRoom(ctx, music, duck, 1.7, 0.34, 0.85);
  return { sfx, music, sfxVolume, musicVolume, duck };
}

/** Slider position to gain: loudness follows the slider roughly evenly. */
export const loudness = (slider: number): number => Math.max(0, Math.min(1, slider)) ** 1.5;
