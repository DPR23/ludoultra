import { describe, expect, it } from 'vitest';
import { FIRST_LANE_STEP, HOME, LAST_TRACK_STEP, SEATS, STAR_CELLS, START_CELLS, YARD, legalMoves, previewMove } from '../src';
import type { DieValue, Seat } from '../src';
import { find, move, player, position, roll, rollAndMove, stepsAt, tokensOf, types } from './helpers';

describe('leaving the yard', () => {
  it.each([1, 2, 3, 4, 5] as DieValue[])('a %i releases nobody and passes the turn by itself', (value) => {
    const { state, events } = roll(position(), value);
    expect(events).toEqual([
      { type: 'DICE_ROLLED', seat: 0, value, movable: [] },
      { type: 'TURN_PASSED', from: 0, to: 2, reason: 'no-moves' },
    ]);
    expect(state).toMatchObject({ turn: 2, phase: 'roll', die: null, turnNumber: 2, rollCount: 1 });
  });

  it('a six offers every yard token and puts the chosen one on the start square', () => {
    const rolled = roll(position(), 6);
    expect(rolled.events).toEqual([{ type: 'DICE_ROLLED', seat: 0, value: 6, movable: [0, 1, 2, 3] }]);
    expect(rolled.state).toMatchObject({ phase: 'move', die: 6, movable: [0, 1, 2, 3], turn: 0 });

    const { state, events } = move(rolled.state, 2);
    expect(events).toEqual([{ type: 'TOKEN_RELEASED', seat: 0, token: 2 }, { type: 'EXTRA_TURN', seat: 0, reasons: ['six'] }]);
    expect(tokensOf(state, 0)).toEqual([-1, -1, 0, -1]);
    expect(state).toMatchObject({ phase: 'roll', turn: 0, die: null, movable: [], sixStreak: 1 });
    expect(player(state, 0).stats).toMatchObject({ rolls: 1, sixes: 1, stepsMoved: 0 });
  });

  it('a six may also move a token that is already out', () => {
    const { state } = rollAndMove(position({ tokens: { 0: [3, -1, -1, -1] } }), 6, 0);
    expect(tokensOf(state, 0)).toEqual([9, -1, -1, -1]);
  });
});

describe('moving', () => {
  it('visits every square of the die and reports the path', () => {
    const { state, events } = rollAndMove(position({ tokens: { 0: [9, 20, -1, -1] } }), 4, 0);
    expect(events).toEqual([
      { type: 'TOKEN_MOVED', seat: 0, token: 0, from: 9, to: 13, path: [10, 11, 12, 13] },
      { type: 'TURN_PASSED', from: 0, to: 2, reason: 'moved' },
    ]);
    expect(tokensOf(state, 0)).toEqual([13, 20, -1, -1]);
    expect(player(state, 0).stats.stepsMoved).toBe(4);
  });

  it.each(SEATS)('seat %i turns into its own lane after step 50 and never onto square 51 of the track', (seat) => {
    const state = position({ seats: [0, 1, 2, 3], turn: seat, tokens: { [seat]: [LAST_TRACK_STEP - 1, -1, -1, -1] } });
    const rolled = roll(state, 3).state;
    expect(previewMove(rolled, 0)).toMatchObject({ to: FIRST_LANE_STEP + 1, path: [50, 51, 52], entersHomeLane: true, landsOnSafe: true });
    expect(tokensOf(move(rolled, 0).state, seat)[0]).toBe(FIRST_LANE_STEP + 1);
  });

  it('needs the exact number to reach home', () => {
    const atLastLaneSquares = position({ tokens: { 0: [53, 55, -1, -1] } });
    expect(roll(atLastLaneSquares, 3).state.movable).toEqual([0]);
    expect(roll(atLastLaneSquares, 1).state.movable).toEqual([0, 1]);
    expect(types(roll(atLastLaneSquares, 4).events)).toEqual(['DICE_ROLLED', 'TURN_PASSED']);
  });

  it('can go from the last track square straight home with a six', () => {
    const rolled = roll(position({ tokens: { 0: [50, -1, -1, -1] } }), 6).state;
    expect(previewMove(rolled, 0)).toMatchObject({ to: HOME, reachesHome: true, entersHomeLane: true });
  });

  it('never offers tokens that are home', () => {
    expect(roll(position({ tokens: { 0: [HOME, HOME, 10, -1] } }), 2).state.movable).toEqual([2]);
  });

  it('passes even on a six when nothing can use it', () => {
    const { state, events } = roll(position({ tokens: { 0: [HOME, HOME, HOME, 52] } }), 6);
    expect(find(events, 'TURN_PASSED').reason).toBe('no-moves');
    expect(state).toMatchObject({ turn: 2, sixStreak: 0 });
  });
});

describe('capturing', () => {
  const plainCell = 10;

  it('sends the opponent back to the yard and grants another roll', () => {
    const start = position({ tokens: { 0: [plainCell - 3, -1, -1, -1], 2: [-1, stepsAt(2, plainCell), 5, -1] } });
    const { state, events } = rollAndMove(start, 3, 0);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TOKEN_CAPTURED', 'EXTRA_TURN']);
    expect(find(events, 'TOKEN_CAPTURED')).toEqual({
      type: 'TOKEN_CAPTURED', seat: 0, token: 0, victimSeat: 2, victimToken: 1, victimFrom: stepsAt(2, plainCell),
    });
    expect(find(events, 'EXTRA_TURN').reasons).toEqual(['capture']);
    expect(tokensOf(state, 2)).toEqual([-1, -1, 5, -1]);
    expect(player(state, 0).stats.captures).toBe(1);
    expect(player(state, 2).stats.timesCaptured).toBe(1);
    expect(state).toMatchObject({ turn: 0, phase: 'roll' });
  });

  it('captures every opponent on the square, of one or several colours', () => {
    const at = (seat: Seat) => stepsAt(seat, plainCell);
    const start = position({
      players: 4,
      tokens: { 0: [plainCell - 1, plainCell, -1, -1], 1: [at(1), -1, -1, -1], 2: [at(2), at(2), -1, -1], 3: [-1, -1, -1, 3] },
    });
    const { state, events } = rollAndMove(start, 1, 0);
    expect(events.filter((e) => e.type === 'TOKEN_CAPTURED')).toHaveLength(3);
    expect(events.filter((e) => e.type === 'EXTRA_TURN')).toHaveLength(1);
    expect(tokensOf(state, 1)).toEqual([-1, -1, -1, -1]);
    expect(tokensOf(state, 2)).toEqual([-1, -1, -1, -1]);
    expect(tokensOf(state, 0)).toEqual([plainCell, plainCell, -1, -1]);
    expect(player(state, 0).stats.captures).toBe(3);
    expect(player(state, 2).stats.timesCaptured).toBe(2);
  });

  it('only counts the landing square: passing over an opponent does nothing', () => {
    const start = position({ tokens: { 0: [plainCell - 2, -1, -1, -1], 2: [stepsAt(2, plainCell), -1, -1, -1] } });
    const { state, events } = rollAndMove(start, 3, 0);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TURN_PASSED']);
    expect(tokensOf(state, 2)[0]).toBe(stepsAt(2, plainCell));
  });

  it.each(START_CELLS.filter((c) => c !== 0))('nobody is captured on start square %i', (cell) => {
    const victim: Seat = cell === 26 ? 1 : 2;
    const start = position({ seats: [0, 1, 2], tokens: { 0: [cell - 2, -1, -1, -1], [victim]: [stepsAt(victim, cell), -1, -1, -1] } });
    const rolled = roll(start, 2).state;
    expect(previewMove(rolled, 0)).toMatchObject({ captures: [], landsOnSafe: true });
    expect(types(move(rolled, 0).events)).toEqual(['TOKEN_MOVED', 'TURN_PASSED']);
  });

  it('a released token shares its start square with visitors', () => {
    const start = position({ tokens: { 2: [stepsAt(2, 0), -1, -1, -1] } });
    const { state, events } = rollAndMove(start, 6, 0);
    expect(types(events)).toEqual(['TOKEN_RELEASED', 'EXTRA_TURN']);
    expect(tokensOf(state, 2)[0]).toBe(stepsAt(2, 0));
  });

  it.each(STAR_CELLS)('star square %i protects only while stars are safe', (cell) => {
    const victim: Seat = cell === 34 ? 1 : 2;
    const tokens = { 0: [cell - 2, -1, -1, -1], [victim]: [stepsAt(victim, cell), -1, -1, -1] } as const;
    const setup = { seats: [0, 1, 2] as Seat[], tokens: tokens as never };
    expect(types(rollAndMove(position(setup), 2, 0).events)).toEqual(['TOKEN_MOVED', 'TURN_PASSED']);
    const unsafe = rollAndMove(position({ ...setup, rules: { starsAreSafe: false } }), 2, 0);
    expect(types(unsafe.events)).toEqual(['TOKEN_MOVED', 'TOKEN_CAPTURED', 'EXTRA_TURN']);
  });

  it('start squares stay safe even when stars are not', () => {
    const start = position({ rules: { starsAreSafe: false }, tokens: { 0: [24, -1, -1, -1], 2: [0, -1, -1, -1] } });
    expect(types(rollAndMove(start, 2, 0).events)).toEqual(['TOKEN_MOVED', 'TURN_PASSED']);
  });

  it('nothing is captured inside a home lane, even at equal progress', () => {
    const start = position({ players: 4, tokens: { 0: [51, -1, -1, -1], 1: [53, -1, -1, -1], 2: [53, 53, -1, -1], 3: [53, -1, -1, -1] } });
    const { state, events } = rollAndMove(start, 2, 0);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TURN_PASSED']);
    expect(tokensOf(state, 2)).toEqual([53, 53, -1, -1]);
  });

  it('gives no extra roll when the rule is off', () => {
    const start = position({
      rules: { extraTurnOnCapture: false }, tokens: { 0: [plainCell - 3, -1, -1, -1], 2: [stepsAt(2, plainCell), -1, -1, -1] },
    });
    const { state, events } = rollAndMove(start, 3, 0);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TOKEN_CAPTURED', 'TURN_PASSED']);
    expect(state.turn).toBe(2);
  });
});

describe('reaching home', () => {
  it('grants another roll and counts the token', () => {
    const { state, events } = rollAndMove(position({ tokens: { 0: [54, 3, -1, -1] } }), 2, 0);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TOKEN_HOME', 'EXTRA_TURN']);
    expect(find(events, 'TOKEN_HOME').tokensHome).toBe(1);
    expect(find(events, 'EXTRA_TURN').reasons).toEqual(['home']);
    expect(player(state, 0).stats.tokensHome).toBe(1);
  });

  it('gives no extra roll when the rule is off', () => {
    const { state } = rollAndMove(position({ rules: { extraTurnOnHome: false }, tokens: { 0: [54, 3, -1, -1] } }), 2, 0);
    expect(state.turn).toBe(2);
  });
});

describe('previews', () => {
  it('agree with what the move then does', () => {
    const start = position({ tokens: { 0: [4, 50, -1, 20], 2: [stepsAt(2, 10), -1, -1, -1] } });
    const rolled = roll(start, 6).state;
    const previews = legalMoves(rolled);
    expect(previews.map((p) => p.token)).toEqual([0, 1, 2, 3]);
    expect(previews[0]).toMatchObject({ from: 4, to: 10, captures: [{ seat: 2, token: 0 }], landsOnSafe: false, grantsExtraTurn: true, releases: false });
    expect(previews[1]).toMatchObject({ to: HOME, reachesHome: true, entersHomeLane: true });
    expect(previews[2]).toMatchObject({ from: YARD, to: 0, path: [0], releases: true, landsOnSafe: true });
    expect(previews[3]).toMatchObject({ to: 26, landsOnSafe: true, captures: [] });
  });

  it('announce no extra roll for the move that finishes', () => {
    const rolled = roll(position({ players: 3, tokens: { 0: [HOME, HOME, HOME, 50] } }), 6).state;
    expect(previewMove(rolled, 3)).toMatchObject({ reachesHome: true, grantsExtraTurn: false });
  });

  it('are empty while a roll is due and null for a token that cannot move', () => {
    const start = position({ tokens: { 0: [4, -1, -1, -1] } });
    expect(legalMoves(start)).toEqual([]);
    expect(previewMove(start, 0)).toBeNull();
    expect(previewMove(roll(start, 3).state, 1)).toBeNull();
  });
});
