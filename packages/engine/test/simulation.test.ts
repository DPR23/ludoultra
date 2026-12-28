import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME, RULE_PRESETS, SEATS_FOR, YARD, applyAction, createGame, globalCell, isSafeCell, legalMoves, replay, validateState } from '../src';
import type { DieValue, GameAction, GameConfig, GameEvent, GameState, RulePresetId, Seat, TokenId } from '../src';
import { deepFreeze } from './helpers';

const presets = Object.keys(RULE_PRESETS) as RulePresetId[];
const playerCounts = [2, 3, 4] as const;
const MAX_ACTIONS = 20_000;

/** mulberry32: a failing game can be replayed from its number alone. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomAction(state: GameState, random: () => number, leaveChance: number): GameAction {
  const playing = state.players.filter((p) => p.status === 'playing');
  if (random() < leaveChance) return { type: 'FORFEIT', seat: playing[Math.floor(random() * playing.length)]!.seat };
  if (state.phase === 'roll') return { type: 'ROLL', seat: state.turn, value: (1 + Math.floor(random() * 6)) as DieValue };
  return { type: 'MOVE', seat: state.turn, token: state.movable[Math.floor(random() * state.movable.length)]! };
}

const total = (state: GameState, pick: (p: GameState['players'][number]) => number) => state.players.reduce((n, p) => n + pick(p), 0);
const count = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type).length;

/** Facts about one step that must hold in every game, whatever was played. Returns what is wrong. */
function stepProblems(before: GameState, action: GameAction, after: GameState, events: GameEvent[]): string[] {
  const problems = validateState(after);
  const check = (ok: boolean, message: string) => { if (!ok) problems.push(message); };
  check(after.actionCount === before.actionCount + 1, 'actionCount must grow by one');
  check(after.rollCount === before.rollCount + (action.type === 'ROLL' ? 1 : 0), 'rollCount must follow rolls');
  check(count(events, 'EXTRA_TURN') <= 1, 'extra rolls must be combined');
  check(count(events, 'TURN_PASSED') === after.turnNumber - before.turnNumber, 'turnNumber must follow TURN_PASSED');
  check((after.turn !== before.turn) === (count(events, 'TURN_PASSED') === 1), 'the turn moves exactly when TURN_PASSED says so');
  check((after.phase === 'over') === (count(events, 'GAME_OVER') === 1), 'GAME_OVER must mark the end');
  check(after.ranking.slice(0, before.ranking.length).join() === before.ranking.join(), 'places already taken never change');

  const captures = events.filter((e) => e.type === 'TOKEN_CAPTURED');
  check(total(after, (p) => p.stats.captures) - total(before, (p) => p.stats.captures) === captures.length, 'captures must be counted');
  for (const p of after.players) {
    const old = before.players.find((o) => o.seat === p.seat)!;
    p.tokens.forEach((steps, i) => {
      const was = old.tokens[i]!;
      if (steps >= was) return;
      const captured = captures.some((c) => c.victimSeat === p.seat && c.victimToken === i);
      const left = action.type === 'FORFEIT' && action.seat === p.seat;
      check(steps === YARD && was !== HOME && (captured || left), `seat ${p.seat} token ${i} went back from ${was} to ${steps}`);
    });
  }
  if (action.type === 'MOVE') {
    const mover = after.players.find((p) => p.seat === action.seat)!;
    const cell = globalCell(mover.seat, mover.tokens[action.token]);
    if (cell !== null && !isSafeCell(cell, after.rules)) {
      const sharing = after.players.some((p) => p.seat !== mover.seat && p.tokens.some((s) => globalCell(p.seat, s) === cell));
      check(!sharing, 'two colours share an unsafe square');
    }
    check(legalMoves(before).some((m) => m.token === action.token && m.captures.length === captures.length), 'the preview must match the move');
  }
  return problems;
}

function simulate(config: GameConfig, seed: number, leaveChance = 0): { state: GameState; actions: GameAction[]; events: GameEvent[] } {
  const random = seeded(seed);
  let state = deepFreeze(createGame(config));
  const actions: GameAction[] = [];
  const log: GameEvent[] = [];
  while (state.phase !== 'over') {
    if (actions.length >= MAX_ACTIONS) throw new Error(`game ${seed} did not end`);
    const action = randomAction(state, random, leaveChance);
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`game ${seed}: legal action refused (${result.reason})`);
    const problems = stepProblems(state, action, result.state, result.events);
    if (problems.length > 0) throw new Error(`game ${seed}, action ${actions.length} ${JSON.stringify(action)}: ${problems.join('; ')}`);
    actions.push(action);
    log.push(...result.events);
    state = deepFreeze(result.state);
  }
  return { state, actions, events: log };
}

describe('complete games', () => {
  const combinations = presets.flatMap((rules) => playerCounts.map((players) => ({ rules, players })));

  it.each(combinations)('$rules with $players players: always healthy, always ends, replays exactly', ({ rules, players }) => {
    const config: GameConfig = { seats: [...SEATS_FOR[players]], rules };
    for (let seed = 1; seed <= 25; seed++) {
      const { state, actions, events } = simulate(config, seed);
      expect(state.ranking).toHaveLength(players);
      expect(new Set(state.ranking).size).toBe(players);
      expect(state.players.filter((p) => p.status === 'finished')).toHaveLength(players - 1);
      expect(events.at(-1)).toEqual({ type: 'GAME_OVER', ranking: state.ranking });
      const finishers = events.flatMap((e) => (e.type === 'PLAYER_FINISHED' ? [e.seat] : []));
      expect(state.ranking.slice(0, -1)).toEqual(finishers);
      expect(replay(config, actions)).toEqual({ ok: true, state });
    }
  });

  it('stay healthy when players leave at random moments', () => {
    let forfeits = 0;
    for (const { rules, players } of combinations) {
      for (let seed = 1; seed <= 20; seed++) {
        const { state } = simulate({ seats: [...SEATS_FOR[players]], rules }, seed, 0.01);
        const left = state.players.filter((p) => p.status === 'forfeited').map((p) => p.seat);
        forfeits += left.length;
        expect([...state.ranking.slice(players - left.length)].sort()).toEqual(left);
      }
    }
    expect(forfeits).toBeGreaterThan(50);
  });

  it('hold for any mix of seats and rules, not only the presets', () => {
    const seats = fc.shuffledSubarray<Seat>([0, 1, 2, 3], { minLength: 2, maxLength: 4 });
    const rules = fc.record({
      tokensToWin: fc.constantFrom(1, 2, 4), tokensOutAtStart: fc.constantFrom(0, 1, 4), starsAreSafe: fc.boolean(),
      extraTurnOnCapture: fc.boolean(), extraTurnOnHome: fc.boolean(), threeSixesForfeit: fc.boolean(), blockades: fc.boolean(),
    });
    fc.assert(fc.property(seats, rules, fc.nat(), fc.constantFrom(0, 0.005), (s, r, seed, leaveChance) => {
      expect(simulate({ seats: s, rules: r }, seed, leaveChance).state.phase).toBe('over');
    }), { numRuns: 60 });
  });
});

describe('random but legal log prefixes', () => {
  it('an arbitrary list of choices never leaves the rails', () => {
    const choices = fc.array(fc.tuple(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 0, max: 3 })), { maxLength: 250 });
    fc.assert(fc.property(fc.constantFrom(...presets), choices, (rules, picks) => {
      let state = createGame({ seats: [0, 1, 2, 3], rules });
      for (const [value, pick] of picks) {
        if (state.phase === 'over') return;
        const token = state.movable[pick % Math.max(1, state.movable.length)] ?? (0 as TokenId);
        const action: GameAction = state.phase === 'roll'
          ? { type: 'ROLL', seat: state.turn, value: value as DieValue } : { type: 'MOVE', seat: state.turn, token };
        const result = applyAction(state, action);
        expect(result.ok).toBe(true);
        expect(validateState(result.state)).toEqual([]);
        state = result.state;
      }
    }), { numRuns: 80 });
  });
});
