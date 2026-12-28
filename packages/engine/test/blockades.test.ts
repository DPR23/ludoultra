import { describe, expect, it } from 'vitest';
import { HOME, blockadeCells, previewMove } from '../src';
import { find, forfeit, move, position, roll, rollAndMove, stepsAt, tokensOf, types } from './helpers';

const wallAt = (cell: number): [number, number, number, number] => [stepsAt(2, cell), stepsAt(2, cell), -1, -1];

describe('blockades (fortress)', () => {
  const facing = (cell: number, mine = 6) => position({ rules: 'fortress', tokens: { 0: [mine, -1, -1, -1], 2: wallAt(cell) } });

  it('an opponent pair cannot be landed on', () => {
    const { state, events } = roll(facing(10), 4);
    expect(find(events, 'TURN_PASSED').reason).toBe('no-moves');
    expect(tokensOf(state, 2)).toEqual(wallAt(10));
  });

  it('an opponent pair cannot be passed', () => expect(types(roll(facing(10), 5).events)).toEqual(['DICE_ROLLED', 'TURN_PASSED']));

  it('squares in front of the pair stay open', () => expect(roll(facing(10), 3).state.movable).toEqual([0]));

  it('one token is no wall: it is captured', () => {
    const start = position({ rules: 'fortress', tokens: { 0: [6, -1, -1, -1], 2: [stepsAt(2, 10), -1, -1, -1] } });
    expect(types(rollAndMove(start, 4, 0).events)).toContain('TOKEN_CAPTURED');
  });

  it('two different colours on a safe square are no wall', () => {
    const start = position({
      players: 4, rules: 'fortress', tokens: { 0: [6, -1, -1, -1], 1: [stepsAt(1, 8), -1, -1, -1], 2: [stepsAt(2, 8), -1, -1, -1] },
    });
    expect(roll(start, 3).state.movable).toEqual([0]);
  });

  it('a pair on the start square stops the release, a single visitor does not', () => {
    const blocked = roll(position({ rules: 'fortress', tokens: { 2: wallAt(0) } }), 6);
    expect(find(blocked.events, 'TURN_PASSED').reason).toBe('no-moves');
    const single = position({ rules: 'fortress', tokens: { 2: [stepsAt(2, 0), -1, -1, -1] } });
    expect(roll(single, 6).state.movable).toEqual([0, 1, 2, 3]);
  });

  it('never blocks its owner', () => {
    const start = position({ rules: 'fortress', tokens: { 0: [10, 10, 7, -1] } });
    expect(roll(start, 3).state.movable).toEqual([0, 1, 2]);
    const { state } = rollAndMove(start, 5, 2);
    expect(tokensOf(state, 0)).toEqual([10, 10, 12, -1]);
  });

  it('an own pair on the own start square does not stop a release', () => {
    expect(roll(position({ rules: 'fortress', tokens: { 0: [0, 0, -1, -1] } }), 6).state.movable).toEqual([0, 1, 2, 3]);
  });

  it('does not reach into the home lane', () => {
    // Yellow's pair stands on square 51, the one red never visits because its lane branches off before it.
    const start = position({ rules: 'fortress', tokens: { 0: [49, -1, -1, -1], 2: wallAt(51) } });
    expect(previewMove(roll(start, 4).state, 0)).toMatchObject({ to: 53 });
  });

  it('means nothing under classic rules: the pair is captured', () => {
    const { events } = rollAndMove(position({ tokens: { 0: [6, -1, -1, -1], 2: wallAt(10) } }), 4, 0);
    expect(events.filter((e) => e.type === 'TOKEN_CAPTURED')).toHaveLength(2);
  });

  it('falls when its owner leaves, also for a die already waiting', () => {
    const start = position({ players: 3, rules: 'fortress', tokens: { 0: [6, 20, -1, -1], 2: wallAt(10) } });
    const rolled = roll(start, 4).state;
    expect(rolled.movable).toEqual([1]);
    const freed = forfeit(rolled, 2).state;
    expect(freed.movable).toEqual([0, 1]);
    expect(tokensOf(move(freed, 0).state, 0)[0]).toBe(10);
  });

  it('falls when its owner finishes, so leftovers cannot lock the track', () => {
    const rules = { blockades: true, tokensToWin: 1 } as const;
    const start = position({ players: 3, rules, turn: 2, tokens: { 0: [6, -1, -1, -1], 2: [stepsAt(2, 10), stepsAt(2, 10), 55, -1] } });
    expect(blockadeCells(start)).toEqual([{ seat: 2, cell: 10 }]);
    const finished = rollAndMove(start, 1, 2).state;
    expect(blockadeCells(finished)).toEqual([]);
    expect(types(rollAndMove(finished, 4, 0).events).filter((t) => t === 'TOKEN_CAPTURED')).toHaveLength(2);
  });

  it('lists walls on the track only, and only when the rule is on', () => {
    const tokens = { 0: [12, 12, 12, 53], 2: [HOME, HOME, 53, 53] } as const;
    expect(blockadeCells(position({ rules: 'fortress', tokens: tokens as never }))).toEqual([{ seat: 0, cell: 12 }]);
    expect(blockadeCells(position({ tokens: tokens as never }))).toEqual([]);
  });
});
