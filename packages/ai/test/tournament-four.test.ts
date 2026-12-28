import { describe, expect, it } from 'vitest';
import { PAIRS, tournament } from './helpers';

/** Two against two shows a difference with far fewer games than one against three. Fair share is 50%. */
describe('four players', () => {
  it.each([['classic', 480], ['quick', 180]] as const)('two hard beat two medium at the same table (%s)', (rules, games) => {
    const r = tournament({ rules, players: 4, challenger: 'hard', field: 'medium', games, seatings: PAIRS });
    expect(r.low, `${r.wins} of ${r.games}`).toBeGreaterThan(0.5);
  });

  it.each(['classic', 'quick'] as const)('one medium among three easy wins far more than a fair quarter (%s)', (rules) => {
    expect(tournament({ rules, players: 4, challenger: 'medium', field: 'easy', games: 120 }).low).toBeGreaterThan(0.5);
  });
});
