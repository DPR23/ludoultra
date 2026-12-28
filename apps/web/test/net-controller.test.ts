import { applyAction, createGame } from '@ludo/engine';
import type { GameAction, GameState } from '@ludo/engine';
import { commitmentFor, dieAt, verifyDice } from '@ludo/shared';
import type { MatchResult, MatchUpdate, MatchView, RoomState, SeatInfo } from '@ludo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchStep } from '../src/match/types';
import { OnlineMatchController } from '../src/net/OnlineMatchController';
import type { MatchLink } from '../src/net/OnlineMatchController';
import type { OnlineResult } from '../src/net/online';

const seat = (n: 0 | 2, over: Partial<SeatInfo> = {}): SeatInfo => ({
  seat: n, color: n === 0 ? 'red' : 'yellow', kind: 'human', playerId: `p${n}`, name: `P${n}`, avatar: 'tiger', level: 1, difficulty: null,
  tokenSkin: 'classic', diceSkin: 'classic', connected: true, autopilot: false, ...over,
});

/** A tiny server: applies actions with the real engine and produces the messages the real one would send. */
class FakeServer {
  state: GameState = createGame({ seats: [0, 2], rules: 'blitz' });
  updates: MatchUpdate[] = [];
  now = 1_000_000;
  deadline: number | null = 1_015_000;

  play(action: GameAction): MatchUpdate {
    const r = applyAction(this.state, action);
    if (!r.ok) throw new Error(r.reason);
    this.state = r.state;
    const u: MatchUpdate = { matchId: 'm', seq: r.state.actionCount, action, events: r.events, state: r.state, deadline: this.deadline, serverNow: this.now };
    this.updates.push(u);
    return u;
  }
  /** A legal action with fixed dice. */
  step(value: 1 | 2 | 3 = 2): MatchUpdate {
    const { state } = this;
    return this.play(state.phase === 'roll' ? { type: 'ROLL', seat: state.turn, value } : { type: 'MOVE', seat: state.turn, token: state.movable[0]! });
  }
  view(over: Partial<MatchView> = {}): MatchView {
    return {
      matchId: 'm', mode: 'room', roomCode: 'ABC234', rules: 'blitz', seats: [seat(0), seat(2)], mySeat: 0, state: this.state, seq: this.state.actionCount,
      turnSeconds: 15, deadline: this.deadline, serverNow: this.now, commitment: 'c', spectators: 0, result: null, ...over,
    };
  }
}

type Call = { event: string; payload: Record<string, unknown>; answer: (r: OnlineResult) => void };
let server: FakeServer;
let calls: Call[];
let notices: string[];
let gone: number;
let steps: MatchStep[];
let resets: GameState[];

function open(view: Partial<MatchView> = {}, room: RoomState | null = null): OnlineMatchController {
  const link: MatchLink = {
    request: ((event: string, payload: Record<string, unknown>) => new Promise((answer) => { calls.push({ event, payload, answer }); })) as unknown as MatchLink['request'],
    notify: (m) => { notices.push(m); }, gone: () => { gone++; }, disposed: () => {},
  };
  const c = new OnlineMatchController(server.view(view), link, room);
  c.onStep((s) => steps.push(s));
  c.onReset((s) => resets.push(s));
  return c;
}
const settle = () => new Promise((r) => { queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => r(null)))); });

beforeEach(() => { server = new FakeServer(); calls = []; notices = []; gone = 0; steps = []; resets = []; vi.useFakeTimers({ now: 5_000_000, toFake: ['Date', 'setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('updates', () => {
  it('delivers steps in order, once each, with before and after', () => {
    const c = open();
    const [a, b, d] = [server.step(), server.step(), server.step()];
    c.applyUpdate(a); c.applyUpdate(b); c.applyUpdate(a); c.applyUpdate(b); c.applyUpdate(d);
    expect(steps.map((s) => s.seq)).toEqual([1, 2, 3]);
    expect(steps[1]!.before).toBe(steps[0]!.after);
    expect(c.getSnapshot().state).toEqual(server.state);
    expect(resets).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  it('closes a gap with match:sync, jumps to the view and replays what arrived meanwhile', async () => {
    const c = open();
    c.applyUpdate(server.step());
    server.step(); // lost on the way
    c.applyUpdate(server.step());
    expect(calls.map((x) => x.event)).toEqual(['match:sync']);
    const view = server.view();
    c.applyUpdate(server.step()); // arrives while the sync is running
    expect(steps).toHaveLength(1);
    calls[0]!.answer({ ok: true, match: view } as OnlineResult);
    await settle();
    expect(resets.map((s) => s.actionCount)).toEqual([3]);
    expect(steps.map((s) => s.seq)).toEqual([1, 4]);
    expect(steps[1]!.before.actionCount).toBe(3);
    expect(c.getSnapshot().state).toEqual(server.state);
  });

  it('accepts an older state after a server crash', () => {
    const c = open();
    const old = server.view();
    c.applyUpdate(server.step());
    c.applyView(old);
    expect(c.getSnapshot().state.actionCount).toBe(0);
    expect(resets).toHaveLength(1);
  });

  it('keeps the snapshot stable until something changes', () => {
    const c = open();
    const before = c.getSnapshot();
    expect(c.getSnapshot()).toBe(before);
    c.applyUpdate({ ...server.step(), matchId: 'other' });
    expect(c.getSnapshot()).toBe(before);
  });
});

describe('clock', () => {
  it('converts the server deadline to local time and ignores network delay', () => {
    // Local clock is 4,000,000 ahead of the server and the first message took 300 ms.
    vi.setSystemTime(5_000_300);
    const c = open();
    expect(c.getSnapshot().deadline).toBe(1_015_000 + 4_000_300);
    vi.setSystemTime(5_002_010); // sent at 1,002,000, 10 ms on the way: a better estimate
    server.now = 1_002_000;
    server.deadline = 1_030_000;
    c.applyUpdate(server.step());
    expect(c.getSnapshot().deadline).toBe(5_030_010);
    vi.setSystemTime(5_009_000); // a slow message must not move the deadline
    server.now = 1_003_000;
    c.applyUpdate(server.step());
    expect(c.getSnapshot().deadline).toBe(5_030_010);
    server.deadline = null;
    c.applyUpdate(server.step());
    expect(c.getSnapshot().deadline).toBeNull();
  });
});

describe('intents', () => {
  it('sends only when it is my turn, once, and never a die or a state', async () => {
    const c = open();
    c.move(0);
    c.roll(); c.roll();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ event: 'match:roll', payload: { matchId: 'm', seq: 0 } });
    expect(Object.keys(calls[0]!.payload)).toEqual(['matchId', 'seq']);
    calls[0]!.answer({ ok: true });
    c.applyUpdate(server.step());
    await settle();
    c.move(2);
    expect(calls[1]).toMatchObject({ event: 'match:move', payload: { matchId: 'm', seq: 1, token: 2 } });
    calls[1]!.answer({ ok: true });
    c.applyUpdate(server.step()); // turn passes to seat 2
    await settle();
    c.roll(); c.move(0);
    expect(calls).toHaveLength(2);
  });

  it('resyncs after a refused intent and reports a second tab', async () => {
    const c = open();
    c.roll();
    calls[0]!.answer({ ok: false, error: 'stale', message: 'x' });
    await settle();
    expect(calls.map((x) => x.event)).toEqual(['match:roll', 'match:sync']);
    calls[1]!.answer({ ok: true, match: server.view() } as OnlineResult);
    await settle();
    expect(resets).toHaveLength(0); // same state: nothing to jump to
    c.roll();
    calls[2]!.answer({ ok: false, error: 'bad-request', message: 'You are playing in another tab.' });
    await settle();
    expect(notices).toEqual(['You are playing in another tab.']);
  });

  it('tells the store when the match no longer exists', async () => {
    const c = open();
    c.roll();
    calls[0]!.answer({ ok: false, error: 'match-not-found', message: '' });
    await settle();
    expect(gone).toBe(1);
  });

  it('spectators cannot act', () => {
    const c = open({ mySeat: null });
    c.roll(); c.react('laugh'); c.rematch();
    expect(calls).toHaveLength(0);
    expect(c.getSnapshot()).toMatchObject({ controllable: [], mySeat: null, rematch: null });
  });

  it('does nothing while the connection is down and resumes with the next session view', () => {
    const c = open();
    c.setLink('reconnecting');
    expect(c.getSnapshot().link).toBe('reconnecting');
    c.roll();
    expect(calls).toHaveLength(0);
    server.step();
    c.applyView(server.view());
    expect(c.getSnapshot().link).toBe('online');
    expect(resets).toHaveLength(1);
    c.move(0);
    expect(calls.map((x) => x.event)).toEqual(['match:move']);
  });

  it('any touch takes the seat back from the autopilot', () => {
    const c = open({ seats: [seat(0, { autopilot: true }), seat(2)] });
    window.dispatchEvent(new Event('pointerdown'));
    expect(calls).toMatchObject([{ event: 'match:roll', payload: { seq: 1_000_000 } }]);
    c.applySeats([seat(0), seat(2)], 3);
    window.dispatchEvent(new Event('pointerdown'));
    expect(calls).toHaveLength(1);
    expect(c.getSnapshot().spectators).toBe(3);
    c.dispose();
  });
});

describe('result and rematch', () => {
  const room = (votes: string[], ids = ['p0', 'p2']): RoomState => ({
    code: 'ABC234', hostId: 'p0', settings: { playerCount: 2, rules: 'blitz', turnSeconds: 15, allowSpectators: true }, seats: [0, 2],
    members: ids.map((id) => ({ playerId: id, name: id, avatar: 'tiger', level: 1, seat: Number(id[1]) as 0 | 2, ready: false, connected: true, isHost: id === 'p0' })),
    bots: [], spectators: 0, status: 'finished', matchId: 'm', rematchVotes: votes,
  });

  it('counts votes and becomes impossible when the opponent leaves', async () => {
    const c = open({}, room([]));
    c.rematch();
    expect(calls).toHaveLength(0); // not before the end
    c.applyResult({ ranking: [0, 2], durationMs: 1, rewards: null, verified: true, fairness: null });
    calls.shift(); // the state was behind the result, so it asks for the final view
    c.applyRoom(room(['p2']));
    expect(c.getSnapshot().rematch).toEqual({ requested: false, votes: 1, needed: 2 });
    c.rematch(); c.rematch();
    expect(calls.map((x) => x.event)).toEqual(['match:rematch']);
    expect(c.getSnapshot().rematch!.requested).toBe(true);
    c.applyRoom(room([], ['p0']));
    expect(c.getSnapshot().rematch).toBeNull();
    calls[0]!.answer({ ok: false, error: 'bad-request', message: 'Nobody is left to play against.' });
    await settle();
    expect(notices).toHaveLength(1);
  });

  it('passes reactions on', () => {
    const c = open();
    const seen: unknown[] = [];
    c.onReaction((r) => seen.push(r));
    c.applyReaction(2, 'clap');
    expect(seen).toEqual([{ seat: 2, reaction: 'clap', at: 5_000_000 }]);
  });
});

describe('dice verification', () => {
  const seed = 'a'.repeat(64);
  /** Plays until four dice have been rolled, all taken from the seed. */
  const playFour = (c: OnlineMatchController) => {
    while (server.state.rollCount < 4) {
      const { state } = server;
      c.applyUpdate(server.play(state.phase === 'roll'
        ? { type: 'ROLL', seat: state.turn, value: dieAt(seed, state.rollCount) }
        : { type: 'MOVE', seat: state.turn, token: state.movable[0]! }));
    }
  };
  const result = (over: Partial<NonNullable<MatchResult['fairness']>> = {}): MatchResult => ({
    ranking: [0, 2], durationMs: 1, rewards: null, verified: true,
    fairness: { seed, commitment: commitmentFor(seed), rolls: [0, 1, 2, 3].map((i) => dieAt(seed, i)), ...over },
  });
  const checksOut = (c: OnlineMatchController) => {
    const f = c.getSnapshot().result!.fairness!;
    return verifyDice(f.seed, f.commitment, f.rolls as (1 | 2 | 3 | 4 | 5 | 6)[]);
  };

  it('accepts an honest reveal', () => {
    const c = open({ commitment: commitmentFor(seed) });
    playFour(c); c.applyResult(result());
    expect(checksOut(c)).toBe(true);
  });

  it('rejects a seed that was swapped after the match, even with a matching new commitment', () => {
    const other = 'b'.repeat(64);
    const c = open({ commitment: commitmentFor(seed) });
    playFour(c);
    c.applyResult(result({ seed: other, commitment: commitmentFor(other), rolls: [0, 1, 2, 3].map((i) => dieAt(other, i)) }));
    expect(checksOut(c)).toBe(false);
  });

  it('rejects a die that was shown differently during the match', () => {
    const c = open({ commitment: commitmentFor(seed) });
    const honest = dieAt(seed, 0);
    c.applyUpdate(server.play({ type: 'ROLL', seat: 0, value: honest === 2 ? 3 : 2 }));
    c.applyResult(result());
    expect(checksOut(c)).toBe(false);
  });
});
