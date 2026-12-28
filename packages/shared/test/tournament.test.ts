import { describe, expect, it } from 'vitest';
import { createTournament, playableMatches, reportWinner } from '../src';
import type { Tournament, TournamentMatch, TournamentPlayer } from '../src';

const field = (count: number): TournamentPlayer[] => Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}`, seedRank: i + 1 }));
const create = (count: number, tableSize: 2 | 4) => createTournament('cup', 'Cup', field(count), tableSize);
const seedOf = (id: string): number => Number(id.slice(1));
const seated = (m: TournamentMatch): string[] => m.playerIds.filter((id) => id !== null);

function playOut(t: Tournament, pick: (ids: string[]) => string): Tournament {
  let current = t;
  for (let guard = 0; guard < 1000; guard++) {
    const [match] = playableMatches(current);
    if (!match) return current;
    current = reportWinner(current, match.id, pick(seated(match)));
  }
  throw new Error('tournament did not end');
}
const bestSeed = (ids: string[]): string => ids.toSorted((a, b) => seedOf(a) - seedOf(b))[0]!;

describe('bracket', () => {
  it('pairs eight players the usual way', () => {
    const t = create(8, 2);
    expect(t.rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(t.rounds[0]!.map((m) => m.playerIds)).toEqual([['p1', 'p8'], ['p4', 'p5'], ['p2', 'p7'], ['p3', 'p6']]);
    expect(t.rounds[1]!.every((m) => m.playerIds.every((id) => id === null))).toBe(true);
    expect(t).toMatchObject({ id: 'cup', name: 'Cup', tableSize: 2, status: 'running', championId: null });
  });

  it('gives byes to the best seeds and moves them on at once', () => {
    const t = create(5, 2);
    expect(t.rounds[0]!.filter((m) => m.winnerId !== null).map((m) => m.winnerId).sort()).toEqual(['p1', 'p2', 'p3']);
    expect(playableMatches(t).map(seated)).toEqual([['p4', 'p5'], ['p2', 'p3']]);
  });

  it('seats sixteen players at four tables of four, spreading the favourites', () => {
    const t = create(16, 4);
    expect(t.rounds.map((r) => r.length)).toEqual([4, 1]);
    for (const [i, match] of t.rounds[0]!.entries()) expect(match.playerIds).toContain(`p${i + 1}`);
    expect(playableMatches(t)).toHaveLength(4);
  });

  it('one full table is already the final', () => {
    const t = create(3, 4);
    expect(t.rounds).toHaveLength(1);
    expect(reportWinner(t, t.rounds[0]![0]!.id, 'p3')).toMatchObject({ status: 'complete', championId: 'p3' });
  });

  it('orders by seed rank, not by the order of entry', () => {
    const shuffled = [3, 1, 4, 2].map((n) => field(4)[n - 1]!);
    expect(createTournament('cup', 'Cup', shuffled, 2).rounds).toEqual(create(4, 2).rounds);
  });

  it.each([2, 4] as const)('works for any field from 2 to 40 players, table size %i', (tableSize) => {
    for (let count = 2; count <= 40; count++) {
      const t = create(count, tableSize);
      const opening = t.rounds[0]!;
      expect(opening.flatMap(seated).sort()).toEqual(field(count).map((p) => p.id).sort());
      const byes = opening.filter((m) => seated(m).length === 1).map((m) => seedOf(m.winnerId!)).sort((a, b) => a - b);
      expect(byes).toEqual(byes.map((_, i) => i + 1));

      const done = playOut(t, bestSeed);
      expect(done).toMatchObject({ status: 'complete', championId: 'p1' });
      expect(playableMatches(done)).toEqual([]);
      expect(done.rounds.flat().every((m) => m.winnerId !== null && m.playerIds.includes(m.winnerId))).toBe(true);
      const final = done.rounds.at(-1)![0]!;
      expect(seated(final)).toContain('p2');
      expect(playOut(t, (ids) => ids.at(-1)!).status).toBe('complete');
    }
  });

  it.each([[0], [1]])('refuses %i players', (count) => expect(() => create(count, 2)).toThrow(RangeError));
  it('refuses the same player twice', () => {
    expect(() => createTournament('cup', 'Cup', [...field(2), field(1)[0]!], 2)).toThrow(RangeError);
  });
});

describe('reporting winners', () => {
  const t = create(8, 2);
  const [first] = playableMatches(t);

  it('puts the winner into the right seat of the next round', () => {
    const next = reportWinner(t, first!.id, 'p8');
    expect(next.rounds[0]![0]!.winnerId).toBe('p8');
    expect(next.rounds[1]![0]!.playerIds).toEqual(['p8', null]);
    expect(playableMatches(next)).toHaveLength(3);
    expect(t.rounds[0]![0]!.winnerId).toBeNull();
  });

  it('returns the very same tournament for an invalid report', () => {
    const decided = reportWinner(t, first!.id, 'p1');
    expect(reportWinner(t, 'nope', 'p1')).toBe(t);
    expect(reportWinner(t, first!.id, 'p2')).toBe(t);
    expect(reportWinner(t, t.rounds[1]![0]!.id, 'p1')).toBe(t);
    expect(reportWinner(decided, first!.id, 'p1')).toBe(decided);
    expect(reportWinner(decided, first!.id, 'p8')).toBe(decided);
    const done = playOut(t, bestSeed);
    expect(reportWinner(done, done.rounds.at(-1)![0]!.id, 'p2')).toBe(done);
  });
});
