import { describe, expect, it } from 'vitest';
import { HOME } from '../src';
import type { DieValue, GameState, Seat } from '../src';
import { find, forfeit, move, player, position, roll, rollAndMove, stepsAt, tokensOf, types } from './helpers';

const outside: [number, number, number, number] = [1, 1, 1, 1];

describe('turn order', () => {
  it.each([
    [2, [0, 2, 0, 2]],
    [3, [0, 1, 2, 0]],
    [4, [0, 1, 2, 3, 0]],
  ] as [2 | 3 | 4, Seat[]][])('%i players play clockwise', (players, order) => {
    let state = position({ players });
    const seen = [state.turn];
    while (seen.length < order.length) seen.push((state = roll(state, 1).state).turn);
    expect(seen).toEqual(order);
    expect(state.turnNumber).toBe(order.length);
  });

  it('skips players who have finished or left', () => {
    const start = position({ players: 4, tokens: { 1: [HOME, HOME, HOME, 55] }, turn: 1 });
    const finished = rollAndMove(start, 1, 3);
    expect(find(finished.events, 'TURN_PASSED')).toMatchObject({ from: 1, to: 2, reason: 'finished' });
    const left = forfeit(finished.state, 3).state;
    const backToRed = roll(left, 1).state;
    expect(backToRed.turn).toBe(0);
    expect(roll(backToRed, 1).state.turn).toBe(2);
  });
});

describe('extra rolls', () => {
  it('combines six and capture into one extra roll', () => {
    const start = position({ tokens: { 0: [4, -1, -1, -1], 2: [stepsAt(2, 10), -1, -1, -1] } });
    const { state, events } = rollAndMove(start, 6, 0);
    expect(events.filter((e) => e.type === 'EXTRA_TURN')).toEqual([{ type: 'EXTRA_TURN', seat: 0, reasons: ['six', 'capture'] }]);
    expect(roll(state, 1).state.phase).toBe('move');
    expect(rollAndMove(state, 1, 0).state.turn).toBe(2);
  });

  it('combines six and home into one extra roll', () => {
    const { events } = rollAndMove(position({ tokens: { 0: [50, 1, -1, -1] } }), 6, 0);
    expect(find(events, 'EXTRA_TURN').reasons).toEqual(['six', 'home']);
  });

  it('a six still repeats the turn when capture and home rolls are off', () => {
    const rules = { extraTurnOnCapture: false, extraTurnOnHome: false };
    const { events } = rollAndMove(position({ rules, tokens: { 0: [50, 1, -1, -1] } }), 6, 0);
    expect(find(events, 'EXTRA_TURN').reasons).toEqual(['six']);
  });
});

describe('three sixes', () => {
  const afterTwoSixes = (rules?: { threeSixesForfeit: boolean }): GameState => {
    const first = rollAndMove(position({ rules, tokens: { 0: outside } }), 6, 0).state;
    return rollAndMove(first, 6, 1).state;
  };

  it('voids the third six and ends the turn, keeping the first two moves', () => {
    const start = afterTwoSixes();
    expect(start.sixStreak).toBe(2);
    const { state, events } = roll(start, 6);
    expect(events).toEqual([
      { type: 'DICE_ROLLED', seat: 0, value: 6, movable: [] },
      { type: 'THREE_SIXES', seat: 0 },
      { type: 'TURN_PASSED', from: 0, to: 2, reason: 'three-sixes' },
    ]);
    expect(tokensOf(state, 0)).toEqual([7, 7, 1, 1]);
    expect(state).toMatchObject({ turn: 2, sixStreak: 0, die: null, phase: 'roll' });
    expect(player(state, 0).stats).toMatchObject({ rolls: 3, sixes: 3 });
  });

  it('gives the next player a clean streak', () => {
    const next = roll(afterTwoSixes(), 6).state;
    expect(roll(next, 6).state).toMatchObject({ turn: 2, phase: 'move', sixStreak: 1 });
  });

  it('plays the third six normally when the rule is off', () => {
    const { state } = roll(afterTwoSixes({ threeSixesForfeit: false }), 6);
    expect(state).toMatchObject({ phase: 'move', turn: 0, sixStreak: 3 });
  });

  it('is reset by any other number: six, six, capture with a three, six is not a third six', () => {
    const start = position({ tokens: { 0: [2, 1, 1, 1], 2: [stepsAt(2, 17), -1, -1, -1] } });
    const twoSixes = rollAndMove(rollAndMove(start, 6, 0).state, 6, 0).state;
    const captured = rollAndMove(twoSixes, 3, 0);
    expect(find(captured.events, 'EXTRA_TURN').reasons).toEqual(['capture']);
    expect(captured.state.sixStreak).toBe(0);
    expect(roll(captured.state, 6).state).toMatchObject({ phase: 'move', turn: 0, sixStreak: 1 });
  });

  it('starts from zero on the next own turn', () => {
    const oneSix = rollAndMove(position({ tokens: { 0: outside, 2: outside } }), 6, 0).state;
    let state = rollAndMove(oneSix, 2 as DieValue, 0).state;
    state = rollAndMove(state, 2, 0).state;
    expect(state).toMatchObject({ turn: 0, sixStreak: 0 });
    expect(roll(state, 6).state.sixStreak).toBe(1);
  });
});

describe('counters', () => {
  it('rollCount follows the dice stream and actionCount every accepted action', () => {
    const rolled = roll(position({ tokens: { 0: outside } }), 2).state;
    expect(rolled).toMatchObject({ rollCount: 1, actionCount: 1, turnNumber: 1 });
    const moved = move(rolled, 0);
    expect(moved.state).toMatchObject({ rollCount: 1, actionCount: 2, turnNumber: 2 });
    expect(types(moved.events)).toContain('TURN_PASSED');
  });
});
