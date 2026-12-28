import { createGame } from '@ludo/engine';
import type { GameState, PlayerState, Seat, TokenId } from '@ludo/engine';
import { dieAt } from '@ludo/shared';
import type { ReactionId } from '@ludo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalMatchController } from '../src/match/LocalMatchController';
import type { LocalMatchHooks } from '../src/match/LocalMatchController';
import { botReactionTo } from '../src/match/bots';
import { PRESENTATION_TIMEOUT_MS, PresentationGate, thinkTime } from '../src/match/pacing';
import { createSetup } from '../src/match/setup';
import type { LocalMatchRequest } from '../src/match/setup';
import type { MatchStep } from '../src/match/types';
import { DEFAULT_SETTINGS, useSettings } from '../src/stores/settings';

const solo: LocalMatchRequest = { mode: 'solo', config: { playerCount: 2, rules: 'classic', difficulty: 'easy' } };
const LONG_THINK = 2000;

/** First seed whose dice start with the wanted numbers. */
function seedFor(...wanted: number[]): string {
  for (let i = 0; ; i++) if (wanted.every((value, n) => dieAt(`seed-${i}`, n) === value)) return `seed-${i}`;
}

function hooks(): LocalMatchHooks {
  return { save: vi.fn(), forget: vi.fn(), claimRewards: vi.fn(async () => null), rematch: vi.fn() };
}

function open(seed: string, options: { request?: LocalMatchRequest; tokens?: Partial<Record<Seat, PlayerState['tokens']>>; turn?: Seat; hooks?: LocalMatchHooks; random?: () => number } = {}) {
  const setup = createSetup('m1', seed, options.request ?? solo, null);
  const fresh = createGame(setup.gameConfig);
  const state: GameState = {
    ...fresh, turn: options.turn ?? fresh.turn, players: fresh.players.map((p) => ({ ...p, tokens: options.tokens?.[p.seat] ?? p.tokens })),
  };
  const controller = new LocalMatchController(setup, options.hooks ?? hooks(), { state, actions: [], elapsedMs: 0 }, options.random ?? (() => 0.99));
  const steps: MatchStep[] = [];
  controller.onStep((s) => steps.push(s));
  const state$ = () => controller.getSnapshot().state;
  return { controller, steps, state: state$ };
}

beforeEach(() => { vi.useFakeTimers(); useSettings.setState(DEFAULT_SETTINGS); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('intents', () => {
  it('roll and move for the human, with dice from the seed', () => {
    const seed = seedFor(6, 3);
    const { controller, steps, state } = open(seed);
    controller.move(0);
    expect(steps).toEqual([]);
    controller.roll();
    controller.roll();
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ seq: 1, action: { type: 'ROLL', seat: 0, value: 6 }, before: { phase: 'roll' }, after: { phase: 'move' } });
    controller.move(7 as TokenId);
    controller.move(2);
    expect(state().players[0]!.tokens).toEqual([-1, -1, 0, -1]);
    controller.roll();
    expect(steps[2]!.action).toMatchObject({ value: 3 });
  });

  it('are ignored on a bot turn and after leaving', () => {
    const { controller, steps } = open(seedFor(1), { turn: 2 });
    controller.roll();
    controller.move(0);
    expect(steps).toEqual([]);
    const other = open(seedFor(1));
    other.controller.leave();
    other.controller.roll();
    other.controller.rematch();
    other.controller.react('hello');
    expect(other.steps).toEqual([]);
  });
});

describe('bot pacing', () => {
  it('waits until the last step was shown, then thinks for a moment', async () => {
    const { controller, steps } = open(seedFor(1, 1));
    controller.roll();
    await vi.advanceTimersByTimeAsync(PRESENTATION_TIMEOUT_MS - 100);
    expect(steps).toHaveLength(1);
    controller.presented(1);
    expect(steps).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(LONG_THINK);
    expect(steps).toHaveLength(2);
    expect(steps[1]!.action).toMatchObject({ type: 'ROLL', seat: 2 });
  });

  it('goes on by itself when nobody ever reports back', async () => {
    const { controller, steps } = open(seedFor(1, 1));
    controller.roll();
    await vi.advanceTimersByTimeAsync(PRESENTATION_TIMEOUT_MS + LONG_THINK);
    expect(steps).toHaveLength(2);
  });

  it('does not count reports of old, impossible or future steps', async () => {
    const { controller, steps } = open(seedFor(1, 1, 1, 1));
    controller.presented(999);
    controller.roll();
    controller.presented(0);
    controller.presented(NaN);
    await vi.advanceTimersByTimeAsync(PRESENTATION_TIMEOUT_MS - 100);
    expect(steps).toHaveLength(1);
  });

  it('thinks longer about a real choice, and follows the speed setting', () => {
    const roll = createGame({ seats: [0, 2] });
    const forced: GameState = { ...roll, phase: 'move', die: 6, movable: [1] };
    const choice: GameState = { ...forced, movable: [0, 1] };
    const half = () => 0.5;
    expect(thinkTime(choice, 'normal', half)).toBeGreaterThan(thinkTime(forced, 'normal', half));
    expect(thinkTime(roll, 'relaxed', half)).toBeGreaterThan(thinkTime(roll, 'normal', half));
    expect(thinkTime(roll, 'fast', half)).toBeLessThan(thinkTime(roll, 'normal', half));
  });

  it('a gate runs cancelled work never and other work once', async () => {
    const gate = new PresentationGate(0);
    const [kept, cancelled] = [vi.fn(), vi.fn()];
    gate.after(1, 10, kept);
    gate.after(1, 10, cancelled)();
    gate.shown(1);
    gate.shown(1);
    await vi.advanceTimersByTimeAsync(PRESENTATION_TIMEOUT_MS * 3);
    expect(kept).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe('automatic moves', () => {
  const settle = async (controller: LocalMatchController) => {
    controller.presented(controller.getSnapshot().state.actionCount);
    await vi.advanceTimersByTimeAsync(LONG_THINK);
  };

  it('plays the only legal move after a beat', async () => {
    const { controller, steps } = open(seedFor(3), { tokens: { 0: [5, -1, -1, -1] } });
    controller.roll();
    expect(steps).toHaveLength(1);
    await settle(controller);
    expect(steps[1]!.action).toEqual({ type: 'MOVE', seat: 0, token: 0 });
  });

  it('picks for the player when every choice is the same', async () => {
    const { controller, steps } = open(seedFor(6));
    controller.roll();
    await settle(controller);
    expect(steps[1]!.action).toEqual({ type: 'MOVE', seat: 0, token: 0 });
  });

  it('leaves real choices to the player', async () => {
    const { controller, steps } = open(seedFor(6), { tokens: { 0: [5, -1, -1, -1] } });
    controller.roll();
    await settle(controller);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(steps).toHaveLength(1);
  });

  it('does nothing when switched off, and starts when switched on', async () => {
    useSettings.getState().set({ autoMove: false });
    const { controller, steps } = open(seedFor(3), { tokens: { 0: [5, -1, -1, -1] } });
    controller.roll();
    await settle(controller);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(steps).toHaveLength(1);
    useSettings.getState().set({ autoMove: true });
    await vi.advanceTimersByTimeAsync(LONG_THINK);
    expect(steps).toHaveLength(2);
  });

  it('never moves twice when the player was faster', async () => {
    const { controller, steps } = open(seedFor(6, 6), { tokens: { 0: [5, 5, 5, 5] } });
    controller.roll();
    controller.presented(1);
    controller.move(3);
    await vi.advanceTimersByTimeAsync(LONG_THINK);
    expect(steps.map((s) => s.action.type)).toEqual(['ROLL', 'MOVE']);
  });
});

describe('listeners', () => {
  it('get a stable snapshot until something changes', () => {
    const { controller } = open(seedFor(6));
    const { getSnapshot, subscribe } = controller;
    const changed = vi.fn();
    const stop = subscribe(changed);
    const before = getSnapshot();
    expect(getSnapshot()).toBe(before);
    controller.roll();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(getSnapshot()).not.toBe(before);
    stop();
    controller.move(0);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('all see the steps in order, even when one of them answers at once', () => {
    const { controller } = open(seedFor(6, 6));
    controller.onStep((s) => { if (s.after.phase === 'move') controller.move(s.after.movable[0]!); });
    const seen: number[] = [];
    controller.onStep((s) => seen.push(s.seq));
    controller.roll();
    expect(seen).toEqual([1, 2]);
  });

  it('cannot stall the match by throwing', async () => {
    const { controller, state } = open(seedFor(1, 1));
    const off = controller.onStep(() => { throw new Error('broken screen'); });
    expect(() => controller.roll()).toThrow('broken screen');
    off();
    await vi.advanceTimersByTimeAsync(PRESENTATION_TIMEOUT_MS + LONG_THINK);
    expect(state().actionCount).toBeGreaterThan(1);
  });
});

describe('lifecycle', () => {
  it('saves at the start and after every step, with the complete log', () => {
    const spies = hooks();
    const { controller } = open(seedFor(6), { hooks: spies });
    expect(spies.save).toHaveBeenCalledTimes(1);
    controller.roll();
    controller.move(1);
    expect(spies.save).toHaveBeenCalledTimes(3);
    expect(vi.mocked(spies.save).mock.lastCall![0]).toMatchObject([{ type: 'ROLL' }, { type: 'MOVE', token: 1 }]);
  });

  it('dispose stops every timer but keeps the save; leave forgets it', async () => {
    const spies = hooks();
    const { controller, steps } = open(seedFor(1), { hooks: spies });
    controller.roll();
    controller.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(steps).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(spies.forget).not.toHaveBeenCalled();

    const left = hooks();
    open(seedFor(1), { hooks: left }).controller.leave();
    expect(left.forget).toHaveBeenCalledTimes(1);
  });
});

describe('reactions', () => {
  it('echo from the human seat', () => {
    const { controller } = open(seedFor(1));
    const heard: { seat: Seat; reaction: ReactionId }[] = [];
    controller.onReaction((r) => heard.push(r));
    controller.react('good-luck');
    expect(heard).toEqual([expect.objectContaining({ seat: 0, reaction: 'good-luck' })]);
  });

  it('bots answer a capture once the screen has shown it, but not twice in a row', async () => {
    // Red captures yellow on square 10, then again on 12.
    const { controller } = open(seedFor(4, 2), { tokens: { 0: [6, 20, -1, -1], 2: [36, 38, -1, -1] }, random: () => 0 });
    const heard = vi.fn();
    controller.onReaction(heard);
    controller.roll();
    controller.move(0);
    expect(controller.getSnapshot().state.players[0]!.stats.captures).toBe(1);
    expect(heard).not.toHaveBeenCalled();
    controller.presented(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0]![0]).toMatchObject({ seat: 2 });
    controller.roll();
    controller.move(0);
    controller.presented(4);
    await vi.advanceTimersByTimeAsync(1000);
    expect(controller.getSnapshot().state.players[0]!.stats.captures).toBe(2);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('come only from bots, and only sometimes', () => {
    const seats = createSetup('m', 's', { mode: 'solo', config: { playerCount: 3, rules: 'classic', difficulty: 'easy' } }, null).seats;
    const captured = (seat: Seat, victimSeat: Seat) => [{ type: 'TOKEN_CAPTURED', seat, token: 0, victimSeat, victimToken: 0, victimFrom: 3 }] as const;
    expect(botReactionTo(captured(0, 1), seats, () => 0)).toMatchObject({ seat: 1 });
    expect(botReactionTo(captured(2, 0), seats, () => 0)).toMatchObject({ seat: 2 });
    expect(botReactionTo(captured(0, 1), seats, () => 0.9)).toBeNull();
    expect(botReactionTo([{ type: 'PLAYER_FINISHED', seat: 1, rank: 1 }], seats, () => 0)).toMatchObject({ seat: 2 });
    expect(botReactionTo([{ type: 'THREE_SIXES', seat: 0 }], seats, () => 0)).toBeNull();
  });
});
