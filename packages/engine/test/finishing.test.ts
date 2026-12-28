import { describe, expect, it } from 'vitest';
import { HOME, applyAction } from '../src';
import type { GameState, Seat } from '../src';
import type { Tokens } from './helpers';
import { find, forfeit, player, position, roll, rollAndMove, stepsAt, tokensOf, types } from './helpers';

const almost: Tokens = [HOME, HOME, HOME, 55];

describe('finishing', () => {
  it('ends a two-player game as soon as one is done', () => {
    const { state, events } = rollAndMove(position({ tokens: { 0: almost } }), 1, 3);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TOKEN_HOME', 'PLAYER_FINISHED', 'GAME_OVER']);
    expect(find(events, 'PLAYER_FINISHED').rank).toBe(1);
    expect(state).toMatchObject({ phase: 'over', ranking: [0, 2], die: null, movable: [] });
    expect(player(state, 0).status).toBe('finished');
  });

  it('ends the turn even after a six', () => {
    const { state, events } = rollAndMove(position({ players: 3, tokens: { 0: [HOME, HOME, HOME, 50] } }), 6, 3);
    expect(types(events)).toEqual(['TOKEN_MOVED', 'TOKEN_HOME', 'PLAYER_FINISHED', 'TURN_PASSED']);
    expect(state).toMatchObject({ turn: 1, phase: 'roll', sixStreak: 0, ranking: [0] });
  });

  it('lets the others play on for places until one is left', () => {
    let state = position({ players: 4, turn: 2, tokens: { 0: almost, 1: almost, 2: almost } });
    state = rollAndMove(state, 1, 3).state;
    expect(state).toMatchObject({ turn: 3, ranking: [2], phase: 'roll' });
    state = roll(state, 1).state;
    state = rollAndMove(state, 1, 3).state;
    const last = rollAndMove(state, 1, 3);
    expect(find(last.events, 'PLAYER_FINISHED')).toEqual({ type: 'PLAYER_FINISHED', seat: 1, rank: 3 });
    expect(find(last.events, 'GAME_OVER').ranking).toEqual([2, 0, 1, 3]);
    expect(last.state.ranking).toEqual([2, 0, 1, 3]);
  });

  it.each([['quick', [HOME, 55, 3, -1]], ['blitz', [55, 10, 3, 0]]] as ['quick' | 'blitz', Tokens][])('%s needs fewer tokens home', (rules, tokens) => {
    const token = tokens.indexOf(55) as 0 | 1;
    const { state } = rollAndMove(position({ rules, tokens: { 0: tokens } }), 1, token);
    expect(state).toMatchObject({ phase: 'over', ranking: [0, 2] });
  });

  it('leftover tokens of a finished player can be captured without touching their record', () => {
    const start = position({ players: 3, rules: 'blitz', tokens: { 0: [55, 20, 3, 0], 1: [stepsAt(1, 18), 0, 0, 0] } });
    const finished = rollAndMove(start, 1, 0).state;
    const { state, events } = rollAndMove(finished, 2, 0);
    expect(find(events, 'TOKEN_CAPTURED')).toMatchObject({ victimSeat: 0, victimToken: 1 });
    expect(tokensOf(state, 0)).toEqual([HOME, -1, 3, 0]);
    expect(player(state, 0).stats.timesCaptured).toBe(0);
    expect(player(state, 1).stats.captures).toBe(1);
  });
});

describe('forfeiting', () => {
  it('on their own turn, before rolling: passes the turn', () => {
    const { state, events } = forfeit(position({ players: 3, tokens: { 0: [5, 52, HOME, -1] } }), 0);
    expect(events).toEqual([{ type: 'PLAYER_FORFEITED', seat: 0 }, { type: 'TURN_PASSED', from: 0, to: 1, reason: 'forfeit' }]);
    expect(tokensOf(state, 0)).toEqual([-1, -1, HOME, -1]);
    expect(player(state, 0).status).toBe('forfeited');
    expect(state.ranking).toEqual([]);
  });

  it('on their own turn, with a die waiting: the die is dropped', () => {
    const rolled = roll(position({ players: 3 }), 6).state;
    expect(forfeit(rolled, 0).state).toMatchObject({ turn: 1, phase: 'roll', die: null, movable: [], sixStreak: 0 });
  });

  it('on somebody else\'s turn: that turn goes on untouched', () => {
    const waiting = position({ players: 3, tokens: { 1: [4, -1, -1, -1] } });
    expect(forfeit(waiting, 1).events).toEqual([{ type: 'PLAYER_FORFEITED', seat: 1 }]);
    expect(forfeit(waiting, 1).state).toMatchObject({ turn: 0, phase: 'roll', turnNumber: 1 });
    const rolled = roll(waiting, 6).state;
    expect(forfeit(rolled, 2).state).toMatchObject({ turn: 0, phase: 'move', die: 6, movable: [0, 1, 2, 3], sixStreak: 1 });
  });

  it('ends a two-player game in favour of the one who stayed', () => {
    for (const seat of [0, 2] as Seat[]) {
      const { state, events } = forfeit(position(), seat);
      expect(types(events)).toEqual(['PLAYER_FORFEITED', 'GAME_OVER']);
      expect(state).toMatchObject({ phase: 'over', ranking: seat === 0 ? [2, 0] : [0, 2] });
    }
  });

  it('ranks later leavers above earlier ones, below everybody who stayed', () => {
    let state = position({ players: 4, tokens: { 0: almost } });
    state = forfeit(state, 3).state;
    state = rollAndMove(state, 1, 3).state;
    state = forfeit(state, 1).state;
    expect(state).toMatchObject({ phase: 'over', ranking: [0, 2, 1, 3] });

    const everyoneLeft = [0, 3, 1].reduce<GameState>((s, seat) => forfeit(s, seat as Seat).state, position({ players: 4 }));
    expect(everyoneLeft.ranking).toEqual([2, 1, 3, 0]);
  });

  it('remembers the order through serialisation', () => {
    const saved = JSON.parse(JSON.stringify(forfeit(forfeit(position({ players: 4 }), 2).state, 0).state)) as GameState;
    expect(forfeit(saved, 3).state.ranking).toEqual([1, 3, 0, 2]);
  });

  it('is refused after finishing, after leaving and after the game', () => {
    const finished = rollAndMove(position({ players: 3, tokens: { 0: almost } }), 1, 3).state;
    expect(applyAction(finished, { type: 'FORFEIT', seat: 0 })).toMatchObject({ ok: false, reason: 'seat-not-playing' });
    const left = forfeit(position({ players: 3 }), 1).state;
    expect(applyAction(left, { type: 'FORFEIT', seat: 1 })).toMatchObject({ ok: false, reason: 'seat-not-playing' });
    expect(applyAction(forfeit(left, 2).state, { type: 'FORFEIT', seat: 0 })).toMatchObject({ ok: false, reason: 'game-over' });
  });
});
