import { FEATURES as FEATURE_COUNT, Status } from './model';
import type { Model } from './model';
import { WEIGHTS } from './weights';

const FEATURES = FEATURE_COUNT;
const PLAYING = Status.Playing;

/** What finishing in each place is worth, by player count: play to win, but do not throw away a second place. */
const PLACE_VALUE: Readonly<Record<number, readonly number[]>> = { 2: [1, 0], 3: [1, 0.15, 0], 4: [1, 0.15, 0.05, 0] };

/** e^x from basic arithmetic only: Math.exp may differ in the last bit between JS engines. */
export function exp(x: number): number {
  let y = 1 + x / 1024;
  if (y <= 0) return 0;
  for (let i = 0; i < 10; i++) y *= y;
  return y;
}

/** Early-game weights followed by late-game weights, FEATURES each. */
export type Weights = Float64Array;

export function weightsFor(model: Model): Weights {
  const group = model.walls ? 'fortress' : model.need === 4 ? 'classic' : model.need === 2 ? 'quick' : 'blitz';
  return WEIGHTS[`${group}${model.playerCount === 2 ? 2 : 4}`]!;
}

/** Scores every playing seat for its share of the next finishing place, assuming `turn` is about to roll. */
export class Evaluator {
  readonly features = new Float64Array(4 * FEATURES);
  readonly share = new Float64Array(4);
  private readonly places: readonly number[];

  constructor(readonly weights: Weights, playerCount: number) {
    this.places = PLACE_VALUE[playerCount]!;
  }

  placeValue(rank: number): number { return this.places[rank]!; }

  /** Fills `share` with the probability that each playing seat takes the next open place. Returns the game phase (1 = start). */
  shares(m: Model, turn: number): number {
    const { features: f, share, weights: w } = this;
    let least = m.need;
    for (let s = 0; s < 4; s++) {
      if (m.status[s] !== PLAYING) continue;
      m.features(s, s === turn, f, s * FEATURES);
      const pips = f[s * FEATURES]!;
      if (pips < least) least = pips;
    }
    const early = least / m.need;
    const late = 1 - early;
    // The same lead is worth far more when few rolls are left to make up for it.
    const urgency = 1 / (least + 0.4);
    let max = -1e9;
    for (let s = 0; s < 4; s++) {
      if (m.status[s] !== PLAYING) continue;
      let score = 0;
      const at = s * FEATURES;
      for (let i = 0; i < FEATURES; i++) score += f[at + i]! * (w[i]! * early + w[FEATURES + i]! * late);
      share[s] = score * urgency;
      if (share[s]! > max) max = share[s]!;
    }
    let sum = 0;
    for (let s = 0; s < 4; s++) {
      if (m.status[s] !== PLAYING) { share[s] = 0; continue; }
      const e = exp(share[s]! - max);
      share[s] = e;
      sum += e;
    }
    for (let s = 0; s < 4; s++) share[s] = share[s]! / sum;
    return early;
  }

  /** Adds `weight` * expected place value of every playing seat to `out[at + seat]`. */
  value(m: Model, turn: number, weight: number, out: Float64Array, at: number): void {
    const first = this.placeValue(m.rank);
    if (m.playing === 1) {
      for (let s = 0; s < 4; s++) if (m.status[s] === PLAYING) out[at + s]! += weight * first;
      return;
    }
    this.shares(m, turn);
    const { share } = this;
    const second = this.placeValue(m.rank + 1);
    for (let s = 0; s < 4; s++) {
      const p = share[s]!;
      if (p === 0) continue;
      let v = p * first;
      if (second > 0) {
        // Chance of being next after each other seat has taken this place.
        let next = 0;
        for (let o = 0; o < 4; o++) if (o !== s && share[o]! > 0 && share[o]! < 1) next += share[o]! * p / (1 - share[o]!);
        v += next * second;
      }
      out[at + s]! += weight * v;
    }
  }
}
