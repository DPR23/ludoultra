import { describe, expect, it } from 'vitest';
import { PRESETS, tournament } from './helpers';

/** Fair share is 50%. The whole 95% confidence interval has to be above it. */
describe('two players', () => {
  it.each(PRESETS)('hard beats medium (%s)', (rules) => {
    const r = tournament({ rules, players: 2, challenger: 'hard', field: 'medium', games: 300 });
    expect(r.low).toBeGreaterThan(0.5);
  });

  it.each(PRESETS)('medium beats easy (%s)', (rules) => {
    const r = tournament({ rules, players: 2, challenger: 'medium', field: 'easy', games: 200 });
    expect(r.low).toBeGreaterThan(0.6);
  });

  it('easy is no worse than random', () => {
    expect(tournament({ rules: 'quick', players: 2, challenger: 'easy', field: 'random', games: 600 }).rate).toBeGreaterThan(0.5);
  });
});
