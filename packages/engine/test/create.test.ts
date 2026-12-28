import { describe, expect, it } from 'vitest';
import { RULE_PRESETS, SEATS_FOR, createGame, resolveRules, validateState } from '../src';
import type { GameConfig, RulePresetId, Seat } from '../src';

const presets = Object.keys(RULE_PRESETS) as RulePresetId[];

describe('createGame', () => {
  it('starts a classic game: everyone in the yard, first seat to roll', () => {
    const state = createGame({ seats: [0, 1, 2, 3] });
    expect(state).toMatchObject({
      version: 1, rules: RULE_PRESETS.classic, turn: 0, phase: 'roll', die: null, movable: [], sixStreak: 0, ranking: [], rollCount: 0, actionCount: 0,
    });
    expect(state.players.map((p) => p.color)).toEqual(['red', 'green', 'yellow', 'blue']);
    expect(state.players.every((p) => p.tokens.every((s) => s === -1) && p.status === 'playing')).toBe(true);
  });

  it.each([2, 3, 4] as const)('seats %i players clockwise', (count) => {
    const state = createGame({ seats: [...SEATS_FOR[count]].reverse() });
    expect(state.players.map((p) => p.seat)).toEqual(SEATS_FOR[count]);
  });

  it('puts two players on opposite corners', () => expect(SEATS_FOR[2]).toEqual([0, 2]));

  it.each(presets)('%s: puts the promised number of tokens on the start square', (rules) => {
    const state = createGame({ seats: [0, 2], rules });
    for (const p of state.players) expect(p.tokens.filter((s) => s === 0)).toHaveLength(RULE_PRESETS[rules].tokensOutAtStart);
    expect(validateState(state)).toEqual([]);
  });

  it('honours firstTurn and otherwise lets the first listed seat start', () => {
    expect(createGame({ seats: [0, 1, 2], firstTurn: 2 }).turn).toBe(2);
    expect(createGame({ seats: [3, 1] }).turn).toBe(3);
  });

  const bad: [string, GameConfig][] = [
    ['one player', { seats: [0] }],
    ['no players', { seats: [] }],
    ['five players', { seats: [0, 1, 2, 3, 0] }],
    ['a duplicate seat', { seats: [0, 0] }],
    ['a seat off the board', { seats: [0, 4 as Seat] }],
    ['a fractional seat', { seats: [0, 1.5 as Seat] }],
    ['a first turn for an absent seat', { seats: [0, 2], firstTurn: 1 }],
    ['an unknown preset', { seats: [0, 2], rules: 'toString' as RulePresetId }],
    ['an impossible rule', { seats: [0, 2], rules: { tokensToWin: 3 as 4 } }],
    ['a rule of the wrong type', { seats: [0, 2], rules: { blockades: 'yes' as unknown as boolean } }],
  ];
  it.each(bad)('throws RangeError for %s', (_, config) => expect(() => createGame(config)).toThrow(RangeError));
});

describe('resolveRules', () => {
  it('fills the gaps of a partial rule set from classic', () => {
    expect(resolveRules({ blockades: true, starsAreSafe: undefined })).toEqual({ ...RULE_PRESETS.classic, blockades: true });
    expect(resolveRules()).toEqual(RULE_PRESETS.classic);
  });

  it('never hands out the shared preset object itself', () => expect(resolveRules('quick')).not.toBe(RULE_PRESETS.quick));
});
