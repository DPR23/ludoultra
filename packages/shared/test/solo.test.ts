import { RULE_PRESETS, createGame } from '@ludo/engine';
import type { RulePresetId } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { SOLO_HUMAN_SEAT, soloGameConfig } from '../src';

describe('soloGameConfig', () => {
  it.each([[2, [0, 2]], [3, [0, 1, 2]], [4, [0, 1, 2, 3]]] as const)('%i players: the human sits at seat 0 and starts', (playerCount, seats) => {
    for (const rules of Object.keys(RULE_PRESETS) as RulePresetId[]) {
      const config = soloGameConfig(playerCount, rules);
      expect(config).toEqual({ seats, rules, firstTurn: 0 });
      const state = createGame(config);
      expect(state.turn).toBe(SOLO_HUMAN_SEAT);
      expect(state.rules).toEqual(RULE_PRESETS[rules]);
    }
  });

  it('hands out a fresh seat list every time', () => {
    soloGameConfig(4, 'classic').seats.pop();
    expect(soloGameConfig(4, 'classic').seats).toHaveLength(4);
  });
});
