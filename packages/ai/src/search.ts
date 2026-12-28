import type { GameState, TokenId } from '@ludo/engine';
import { Evaluator, weightsFor } from './evaluate';
import type { Weights } from './evaluate';
import { EXTRA_TURN as EXTRA_TURN_FLAG, FINISHED as FINISHED_FLAG, Model } from './model';

const EXTRA_TURN = EXTRA_TURN_FLAG;
const FINISHED = FINISHED_FLAG;

/** Differences below this are ties and are settled by the caller's random stream. */
const TIE = 1e-9;

/**
 * Expectimax over real dice odds (max-n: every player maximises their own expected finishing place).
 * `depth` counts the dice rolls looked ahead after the root move, extra rolls included.
 */
export class Search {
  private readonly models: Model[] = [];
  private readonly evaluator: Evaluator;
  /** One value vector per (depth, move) pair; preallocated so a decision creates no garbage. */
  private readonly best: Float64Array[] = [];
  private readonly trial: Float64Array[] = [];

  constructor(root: Model, private readonly maxDepth: number, weights: Weights = weightsFor(root)) {
    this.evaluator = new Evaluator(weights, root.playerCount);
    for (let i = 0; i <= maxDepth + 1; i++) {
      this.models.push(new Model(root.rules));
      this.best.push(new Float64Array(4));
      this.trial.push(new Float64Array(4));
    }
    this.models[0]!.copyFrom(root);
  }

  /** Expected finishing value of `token` for `seat`, with `die` in hand and `streak` sixes so far. */
  rootValue(seat: number, token: number, die: number, streak: number): number {
    const out = this.trial[0]!;
    out.fill(0);
    this.afterMove(0, seat, token, die, streak, this.maxDepth, out);
    return out[seat]!;
  }

  /** Plays the move on a copy of level `level` and adds the resulting values to `out`. */
  private afterMove(level: number, seat: number, token: number, die: number, streak: number, depth: number, out: Float64Array): void {
    const m = this.models[level + 1]!;
    m.copyFrom(this.models[level]!);
    const flags = m.move(seat, token, die);
    if (flags & FINISHED) {
      out[seat]! += this.evaluator.placeValue(m.rank - 1);
      if (m.playing === 1) this.evaluator.value(m, seat, 1, out, 0);
      else this.roll(level + 1, m.nextSeat(seat), 0, depth, 1, out);
    } else if (flags & EXTRA_TURN) this.roll(level + 1, seat, streak, depth, 1, out);
    else this.roll(level + 1, m.nextSeat(seat), 0, depth, 1, out);
  }

  /**
   * Average over the six faces of the best move for whoever rolls. Replies are ranked by their static value and only
   * the chosen one is searched deeper, which keeps the cost per level at a factor of six instead of six times the moves.
   */
  private roll(level: number, seat: number, streak: number, depth: number, weight: number, out: Float64Array): void {
    const m = this.models[level]!;
    if (depth === 0) {
      this.evaluator.value(m, seat, weight, out, 0);
      return;
    }
    const best = this.best[level]!;
    const trial = this.trial[level]!;
    const w = weight / 6;
    let idle = 0;
    for (let die = 1; die <= 6; die++) {
      const sixes = die === 6 ? streak + 1 : 0;
      const mask = sixes >= 3 && m.rules.threeSixesForfeit ? 0 : m.moves(seat, die);
      if (mask === 0) { idle++; continue; }
      let chosen = -1;
      if (depth > 1 && (mask & (mask - 1)) === 0) chosen = TOKEN_OF[mask]!;
      else {
        for (let t = 0; t < 4; t++) {
          if (!(mask & (1 << t))) continue;
          trial.fill(0);
          this.afterMove(level, seat, t, die, sixes, 0, trial);
          if (chosen < 0 || trial[seat]! > best[seat]!) { best.set(trial); chosen = t; }
        }
      }
      if (depth > 1) {
        best.fill(0);
        this.afterMove(level, seat, chosen, die, sixes, depth - 1, best);
      }
      for (let s = 0; s < 4; s++) out[s]! += w * best[s]!;
    }
    // Faces that cannot be used all lead to the same position with the next player to roll.
    if (idle > 0) {
      const next = m.nextSeat(seat);
      if (depth === 1) this.evaluator.value(m, next, w * idle, out, 0);
      else {
        this.models[level + 1]!.copyFrom(m);
        this.roll(level + 1, next, 0, depth - 1, w * idle, out);
      }
    }
  }
}

/** Token index of a mask with exactly one bit set. */
const TOKEN_OF = [-1, 0, 1, -1, 2, -1, -1, -1, 3] as const;

export function searchMove(state: GameState, rand: () => number, depth: number, weights?: Weights): TokenId {
  const root = Model.from(state);
  const search = new Search(root, depth, weights);
  const mask = root.moves(state.turn, state.die!);
  const ties: TokenId[] = [];
  let best = -1;
  for (const token of state.movable) {
    if (!(mask & (1 << token))) continue; // stacked twin of a token already considered
    const value = search.rootValue(state.turn, token, state.die!, state.sixStreak);
    if (value > best + TIE) { best = value; ties.length = 0; ties.push(token); }
    else if (value >= best - TIE) ties.push(token);
  }
  return ties.length === 1 ? ties[0]! : ties[Math.floor(rand() * ties.length)]!;
}
