import { chooseMove } from '@ludo/ai';
import type { Difficulty } from '@ludo/ai';
import { applyAction, createGame } from '@ludo/engine';
import type { DieValue, GameAction, RulePresetId } from '@ludo/engine';
import { SOLO_HUMAN_SEAT, botRandom, dieAt, soloGameConfig } from '@ludo/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { packActions, unpackActions } from '../src/services/actionLog';
import type { LudoServer } from '../src/server';
import { guest, rest, startServer } from './harness';

let server: LudoServer;
beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());

type Setup = { playerCount: 2 | 3 | 4; rules: RulePresetId; difficulty: Difficulty };

/** Plays a solo match the way the browser does. */
function honestLog(setup: Setup, seed: string): GameAction[] {
  let state = createGame(soloGameConfig(setup.playerCount, setup.rules));
  const log: GameAction[] = [];
  while (state.phase !== 'over') {
    const seat = state.turn;
    const action: GameAction = state.phase === 'roll'
      ? { type: 'ROLL', seat, value: dieAt(seed, state.rollCount) }
      : { type: 'MOVE', seat, token: seat === SOLO_HUMAN_SEAT ? state.movable.at(-1)! : chooseMove(state, setup.difficulty, botRandom(seed, state.actionCount)) };
    const r = applyAction(state, action);
    if (!r.ok) throw new Error(r.reason);
    log.push(action);
    state = r.state;
  }
  return log;
}

async function begin(setup: Setup = { playerCount: 2, rules: 'blitz', difficulty: 'medium' }, on: LudoServer = server) {
  const { token, profile } = await guest(on);
  const started = await rest(on, 'POST /api/solo/start', { token, body: setup });
  expect(started.status).toBe(201);
  const { matchId, seed } = started.body;
  const finish = (actions: GameAction[], id = matchId, as = token) => rest(on, 'POST /api/solo/finish', { token: as, body: { matchId: id, actions } });
  return { token, profile, matchId, seed, log: honestLog(setup, seed), finish };
}

describe('solo rewards', () => {
  it.each([
    { playerCount: 2, rules: 'blitz', difficulty: 'easy' }, { playerCount: 4, rules: 'quick', difficulty: 'medium' },
    { playerCount: 3, rules: 'fortress', difficulty: 'hard' }, { playerCount: 4, rules: 'classic', difficulty: 'hard' },
  ] as const)('accepts an honest log ($playerCount players, $rules, $difficulty)', async (setup) => {
    const { finish, log, token, matchId } = await begin(setup);
    const r = await finish(log);
    expect([r.status, r.body.message]).toEqual([200, undefined]);
    expect(r.body.profile.stats).toMatchObject({ matches: 1, onlineMatches: 0 });
    expect(r.body.profile.coins).toBe(500 + r.body.rewards.coins);
    const history = (await rest(server, 'GET /api/me/matches', { token })).body.matches;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ matchId, mode: 'solo', botDifficulty: setup.difficulty, playerCount: setup.playerCount });
    expect(history[0]!.opponents.every((o) => o.bot && o.name.startsWith('Bot '))).toBe(true);
  });

  it('pays each match once, also when the same log arrives many times at once', async () => {
    const { finish, log, token } = await begin();
    const results = await Promise.all(Array.from({ length: 6 }, () => finish(log)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.every((r) => [200, 409, 429].includes(r.status))).toBe(true);
    expect((await finish(log)).body.error).toBe('already-finished');
    expect((await rest(server, 'GET /api/me', { token })).body.profile.stats.matches).toBe(1);
  });

  it('rejects every kind of tampering', async () => {
    const setup: Setup = { playerCount: 2, rules: 'classic', difficulty: 'hard' };
    const attempt = async (tamper: (log: GameAction[]) => GameAction[]) => {
      const run = await begin(setup);
      const r = await run.finish(tamper(run.log.map((a) => ({ ...a }))));
      const { profile } = (await rest(server, 'GET /api/me', { token: run.token })).body;
      expect([profile.coins, profile.stats.matches]).toEqual([500, 0]);
      return [r.status, r.body.error];
    };
    const rejected = [422, 'verification-failed'];
    // A better die for the human.
    expect(await attempt((log) => log.map((a, i) => (i === 0 && a.type === 'ROLL' ? { ...a, value: ((a.value % 6) + 1) as DieValue } : a)))).toEqual(rejected);
    // A worse move for the computer: replace one real decision and drop the rest.
    expect(await attempt((log) => {
      let state = createGame(soloGameConfig(setup.playerCount, setup.rules));
      for (const [i, a] of log.entries()) {
        if (a.type === 'MOVE' && a.seat !== SOLO_HUMAN_SEAT && state.movable.length > 1) {
          return [...log.slice(0, i), { ...a, token: state.movable.find((t) => t !== a.token)! }, ...log.slice(i + 1)];
        }
        const r = applyAction(state, a);
        if (r.ok) state = r.state;
      }
      throw new Error('no decision to tamper with');
    })).toEqual(rejected);
    expect(await attempt((log) => log.slice(0, -1))).toEqual(rejected); // unfinished
    expect(await attempt((log) => log.filter((_, i) => i !== 4))).toEqual(rejected); // skipped action
    expect(await attempt((log) => [...log, log.at(-1)!])).toEqual(rejected); // continues after the end
    expect(await attempt(() => [{ type: 'FORFEIT', seat: 2 }])).toEqual(rejected); // make the computer give up
  });

  it('checks whose match it is, malformed logs and expiry', async () => {
    const mine = await begin();
    const other = await guest(server);
    expect(await mine.finish(mine.log, mine.matchId, other.token)).toMatchObject({ status: 404, body: { error: 'match-not-found' } });
    expect((await mine.finish(mine.log, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await mine.finish([])).status).toBe(400);
    expect((await mine.finish([{ type: 'ROLL', seat: 0, value: 7 } as never])).status).toBe(400);
    expect((await mine.finish(Array.from({ length: 6001 }, () => ({ type: 'ROLL', seat: 0, value: 1 }) as const))).status).toBeGreaterThanOrEqual(400);
    await server.db.query('UPDATE solo_matches SET expires_at = 1 WHERE id = $1', [mine.matchId]);
    expect(await mine.finish(mine.log)).toMatchObject({ status: 410, body: { error: 'expired' } });
  });

  it('gives up on a match after repeated bad submissions', async () => {
    const { finish, log } = await begin();
    for (let i = 0; i < 5; i++) expect((await finish(log.slice(0, 5))).status).toBe(422);
    expect((await finish(log)).body.error).toBe('verification-failed');
  });

  it('enforces a minimum duration and the daily cap', async () => {
    const strict = await startServer({ db: server.db, solo: { dailyCap: 1, minMsPerAction: 60_000 } });
    const rushed = await begin(undefined, strict);
    expect(await rushed.finish(rushed.log)).toMatchObject({ status: 422 });
    await strict.close();
    const capped = await startServer({ db: server.db, solo: { dailyCap: 1 } });
    const first = await begin(undefined, capped);
    expect((await first.finish(first.log)).status).toBe(200);
    const again = await rest(capped, 'POST /api/solo/start', { token: first.token, body: { playerCount: 2, rules: 'blitz', difficulty: 'easy' } });
    const log = honestLog({ playerCount: 2, rules: 'blitz', difficulty: 'easy' }, again.body.seed);
    expect(await first.finish(log, again.body.matchId)).toMatchObject({ status: 429, body: { error: 'daily-cap' } });
    await capped.close();
  });

  it('packs action logs without loss', () => {
    const actions: GameAction[] = [{ type: 'ROLL', seat: 3, value: 6 }, { type: 'MOVE', seat: 3, token: 2 }, { type: 'FORFEIT', seat: 1 }];
    expect(packActions(actions)).toBe('r36m32f10');
    expect(unpackActions('r36m32f10')).toEqual(actions);
    expect(() => unpackActions('x00')).toThrow();
  });
});
