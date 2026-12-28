import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS, CATALOG, DAILY_REWARDS, MAX_LEVEL, STARTING_COINS, achievementProgress, claimDaily, cleanName, createProfile, dailyStatus, equip,
  findItem, isUnlocked, levelFor, purchase, rename, utcDay,
} from '../src';
import type { ItemKind, Profile } from '../src';
import { DAY, NOW } from './fixtures';

const fresh = createProfile('guest-1', 'Asha', NOW);
/** XP at which `level` begins. */
const xpAt = (level: number): number => Array.from({ length: level - 1 }, (_, i) => 100 + 50 * i).reduce((a, b) => a + b, 0);

describe('createProfile', () => {
  it('starts with coins, free items and nothing else', () => {
    expect(fresh).toMatchObject({ id: 'guest-1', name: 'Asha', createdAt: NOW, xp: 0, coins: STARTING_COINS, owned: [], achievements: {}, daily: { lastDay: null, streak: 0 } });
    expect(Object.values(fresh.stats).every((n) => n === 0)).toBe(true);
    for (const [kind, id] of Object.entries(fresh.loadout)) expect(isUnlocked(fresh, kind as ItemKind, id)).toBe(true);
  });

  it('gives guests different faces, but the same guest always the same one', () => {
    const avatars = Array.from({ length: 30 }, (_, i) => createProfile(`guest-${i}`, 'Guest', NOW).loadout.avatar);
    expect(new Set(avatars).size).toBeGreaterThan(3);
    expect(createProfile('guest-1', 'Other', 5).loadout.avatar).toBe(fresh.loadout.avatar);
  });

  it('shares no mutable parts between profiles', () => expect(createProfile('guest-1', 'Asha', NOW).stats).not.toBe(fresh.stats));
});

describe('cleanName', () => {
  it.each([
    ['  Asha  ', 'Asha'], ['Asha \t\n  Rao', 'Asha Rao'], ['a_b-c.9', 'a_b-c.9'], ['प्रिया', 'प्रिया'], ['José', 'José'], ['林小姐', '林小姐'],
    ['محمد', 'محمد'], ['ab', 'ab'], ['x'.repeat(16), 'x'.repeat(16)], ['Jose\u0301', 'José'],
  ])('accepts %j', (raw, clean) => expect(cleanName(raw)).toBe(clean));

  it.each(['', ' ', 'a', ' a ', 'x'.repeat(17), 'a<b>', 'a@b', 'Hi!', '🎲🎲', 'a\u200bb', 'a\u202eb', '--', '. .', '\u0301\u0301a', 'a/b', "O'Neil"])(
    'rejects %j', (raw) => expect(cleanName(raw)).toBeNull());

  it('rejects anything that is not text', () => {
    for (const raw of [null, undefined, 42, {}, ['ab']]) expect(cleanName(raw as unknown as string)).toBeNull();
  });
});

describe('levels', () => {
  it.each([
    [0, 1, 0, 100], [99, 1, 99, 100], [100, 2, 0, 150], [249, 2, 149, 150], [250, 3, 0, 200], [450, 4, 0, 250],
  ])('%i XP is level %i, %i of %i', (xp, level, intoLevel, needed) => expect(levelFor(xp)).toEqual({ level, intoLevel, needed }));

  it('changes exactly at every boundary', () => {
    for (let level = 2; level <= MAX_LEVEL; level++) {
      expect(levelFor(xpAt(level)).level).toBe(level);
      expect(levelFor(xpAt(level) - 1).level).toBe(level - 1);
    }
  });

  it('stops at the maximum with a full bar', () => {
    for (const xp of [xpAt(MAX_LEVEL), xpAt(MAX_LEVEL) + 1, 1e12]) {
      const { level, intoLevel, needed } = levelFor(xp);
      expect(level).toBe(MAX_LEVEL);
      expect(intoLevel).toBe(needed);
    }
  });

  it('treats broken XP as none', () => {
    for (const xp of [-5, NaN, Infinity]) expect(levelFor(xp).level).toBe(1);
  });
});

describe('items', () => {
  it('has a unique, findable entry for every item', () => {
    expect(new Set(CATALOG.map((i) => `${i.kind}:${i.id}`)).size).toBe(CATALOG.length);
    for (const item of CATALOG) expect(findItem(item.kind, item.id)).toBe(item);
  });

  it('unlocks free, bought, level and achievement items - and nothing else', () => {
    expect(isUnlocked(fresh, 'dice', 'classic')).toBe(true);
    expect(isUnlocked(fresh, 'dice', 'ruby')).toBe(false);
    expect(isUnlocked({ ...fresh, owned: ['dice:ruby'] }, 'dice', 'ruby')).toBe(true);
    expect(isUnlocked({ ...fresh, xp: xpAt(5) - 1 }, 'dice', 'midnight')).toBe(false);
    expect(isUnlocked({ ...fresh, xp: xpAt(5) }, 'dice', 'midnight')).toBe(true);
    expect(isUnlocked(fresh, 'dice', 'royal')).toBe(false);
    expect(isUnlocked({ ...fresh, achievements: { champion: { unlockedAt: 1 } } }, 'dice', 'royal')).toBe(true);
    expect(isUnlocked(fresh, 'dice', 'nope')).toBe(false);
  });

  it('owning an item of one kind says nothing about its namesake', () => {
    expect(isUnlocked({ ...fresh, owned: ['dice:holi'] }, 'board', 'holi')).toBe(false);
  });

  it('sells: takes the price once and records the item', () => {
    const bought = purchase(fresh, 'dice', 'ruby');
    expect(bought).toMatchObject({ ok: true, profile: { coins: STARTING_COINS - 400, owned: ['dice:ruby'] } });
    expect(purchase(bought.profile, 'dice', 'ruby')).toEqual({ ok: false, error: 'already-owned', profile: bought.profile });
    expect(fresh.owned).toEqual([]);
  });

  it('sells at exactly the price, not one coin below', () => {
    expect(purchase({ ...fresh, coins: 400 }, 'dice', 'ruby')).toMatchObject({ ok: true, profile: { coins: 0 } });
    expect(purchase({ ...fresh, coins: 399 }, 'dice', 'ruby')).toMatchObject({ ok: false, error: 'not-enough-coins' });
  });

  it.each([
    ['dice', 'nope', 'not-found'], ['hat', 'ruby', 'not-found'], ['dice', 'classic', 'already-owned'], ['dice', 'midnight', 'locked'], ['dice', 'royal', 'locked'],
  ] as [ItemKind, string, string][])('refuses to sell %s %s: %s', (kind, id, error) => {
    expect(purchase({ ...fresh, coins: 99_999 }, kind, id)).toMatchObject({ ok: false, error });
  });

  it('equips what may be used and explains why not otherwise', () => {
    const owner: Profile = { ...fresh, owned: ['token:gem'] };
    expect(equip(owner, 'token', 'gem')).toMatchObject({ ok: true, profile: { loadout: { token: 'gem', dice: 'classic', board: 'classic' } } });
    expect(equip(owner, 'token', 'lotus')).toMatchObject({ ok: false, error: 'not-owned' });
    expect(equip(owner, 'token', 'crown')).toMatchObject({ ok: false, error: 'locked' });
    expect(equip(owner, 'token', 'diya')).toMatchObject({ ok: false, error: 'locked' });
    expect(equip(owner, 'token', 'nope')).toMatchObject({ ok: false, error: 'not-found' });
    expect(owner.loadout.token).toBe('classic');
  });

  it('renames with a cleaned name only', () => {
    expect(rename(fresh, ' New  Name ')).toMatchObject({ ok: true, profile: { name: 'New Name' } });
    expect(rename(fresh, '!')).toEqual({ ok: false, error: 'invalid-name', profile: fresh });
  });
});

describe('daily reward', () => {
  const claim = (profile: Profile, now: number) => {
    const result = claimDaily(profile, now);
    if (!result.ok) throw new Error(result.error);
    return result;
  };

  it('is open for a new player and starts with day 1', () => {
    expect(dailyStatus(fresh, NOW)).toEqual({ claimable: true, streak: 0, next: DAILY_REWARDS[0], resetsAt: (utcDay(NOW) + 1) * DAY });
    const { profile, reward } = claim(fresh, NOW);
    expect(reward).toEqual(DAILY_REWARDS[0]);
    expect(profile).toMatchObject({ coins: STARTING_COINS + 50, xp: 10, daily: { lastDay: utcDay(NOW), streak: 1 }, stats: { dailyClaims: 1 } });
  });

  it('pays once per UTC day, not once per 24 hours', () => {
    const lateEvening = Date.UTC(2026, 0, 15, 23, 59, 59, 999);
    const { profile } = claim(fresh, lateEvening);
    expect(claimDaily(profile, lateEvening)).toEqual({ ok: false, error: 'already-claimed', profile });
    expect(dailyStatus(profile, lateEvening)).toEqual({ claimable: false, streak: 1, next: DAILY_REWARDS[1], resetsAt: lateEvening + 1 });
    expect(claim(profile, lateEvening + 1).reward).toEqual(DAILY_REWARDS[1]);
  });

  it('climbs through the week, pays the "Regular" achievement on day 7 and starts over on day 8', () => {
    let profile = fresh;
    const unlocked: string[] = [];
    for (let day = 0; day < 8; day++) {
      const result = claim(profile, NOW + day * DAY);
      expect(result.reward).toEqual(DAILY_REWARDS[day % 7]);
      unlocked.push(...result.unlocked);
      profile = result.profile;
    }
    expect(unlocked).toEqual(['regular']);
    expect(profile.coins).toBe(STARTING_COINS + 1100 + 50 + 300);
    expect(profile.xp).toBe(220 + 10 + 100);
  });

  it('restarts after a missed day', () => {
    const second = claim(claim(fresh, NOW).profile, NOW + DAY).profile;
    expect(second.daily.streak).toBe(2);
    expect(dailyStatus(second, NOW + 3 * DAY)).toMatchObject({ claimable: true, streak: 0, next: DAILY_REWARDS[0] });
    expect(claim(second, NOW + 3 * DAY).profile.daily.streak).toBe(1);
  });

  it('pays nothing extra when the clock runs backwards', () => {
    const { profile } = claim(fresh, NOW);
    expect(claimDaily(profile, NOW - DAY)).toMatchObject({ ok: false, error: 'already-claimed' });
    expect(dailyStatus(profile, NOW - DAY).resetsAt).toBe((utcDay(NOW) + 1) * DAY);
  });
});

describe('achievementProgress', () => {
  it('starts every achievement at zero with its own goal', () => {
    for (const { id, goal } of ACHIEVEMENTS) expect(achievementProgress(fresh, id)).toEqual({ value: 0, goal, unlocked: false });
  });

  it('never shows more than the goal', () => {
    const busy: Profile = { ...fresh, stats: { ...fresh.stats, captures: 73 }, achievements: { hunter: { unlockedAt: 1 } } };
    expect(achievementProgress(busy, 'hunter')).toEqual({ value: 50, goal: 50, unlocked: true });
    expect(achievementProgress(busy, 'first-capture')).toEqual({ value: 1, goal: 1, unlocked: false });
  });
});
