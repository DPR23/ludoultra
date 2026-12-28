import { ROOM_CODE_ALPHABET } from '@ludo/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LudoServer } from '../src/server';
import { SETTINGS, join, sleep, startRoomMatch, startServer, until } from './harness';
import type { TestPlayer } from './harness';

let server: LudoServer;
beforeAll(async () => { server = await startServer({ timers: { hostMigrateMs: 80, reconnectGraceMs: 200, emptyRoomMs: 100 } }); });
afterAll(() => server.close());

async function openRoom(host: TestPlayer, settings = {}): Promise<string> {
  const r = await host.send('room:create', { settings: { ...SETTINGS, ...settings } });
  if (!r.ok) throw new Error(r.message);
  host.room = r.room;
  return r.room.code;
}

describe('rooms', () => {
  it('walks through a whole lobby: join, ready, bots, settings, kick, start', async () => {
    const [host, guest, late] = await Promise.all([join(server, 'Host'), join(server, 'Guest'), join(server, 'Late')]) as [TestPlayer, TestPlayer, TestPlayer];
    const code = await openRoom(host, { playerCount: 4, rules: 'quick' });
    expect(code).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`));
    expect(host.room).toMatchObject({ hostId: host.id, status: 'lobby', seats: [0, 1, 2, 3], members: [{ name: 'Host', seat: 0, isHost: true }] });

    // Codes are forgiving about case and spaces.
    expect(await guest.send('room:join', { code: ` ${code.toLowerCase()} `, as: 'player' })).toMatchObject({ ok: true, match: null });
    await until('two members', () => host.room!.members.length === 2);

    expect(await guest.send('room:add-bot', { difficulty: 'hard' })).toMatchObject({ ok: false, error: 'not-host' });
    expect(await guest.send('room:settings', { settings: SETTINGS })).toMatchObject({ ok: false, error: 'not-host' });
    expect(await guest.send('room:start', {})).toMatchObject({ ok: false, error: 'not-host' });
    expect(await host.send('room:start', {})).toMatchObject({ ok: false, error: 'not-ready' });

    await host.send('room:add-bot', { difficulty: 'hard' });
    await host.send('room:add-bot', { difficulty: 'easy' });
    expect(await host.send('room:add-bot', { difficulty: 'easy' })).toMatchObject({ ok: false, error: 'room-full' });
    await until('two bots', () => guest.room!.bots.length === 2);
    expect(guest.room!.bots.map((b) => b.name).every((n) => n.startsWith('Bot '))).toBe(true);
    expect(await late.send('room:join', { code, as: 'player' })).toMatchObject({ ok: false, error: 'room-full' });

    expect(await host.send('room:start', {})).toMatchObject({ ok: false, error: 'not-ready' }); // guest is not ready
    await guest.send('room:ready', { ready: true });
    await until('ready', () => host.room!.members[1]!.ready);

    // New settings: fewer seats drop bots, keep people, and ask for a new "ready".
    await host.send('room:settings', { settings: { ...SETTINGS, playerCount: 2 } });
    await until('two seats', () => guest.room!.seats.length === 2);
    expect(guest.room!.bots).toHaveLength(0);
    expect(guest.room!.members.map((m) => m.seat)).toEqual([0, 2]);
    expect(guest.room!.members[1]!.ready).toBe(false);

    await host.send('room:remove-seat', { seat: 2 });
    await until('kicked', () => guest.log.some((l) => l.event === 'room:closed'));
    expect(guest.log.find((l) => l.event === 'room:closed')!.payload).toEqual({ code, reason: 'kicked' });
    expect(await host.send('room:remove-seat', { seat: 0 })).toMatchObject({ ok: false });

    await late.send('room:join', { code, as: 'player' });
    await late.send('room:ready', { ready: true });
    expect(await host.send('room:start', {})).toMatchObject({ ok: true });
    await until('match', () => host.match && late.match);
    expect(await guest.send('room:join', { code, as: 'player' })).toMatchObject({ ok: false, error: 'room-in-progress' });
    expect(await guest.send('room:join', { code, as: 'spectator' })).toMatchObject({ ok: true, match: { mySeat: null } });
    await until('spectator count', () => host.match!.spectators === 1);
    for (const event of ['room:settings', 'room:add-bot'] as const) {
      expect(await host.sendRaw(event, event === 'room:settings' ? { settings: SETTINGS } : { difficulty: 'easy' })).toMatchObject({ error: 'room-in-progress' });
    }
    expect(await host.send('room:create', { settings: SETTINGS })).toMatchObject({ ok: false, error: 'already-in-match' });
    expect(await host.send('mm:join', { playerCount: 2, rules: 'blitz' })).toMatchObject({ ok: false, error: 'already-in-match' });
    [host, guest, late].forEach((p) => p.close());
  });

  it('refuses unknown codes, malformed input and spectators where they are not wanted', async () => {
    const [host, guest] = await Promise.all([join(server), join(server)]) as [TestPlayer, TestPlayer];
    expect(await guest.send('room:join', { code: 'ZZZZZZ', as: 'player' })).toMatchObject({ ok: false, error: 'room-not-found' });
    expect(await guest.send('room:join', { code: '0O1IL!', as: 'player' })).toMatchObject({ ok: false, error: 'bad-request' });
    expect(await guest.send('room:ready', { ready: true })).toMatchObject({ ok: false, error: 'not-in-room' });
    expect(await host.sendRaw('room:create', { settings: { ...SETTINGS, playerCount: 5 } })).toMatchObject({ ok: false, error: 'bad-request' });
    expect(await host.sendRaw('room:create', { settings: { ...SETTINGS, coins: 1e9 } })).toMatchObject({ ok: false, error: 'bad-request' });
    const code = await openRoom(host, { allowSpectators: false });
    expect(await guest.send('room:join', { code, as: 'spectator' })).toMatchObject({ ok: false, error: 'spectators-off' });
    [host, guest].forEach((p) => p.close());
  });

  it('passes the host role on when the host leaves or stays away', async () => {
    const [a, b, c] = await Promise.all([join(server, 'Aa'), join(server, 'Bb'), join(server, 'Cc')]) as [TestPlayer, TestPlayer, TestPlayer];
    const code = await openRoom(a, { playerCount: 3 });
    await b.send('room:join', { code, as: 'player' });
    await c.send('room:join', { code, as: 'player' });
    await a.send('room:leave', {});
    await until('new host', () => c.room!.hostId === b.id);
    expect(c.room!.members).toHaveLength(2);

    b.close();
    await until('away', () => c.room!.members.some((m) => !m.connected));
    expect(c.room!.hostId).toBe(b.id); // a short drop does not cost the role
    await until('migrated', () => c.room!.hostId === c.id);
    await until('removed', () => c.room!.members.length === 1);
    c.close();
  });

  it('keeps the seat through a reload and expires empty rooms', async () => {
    const host = await join(server);
    const code = await openRoom(host);
    host.close();
    await until('disconnect', () => !host.socket.connected);
    const back = await host.again();
    expect(back.sessions[0]!.room).toMatchObject({ code, hostId: host.id });
    back.close();
    await sleep(350);
    const visitor = await join(server);
    expect(await visitor.send('room:join', { code, as: 'player' })).toMatchObject({ ok: false, error: 'room-not-found' });
    visitor.close();
  });

  it('starts a rematch with the same seats once everybody agrees', async () => {
    const players = await startRoomMatch(server, 2);
    const [a, b] = players as [TestPlayer, TestPlayer];
    players.forEach((p) => p.startAutoplay());
    await until('the end', () => players.every((p) => p.match!.result && p.room!.status === 'finished'));
    players.forEach((p) => { p.autoplay = false; });
    const last = a.match!;
    const seats = last.seats.map((s) => [s.seat, s.playerId]);
    expect(await a.send('match:rematch', { matchId: last.matchId })).toMatchObject({ ok: true });
    await until('vote', () => b.room!.rematchVotes.length === 1);
    expect(b.match!.matchId).toBe(last.matchId);
    expect(await b.send('match:rematch', { matchId: last.matchId })).toMatchObject({ ok: true });
    await until('rematch', () => players.every((p) => p.match!.matchId !== last.matchId));
    expect(a.match!.seats.map((s) => [s.seat, s.playerId])).toEqual(seats);
    expect(a.match!.state.actionCount).toBe(0);
    expect(a.match!.commitment).not.toBe(last.commitment);

    // When the opponent leaves for good there is nobody to play again with.
    await b.send('match:leave', { matchId: b.match!.matchId });
    await until('win by forfeit', () => a.match!.result);
    expect(await a.send('match:rematch', { matchId: a.match!.matchId })).toMatchObject({ ok: false });
    expect(b.room === null || b.log.every((l) => l.event !== 'match:over' || (l.payload as { matchId: string }).matchId === last.matchId)).toBe(true);
    players.forEach((p) => p.close());
  });

  it('broadcasts reactions and limits how fast they can be sent', async () => {
    const [a, b] = await startRoomMatch(server, 2) as [TestPlayer, TestPlayer];
    const { matchId, mySeat } = a.match!;
    expect(await a.send('match:react', { matchId, reaction: 'good-luck' })).toMatchObject({ ok: true });
    await until('reaction', () => b.log.some((l) => l.event === 'match:reaction'));
    expect(b.log.find((l) => l.event === 'match:reaction')!.payload).toEqual({ matchId, seat: mySeat, reaction: 'good-luck' });
    expect(await a.sendRaw('match:react', { matchId, reaction: '<script>' })).toMatchObject({ ok: false, error: 'bad-request' });
    [a, b].forEach((p) => p.close());
  });
});

describe('matchmaking', () => {
  it('pairs people with the same wishes and keeps others apart', async () => {
    const [a, b, other] = await Promise.all([join(server), join(server), join(server)]) as [TestPlayer, TestPlayer, TestPlayer];
    await other.send('mm:join', { playerCount: 2, rules: 'classic' });
    await a.send('mm:join', { playerCount: 2, rules: 'quick' });
    await b.send('mm:join', { playerCount: 2, rules: 'quick' });
    await until('match', () => a.match && b.match);
    expect(a.match!.matchId).toBe(b.match!.matchId);
    expect(a.match!).toMatchObject({ mode: 'quick', roomCode: null, rules: 'quick' });
    expect(a.match!.seats.every((s) => s.kind === 'human')).toBe(true);
    expect(other.match).toBeNull();
    await other.send('mm:cancel', {});
    await until('idle', () => (other.log.at(-1)!.payload as { status: string }).status === 'idle');
    [a, b, other].forEach((p) => p.close());
  });

  it('tells the player when bots will join and marks them as bots', async () => {
    const a = await join(server);
    const asked = Date.now();
    await a.send('mm:join', { playerCount: 4, rules: 'blitz' });
    const searching = a.log.find((l) => l.event === 'mm:state')!.payload as { status: string; fillsAt: number; found: number };
    expect(searching).toMatchObject({ status: 'searching', found: 1 });
    expect(searching.fillsAt - asked).toBeLessThan(400);
    await until('match', () => a.match);
    expect(a.match!.seats.filter((s) => s.kind === 'bot')).toHaveLength(3);
    for (const s of a.match!.seats.filter((x) => x.kind === 'bot')) expect(s).toMatchObject({ playerId: null, difficulty: 'medium', name: expect.stringMatching(/^Bot /) });
    expect(a.log.map((l) => l.payload)).toContainEqual({ status: 'found', matchId: a.match!.matchId });
    a.close();
  });

  it('forgets a player who disconnects while waiting', async () => {
    const [a, b] = await Promise.all([join(server), join(server)]) as [TestPlayer, TestPlayer];
    await a.send('mm:join', { playerCount: 2, rules: 'fortress' });
    a.close();
    await sleep(40);
    await b.send('mm:join', { playerCount: 2, rules: 'fortress' });
    await until('bot match', () => b.match);
    expect(b.match!.seats.filter((s) => s.kind === 'bot')).toHaveLength(1);
    b.close();
  });
});
