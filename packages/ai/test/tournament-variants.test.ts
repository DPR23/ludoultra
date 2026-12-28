import { expect, it } from 'vitest';
import { PAIRS, tournament } from './helpers';

it.each([['blitz', 120], ['fortress', 480]] as const)('four players: two hard beat two medium at the same table (%s)', (rules, games) => {
  const r = tournament({ rules, players: 4, challenger: 'hard', field: 'medium', games, seatings: PAIRS });
  expect(r.low, `${r.wins} of ${r.games}`).toBeGreaterThan(0.5);
});

it('three players: one hard wins more than a fair third', () => {
  expect(tournament({ rules: 'quick', players: 3, challenger: 'hard', field: 'medium', games: 450 }).low).toBeGreaterThan(1 / 3);
});
