import { HOME, SEATS_FOR, applyAction, createGame } from '@ludo/engine';
import type { DieValue, GameState, TokenId } from '@ludo/engine';
import { seededRandom } from '@ludo/shared';
import { describe, expect, it } from 'vitest';
import { exp } from '../src/evaluate';
import { CAPTURED, EXTRA_TURN, FINISHED, Model } from '../src/model';
import { PLAYER_COUNTS, PRESETS } from './helpers';

const snapshot = (m: Model) => ({ pos: [...m.pos], status: [...m.status], homes: [...m.homes], rank: m.rank, playing: m.playing });

describe('look-ahead model', () => {
  it.each(PRESETS)('agrees with the engine on every move and consequence (%s)', (rules) => {
    let checked = 0;
    for (const players of PLAYER_COUNTS) {
      for (let g = 0; g < 12; g++) {
        const rand = seededRandom(`model:${rules}:${players}:${g}`);
        let state: GameState = createGame({ seats: [...SEATS_FOR[players]], rules });
        while (state.phase !== 'over') {
          if (rand() < 0.0008) {
            const left = applyAction(state, { type: 'FORFEIT', seat: state.turn });
            if (left.ok) { state = left.state; continue; }
          }
          if (state.phase === 'roll') {
            const value = (1 + Math.floor(rand() * 6)) as DieValue;
            const rolled = applyAction(state, { type: 'ROLL', seat: state.turn, value });
            if (!rolled.ok) throw new Error(rolled.reason);
            state = rolled.state;
            continue;
          }
          const model = Model.from(state);
          const movable = ([0, 1, 2, 3] as TokenId[]).filter((t) => model.canMove(state.turn, t, state.die!));
          expect(movable).toEqual([...state.movable]);
          for (const token of state.movable) {
            const m = Model.from(state);
            const flags = m.move(state.turn, token, state.die!);
            const real = applyAction(state, { type: 'MOVE', seat: state.turn, token });
            if (!real.ok) throw new Error(real.reason);
            const kinds = real.events.map((e) => e.type);
            expect(snapshot(m)).toEqual({ ...snapshot(Model.from(real.state)), rank: m.rank });
            expect(Boolean(flags & EXTRA_TURN)).toBe(kinds.includes('EXTRA_TURN'));
            expect(Boolean(flags & CAPTURED)).toBe(kinds.includes('TOKEN_CAPTURED'));
            expect(Boolean(flags & FINISHED)).toBe(kinds.includes('PLAYER_FINISHED'));
            if (real.state.phase !== 'over' && !(flags & EXTRA_TURN)) expect(m.nextSeat(state.turn)).toBe(real.state.turn);
            checked++;
          }
          const token = state.movable[Math.floor(rand() * state.movable.length)]!;
          const moved = applyAction(state, { type: 'MOVE', seat: state.turn, token });
          if (!moved.ok) throw new Error(moved.reason);
          state = moved.state;
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });

  it('computes hit chances from real dice odds', () => {
    /** Seat 0 has one token on `mine`; seat 2 has `theirs`, everything else is already home. */
    const odds = (mine: number, ...theirs: number[]) => {
      const m = Model.from(createGame({ seats: [0, 2] }));
      m.pos.fill(HOME);
      m.pos[0] = mine;
      theirs.forEach((s, t) => { m.pos[8 + t] = s; });
      return m.hitChance(0, mine);
    };
    // Seat 2 starts on global square 26, so its step s is global (26 + s) % 52; seat 0's step equals the global square.
    expect(odds(30, 1)).toBeCloseTo(1 / 6 + 1 / 36, 12); // three behind: a 3, or a 6 (played elsewhere) and then a 3
    expect(odds(36, 1)).toBeCloseTo(1 / 36, 12); // nine behind: 6 then 3
    expect(odds(30, 1, 2)).toBeCloseTo(2 / 6 + 2 / 36, 12); // a 3 or a 2
    expect(odds(30, -1)).toBeCloseTo(1 / 36, 12); // released with a 6, then a 4
    expect(odds(34, 30)).toBe(0); // star square
    expect(odds(24, 45)).toBeCloseTo(1 / 6 + 1 / 36, 12); // the last track square seat 2 ever uses
    expect(odds(25, 45)).toBe(0); // seat 2 turns into its home lane before reaching it
  });

  it('has an exp() that matches the real one closely', () => {
    for (let x = -12; x <= 0; x += 0.37) expect(exp(x)).toBeGreaterThan(0);
    for (let x = -3; x <= 0; x += 0.1) expect(Math.abs(exp(x) - Math.exp(x))).toBeLessThan(0.005);
  });
});
