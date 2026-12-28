import { applyAction, createGame, validateState } from '@ludo/engine';
import type { GameAction, GameState } from '@ludo/engine';
import { dieAt, verifyDice } from '@ludo/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LudoServer } from '../src/server';
import { join, rest, startRoomMatch, startServer, until } from './harness';
import type { TestPlayer } from './harness';

let server: LudoServer;
beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());

const finished = (players: TestPlayer[]) => until('the match to end', () => players.every((p) => p.match?.result), 25_000);

describe('full matches over real sockets', () => {
  it.each([[2, 'classic'], [4, 'blitz'], [4, 'quick'], [3, 'fortress']] as const)('%i players, %s: every client ends in the same state', async (count, rules) => {
    const players = await startRoomMatch(server, count, { playerCount: count, rules });
    const first = players[0]!.match!;
    const watcher = await join(server, 'Watcher');
    const joined = await watcher.send('room:join', { code: first.roomCode!, as: 'spectator' });
    expect(joined).toMatchObject({ ok: true, match: { mySeat: null } });
    if (joined.ok) watcher.match = joined.match;

    players.forEach((p) => p.startAutoplay());
    await finished([...players, watcher]);

    const reference = players[0]!.match!;
    expect(validateState(reference.state)).toEqual([]);
    expect(reference.state.phase).toBe('over');
    for (const p of [...players, watcher]) {
      expect(p.gaps).toBe(0);
      expect(p.match!.state).toEqual(reference.state);
      expect(p.match!.result!.ranking).toEqual(reference.state.ranking);
    }

    // The log every client received replays to the same result, and the dice are the promised ones.
    const actions = players[0]!.updates.map((u) => u.action);
    let state: GameState = createGame({ seats: first.seats.map((s) => s.seat), rules, firstTurn: first.state.turn });
    for (const action of actions as GameAction[]) {
      const r = applyAction(state, action);
      expect(r.ok).toBe(true);
      state = r.state;
    }
    expect(state).toEqual(reference.state);
    const fairness = reference.result!.fairness!;
    expect(fairness.commitment).toBe(first.commitment);
    expect(verifyDice(fairness.seed, first.commitment, fairness.rolls as never)).toBe(true);
    expect(fairness.rolls).toEqual(actions.flatMap((a) => (a.type === 'ROLL' ? [a.value] : [])));
    expect(verifyDice(fairness.seed, first.commitment, [((dieAt(fairness.seed, 0) % 6) + 1) as never])).toBe(false);

    // Rewards: the winner is paid, everybody has history, spectators get nothing.
    for (const p of players) {
      const rank = reference.state.ranking.indexOf(p.match!.mySeat!) + 1;
      const { rewards } = p.match!.result!;
      expect(rewards).not.toBeNull();
      expect(p.profile.coins).toBe(500 + rewards!.coins);
      expect(p.profile.xp).toBe(rewards!.xp);
      expect(p.profile.stats).toMatchObject({ matches: 1, onlineMatches: 1, wins: rank === 1 ? 1 : 0 });
      const history = await rest(server, 'GET /api/me/matches', { token: p.token });
      expect(history.body.matches).toHaveLength(1);
      expect(history.body.matches[0]).toMatchObject({ matchId: first.matchId, mode: 'room', rank, coins: rewards!.coins, forfeited: false });
    }
    expect(watcher.match!.result!.rewards).toBeNull();
    [...players, watcher].forEach((p) => p.close());
  });

  it('never reveals the seed before the match is over', async () => {
    const players = await startRoomMatch(server, 2);
    players.forEach((p) => p.startAutoplay());
    await finished(players);
    const seed = players[0]!.match!.result!.fairness!.seed;
    const p = players[1]!;
    const over = p.log.findIndex((l) => l.event === 'match:over');
    expect(JSON.stringify(p.log.slice(0, over))).not.toContain(seed);
    players.forEach((x) => x.close());
  });
});

describe('intents the server must refuse', () => {
  it('rejects forged, stale, illegal and out-of-turn intents without changing anything', async () => {
    const players = await startRoomMatch(server, 2);
    const watcher = await join(server);
    const { matchId, roomCode } = players[0]!.match!;
    await watcher.send('room:join', { code: roomCode!, as: 'spectator' });
    const outsider = await join(server);
    const mover = () => players.find((p) => p.myTurn)!;
    const other = () => players.find((p) => !p.myTurn)!;
    const state = async () => { const r = await players[0]!.send('match:sync', { matchId }); if (!r.ok) throw new Error(r.message); return r.match.state; };
    const before = await state();
    const seq = before.actionCount;

    expect(await other().send('match:roll', { matchId, seq })).toMatchObject({ ok: false, error: 'not-your-turn' });
    expect(await mover().send('match:roll', { matchId, seq: seq + 1 })).toMatchObject({ ok: false, error: 'stale' });
    expect(await mover().send('match:move', { matchId, seq, token: 0 })).toMatchObject({ ok: false, error: 'illegal-move' });
    expect(await watcher.send('match:roll', { matchId, seq })).toMatchObject({ ok: false, error: 'not-your-turn' });
    expect(await watcher.send('match:react', { matchId, reaction: 'laugh' })).toMatchObject({ ok: false });
    expect(await outsider.send('match:roll', { matchId, seq })).toMatchObject({ ok: false, error: 'match-not-found' });
    expect(await outsider.send('match:sync', { matchId })).toMatchObject({ ok: false, error: 'match-not-found' });
    // A client that tries to choose its die, its seat or an unknown token is malformed, not obeyed.
    expect(await mover().sendRaw('match:roll', { matchId, seq, value: 6 })).toMatchObject({ ok: false, error: 'bad-request' });
    expect(await mover().sendRaw('match:move', { matchId, seq, token: 7 })).toMatchObject({ ok: false, error: 'bad-request' });
    expect(await mover().sendRaw('match:move', { matchId, seq, token: 0, seat: 2 })).toMatchObject({ ok: false, error: 'bad-request' });
    for (const junk of [null, undefined, 5, 'x', [], { matchId: 'nope', seq }]) expect(await mover().sendRaw('match:roll', junk)).toMatchObject({ ok: false, error: 'bad-request' });
    expect(await state()).toEqual(before);

    // The same roll sent twice (double click) counts once.
    const m = mover();
    const twice = await Promise.all([m.send('match:roll', { matchId, seq }), m.send('match:roll', { matchId, seq })]);
    expect(twice.filter((r) => r.ok)).toHaveLength(1);
    expect(twice.find((r) => !r.ok)).toMatchObject({ error: 'stale' });
    const rolled = await state();
    expect(rolled.rollCount).toBe(1);

    // Moving a token the die does not allow.
    let s = rolled;
    for (let i = 0; i < 400 && !(s.phase === 'move' && s.movable.length < 4); i++) {
      const p = players.find((x) => x.match!.mySeat === s.turn)!;
      const sent = { matchId, seq: s.actionCount };
      await (s.phase === 'roll' ? p.send('match:roll', sent) : p.send('match:move', { ...sent, token: s.movable[0]! }));
      s = await state();
      if (s.phase === 'over') return;
    }
    const p = players.find((x) => x.match!.mySeat === s.turn)!;
    const wrong = ([0, 1, 2, 3] as const).find((t) => !s.movable.includes(t))!;
    expect(await p.send('match:move', { matchId, seq: s.actionCount, token: wrong })).toMatchObject({ ok: false, error: 'illegal-move' });
    expect(await state()).toEqual(s);
    [...players, watcher, outsider].forEach((x) => x.close());
  });
});
