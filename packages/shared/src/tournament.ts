/** Architecture for the coming-soon tournament mode: pure bracket logic, fully tested, no UI yet. */
export interface TournamentPlayer { id: string; name: string; seedRank: number }
/** `round` and `slot` are 0-based and match `rounds[round][slot]`. In round 0 a null player is a bye; later it is "not decided yet". */
export interface TournamentMatch { id: string; round: number; slot: number; playerIds: (string | null)[]; winnerId: string | null }
export interface Tournament {
  id: string; name: string; tableSize: 2 | 4; players: TournamentPlayer[]; rounds: TournamentMatch[][]; status: 'running' | 'complete'; championId: string | null;
}

/**
 * Seed index for every opening seat, table by table. Each step splits a seed among `tableSize` tables by snake
 * order (best with worst), so the strongest seeds can only meet late and empty places land beside the best seeds.
 */
function seatOrder(tableSize: number, roundCount: number): number[] {
  let order = [0];
  for (let round = 0; round < roundCount; round++) {
    const groups = order.length;
    order = order.flatMap((rank) =>
      Array.from({ length: tableSize }, (_, i) => (i % 2 === 0 ? i * groups + rank : (i + 1) * groups - 1 - rank)));
  }
  return order;
}

function roundsNeeded(playerCount: number, tableSize: number): number {
  let rounds = 1;
  while (tableSize ** rounds < playerCount) rounds++;
  return rounds;
}

const seated = (match: TournamentMatch): string[] => match.playerIds.filter((id) => id !== null);

/** Every opponent is known. Opening tables may have byes; later tables always fill up completely. */
function isReady(match: TournamentMatch): boolean {
  return match.round === 0 ? seated(match).length >= 2 : seated(match).length === match.playerIds.length;
}

function replaceMatch(rounds: TournamentMatch[][], changed: TournamentMatch): TournamentMatch[][] {
  return rounds.map((round, r) => (r === changed.round ? round.map((m) => (m.slot === changed.slot ? changed : m)) : round));
}

function withWinner(t: Tournament, match: TournamentMatch, winnerId: string): Tournament {
  const rounds = replaceMatch(t.rounds, { ...match, winnerId });
  const nextTable = rounds[match.round + 1]?.[Math.floor(match.slot / t.tableSize)];
  if (!nextTable) return { ...t, rounds, status: 'complete', championId: winnerId };
  const playerIds = nextTable.playerIds.map((id, seat) => (seat === match.slot % t.tableSize ? winnerId : id));
  return { ...t, rounds: replaceMatch(rounds, { ...nextTable, playerIds }) };
}

/** Single elimination, `tableSize` per table, one winner advances. Byes go to the best seeds. Throws RangeError on fewer than 2 or duplicate players. */
export function createTournament(id: string, name: string, players: TournamentPlayer[], tableSize: 2 | 4): Tournament {
  if (players.length < 2) throw new RangeError('A tournament needs at least 2 players');
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new RangeError('Every tournament player needs a unique id');

  const bySeed = [...players].sort((a, b) => a.seedRank - b.seedRank);
  const roundCount = roundsNeeded(bySeed.length, tableSize);
  const seats = seatOrder(tableSize, roundCount).map((seed) => bySeed[seed]?.id ?? null);
  const rounds = Array.from({ length: roundCount }, (_, round) =>
    Array.from({ length: tableSize ** (roundCount - 1 - round) }, (_, slot): TournamentMatch => ({
      id: `${id}-r${round}-m${slot}`,
      round,
      slot,
      playerIds: round === 0 ? seats.slice(slot * tableSize, (slot + 1) * tableSize) : Array<null>(tableSize).fill(null),
      winnerId: null,
    })));

  const fresh: Tournament = { id, name, tableSize, players: bySeed, rounds, status: 'running', championId: null };
  return rounds[0]!.reduce((t, match) => {
    const [only, ...others] = seated(match);
    return only !== undefined && others.length === 0 ? withWinner(t, match, only) : t;
  }, fresh);
}

/** Records a winner and advances them; returns the same reference when the report is invalid. */
export function reportWinner(t: Tournament, matchId: string, winnerId: string): Tournament {
  const match = playableMatches(t).find((m) => m.id === matchId);
  return match?.playerIds.includes(winnerId) ? withWinner(t, match, winnerId) : t;
}

export function playableMatches(t: Tournament): TournamentMatch[] {
  return t.rounds.flat().filter((m) => m.winnerId === null && isReady(m));
}
