import type { Seat } from '@ludo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMatch } from '../src/match/store';
import type { LocalConfig } from '../src/match/store';
import { useProfile } from '../src/profile/store';
import { current, playToResult, playUntil, startApp, verifyLog, watch } from './match-support';

const match = () => useMatch.getState();
const family: LocalConfig = {
  rules: 'blitz',
  players: [
    { seat: 3, name: 'Dadi', avatar: 'owl', kind: 'human' },
    { seat: 0, name: 'Asha', avatar: 'tiger', kind: 'human' },
    { seat: 1, name: 'Chip', avatar: 'fox', kind: 'bot', difficulty: 'easy' },
  ],
};

beforeEach(async () => { vi.useFakeTimers(); await startApp(); });
afterEach(() => { match().clear(); vi.useRealTimers(); });

describe('pass and play', () => {
  it('seats people clockwise and gives this device control over all of them', () => {
    match().startLocal(family);
    const snapshot = current().getSnapshot();
    expect(snapshot).toMatchObject({ mode: 'local', controllable: [0, 3], mySeat: null, link: 'local', rules: 'blitz' });
    expect(snapshot.seats.map((s) => [s.seat, s.name, s.kind])).toEqual([[0, 'Asha', 'human'], [1, 'Chip', 'bot'], [3, 'Dadi', 'human']]);
    expect(snapshot.state.turn).toBe(0);
  });

  it('uses the skins of the profile for people', () => {
    useProfile.setState((s) => ({ profile: { ...s.profile!, loadout: { ...s.profile!.loadout, dice: 'ruby', token: 'gem' } } }));
    match().startLocal(family);
    const { seats } = current().getSnapshot();
    expect(seats.map((s) => [s.diceSkin, s.tokenSkin])).toEqual([['ruby', 'gem'], ['classic', 'classic'], ['ruby', 'gem']]);
  });

  it('plays to a result without rewards and without touching the profile', async () => {
    const before = useProfile.getState().profile;
    match().startLocal(family);
    const controller = current();
    const { actions } = watch(controller);
    await playToResult(controller);
    const { state, result } = controller.getSnapshot();
    expect(result).toMatchObject({ rewards: null, verified: false, ranking: state.ranking });
    expect(verifyLog({ seats: [0, 1, 3], rules: 'blitz' }, result!.fairness!.seed, [0, 3], 'easy', actions())).toEqual(state);
    expect(useProfile.getState().profile).toBe(before);
    expect(await useProfile.getState().backend!.history()).toEqual([]);
    expect(match().saved).toBeNull();
  });

  it('can be resumed with the same people', async () => {
    match().startLocal(family);
    await playUntil(current(), () => current().getSnapshot().state.actionCount >= 20);
    const { state, seats } = current().getSnapshot();
    match().clear();
    expect(match().saved).toMatchObject({ mode: 'local', rules: 'blitz', playerCount: 3 });
    expect(match().resume()).toBe(true);
    expect(current().getSnapshot()).toMatchObject({ state, seats });
  });

  it('lets the seat whose turn it is react', async () => {
    match().startLocal({ ...family, players: family.players.filter((p) => p.kind === 'human') });
    const controller = current();
    const seen: Seat[] = [];
    controller.onReaction((r) => seen.push(r.seat));
    controller.react('hello');
    await playUntil(controller, () => controller.getSnapshot().state.turn === 3);
    controller.react('hello');
    expect(seen).toEqual([0, 3]);
  });

  it('a match between bots only runs at a pace people can watch', async () => {
    match().startLocal({ rules: 'blitz', players: family.players.map((p) => ({ ...p, kind: 'bot' as const, difficulty: 'easy' as const })) });
    const controller = current();
    watch(controller);
    await vi.advanceTimersByTimeAsync(5000);
    const { actionCount } = controller.getSnapshot().state;
    expect(actionCount).toBeGreaterThan(4);
    expect(actionCount).toBeLessThan(25);
  });

  it('refuses impossible line-ups and keeps the running match', () => {
    match().startLocal(family);
    const running = current();
    const [first] = family.players;
    expect(() => match().startLocal({ ...family, players: [first!] })).toThrow(RangeError);
    expect(() => match().startLocal({ ...family, players: [first!, first!] })).toThrow(RangeError);
    expect(current()).toBe(running);
  });

  it('rematch keeps the people and draws new dice', async () => {
    match().startLocal(family);
    const first = current();
    watch(first);
    await playToResult(first);
    first.rematch();
    expect(current()).not.toBe(first);
    expect(current().getSnapshot().seats.map((s) => s.name)).toEqual(['Asha', 'Chip', 'Dadi']);
    expect(current().getSnapshot().matchId).not.toBe(first.getSnapshot().matchId);
  });
});
