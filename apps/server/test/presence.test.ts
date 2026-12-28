import { createGame } from '@ludo/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db';
import { createLogger } from '../src/logger';
import type { LudoServer } from '../src/server';
import { TestPlayer, freshDatabaseUrl, rest, sleep, startRoomMatch, startServer, testConfig, until } from './harness';

const open: LudoServer[] = [];
const serve = async (...args: Parameters<typeof startServer>) => { const s = await startServer(...args); open.push(s); return s; };
afterEach(async () => { await Promise.all(open.splice(0).map((s) => s.close())); });

const freshDatabase = async () => openDatabase({ ...testConfig(), databaseUrl: await freshDatabaseUrl() }, createLogger('silent'));

const seatOf = (p: TestPlayer, id: string) => p.match!.seats.find((s) => s.playerId === id)!;

describe('disconnecting', () => {
  it('puts the seat on autopilot, and coming back restores exactly the same match', async () => {
    const server = await serve({ timers: { autopilotDelayMs: 5 } });
    const [ann, bob] = await startRoomMatch(server, 2, { rules: 'classic' }) as [TestPlayer, TestPlayer];
    ann.close();
    await until('autopilot', () => seatOf(bob, ann.id).autopilot);
    expect(seatOf(bob, ann.id)).toMatchObject({ connected: false, autopilot: true });

    // Bob plays on; the computer answers for Ann.
    bob.startAutoplay();
    await until('turns played for Ann', () => bob.updates.filter((u) => u.action.seat === seatOf(bob, ann.id).seat).length >= 5);
    bob.autoplay = false;

    const back = await ann.again();
    const { match } = back.sessions[0]!;
    expect(match).not.toBeNull();
    expect(match!.mySeat).toBe(ann.match!.mySeat);
    await until('seat restored', () => seatOf(bob, ann.id).connected && !seatOf(bob, ann.id).autopilot);
    await until('both in sync', () => back.match!.seq === bob.match!.seq);
    expect(back.match!.state).toEqual(bob.match!.state);
    expect(back.room!.code).toBe(bob.room!.code);

    // And the match can be finished normally by both people.
    back.startAutoplay(); bob.startAutoplay();
    await until('the end', () => back.match!.result && bob.match!.result, 25_000);
    expect(back.match!.state).toEqual(bob.match!.state);
    expect(back.gaps + bob.gaps).toBe(0);
  });

  it('forfeits after the grace period and shows the missed result on return', async () => {
    const server = await serve({ timers: { reconnectGraceMs: 120, autopilotDelayMs: 100_000 } });
    const [ann, bob] = await startRoomMatch(server, 2, { rules: 'classic' }) as [TestPlayer, TestPlayer];
    bob.close();
    await until('the result', () => ann.match!.result);
    expect(ann.match!.state.players.find((p) => p.seat === bob.match!.mySeat)!.status).toBe('forfeited');
    expect(ann.match!.result!.ranking[0]).toBe(ann.match!.mySeat);
    expect(ann.match!.result!.rewards!.coins).toBeGreaterThan(0);

    const back = await bob.again();
    expect(back.sessions[0]!.match!.result).toMatchObject({ ranking: ann.match!.result!.ranking, rewards: { coins: 0, xp: 0 } });
    expect(back.sessions[0]!.room).toBeNull();
    expect(back.profile.stats).toMatchObject({ matches: 1, losses: 1 });
    await back.send('room:leave', {}); // moving on puts the result away
    expect((await bob.again()).sessions[0]!.match).toBeNull();

    // Ann was there, but `match:over` may have gone into a connection that was already dead: a reload still shows it.
    expect((await ann.again()).sessions[0]!.match).toMatchObject({ matchId: ann.match!.matchId, result: ann.match!.result });
  });

  it('closes the match when every person is gone', async () => {
    const server = await serve({ timers: { reconnectGraceMs: 80, autopilotDelayMs: 100_000 } });
    const [ann] = await startRoomMatch(server, 1, { playerCount: 4, rules: 'classic' }, 3) as [TestPlayer];
    expect(server.hub.stats).toEqual({ rooms: 1, matches: 1 });
    ann.close();
    await until('the match to close', () => server.hub.stats.rooms === 0);
    const history = await rest(server, 'GET /api/me/matches', { token: ann.token });
    expect(history.body.matches[0]).toMatchObject({ forfeited: true, rank: 4, coins: 0 });
    expect(await server.db.query('SELECT 1 FROM active_matches')).toHaveLength(0);
  });

  it('settles the bots\' remaining turns at once when nobody is left to watch their own tokens', async () => {
    const server = await serve({ timers: { botDelayMs: 40 } });
    // Host plus three slow bots: once the host is through (or beaten), the rest must not take minutes.
    const [ann] = await startRoomMatch(server, 1, { playerCount: 4, rules: 'blitz' }, 3) as [TestPlayer];
    ann.startAutoplay();
    await until('the result', () => ann.match!.result, 25_000);
    expect(ann.match!.state.phase).toBe('over');
    expect(ann.match!.result!.ranking).toHaveLength(4);
    // Beating computers is paid like a computer match, not with the online bonus.
    const history = await rest(server, 'GET /api/me/matches', { token: ann.token });
    expect(history.body.matches[0]).toMatchObject({ mode: 'solo', botDifficulty: 'easy' });
  });
});

describe('time limits', () => {
  it('plays for an idle player, switches to autopilot after three timeouts and hands back control on the next intent', async () => {
    // 15 s turns scaled down to 45 ms; autopilot turns are slow enough to step in.
    const server = await serve({ timers: { turnScale: 0.003, autopilotDelayMs: 400 } });
    const [ann, bob] = await startRoomMatch(server, 2, { rules: 'classic' }) as [TestPlayer, TestPlayer];
    expect(ann.match!.deadline).toBeGreaterThan(ann.match!.serverNow - 1000);
    bob.startAutoplay();
    await until('autopilot', () => seatOf(bob, ann.id).autopilot);
    expect(seatOf(bob, ann.id).connected).toBe(true);
    await until('Ann\'s turn', () => ann.myTurn);
    const { matchId } = ann.match!;
    const before = ann.match!.seq;
    // Any intent proves presence, even one that is refused.
    expect(await ann.send('match:roll', { matchId, seq: 1_000_000 })).toMatchObject({ ok: false, error: 'stale' });
    await until('control', () => !seatOf(bob, ann.id).autopilot);
    expect(ann.match!.seq).toBeLessThanOrEqual(before + 1);
  });

  it('plays the rest of a turn by itself after one timeout without taking the seat away', async () => {
    const server = await serve({ timers: { turnScale: 0.004 } });
    const [ann, bob] = await startRoomMatch(server, 2, { rules: 'blitz' }) as [TestPlayer, TestPlayer];
    await until('automatic turns', () => ann.match!.seq > 3);
    expect(bob.match!.state).toEqual(ann.match!.state);
  });
});

describe('one player, two tabs', () => {
  it('keeps both tabs in sync and lets only the newest one play', async () => {
    const server = await serve();
    const [ann, bob] = await startRoomMatch(server, 2, { rules: 'classic' }) as [TestPlayer, TestPlayer];
    const tab = await ann.again();
    expect(tab.match!.state).toEqual(ann.match!.state);
    bob.startAutoplay();
    await until('Ann\'s turn', () => ann.myTurn && tab.myTurn);
    const { matchId, seq } = tab.match!;
    expect(await ann.send('match:roll', { matchId, seq })).toMatchObject({ ok: false, error: 'bad-request', message: 'You are playing in another tab.' });
    expect(tab.match!.seq).toBe(seq);
    expect(await tab.send('match:roll', { matchId, seq })).toMatchObject({ ok: true });
    await until('both tabs updated', () => ann.match!.seq > seq && tab.match!.seq > seq);

    // Closing the newest tab hands control back; the seat never counts as disconnected.
    tab.close();
    await until('closed', () => !tab.socket.connected);
    await sleep(30);
    expect(seatOf(bob, ann.id)).toMatchObject({ connected: true, autopilot: false });
    ann.startAutoplay();
    await until('the end', () => ann.match!.result && bob.match!.result, 25_000);
    expect(ann.match!.state).toEqual(bob.match!.state);
    expect(ann.gaps).toBe(0);
  });
});

describe('restarting the server', () => {
  it.each([['gracefully', true], ['after a crash', false]] as const)('resumes a running match %s', async (_name, graceful) => {
    const db = await freshDatabase();
    const first = await startServer({ db });
    const players = await startRoomMatch(first, 3, { playerCount: 3, rules: 'quick' });
    const [ann, bob, cat] = players as [TestPlayer, TestPlayer, TestPlayer];
    players.forEach((p) => p.startAutoplay());
    await until('some turns', () => ann.match!.seq > 25 || ann.match!.result);
    // Somebody leaves for good, so the forfeit order has to survive as well.
    players.forEach((p) => { p.autoplay = false; });
    await cat.send('match:leave', { matchId: cat.match!.matchId });
    await until('the forfeit', () => ann.match!.state.players.some((p) => p.status === 'forfeited'));
    await until('both in sync', () => ann.match!.seq === bob.match!.seq);
    await sleep(40); // let the snapshot of the last action reach the database
    const before = ann.match!;
    if (graceful) await first.close();

    const second = await serve({ db });
    if (!graceful) await first.close();
    const again = [ann, bob].map((p) => new TestPlayer(second.port, p.token, p.profile));
    await Promise.all(again.map((p) => p.ready()));
    for (const p of again) {
      expect(p.match!.matchId).toBe(before.matchId);
      expect(p.match!.commitment).toBe(before.commitment);
      expect(p.match!.seq).toBeGreaterThanOrEqual(before.seq);
      expect(p.room!.code).toBe(before.roomCode);
      p.startAutoplay();
    }
    if (again[0]!.match!.seq === before.seq) expect(again[0]!.match!.state).toEqual(before.state);
    await until('the end', () => again.every((p) => p.match!.result), 25_000);
    const { result, state } = again[0]!.match!;
    expect(result!.ranking.at(-1)).toBe(cat.match!.mySeat);
    expect((state as { forfeitOrder?: number[] }).forfeitOrder).toEqual([cat.match!.mySeat]);
    expect(result!.rewards).not.toBeNull();
    expect(await db.query('SELECT 1 FROM active_matches')).toHaveLength(0);
    await second.close();
    open.length = 0;
    await db.close();
  });

  it('drops a snapshot that cannot be replayed instead of failing to start', async () => {
    const db = await freshDatabase();
    const id = '00000000-0000-4000-8000-000000000001';
    expect(createGame({ seats: [0, 2] }).players).toHaveLength(2);
    await db.query(`INSERT INTO active_matches VALUES ($1, '{"match":{"matchId":"${id}"},"room":{"members":[],"bots":[]}}', 1)`, [id]);
    const server = await serve({ db });
    expect(server.hub.stats.matches).toBe(0);
    expect(await db.query('SELECT 1 FROM active_matches')).toHaveLength(0);
    await server.close();
    open.length = 0;
    await db.close();
  });
});
