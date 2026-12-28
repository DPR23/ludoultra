import * as board from '@ludo/engine';
import type { GameState, RuleSet, TokenId } from '@ludo/engine';

/** Module-local copies: unbundled code (dev server, tests) reads imported constants through slow getters. */
const HOME = board.HOME;
const LAST_TRACK_STEP = board.LAST_TRACK_STEP;
const TRACK_LENGTH = board.TRACK_LENGTH;
const YARD = board.YARD;

/**
 * A flat, allocation-free copy of the rules for look-ahead. The engine stays the only authority on what is
 * legal: `test/model.test.ts` plays thousands of random turns through both and requires identical results.
 *
 * Only + - * / and comparisons are used anywhere in this package. Those are exactly specified by IEEE 754, so
 * a bot decides the same way in every browser and on the server - replay verification depends on it.
 */
export const enum Status { Absent = 0, Playing = 1, Finished = 2, Forfeited = 3 }

/** [seat * 52 + ownStep] -> global cell, and [seat * 52 + globalCell] -> own step (51 = never visited). */
const TO_GLOBAL = new Uint8Array(4 * TRACK_LENGTH);
const TO_STEP = new Uint8Array(4 * TRACK_LENGTH);
for (let seat = 0; seat < 4; seat++) {
  for (let step = 0; step < TRACK_LENGTH; step++) {
    const cell = (board.START_OFFSETS[seat]! + step) % TRACK_LENGTH;
    TO_GLOBAL[seat * TRACK_LENGTH + step] = cell;
    TO_STEP[seat * TRACK_LENGTH + cell] = step;
  }
}
const START_SAFE = Uint8Array.from({ length: TRACK_LENGTH }, (_, i) => (board.isStartCell(i) ? 1 : 0));
const ALL_SAFE = Uint8Array.from({ length: TRACK_LENGTH }, (_, i) => (board.isStartCell(i) || board.isStarCell(i) ? 1 : 0));

export const FEATURES = 15;
/** Result flags of `Model.move`. */
export const EXTRA_TURN = 1;
export const FINISHED = 2;
export const CAPTURED = 4;

export class Model {
  /** Steps of token t of seat s at [s * 4 + t]. */
  pos = new Int8Array(16);
  status = new Uint8Array(4);
  homes = new Uint8Array(4);
  /** Seats that already finished: the next one to finish takes this 0-based rank. */
  rank = 0;
  playing = 0;
  playerCount = 0;
  readonly rules: RuleSet;
  readonly need: number;
  readonly walls: boolean;
  private readonly safe: Uint8Array;
  private readonly runners = new Int8Array(4);

  constructor(rules: RuleSet) {
    this.rules = rules;
    this.need = rules.tokensToWin;
    this.walls = rules.blockades;
    this.safe = rules.starsAreSafe ? ALL_SAFE : START_SAFE;
  }

  static from(state: GameState): Model {
    const m = new Model(state.rules);
    m.pos.fill(YARD);
    for (const p of state.players) {
      m.playerCount++;
      m.status[p.seat] = p.status === 'playing' ? Status.Playing : p.status === 'finished' ? Status.Finished : Status.Forfeited;
      if (p.status === 'playing') m.playing++;
      if (p.status === 'finished') m.rank++;
      for (let t = 0; t < 4; t++) {
        const s = p.tokens[t as TokenId];
        m.pos[p.seat * 4 + t] = s;
        if (s === HOME) m.homes[p.seat]!++;
      }
    }
    return m;
  }

  copyFrom(o: Model): void {
    this.pos.set(o.pos);
    this.status.set(o.status);
    this.homes.set(o.homes);
    this.rank = o.rank;
    this.playing = o.playing;
    this.playerCount = o.playerCount;
  }

  nextSeat(seat: number): number {
    for (let i = 1; i < 4; i++) {
      const s = (seat + i) & 3;
      if (this.status[s] === Status.Playing) return s;
    }
    return seat;
  }

  /** True when another playing seat has two tokens on this global cell. */
  private walled(seat: number, cell: number): boolean {
    for (let s = 0; s < 4; s++) {
      if (s === seat || this.status[s] !== Status.Playing) continue;
      const step = TO_STEP[s * TRACK_LENGTH + cell]!;
      if (step > LAST_TRACK_STEP) continue;
      const o = s * 4;
      let n = 0;
      if (this.pos[o] === step) n++;
      if (this.pos[o + 1] === step) n++;
      if (this.pos[o + 2] === step) n++;
      if (this.pos[o + 3] === step) n++;
      if (n >= 2) return true;
    }
    return false;
  }

  canMove(seat: number, token: number, die: number): boolean {
    const from = this.pos[seat * 4 + token]!;
    if (from === YARD) {
      return die === 6 && !(this.walls && this.walled(seat, TO_GLOBAL[seat * TRACK_LENGTH]!));
    }
    if (from + die > HOME) return false;
    if (this.walls) {
      for (let s = from + 1; s <= from + die && s <= LAST_TRACK_STEP; s++) {
        if (this.walled(seat, TO_GLOBAL[seat * TRACK_LENGTH + s]!)) return false;
      }
    }
    return true;
  }

  /** Bit mask of movable tokens; stacked twins are reported once because moving either is the same. */
  moves(seat: number, die: number): number {
    const o = seat * 4;
    let mask = 0;
    for (let t = 0; t < 4; t++) {
      const from = this.pos[o + t]!;
      if (from === HOME) continue;
      let twin = false;
      for (let u = 0; u < t; u++) if (this.pos[o + u] === from) { twin = true; break; }
      if (!twin && this.canMove(seat, t, die)) mask |= 1 << t;
    }
    return mask;
  }

  /** Plays a legal move in place and returns result flags. Never passes the turn. */
  move(seat: number, token: number, die: number): number {
    const i = seat * 4 + token;
    const from = this.pos[i]!;
    const to = from === YARD ? 0 : from + die;
    this.pos[i] = to;
    let flags = 0;
    if (to === HOME) {
      if (++this.homes[seat]! >= this.need) {
        this.status[seat] = Status.Finished;
        this.playing--;
        this.rank++;
        return FINISHED;
      }
      if (this.rules.extraTurnOnHome) flags |= EXTRA_TURN;
    } else if (to <= LAST_TRACK_STEP) {
      const cell = TO_GLOBAL[seat * TRACK_LENGTH + to]!;
      if (!this.safe[cell]) {
        for (let s = 0; s < 4; s++) {
          if (s === seat || this.status[s] === Status.Absent) continue;
          const step = TO_STEP[s * TRACK_LENGTH + cell]!;
          if (step > LAST_TRACK_STEP) continue;
          for (let k = s * 4; k < s * 4 + 4; k++) {
            if (this.pos[k] === step) { this.pos[k] = YARD; flags |= CAPTURED; }
          }
        }
        if (flags & CAPTURED && this.rules.extraTurnOnCapture) flags |= EXTRA_TURN;
      }
    }
    if (die === 6) flags |= EXTRA_TURN;
    return flags;
  }

  isSafeStep(seat: number, step: number): boolean {
    return step === YARD || step > LAST_TRACK_STEP || this.safe[TO_GLOBAL[seat * TRACK_LENGTH + step]!] === 1;
  }

  /**
   * Chance that some opponent sends the token on `step` back to the yard during the next round of rolls:
   * every direct number, six-then-number combinations, and tokens released with a six right behind it.
   */
  hitChance(seat: number, step: number): number {
    if (this.isSafeStep(seat, step)) return 0;
    if (this.walls) {
      const o = seat * 4;
      let n = 0;
      for (let t = 0; t < 4; t++) if (this.pos[o + t] === step) n++;
      if (n >= 2) return 0;
    }
    const cell = TO_GLOBAL[seat * TRACK_LENGTH + step]!;
    let survive = 1;
    for (let s = 0; s < 4; s++) {
      if (s === seat || this.status[s] !== Status.Playing) continue;
      const target = TO_STEP[s * TRACK_LENGTH + cell]!;
      if (target > LAST_TRACK_STEP) continue;
      let direct = 0;
      let afterSix = 0;
      for (let k = s * 4; k < s * 4 + 4; k++) {
        const from = this.pos[k]!;
        if (from === HOME) continue;
        const gap = target - (from === YARD ? 0 : from);
        if (from === YARD) {
          if (gap >= 1 && gap <= 6) afterSix |= 1 << gap;
        } else if (gap >= 1 && gap <= 6) direct |= 1 << gap;
        else if (gap >= 7 && gap <= 12) afterSix |= 1 << (gap - 6);
      }
      if (direct === 0 && afterSix === 0) continue;
      const p = BITS[direct]! / 6 + (direct & 64 ? 0 : BITS[direct | afterSix]! / 36);
      survive *= 1 - p;
    }
    return 1 - survive;
  }

  /** Distance-weighted view of a seat for the evaluation; see FEATURE_NAMES for the meaning of each slot. */
  features(seat: number, onMove: boolean, out: Float64Array, at: number): void {
    const o = seat * 4;
    const { pos, runners } = this;
    const need = this.need - this.homes[seat]!;
    // Tokens sorted by progress, best first: the first `need` are the ones that still have to get home.
    let n = 0;
    for (let t = 0; t < 4; t++) {
      const s = pos[o + t]!;
      if (s === HOME) continue;
      let i = n++;
      while (i > 0 && runners[i - 1]! < s) { runners[i] = runners[i - 1]!; i--; }
      runners[i] = s;
    }
    let pips = 0, yard = 0, reserve = 0, active = 0, lane = 0, laneSteps = 0, safeSteps = 0, safeCount = 0;
    let risk = 0, riskSteps = 0, usable = 0, walls = 0, blocked = 0, lead = 0;
    for (let i = 0; i < n; i++) {
      const s = runners[i]!;
      const steps = s < 0 ? 0 : s;
      const runner = i < need;
      if (runner) {
        pips += HOME - steps;
        if (s < 0) yard++;
      } else reserve += steps + (s >= 0 ? 6 : 0);
      if (i === 0) lead = steps;
      if (s < 0) { usable |= 64; continue; }
      active++;
      // Faces 1..(HOME - s) are playable for this token.
      usable |= FACES[HOME - s < 6 ? HOME - s : 6]!;
      if (s > LAST_TRACK_STEP) { lane++; laneSteps += s; continue; }
      const cell = TO_GLOBAL[seat * TRACK_LENGTH + s]!;
      if (this.safe[cell]) { safeCount++; safeSteps += s; }
      else {
        const p = this.hitChance(seat, s);
        if (p > 0) {
          const w = runner ? 1 : 0.5;
          risk += p * w;
          riskSteps += p * w * s;
        }
      }
      if (this.walls) {
        if (i > 0 && runners[i - 1] === s) walls++;
        for (let d = 1; d <= 6 && s + d <= LAST_TRACK_STEP; d++) {
          if (this.walled(seat, TO_GLOBAL[seat * TRACK_LENGTH + s + d]!)) { blocked += 7 - d; break; }
        }
      }
    }
    out[at] = pips / HOME;
    out[at + 1] = yard;
    out[at + 2] = active === 0 ? 1 : 0;
    out[at + 3] = reserve / HOME;
    out[at + 4] = active / 4;
    out[at + 5] = lane;
    out[at + 6] = laneSteps / HOME;
    out[at + 7] = safeCount;
    out[at + 8] = safeSteps / HOME;
    out[at + 9] = onMove ? riskSteps / HOME : 0;
    out[at + 10] = onMove ? 0 : riskSteps / HOME;
    out[at + 11] = risk;
    out[at + 12] = (6 - BITS[usable]!) / 6;
    out[at + 13] = this.walls ? walls - blocked / 6 : lead / HOME;
    out[at + 14] = onMove ? 1 : 0;
  }
}

export const FEATURE_NAMES = [
  'pips left', 'yard runners', 'nothing in play', 'reserve progress', 'tokens in play', 'tokens in lane', 'lane progress', 'tokens on safe',
  'progress on safe', 'risked progress (to move)', 'risked progress (waiting)', 'hit chance', 'wasted faces', 'walls / lead token', 'to move',
] as const;

/** Set bits of a 7-bit mask (bits 1..6 are die faces). */
const BITS = Uint8Array.from({ length: 128 }, (_, i) => { let n = 0; for (let b = 1; b < 7; b++) if (i & (1 << b)) n++; return n; });
/** Mask of faces 1..k. */
const FACES = Uint8Array.from({ length: 7 }, (_, k) => { let m = 0; for (let f = 1; f <= k; f++) m |= 1 << f; return m; });
