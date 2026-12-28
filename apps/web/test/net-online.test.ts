// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer } from '../../server/src/server';
import type { LudoServer } from '../../server/src/server';
import { testConfig, until } from '../../server/test/harness';
import { createDeviceBackend } from '../src/profile/deviceBackend';

/**
 * The real client stores against a real server: jsdom provides the browser, only the origin has to be set.
 * Each "tab" is a fresh module graph, so a page reload is simulated by importing everything again.
 */
let server: LudoServer;
const realFetch = globalThis.fetch;
beforeAll(async () => {
  server = await createServer(testConfig({ timers: { botDelayMs: 0 }, config: { corsOrigins: [location.origin] } }));
});
afterAll(() => server.close());
beforeEach(() => { localStorage.clear(); vi.resetModules(); });

async function openTab(port: number) {
  vi.resetModules();
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => realFetch(url.startsWith('/') ? `http://127.0.0.1:${port}${url}` : url, init));
  vi.doMock('socket.io-client', async (original) => {
    const actual = await original<typeof import('socket.io-client')>();
    return { ...actual, io: (options: object) => actual.io(`http://127.0.0.1:${port}`, { ...options, transports: ['websocket'], forceNew: true }) };
  });
  const [{ useProfile }, { useOnline }, { useMatch }] = await Promise.all([import('../src/profile/store'), import('../src/net/online'), import('../src/match/store')]);
  return { useProfile, useOnline, useMatch };
}

describe('client against a real server', () => {
  it('signs up, opens a room, plays a whole match with a bot, reloads in the middle and is paid', async () => {
    const tab = await openTab(server.port);
    await tab.useProfile.getState().init();
    expect(tab.useProfile.getState()).toMatchObject({ status: 'ready', source: 'server' });
    const online = tab.useOnline.getState();
    expect(await online.connect()).toBe(true);
    const created = await online.createRoom({ playerCount: 2, rules: 'quick', turnSeconds: 15, allowSpectators: true });
    expect(created.ok).toBe(true);
    expect((await online.startMatch())).toMatchObject({ ok: false, error: 'not-ready' });
    await online.addBot('medium');
    expect(await online.startMatch()).toEqual({ ok: true });
    await until('controller', () => tab.useMatch.getState().controller);
    const controller = tab.useMatch.getState().controller!;
    const first = controller.getSnapshot();
    expect(first).toMatchObject({ mode: 'room', mySeat: 0, controllable: [0], link: 'online', result: null });
    expect(first.roomCode).toBe(created.ok && created.code);

    const play = (c: typeof controller) => () => {
      const { state, mySeat, result } = c.getSnapshot();
      if (result || state.turn !== mySeat) return;
      if (state.phase === 'roll') c.roll(); else if (state.phase === 'move') c.move(state.movable[0]!);
    };
    const seqs: number[] = [];
    controller.onStep((s) => seqs.push(s.seq));
    const act = setInterval(play(controller), 1);
    await until('some turns', () => controller.getSnapshot().state.actionCount > 20);
    clearInterval(act);
    expect(seqs).toEqual(seqs.map((_, i) => seqs[0]! + i));

    // Reload: same storage, new page.
    const again = await openTab(server.port);
    await again.useProfile.getState().init();
    await until('restored match', () => again.useMatch.getState().controller);
    const restored = again.useMatch.getState().controller!;
    expect(restored.getSnapshot().matchId).toBe(first.matchId);
    expect(again.useOnline.getState().room?.code).toBe(first.roomCode);
    const act2 = setInterval(play(restored), 1);
    await until('the result', () => restored.getSnapshot().result, 20_000);
    clearInterval(act2);
    const { result, state } = restored.getSnapshot();
    expect(result).toMatchObject({ verified: true, ranking: [...state.ranking] });
    await until('profile push', () => again.useProfile.getState().profile!.stats.matches === 1);
    expect(again.useProfile.getState().profile!.coins).toBe(500 + result!.rewards!.coins);

    // Rematch against the same bot arrives as a new controller.
    await until('rematch possible', () => restored.getSnapshot().rematch);
    restored.rematch();
    await until('rematch', () => again.useMatch.getState().controller !== restored);
    const next = again.useMatch.getState().controller!;
    expect(next.getSnapshot().matchId).not.toBe(first.matchId);
    next.leave();
    await until('room left', () => again.useOnline.getState().room === null);
    again.useMatch.getState().clear();
  }, 30_000);

  it('matchmaking stays out of the lobby and ends when the result is closed', async () => {
    const tab = await openTab(server.port);
    await tab.useProfile.getState().init();
    expect(await tab.useOnline.getState().findMatch(2, 'blitz')).toEqual({ ok: true });
    expect(tab.useOnline.getState().matchmaking.status).toBe('searching');
    await until('match', () => tab.useMatch.getState().controller);
    expect(tab.useMatch.getState().controller!.getSnapshot()).toMatchObject({ mode: 'quick', roomCode: null });
    expect(tab.useOnline.getState().room).toBeNull();

    // Finish it, play again against the same bot: the table behind it must never show up as a lobby.
    const rooms: unknown[] = [];
    const stop = tab.useOnline.subscribe((s) => { if (s.room) rooms.push(s.room); });
    const c = tab.useMatch.getState().controller!;
    const act = setInterval(() => { const { state } = c.getSnapshot(); if (state.phase === 'roll') c.roll(); else c.move(state.movable[0]!); }, 1);
    await until('the result', () => c.getSnapshot().result, 20_000);
    clearInterval(act);
    await until('votes', () => c.getSnapshot().rematch?.needed === 1);
    c.rematch();
    await until('rematch', () => tab.useMatch.getState().controller !== c);
    await new Promise((r) => { setTimeout(r, 50); });
    expect(rooms).toEqual([]);
    stop();
    expect(tab.useMatch.getState().controller!.getSnapshot()).toMatchObject({ mode: 'quick', roomCode: null, result: null });
    tab.useMatch.getState().controller!.leave();
    tab.useMatch.getState().clear();
    expect(tab.useOnline.getState().matchmaking.status).toBe('idle');
    await tab.useOnline.getState().connect();
    expect((await tab.useOnline.getState().createRoom({ playerCount: 2, rules: 'blitz', turnSeconds: 15, allowSpectators: true })).ok).toBe(true);
    await tab.useOnline.getState().leaveRoom();
  }, 30_000);

  it('replaces a rejected token with a new guest', async () => {
    localStorage.setItem('ludo-ultra:guest-token', 'B'.repeat(43));
    const tab = await openTab(server.port);
    await tab.useProfile.getState().init();
    expect(tab.useProfile.getState().source).toBe('server');
    expect(localStorage.getItem('ludo-ultra:guest-token')).not.toBe('B'.repeat(43));
    expect(await tab.useOnline.getState().connect()).toBe(true);
    expect(tab.useOnline.getState().playerId).toBe(tab.useProfile.getState().profile!.id);
  });

  it('falls back to the device profile without a server and switches over when it appears', async () => {
    const tab = await openTab(9); // nobody listens there
    await tab.useProfile.getState().init();
    expect(tab.useProfile.getState()).toMatchObject({ status: 'ready', source: 'device' });
    expect(tab.useOnline.getState().status).toBe('unavailable');
    const offline = await tab.useProfile.getState().backend!.rename('Asha');
    if (offline.ok) tab.useProfile.getState().setProfile(offline.profile);
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => realFetch(`http://127.0.0.1:${server.port}${url}`, init));
    await tab.useProfile.getState().init(); // what the "try again" button does
    expect(tab.useProfile.getState()).toMatchObject({ source: 'server', profile: { name: 'Asha', coins: 500 } });
    expect(createDeviceBackend().source).toBe('device');
  });
});
