import type { HistoryEntry, MatchOutcome } from '@ludo/shared';
import { STARTING_COINS, utcDay } from '@ludo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { safeStorage } from '../src/lib/storage';
import { DEVICE_PROFILE_KEY, createDeviceBackend } from '../src/profile/deviceBackend';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 4, 10, 9);
const solo = { playerCount: 4, rules: 'classic', difficulty: 'hard' } as const;

function outcome(patch: Partial<MatchOutcome> = {}): MatchOutcome {
  return {
    matchId: 'm', mode: 'solo', rules: 'classic', playerCount: 4, rank: 1, forfeited: false, seat: 0, botDifficulty: 'hard',
    stats: { rolls: 50, sixes: 8, captures: 2, timesCaptured: 1, stepsMoved: 224, tokensHome: 4 },
    opponents: [{ name: 'Bot Kavi', avatar: 'fox', rank: 2, bot: true }], finishedAt: Date.now(), durationMs: 1000, ...patch,
  };
}
const stored = () => JSON.parse(localStorage.getItem(DEVICE_PROFILE_KEY)!) as { version: number; profile: Record<string, unknown>; history: HistoryEntry[] };
const store = (value: unknown) => localStorage.setItem(DEVICE_PROFILE_KEY, typeof value === 'string' ? value : JSON.stringify(value));

beforeEach(() => { vi.useFakeTimers({ now: NOW }); void safeStorage.removeItem(DEVICE_PROFILE_KEY); });
afterEach(() => vi.useRealTimers());

describe('device profile', () => {
  it('creates a guest on first use and finds it again', async () => {
    const profile = await createDeviceBackend().load();
    expect(profile).toMatchObject({ coins: STARTING_COINS, xp: 0, createdAt: NOW });
    expect(profile.id).toMatch(/^device-[0-9a-f]{16}$/);
    expect(profile.name).toMatch(/^Guest \d{4}$/);
    expect(await createDeviceBackend().load()).toEqual(profile);
    expect(createDeviceBackend().source).toBe('device');
  });

  it('renames, buys, equips and claims with the shared rules, and keeps the changes', async () => {
    const backend = createDeviceBackend();
    await backend.load();
    expect(await backend.rename('  Asha ')).toMatchObject({ ok: true, profile: { name: 'Asha' } });
    expect(await backend.rename('?')).toMatchObject({ ok: false, error: 'invalid-name' });
    expect(await backend.equip('dice', 'ruby')).toMatchObject({ ok: false, error: 'not-owned' });
    expect(await backend.buy('dice', 'ruby')).toMatchObject({ ok: true, profile: { coins: 100 } });
    expect(await backend.buy('dice', 'glacier')).toMatchObject({ ok: false, error: 'not-enough-coins' });
    expect(await backend.equip('dice', 'ruby')).toMatchObject({ ok: true, profile: { loadout: { dice: 'ruby' } } });
    expect(await backend.claimDaily()).toMatchObject({ ok: true, reward: { day: 1, coins: 50 }, profile: { coins: 150 } });
    expect(await backend.claimDaily()).toMatchObject({ ok: false, error: 'already-claimed' });
    vi.setSystemTime(NOW + DAY);
    expect(await backend.claimDaily()).toMatchObject({ ok: true, reward: { day: 2 } });
    expect(await createDeviceBackend().load()).toMatchObject({ name: 'Asha', coins: 225, owned: ['dice:ruby'], loadout: { dice: 'ruby' } });
  });

  it('two open tabs do not undo each other', async () => {
    const [a, b] = [createDeviceBackend(), createDeviceBackend()];
    await a.load();
    await b.load();
    await a.rename('Asha');
    await b.buy('avatar', 'monkey');
    expect(await a.load()).toMatchObject({ name: 'Asha', owned: ['avatar:monkey'] });
  });

  it('still works when the browser refuses storage', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    const backend = createDeviceBackend();
    await backend.load();
    await backend.rename('Asha');
    expect(await backend.load()).toMatchObject({ name: 'Asha' });
    vi.restoreAllMocks();
  });
});

describe('solo matches', () => {
  it('issues a new match id and seed every time', async () => {
    const backend = createDeviceBackend();
    const [a, b] = [await backend.beginSolo(solo), await backend.beginSolo(solo)];
    expect(a.seed).toMatch(/^[0-9a-f]{64}$/);
    expect(a.seed).not.toBe(b.seed);
    expect(a.matchId).not.toBe(b.matchId);
  });

  it('pays once per match and writes the history', async () => {
    const backend = createDeviceBackend();
    const before = await backend.load();
    const paid = await backend.finishSolo('m1', [], outcome({ matchId: 'm1' }));
    if (!paid.ok) throw new Error(paid.error);
    expect(paid.rewards.coins).toBeGreaterThanOrEqual(204);
    expect(paid.profile.coins).toBe(before.coins + paid.rewards.coins);
    expect(await backend.history()).toEqual([{ ...outcome({ matchId: 'm1' }), coins: paid.rewards.coins, xp: paid.rewards.xp }]);
    expect(await backend.finishSolo('m1', [], outcome({ matchId: 'm1' }))).toEqual({ ok: false, error: 'already-claimed' });
    expect((await backend.load()).coins).toBe(paid.profile.coins);
  });

  it('keeps the newest 50 matches, newest first', async () => {
    const backend = createDeviceBackend();
    for (let i = 1; i <= 55; i++) await backend.finishSolo(`m${i}`, [], outcome({ matchId: `m${i}` }));
    const history = await backend.history();
    expect(history).toHaveLength(50);
    expect([history[0]!.matchId, history.at(-1)!.matchId]).toEqual(['m55', 'm6']);
    expect((await backend.load()).stats.matches).toBe(55);
  });
});

describe('leaderboard', () => {
  it('lists the player alone, for all time and for the last seven days', async () => {
    const backend = createDeviceBackend();
    const { id, name } = await backend.load();
    await backend.finishSolo('old', [], outcome({ matchId: 'old' }));
    vi.setSystemTime(NOW + 8 * DAY);
    await backend.finishSolo('new', [], outcome({ matchId: 'new', rank: 3 }));
    const profile = await backend.load();
    const all = await backend.leaderboard('all');
    expect(all.entries).toEqual([all.me]);
    expect(all.me).toMatchObject({ rank: 1, playerId: id, name, isMe: true, wins: 1, matches: 2, xp: profile.xp });
    const [latest] = await backend.history();
    expect((await backend.leaderboard('week')).me).toMatchObject({ rank: 1, wins: 0, matches: 1, xp: latest!.xp });
  });
});

describe('damaged data', () => {
  it.each(['', '{', 'null', '[]', '7', '"text"', '{"version":1}', '{"version":99,"profile":{"id":"x"}}', '{"version":1,"profile":{"id":5}}', '{"version":1,"profile":[]}'])(
    'starts over from %j', async (raw) => {
      store(raw);
      const backend = createDeviceBackend();
      expect(await backend.load()).toMatchObject({ coins: STARTING_COINS, xp: 0 });
      expect(await backend.history()).toEqual([]);
      expect(stored().version).toBe(1);
    });

  it('keeps every field that is still good', async () => {
    const backend = createDeviceBackend();
    await backend.load();
    const entry = { ...outcome({ matchId: 'ok' }), coins: 1, xp: 1 };
    const base = stored();
    store({
      ...base,
      history: [entry, null, { matchId: 'broken' }],
      profile: {
        ...base.profile, name: '<script>', coins: 1234.7, xp: 'many', owned: ['dice:ruby', 'dice:ruby', 'dice:midnight', 'dice:nope', 7, 'x'],
        loadout: { dice: 'ruby', token: 'crown', board: null, avatar: 'nope' }, stats: { wins: 3, matches: -4, captures: null },
        achievements: { hunter: { unlockedAt: 5 }, fake: { unlockedAt: 5 }, champion: 1 }, daily: { lastDay: utcDay(NOW) + 3650, streak: 12 },
      },
    });
    const profile = await backend.load();
    expect(profile.name).toMatch(/^Guest \d{4}$/);
    expect(profile).toMatchObject({ id: base.profile.id, coins: 1234, xp: 0, owned: ['dice:ruby'], achievements: { hunter: { unlockedAt: 5 } } });
    expect(Object.keys(profile.achievements)).toEqual(['hunter']);
    expect(profile.loadout).toMatchObject({ dice: 'ruby', token: 'classic', board: 'classic', avatar: base.profile.loadout && (base.profile.loadout as { avatar: string }).avatar });
    expect(profile.stats).toMatchObject({ wins: 3, matches: 0, captures: 0, losses: 0 });
    expect(profile.daily).toEqual({ lastDay: utcDay(NOW), streak: 5 });
    expect(await backend.history()).toEqual([entry]);
  });
});
