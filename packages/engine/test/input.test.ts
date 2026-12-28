import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME, applyAction, createGame, legalMoves, replay, validateState } from '../src';
import type { GameAction, GameState, IllegalReason, PlayerState } from '../src';
import { deepFreeze, forfeit, move, position, roll, rollAndMove } from './helpers';

const send = (state: GameState, action: unknown) => applyAction(deepFreeze(state), action as GameAction);
const start = position({ tokens: { 0: [4, -1, -1, -1] } });
const rolled = roll(start, 3).state;
const over = forfeit(start, 2).state;

describe('refused actions', () => {
  const cases: [IllegalReason, string, GameState, unknown][] = [
    ['wrong-phase', 'moving before rolling', start, { type: 'MOVE', seat: 0, token: 0 }],
    ['wrong-phase', 'rolling twice', rolled, { type: 'ROLL', seat: 0, value: 3 }],
    ['not-your-turn', 'rolling for somebody else', start, { type: 'ROLL', seat: 2, value: 3 }],
    ['not-your-turn', 'moving for somebody else', rolled, { type: 'MOVE', seat: 2, token: 0 }],
    ['token-not-movable', 'moving a token that cannot use the die', rolled, { type: 'MOVE', seat: 0, token: 1 }],
    ['unknown-seat', 'a seat nobody took', start, { type: 'ROLL', seat: 1, value: 3 }],
    ['unknown-seat', 'a seat off the board', start, { type: 'FORFEIT', seat: 9 }],
    ['unknown-seat', 'a negative seat', start, { type: 'ROLL', seat: -1, value: 3 }],
    ['seat-not-playing', 'a player who left', forfeit(position({ players: 3 }), 1).state, { type: 'ROLL', seat: 1, value: 3 }],
    ['seat-not-playing', 'a player who finished', rollAndMove(position({ players: 3, tokens: { 0: [HOME, HOME, HOME, 55] } }), 1, 3).state, { type: 'ROLL', seat: 0, value: 3 }],
    ['game-over', 'rolling after the end', over, { type: 'ROLL', seat: 0, value: 3 }],
    ['game-over', 'forfeiting after the end', over, { type: 'FORFEIT', seat: 0 }],
    ['malformed-action', 'nonsense after the end', over, { type: 'NOPE', seat: 0 }],
  ];
  it.each(cases)('%s: %s', (reason, _, state, action) => {
    const result = send(state, action);
    expect(result).toEqual({ ok: false, reason, state });
    expect(result.state).toBe(state);
  });

  const malformed: [string, unknown][] = [
    ['null', null], ['undefined', undefined], ['a string', 'ROLL'], ['a number', 6], ['an array', ['ROLL', 0, 6]], ['an empty object', {}],
    ['an unknown type', { type: 'TELEPORT', seat: 0 }], ['an inherited name as type', { type: 'constructor', seat: 0 }],
    ['a missing seat', { type: 'ROLL', value: 3 }], ['a NaN seat', { type: 'ROLL', seat: NaN, value: 3 }], ['a string seat', { type: 'ROLL', seat: '0', value: 3 }],
    ['a fractional seat', { type: 'ROLL', seat: 0.5, value: 3 }], ['a null seat', { type: 'FORFEIT', seat: null }],
    ['a missing die', { type: 'ROLL', seat: 0 }], ['die 0', { type: 'ROLL', seat: 0, value: 0 }], ['die 7', { type: 'ROLL', seat: 0, value: 7 }],
    ['die 2.5', { type: 'ROLL', seat: 0, value: 2.5 }], ['die NaN', { type: 'ROLL', seat: 0, value: NaN }], ['die Infinity', { type: 'ROLL', seat: 0, value: Infinity }],
    ['a string die', { type: 'ROLL', seat: 0, value: '6' }], ['a boxed die', { type: 'ROLL', seat: 0, value: [6] }],
    ['a missing token', { type: 'MOVE', seat: 0 }], ['token 4', { type: 'MOVE', seat: 0, token: 4 }], ['token -1', { type: 'MOVE', seat: 0, token: -1 }],
    ['a string token', { type: 'MOVE', seat: 0, token: '0' }],
  ];
  it.each(malformed)('malformed-action: %s', (_, action) => {
    for (const state of [start, rolled]) expect(send(state, action)).toEqual({ ok: false, reason: 'malformed-action', state });
  });

  it('ignores extra fields and never copies them into the state', () => {
    const plain = send(start, { type: 'ROLL', seat: 0, value: 3 });
    const noisy = send(start, { type: 'ROLL', seat: 0, value: 3, token: 'x', admin: true, state: { phase: 'over' } });
    expect(noisy).toEqual(plain);
  });

  it('never throws, whatever arrives', () => {
    const anything = fc.anything({ withNullPrototype: true, withBigInt: true, withDate: true, withMap: true });
    const nearlyAction = fc.record({
      type: fc.constantFrom('ROLL', 'MOVE', 'FORFEIT', 'roll', ''), seat: fc.oneof(fc.integer({ min: -1, max: 4 }), anything),
      value: fc.oneof(fc.integer({ min: 0, max: 7 }), anything), token: fc.oneof(fc.integer({ min: -1, max: 4 }), anything),
    }, { requiredKeys: [] });
    fc.assert(fc.property(fc.constantFrom(start, rolled, over), fc.oneof(anything, nearlyAction), (state, action) => {
      const result = send(state, action);
      if (result.ok) expect(validateState(result.state)).toEqual([]);
      else expect(result.state).toBe(state);
    }), { numRuns: 1500 });
  });
});

describe('purity', () => {
  it('gives equal results for equal inputs and leaves the input alone', () => {
    const before = structuredClone(rolled);
    const action = { type: 'MOVE', seat: 0, token: 0 };
    expect(send(rolled, action)).toEqual(send(structuredClone(rolled), action));
    expect(rolled).toEqual(before);
  });

  it('events do not share arrays with the state', () => {
    const { state, events } = roll(position(), 6);
    const dice = events[0]!;
    if (dice.type !== 'DICE_ROLLED') throw new Error('expected a roll');
    dice.movable.push(0);
    expect(state.movable).toEqual([0, 1, 2, 3]);
  });
});

describe('replay', () => {
  const log: GameAction[] = [
    { type: 'ROLL', seat: 0, value: 6 }, { type: 'MOVE', seat: 0, token: 1 }, { type: 'ROLL', seat: 0, value: 4 }, { type: 'MOVE', seat: 0, token: 1 },
    { type: 'ROLL', seat: 2, value: 2 },
  ];

  it('rebuilds the same state as playing', () => {
    let state = createGame({ seats: [0, 2] });
    state = roll(state, 6).state;
    state = move(state, 1).state;
    state = rollAndMove(state, 4, 1).state;
    state = roll(state, 2).state;
    expect(replay({ seats: [0, 2] }, log)).toEqual({ ok: true, state });
    expect(replay({ seats: [0, 2] }, [])).toEqual({ ok: true, state: createGame({ seats: [0, 2] }) });
  });

  it('stops at the first illegal action and returns the state before it', () => {
    const broken = log.with(3, { type: 'MOVE', seat: 0, token: 2 });
    expect(replay({ seats: [0, 2] }, broken)).toEqual({
      ok: false, failedAt: 3, reason: 'token-not-movable', state: replay({ seats: [0, 2] }, log.slice(0, 3)).state,
    });
  });

  it('refuses actions after the end', () => {
    expect(replay({ seats: [0, 2] }, [{ type: 'FORFEIT', seat: 0 }, { type: 'ROLL', seat: 2, value: 1 }])).toMatchObject({ failedAt: 1, reason: 'game-over' });
  });
});

describe('validateState', () => {
  const withPlayer = (state: GameState, patch: Partial<PlayerState>): GameState => (
    { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, ...patch } : p)) });
  const stats = start.players[0]!.stats;

  const damaged: [string, GameState, RegExp][] = [
    ['an impossible step', withPlayer(start, { tokens: [57, -1, -1, -1] }), /impossible step 57/],
    ['a wrong colour', withPlayer(start, { color: 'blue' }), /wrong colour/],
    ['home tokens that were not counted', withPlayer(start, { tokens: [HOME, -1, -1, -1] }), /tokens home but stats say 0/],
    ['a negative stat', withPlayer(start, { stats: { ...stats, captures: -1 } }), /captures is -1/],
    ['more sixes than rolls', withPlayer(start, { stats: { ...stats, sixes: 1 } }), /more sixes than rolls/],
    ['finished without the tokens', withPlayer(start, { status: 'finished' }), /finished with only 0/],
    ['a forfeited player on the track', withPlayer(start, { status: 'forfeited' }), /forfeited but token 0/],
    ['a die in the wrong phase', { ...start, die: 4 }, /pending in phase roll/],
    ['movable tokens in the wrong phase', { ...start, movable: [0] }, /movable tokens listed/],
    ['a missing die', { ...rolled, die: null }, /no die/],
    ['wrong movable tokens', { ...rolled, movable: [0, 1] }, /expected \[0\]/],
    ['a streak without a six', { ...rolled, sixStreak: 1 }, /does not match die/],
    ['a streak that is too long', { ...start, sixStreak: 3 }, /should have ended the turn/],
    ['a turn for an absent seat', { ...start, turn: 1 }, /not in the game/],
    ['a duplicate in the ranking', { ...over, ranking: [0, 0] }, /twice/],
    ['an unfinished ranking', { ...over, ranking: [0] }, /incomplete/],
    ['an end that came too early', { ...start, phase: 'over', ranking: [0, 2] }, /still playing/],
    ['a ranking before anybody finished', { ...start, ranking: [0] }, /has not finished/],
    ['a wrong roll count', { ...start, rollCount: 5, actionCount: 5 }, /players rolled 0 times/],
    ['players out of order', { ...start, players: start.players.toReversed() }, /clockwise order/],
    ['bad rules', { ...start, rules: { ...start.rules, tokensToWin: 3 as 4 } }, /invalid rules: tokensToWin/],
  ];
  it.each(damaged)('notices %s', (_, state, message) => expect(validateState(state).join('\n')).toMatch(message));

  it('survives things that are no state at all', () => {
    for (const junk of [null, undefined, 5, 'state', {}, [], { players: 7 }, { ...start, players: [null, null] }]) {
      expect(validateState(junk as unknown as GameState).length).toBeGreaterThan(0);
    }
  });

  it('accepts healthy states in every phase', () => {
    for (const state of [start, rolled, over]) expect(validateState(state)).toEqual([]);
    expect(legalMoves(rolled)).toHaveLength(1);
  });
});
