import { applyAction, createGame } from '@ludo/engine';
import type { GameState, TokenId } from '@ludo/engine';
import { botRandom, seededRandom } from '@ludo/shared';
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, chooseMove } from '../src';
import { PLAYER_COUNTS, PRESETS, playGame, position } from './helpers';

/** Every difficulty plays from every kind of position that random, sensible and strong players reach. */
function sample(): GameState[] {
  const states: GameState[] = [];
  for (const rules of PRESETS) {
    for (const players of PLAYER_COUNTS) {
      for (const [g, policy] of (['random', 'medium', 'random'] as const).entries()) {
        const collect = (s: GameState) => { if (s.movable.length > 1) states.push(s); };
        playGame({ rules, players, seed: `sample:${rules}:${players}:${g}`, policies: { 0: policy, 1: policy, 2: policy, 3: policy }, onDecision: collect });
      }
    }
  }
  return states;
}
const states = sample();

describe('chooseMove', () => {
  it(`always returns a legal token, for every rule set and table size`, () => {
    expect(states.length).toBeGreaterThan(3000);
    for (const [i, state] of states.entries()) {
      for (const difficulty of DIFFICULTIES) {
        const token = chooseMove(state, difficulty, seededRandom(`${i}`));
        if (!state.movable.includes(token)) throw new Error(`${difficulty} chose ${token} from [${state.movable}]`);
      }
    }
  });

  it('is deterministic for the same state and random stream, also for a copy that went through JSON', () => {
    for (const [i, state] of states.filter((_, n) => n % 4 === 0).entries()) {
      const copy = JSON.parse(JSON.stringify(state)) as GameState;
      for (const difficulty of DIFFICULTIES) {
        expect(chooseMove(copy, difficulty, botRandom('seed', i))).toBe(chooseMove(state, difficulty, botRandom('seed', i)));
      }
    }
  });

  it('does not touch the state', () => {
    for (const state of states.slice(0, 200)) {
      const before = JSON.stringify(state);
      DIFFICULTIES.forEach((d) => chooseMove(state, d, () => 0.3));
      expect(JSON.stringify(state)).toBe(before);
    }
  });

  it('works when players have finished or left', () => {
    let state = createGame({ seats: [0, 1, 2, 3], rules: 'blitz' });
    for (const seat of [1, 3] as const) {
      const r = applyAction(state, { type: 'FORFEIT', seat });
      if (r.ok) state = r.state;
    }
    const rolled = applyAction(state, { type: 'ROLL', seat: 0, value: 4 });
    if (!rolled.ok) throw new Error(rolled.reason);
    for (const d of DIFFICULTIES) expect(rolled.state.movable).toContain(chooseMove(rolled.state, d, () => 0.9));
  });

  it('decides quickly enough for a phone', () => {
    const times = states.map((s) => { const t = performance.now(); chooseMove(s, 'hard', () => 0.5); return performance.now() - t; }).sort((a, b) => a - b);
    // Phones are roughly five times slower than this; the budget there is 30 ms. The median is immune to a busy CI machine.
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(3);
    expect(times[Math.floor(times.length * 0.95)]).toBeLessThan(6);
  });
});

/** Seat 2 starts on global square 26: its step s is square (26 + s) % 52. Seat 0's step equals the square. */
describe('tactics', () => {
  const always = (state: GameState, difficulty: 'medium' | 'hard', token: TokenId) => {
    for (let i = 0; i < 12; i++) expect(chooseMove(state, difficulty, seededRandom(`t${i}`))).toBe(token);
  };

  it.each(['medium', 'hard'] as const)('%s captures a far advanced token', (d) => {
    // Token 1 hits seat 2's token (step 40 = square 14); token 0 could just walk.
    always(position({ tokens: { 0: [30, 11, -1, -1], 2: [40, -1, -1, -1] }, turn: 0, die: 3 }), d, 1);
  });

  it.each(['medium', 'hard'] as const)('%s takes the winning step home', (d) => {
    always(position({ tokens: { 0: [56, 56, 56, 52], 2: [56, 56, 40, 10] }, turn: 0, die: 4 }), d, 3);
    always(position({ tokens: { 0: [20, 53, 3, 9], 2: [1, 2, 3, 4] }, turn: 0, die: 3, rules: 'blitz' }), d, 1);
  });

  it.each(['medium', 'hard'] as const)('%s runs from a direct threat onto a safe square', (d) => {
    // Seat 2 stands on step 11 (square 37), five behind token 0 on 42; a 5 brings it to the star on 47.
    always(position({ tokens: { 0: [42, 5, -1, -1], 2: [11, 0, -1, -1] }, turn: 0, die: 5 }), d, 0);
  });

  it.each(['medium', 'hard'] as const)('%s does not walk into the line of fire for nothing', (d) => {
    // Token 0 (step 31) would land on square 34 + 2 = 36, right in front of three enemies; token 1 is out of reach in its lane.
    always(position({ tokens: { 0: [33, 51, 56, 56], 2: [5, 6, 7, 8] }, turn: 0, die: 3 }), d, 1);
  });

  it('hard counts the odds instead of only looking for a threat', () => {
    // Both captures are available; the victim that lost more progress is worth more.
    always(position({ tokens: { 0: [10, 30, -1, -1], 2: [37, 7, -1, -1] }, turn: 0, die: 1 }), 'hard', 0);
  });

  it('hard hits the leader rather than the straggler', () => {
    // Seat 1's last token (step 50 = square 11) is six steps from winning; seat 3's (step 36 = square 23) has a long way to go.
    // Both can be hit with a 1. Only the first hit keeps the match open.
    always(position({ tokens: { 0: [10, 22, 56, 56], 1: [56, 56, 56, 50], 2: [-1, -1, -1, 0], 3: [-1, -1, -1, 36] }, turn: 0, die: 1 }), 'hard', 0);
  });

  it('hard brings a second token into play instead of racing with one', () => {
    always(position({ tokens: { 0: [2, -1, -1, -1], 2: [20, 8, -1, -1] }, turn: 0, die: 6 }), 'hard', 1);
  });
});
