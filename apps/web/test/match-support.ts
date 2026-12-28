import { chooseMove } from '@ludo/ai';
import type { Difficulty } from '@ludo/ai';
import { applyAction, createGame } from '@ludo/engine';
import type { GameAction, GameConfig, GameState, Seat, TokenId } from '@ludo/engine';
import { botRandom, dieAt } from '@ludo/shared';
import { vi } from 'vitest';
import { safeStorage } from '../src/lib/storage';
import { useMatch } from '../src/match/store';
import type { MatchController, MatchStep } from '../src/match/types';
import { DEVICE_PROFILE_KEY, createDeviceBackend } from '../src/profile/deviceBackend';
import { useProfile } from '../src/profile/store';
import { DEFAULT_SETTINGS, useSettings } from '../src/stores/settings';

/** Clean storage, default settings, and a ready device profile - what the app looks like after its loading screen. */
export async function startApp(): Promise<void> {
  // Not localStorage.clear(): safeStorage keeps a copy in memory that would bring the old data back.
  void safeStorage.removeItem(DEVICE_PROFILE_KEY);
  useSettings.setState(DEFAULT_SETTINGS);
  useMatch.getState().clear();
  useMatch.getState().discardSaved();
  const backend = createDeviceBackend();
  useProfile.setState({ status: 'ready', source: 'device', backend, profile: await backend.load() });
}

export const current = (): MatchController => {
  const { controller } = useMatch.getState();
  if (!controller) throw new Error('no match is running');
  return controller;
};

/** Stands in for the game screen: records every step and reports it as shown right away. */
export function watch(controller: MatchController): { steps: MatchStep[]; actions: () => GameAction[] } {
  const steps: MatchStep[] = [];
  controller.onStep((step) => { steps.push(step); controller.presented(step.seq); });
  return { steps, actions: () => steps.map((s) => s.action) };
}

/** Taps for every human seat: rolls, then moves the token that is furthest ahead. Deterministic on purpose. */
export function tapOnce(controller: MatchController): void {
  const { state, controllable } = controller.getSnapshot();
  if (!controllable.includes(state.turn)) return;
  if (state.phase === 'roll') controller.roll();
  if (state.phase === 'move') controller.move(furthest(state));
}

function furthest(state: GameState): TokenId {
  const { tokens } = state.players.find((p) => p.seat === state.turn)!;
  return [...state.movable].sort((a, b) => tokens[b] - tokens[a])[0]!;
}

/** Plays until `done`, tapping whenever a human is due. Fails instead of spinning when the match stalls. */
export async function playUntil(controller: MatchController, done: () => boolean): Promise<void> {
  for (let tick = 0; tick < 20_000; tick++) {
    if (done()) return;
    tapOnce(controller);
    await vi.advanceTimersByTimeAsync(1000);
  }
  throw new Error(`stalled at action ${controller.getSnapshot().state.actionCount}`);
}

export const playToResult = (controller: MatchController): Promise<void> => playUntil(controller, () => controller.getSnapshot().result !== null);

/** The check the server runs before it pays: every die comes from the seed and every bot move from the bot's own rules. */
export function verifyLog(config: GameConfig, seed: string, humans: readonly Seat[], difficulty: Difficulty, actions: readonly GameAction[]): GameState {
  let state = createGame(config);
  for (const [i, action] of actions.entries()) {
    if (action.type === 'ROLL' && action.value !== dieAt(seed, state.rollCount)) throw new Error(`action ${i}: wrong die`);
    if (action.type === 'MOVE' && !humans.includes(action.seat)) {
      const expected = chooseMove(state, difficulty, botRandom(seed, state.actionCount));
      if (action.token !== expected) throw new Error(`action ${i}: bot moved ${action.token}, expected ${expected}`);
    }
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`action ${i}: ${result.reason}`);
    state = result.state;
  }
  return state;
}
