import { applyAction, createGame, validateState } from '@ludo/engine';
import type { RulePresetId, Seat } from '@ludo/engine';
import { dieAt } from '@ludo/shared';
import { expect, it } from 'vitest';
import { unpackActions } from '../src/services/actionLog';
import { sleep, startRoomMatch, startServer, until } from './harness';

/** Matches in parallel while players drop out, reload, open second tabs and leave. Nothing may get lost or paid twice. */
it('survives unreliable players: every match ends, everybody sees the same result, the books balance', async () => {
  const server = await startServer({ timers: { reconnectGraceMs: 400, autopilotDelayMs: 3, botDelayMs: 1, hostMigrateMs: 50, emptyRoomMs: 200 } });
  const presets = ['quick', 'blitz', 'fortress', 'classic'] as const;
  const MATCHES = 8;
  await Promise.all(Array.from({ length: MATCHES }, async (_, i) => {
    const seats = (2 + (i % 3)) as 2 | 3 | 4;
    const people = i % 4 === 0 ? 1 : seats;
    let players = await startRoomMatch(server, people, { playerCount: seats, rules: presets[i % 4]! }, seats - people);
    players.forEach((p) => p.startAutoplay());
    while (!players.some((p) => p.match?.result)) {
      await sleep(10 + Math.random() * 40);
      const at = Math.floor(Math.random() * players.length);
      const p = players[at]!;
      const chance = Math.random();
      if (chance < 0.15) {
        p.close();
        await sleep(Math.random() * 100);
        players[at] = (await p.again()).startAutoplay();
      } else if (chance < 0.22) {
        players[at] = (await p.again()).startAutoplay();
        p.autoplay = false;
        setTimeout(() => p.close(), 30);
      } else if (chance < 0.225 && players.length > 1 && p.match) {
        await p.send('match:leave', { matchId: p.match.matchId });
        p.close();
        players = players.filter((x) => x !== p);
      }
    }
    await until('everybody to see the result', () => players.every((p) => p.match?.result));
    for (const p of players) expect(p.match!.state).toEqual(players[0]!.match!.state);
    players.forEach((p) => p.close());
  }));
  await until('all rooms to close', () => server.hub.stats.rooms === 0);

  const matches = await server.db.query<{ id: string; seed: string; actions: string; first_turn: Seat; rules: RulePresetId }>('SELECT * FROM matches');
  expect(matches).toHaveLength(MATCHES);
  for (const m of matches) {
    const rows = await server.db.query<{ seat: Seat; rank: number }>('SELECT seat, rank FROM match_players WHERE match_id = $1', [m.id]);
    let state = createGame({ seats: rows.map((r) => r.seat), rules: m.rules, firstTurn: m.first_turn });
    for (const action of unpackActions(m.actions)) {
      if (action.type === 'ROLL') expect(action.value).toBe(dieAt(m.seed, state.rollCount));
      const r = applyAction(state, action);
      expect(r.ok).toBe(true);
      state = r.state;
    }
    expect(state.phase).toBe('over');
    expect(validateState(state)).toEqual([]);
    for (const r of rows) expect(state.ranking[r.rank - 1]).toBe(r.seat);
  }
  // Every coin and every XP on a profile is explained by the match history.
  expect(await server.db.query(`
    SELECT p.player_id FROM profiles p LEFT JOIN (
      SELECT player_id, sum((rewards->>'coins')::int) AS coins, sum((rewards->>'xp')::int) AS xp, count(*) AS n FROM match_players WHERE player_id IS NOT NULL GROUP BY 1
    ) m USING (player_id) WHERE p.coins <> 500 + coalesce(m.coins, 0) OR p.xp <> coalesce(m.xp, 0) OR p.matches <> coalesce(m.n, 0)`)).toEqual([]);
  expect(await server.db.query('SELECT 1 FROM active_matches')).toHaveLength(0);
  await server.close();
}, 60_000);
