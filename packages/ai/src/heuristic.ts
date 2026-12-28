import { FIRST_LANE_STEP, HOME, YARD } from '@ludo/engine';
import type { GameState, TokenId } from '@ludo/engine';
import { Model } from './model';

/** At least one direct number away from being captured. */
const IN_DANGER = 1 / 6;

/**
 * Medium: judges each move by what it does right now - no look-ahead. Knows the usual advice (capture, run from
 * danger, use safe squares, bring tokens home, release) and is slightly inconsistent, like a decent casual player.
 */
export function mediumMove(state: GameState, rand: () => number): TokenId {
  const m = Model.from(state);
  const seat = state.turn;
  const die = state.die!;
  let bestToken = state.movable[0]!;
  let best = -Infinity;
  for (const token of state.movable) {
    const from = m.pos[seat * 4 + token]!;
    const to = from === YARD ? 0 : from + die;
    const after = new Model(m.rules);
    after.copyFrom(m);
    after.move(seat, token, die);

    let score = to * 0.15 + rand() * 6;
    if (to === HOME) score += after.homes[seat]! >= m.need ? 1000 : 45;
    else if (from < FIRST_LANE_STEP && to >= FIRST_LANE_STEP) score += 18;
    if (from === YARD) score += 38;
    for (let k = 0; k < 16; k++) {
      if (k >> 2 !== seat && m.pos[k]! > YARD && after.pos[k] === YARD) score += 40 + m.pos[k]! * 0.5;
    }
    if (from > YARD && m.hitChance(seat, from) >= IN_DANGER) score += 8 + from * 0.5;
    if (to < FIRST_LANE_STEP) {
      if (after.isSafeStep(seat, to)) score += 12;
      else if (after.hitChance(seat, to) >= IN_DANGER) score -= 8 + to * 0.5;
      if (from > YARD && from < FIRST_LANE_STEP && m.isSafeStep(seat, from)) score -= 6;
    }
    if (m.walls && from > YARD) {
      const pairs = (x: Model) => [0, 1, 2, 3].filter((t) => t !== token && x.pos[seat * 4 + t] === (x === m ? from : to)).length;
      if (to < FIRST_LANE_STEP && pairs(after) > 0) score += 10;
      if (from < FIRST_LANE_STEP && pairs(m) > 0) score -= 10;
    }
    if (score > best) { best = score; bestToken = token; }
  }
  return bestToken;
}

/** Easy: mostly picks at random; now and then it spots a capture, a token that can get home, or a release. */
export function easyMove(state: GameState, rand: () => number): TokenId {
  const { movable } = state;
  const attentive = rand() < 0.3;
  const choice = movable[Math.floor(rand() * movable.length)]!;
  if (!attentive) return choice;
  const m = Model.from(state);
  const seat = state.turn;
  const die = state.die!;
  let best = choice;
  let bestRank = 0;
  for (const token of movable) {
    const from = m.pos[seat * 4 + token]!;
    const after = new Model(m.rules);
    after.copyFrom(m);
    after.move(seat, token, die);
    let captures = false;
    for (let k = 0; k < 16; k++) if (k >> 2 !== seat && m.pos[k]! > YARD && after.pos[k] === YARD) captures = true;
    const rank = captures ? 3 : from !== YARD && from + die === HOME ? 2 : from === YARD ? 1 : 0;
    if (rank > bestRank) { bestRank = rank; best = token; }
  }
  return best;
}
