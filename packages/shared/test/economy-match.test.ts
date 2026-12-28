import { RULE_PRESETS } from '@ludo/engine';
import type { RulePresetId } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, applyMatch, createProfile } from '../src';
import type { AchievementId, LifetimeStats, MatchOutcome, Profile } from '../src';
import { NOW, outcome, veteran } from './fixtures';

const fresh = createProfile('p1', 'Asha', NOW);
const paid = (patch: Parameters<typeof outcome>[0]) => {
  const { coins, xp } = applyMatch(veteran(), outcome(patch)).rewards;
  return [coins, xp];
};

describe('match rewards by place', () => {
  it.each([
    [2, 1, 100, 100], [2, 2, 0, 60],
    [3, 1, 150, 100], [3, 2, 50, 60], [3, 3, 0, 40],
    [4, 1, 200, 100], [4, 2, 80, 60], [4, 3, 30, 40], [4, 4, 0, 25],
  ] as const)('%i players, place %i: %i coins, %i XP', (playerCount, rank, coins, xp) => {
    expect(paid({ playerCount, rank })).toEqual([coins, xp]);
  });
});

describe('multipliers', () => {
  it.each([
    [{ botDifficulty: 'easy' }, 100, 50], [{ botDifficulty: 'medium' }, 150, 75], [{ botDifficulty: 'hard' }, 200, 100],
    [{ mode: 'room' }, 300, 150], [{ mode: 'quick', botDifficulty: null }, 300, 150],
  ] as [Partial<MatchOutcome>, number, number][])('%o: %i coins, %i XP', (patch, coins, xp) => {
    expect(paid(patch as Parameters<typeof outcome>[0])).toEqual([coins, xp]);
  });

  it.each([['classic', 200, 100], ['quick', 120, 60], ['blitz', 80, 40], ['fortress', 250, 125]] as [RulePresetId, number, number][])(
    '%s: %i coins, %i XP', (rules, coins, xp) => expect(paid({ rules })).toEqual([coins, xp]));

  it('combine and round to whole numbers', () => {
    expect(paid({ playerCount: 4, rank: 4, botDifficulty: 'medium', rules: 'quick' })).toEqual([0, 11]); // 25 * 0.75 * 0.6 = 11.25
    expect(paid({ playerCount: 4, rank: 3, botDifficulty: 'easy', rules: 'fortress' })).toEqual([19, 25]); // 18.75
    for (const rules of Object.keys(RULE_PRESETS) as RulePresetId[]) {
      for (const rank of [1, 2, 3, 4]) expect(paid({ rules, rank, botDifficulty: 'easy' }).every(Number.isInteger)).toBe(true);
    }
  });
});

describe('capture bonus', () => {
  it.each([[0, 0], [1, 2], [9, 18], [10, 20], [11, 20], [40, 20]])('%i captures add %i coins and XP, whatever the multiplier', (captures, bonus) => {
    expect(paid({ stats: { captures } })).toEqual([200 + bonus, 100 + bonus]);
    expect(paid({ botDifficulty: 'easy', stats: { captures } })).toEqual([100 + bonus, 50 + bonus]);
  });
});

describe('the breakdown', () => {
  it('has lines that add up, and moves the profile by exactly that much', () => {
    const { profile, rewards } = applyMatch(fresh, outcome({ stats: { captures: 3, timesCaptured: 0 } }));
    expect(rewards.lines.map((l) => l.label)).toEqual(['1st place', '3 captures', 'First Victory', 'Gotcha', 'Untouchable']);
    expect(rewards.lines.reduce((n, l) => n + l.coins, 0)).toBe(rewards.coins);
    expect(rewards.lines.reduce((n, l) => n + l.xp, 0)).toBe(rewards.xp);
    expect(profile.coins - fresh.coins).toBe(rewards.coins);
    expect(profile.xp - fresh.xp).toBe(rewards.xp);
    expect(rewards.unlocked).toEqual(['first-win', 'first-capture', 'untouchable']);
    expect(rewards).toMatchObject({ coins: 200 + 6 + 400, xp: 100 + 6 + 195, levelBefore: 1, levelAfter: 3 });
  });

  it('says "1 capture" for one', () => {
    expect(applyMatch(fresh, outcome({ rank: 2, stats: { captures: 1 } })).rewards.lines.map((l) => l.label)).toEqual(['2nd place', '1 capture', 'Gotcha']);
  });
});

describe('statistics', () => {
  it('a win against hard bots', () => {
    const stats = { captures: 2, timesCaptured: 1, sixes: 7, rolls: 60, tokensHome: 4, stepsMoved: 224 };
    const { profile } = applyMatch(veteran({ winStreak: 4, bestWinStreak: 4, wins: 4, matches: 4 }), outcome({ stats }));
    expect(profile.stats).toEqual({
      ...stats, matches: 5, wins: 5, losses: 0, onlineMatches: 0, onlineWins: 0, hardBotWins: 1, untouchedWins: 0, winStreak: 5, bestWinStreak: 5, dailyClaims: 0,
    });
  });

  it('second place is a loss and ends the streak, but keeps the best one', () => {
    const { profile } = applyMatch(veteran({ winStreak: 2, bestWinStreak: 2 }), outcome({ rank: 2 }));
    expect(profile.stats).toMatchObject({ matches: 1, wins: 0, losses: 1, winStreak: 0, bestWinStreak: 2, hardBotWins: 0 });
  });

  it('an untouched online win', () => {
    const { profile } = applyMatch(veteran(), outcome({ mode: 'quick', botDifficulty: null, stats: { timesCaptured: 0 } }));
    expect(profile.stats).toMatchObject({ onlineMatches: 1, onlineWins: 1, untouchedWins: 1, hardBotWins: 0 });
  });

  it('an untouched loss is no untouched win', () => {
    expect(applyMatch(veteran(), outcome({ rank: 3, stats: { timesCaptured: 0 } })).profile.stats.untouchedWins).toBe(0);
  });
});

describe('matches that pay nothing', () => {
  it('pass-and-play leaves the profile exactly as it was', () => {
    const { profile, rewards } = applyMatch(fresh, outcome({ mode: 'local', stats: { captures: 9 } }));
    expect(profile).toBe(fresh);
    expect(rewards).toEqual({ coins: 0, xp: 0, lines: [], levelBefore: 1, levelAfter: 1, unlocked: [] });
  });

  it('a forfeit pays nothing and counts as a loss, whatever the rank says', () => {
    const before: Profile = { ...fresh, stats: { ...fresh.stats, winStreak: 2, bestWinStreak: 2 } };
    const { profile, rewards } = applyMatch(before, outcome({ mode: 'room', rank: 1, forfeited: true, stats: { captures: 9 } }));
    expect(rewards).toMatchObject({ coins: 0, xp: 0, lines: [], unlocked: [] });
    expect(profile).toMatchObject({ coins: before.coins, xp: before.xp, achievements: {} });
    expect(profile.stats).toMatchObject({ matches: 1, losses: 1, wins: 0, onlineMatches: 1, onlineWins: 0, captures: 0, winStreak: 0, bestWinStreak: 2 });
  });

  it('an achievement completed by a forfeit pays with the next finished match', () => {
    const almost: Profile = { ...fresh, stats: { ...fresh.stats, matches: 49 } };
    const afterForfeit = applyMatch(almost, outcome({ mode: 'room', forfeited: true })).profile;
    expect(afterForfeit.achievements).toEqual({});
    expect(applyMatch(afterForfeit, outcome({ rank: 4 })).rewards.unlocked).toContain('veteran');
  });
});

describe('achievements', () => {
  const oneShort: [AchievementId, Partial<LifetimeStats>, Parameters<typeof outcome>[0]][] = [
    ['first-win', {}, {}],
    ['first-capture', {}, { rank: 2, stats: { captures: 1 } }],
    ['hunter', { captures: 49 }, { rank: 2, stats: { captures: 1 } }],
    ['homebody', { tokensHome: 39 }, { rank: 2, stats: { tokensHome: 1 } }],
    ['lucky-six', { sixes: 99 }, { rank: 2, stats: { sixes: 1 } }],
    ['untouchable', {}, { stats: { timesCaptured: 0 } }],
    ['bot-slayer', { hardBotWins: 4 }, {}],
    ['social', { onlineMatches: 4 }, { mode: 'room', rank: 2 }],
    ['veteran', { matches: 49 }, { rank: 2 }],
    ['streak-3', { winStreak: 2, bestWinStreak: 2 }, {}],
    ['champion', { wins: 24 }, {}],
  ];

  it.each(oneShort)('%s unlocks exactly when its goal is reached, and pays once', (id, stats, match) => {
    const { [id]: _, ...others } = veteran().achievements;
    const before: Profile = { ...veteran(stats), achievements: others };
    const reward = ACHIEVEMENTS.find((a) => a.id === id)!;

    const first = applyMatch(before, outcome(match));
    expect(first.rewards.unlocked).toEqual([id]);
    expect(first.rewards.lines).toContainEqual({ label: reward.name, coins: reward.coins, xp: reward.xp });
    expect(first.profile.achievements[id]).toEqual({ unlockedAt: NOW });

    const second = applyMatch(first.profile, outcome({ ...match, finishedAt: NOW + 1 }));
    expect(second.rewards.unlocked).toEqual([]);
    expect(second.profile.achievements[id]).toEqual({ unlockedAt: NOW });
  });

  it('covers every achievement that a match can unlock', () => {
    expect([...oneShort.map(([id]) => id), 'regular'].sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
  });
});

it('never mutates the profile it was given', () => {
  const before = structuredClone(fresh);
  applyMatch(fresh, outcome({ stats: { captures: 5 } }));
  expect(fresh).toEqual(before);
});
