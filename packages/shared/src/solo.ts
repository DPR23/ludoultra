import { SEATS_FOR } from '@ludo/engine';
import type { GameConfig, RulePresetId, Seat } from '@ludo/engine';

/** The human always sits here in a solo match; every other seat is a bot. */
export const SOLO_HUMAN_SEAT: Seat = 0;

/** The exact engine config of a solo match. Browser and server must both use it, or replay verification fails. */
export function soloGameConfig(playerCount: 2 | 3 | 4, rules: RulePresetId): GameConfig {
  return { seats: [...SEATS_FOR[playerCount]], rules, firstTurn: SOLO_HUMAN_SEAT };
}
