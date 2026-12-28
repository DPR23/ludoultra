import { ACHIEVEMENTS, AVATARS, findItem } from './catalog';
import type { Achievement, AchievementId, CatalogItem, ItemKind } from './catalog';
import type {
  DailyReward, EconomyError, EconomyResult, LifetimeStats, Loadout, MatchMode, MatchOutcome, Profile, RewardBreakdown,
} from './profile';

/* Pure functions, no clock, no randomness. The same code runs on the server (authoritative) and in the browser (offline profile). */

export const STARTING_COINS = 500;
export const MAX_LEVEL = 100;
/** Seven-day cycle; missing a UTC day restarts it. */
export const DAILY_REWARDS: readonly DailyReward[] = [
  { day: 1, coins: 50, xp: 10 }, { day: 2, coins: 75, xp: 15 }, { day: 3, coins: 100, xp: 20 }, { day: 4, coins: 125, xp: 25 },
  { day: 5, coins: 150, xp: 30 }, { day: 6, coins: 200, xp: 40 }, { day: 7, coins: 400, xp: 80 },
];

const DAY_MS = 86_400_000;
const NAME_LENGTH = { min: 2, max: 16 };

const COINS_BY_RANK: Readonly<Record<2 | 3 | 4, readonly number[]>> = { 2: [100, 0], 3: [150, 50, 0], 4: [200, 80, 30, 0] };
const XP_BY_RANK: readonly number[] = [100, 60, 40, 25];
const SOLO_MULTIPLIER = { easy: 0.5, medium: 0.75, hard: 1 } as const;
const ONLINE_MULTIPLIER = 1.5;
const RULES_MULTIPLIER = { classic: 1, quick: 0.6, blitz: 0.4, fortress: 1.25 } as const;
const CAPTURE_BONUS = { each: 2, max: 20 };
const PLACE_LABELS: readonly string[] = ['1st place', '2nd place', '3rd place', '4th place'];

export function utcDay(nowMs: number): number { return Math.floor(nowMs / DAY_MS); }

/* ---------- Profile ---------- */

function emptyStats(): LifetimeStats {
  return {
    matches: 0, wins: 0, losses: 0,
    onlineMatches: 0, onlineWins: 0, hardBotWins: 0, untouchedWins: 0,
    winStreak: 0, bestWinStreak: 0,
    captures: 0, timesCaptured: 0, sixes: 0, rolls: 0, tokensHome: 0, stepsMoved: 0,
    dailyClaims: 0,
  };
}

/** Spreads new players over the free avatars without randomness, so a lobby of guests does not look identical. */
function starterAvatar(id: string): Loadout['avatar'] {
  const free = AVATARS.filter((a) => a.unlock.type === 'free');
  const sum = [...id].reduce((total, char) => total + char.codePointAt(0)!, 0);
  return free[sum % free.length]!.id;
}

/** New guest profile. `name` is assumed clean. */
export function createProfile(id: string, name: string, now: number): Profile {
  return {
    id, name, createdAt: now,
    xp: 0,
    coins: STARTING_COINS,
    loadout: { dice: 'classic', token: 'classic', board: 'classic', avatar: starterAvatar(id) },
    owned: [],
    stats: emptyStats(),
    achievements: {},
    daily: { lastDay: null, streak: 0 },
  };
}

/** Trims, collapses whitespace; 2-16 chars of letters/digits/space/_-. from any script; null when invalid. */
export function cleanName(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const length = [...name].length;
  if (length < NAME_LENGTH.min || length > NAME_LENGTH.max) return null;
  // \p{M}: vowel signs in Devanagari, Tamil, Arabic... are combining marks, not letters.
  const allowed = /^[\p{L}\p{N} _.-][\p{L}\p{M}\p{N} _.-]*$/u.test(name);
  return allowed && /[\p{L}\p{N}]/u.test(name) ? name : null;
}

export function rename(profile: Profile, name: string): EconomyResult {
  const clean = cleanName(name);
  return clean === null ? fail(profile, 'invalid-name') : { ok: true, profile: { ...profile, name: clean } };
}

function fail(profile: Profile, error: EconomyError): { ok: false; error: EconomyError; profile: Profile } {
  return { ok: false, error, profile };
}

/* ---------- Levels ---------- */

const xpToComplete = (level: number): number => 100 + 50 * (level - 1);

/** Level n needs 100 + 50*(n-1) XP to complete. At MAX_LEVEL the bar stays full (intoLevel === needed). */
export function levelFor(xp: number): { level: number; intoLevel: number; needed: number } {
  let intoLevel = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  let level = 1;
  while (level < MAX_LEVEL && intoLevel >= xpToComplete(level)) {
    intoLevel -= xpToComplete(level);
    level++;
  }
  const needed = xpToComplete(level);
  return { level, intoLevel: level === MAX_LEVEL ? needed : intoLevel, needed };
}

/* ---------- Items ---------- */

const ownedKey = (kind: ItemKind, id: string): string => `${kind}:${id}`;

function mayUse(profile: Profile, item: CatalogItem): boolean {
  switch (item.unlock.type) {
    case 'free': return true;
    case 'coins': return profile.owned.includes(ownedKey(item.kind, item.id));
    case 'level': return levelFor(profile.xp).level >= item.unlock.level;
    case 'achievement': return profile.achievements[item.unlock.achievement] !== undefined;
  }
}

/** True when the profile may use the item (free, bought, level reached or achievement unlocked). */
export function isUnlocked(profile: Profile, kind: ItemKind, id: string): boolean {
  const item = findItem(kind, id);
  return item !== undefined && mayUse(profile, item);
}

export function purchase(profile: Profile, kind: ItemKind, id: string): EconomyResult {
  const item = findItem(kind, id);
  if (!item) return fail(profile, 'not-found');
  if (mayUse(profile, item)) return fail(profile, 'already-owned');
  if (item.unlock.type !== 'coins') return fail(profile, 'locked');
  if (profile.coins < item.unlock.price) return fail(profile, 'not-enough-coins');
  return {
    ok: true,
    profile: { ...profile, coins: profile.coins - item.unlock.price, owned: [...profile.owned, ownedKey(kind, id)] },
  };
}

/** Fails with 'not-owned' for something the shop sells and 'locked' for something that has to be earned. */
export function equip(profile: Profile, kind: ItemKind, id: string): EconomyResult {
  const item = findItem(kind, id);
  if (!item) return fail(profile, 'not-found');
  if (!mayUse(profile, item)) return fail(profile, item.unlock.type === 'coins' ? 'not-owned' : 'locked');
  return { ok: true, profile: { ...profile, loadout: { ...profile.loadout, [kind]: item.id } } };
}

/* ---------- Achievements ---------- */

const ACHIEVEMENT_STAT: Readonly<Record<AchievementId, keyof LifetimeStats>> = {
  'first-win': 'wins',
  'first-capture': 'captures',
  hunter: 'captures',
  homebody: 'tokensHome',
  'lucky-six': 'sixes',
  untouchable: 'untouchedWins',
  'bot-slayer': 'hardBotWins',
  social: 'onlineMatches',
  regular: 'dailyClaims',
  veteran: 'matches',
  'streak-3': 'bestWinStreak',
  champion: 'wins',
};

export function achievementProgress(profile: Profile, id: AchievementId): { value: number; goal: number; unlocked: boolean } {
  const goal = ACHIEVEMENTS.find((a) => a.id === id)?.goal ?? 1;
  return { value: Math.min(profile.stats[ACHIEVEMENT_STAT[id]], goal), goal, unlocked: profile.achievements[id] !== undefined };
}

function newlyReached(profile: Profile): Achievement[] {
  return ACHIEVEMENTS.filter((a) => {
    const { value, goal, unlocked } = achievementProgress(profile, a.id);
    return !unlocked && value >= goal;
  });
}

function sum<T>(items: readonly T[], pick: (item: T) => number): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

/** Records and pays every achievement the current stats have earned. Each pays once: recorded ones are skipped. */
function grantAchievements(profile: Profile, now: number): { profile: Profile; earned: Achievement[] } {
  const earned = newlyReached(profile);
  if (earned.length === 0) return { profile, earned };
  const recorded = Object.fromEntries(earned.map((a) => [a.id, { unlockedAt: now }]));
  return {
    earned,
    profile: {
      ...profile,
      coins: profile.coins + sum(earned, (a) => a.coins),
      xp: profile.xp + sum(earned, (a) => a.xp),
      achievements: { ...profile.achievements, ...recorded },
    },
  };
}

/* ---------- Daily reward ---------- */

/**
 * `streak` is the 0-based position of `next` in the cycle, already reset when a day was missed.
 * `resetsAt` is the UTC midnight at which the next reward opens (or, while claimable, at which the streak lapses).
 */
export function dailyStatus(profile: Profile, now: number): { claimable: boolean; streak: number; next: DailyReward; resetsAt: number } {
  const today = utcDay(now);
  const { lastDay, streak: stored } = profile.daily;
  const claimable = lastDay === null || lastDay < today;
  const kept = lastDay !== null && lastDay >= today - 1;
  const streak = kept ? stored % DAILY_REWARDS.length : 0;
  return { claimable, streak, next: DAILY_REWARDS[streak]!, resetsAt: (Math.max(today, lastDay ?? today) + 1) * DAY_MS };
}

export function claimDaily(profile: Profile, now: number): EconomyResult<{ reward: DailyReward; unlocked: AchievementId[] }> {
  const { claimable, streak, next: reward } = dailyStatus(profile, now);
  if (!claimable) return fail(profile, 'already-claimed');
  const claimed: Profile = {
    ...profile,
    coins: profile.coins + reward.coins,
    xp: profile.xp + reward.xp,
    daily: { lastDay: utcDay(now), streak: (streak + 1) % DAILY_REWARDS.length },
    stats: { ...profile.stats, dailyClaims: profile.stats.dailyClaims + 1 },
  };
  const { profile: paid, earned } = grantAchievements(claimed, now);
  return { ok: true, profile: paid, reward, unlocked: earned.map((a) => a.id) };
}

/* ---------- Match rewards ---------- */

const isOnline = (mode: MatchMode): boolean => mode === 'room' || mode === 'quick';

function rewardMultiplier(outcome: MatchOutcome): number {
  const opposition = isOnline(outcome.mode) ? ONLINE_MULTIPLIER : SOLO_MULTIPLIER[outcome.botDifficulty ?? 'easy'];
  return opposition * RULES_MULTIPLIER[outcome.rules];
}

function matchLines(outcome: MatchOutcome): RewardBreakdown['lines'] {
  const place = outcome.rank - 1;
  const multiplier = rewardMultiplier(outcome);
  const lines = [{
    label: PLACE_LABELS[place] ?? 'Finished',
    coins: Math.round((COINS_BY_RANK[outcome.playerCount][place] ?? 0) * multiplier),
    xp: Math.round((XP_BY_RANK[place] ?? 0) * multiplier),
  }];
  const { captures } = outcome.stats;
  if (captures > 0) {
    const bonus = Math.min(captures * CAPTURE_BONUS.each, CAPTURE_BONUS.max);
    lines.push({ label: captures === 1 ? '1 capture' : `${captures} captures`, coins: bonus, xp: bonus });
  }
  return lines;
}

function statsAfter(stats: LifetimeStats, outcome: MatchOutcome): LifetimeStats {
  const online = isOnline(outcome.mode);
  const counted = { ...stats, matches: stats.matches + 1, onlineMatches: stats.onlineMatches + (online ? 1 : 0) };
  if (outcome.forfeited) return { ...counted, losses: stats.losses + 1, winStreak: 0 };

  const won = outcome.rank === 1;
  const plusIf = (value: number, condition: boolean): number => value + (condition ? 1 : 0);
  const winStreak = won ? stats.winStreak + 1 : 0;
  const { captures, timesCaptured, sixes, rolls, tokensHome, stepsMoved } = outcome.stats;
  return {
    ...counted,
    wins: plusIf(stats.wins, won),
    losses: plusIf(stats.losses, !won),
    onlineWins: plusIf(stats.onlineWins, won && online),
    hardBotWins: plusIf(stats.hardBotWins, won && outcome.botDifficulty === 'hard'),
    untouchedWins: plusIf(stats.untouchedWins, won && timesCaptured === 0),
    winStreak,
    bestWinStreak: Math.max(stats.bestWinStreak, winStreak),
    captures: stats.captures + captures,
    timesCaptured: stats.timesCaptured + timesCaptured,
    sixes: stats.sixes + sixes,
    rolls: stats.rolls + rolls,
    tokensHome: stats.tokensHome + tokensHome,
    stepsMoved: stats.stepsMoved + stepsMoved,
  };
}

/**
 * Applies a finished match. Rules:
 *  - 'local' matches count for nothing (one person controls every seat): zero rewards and stats untouched.
 *  - coins by rank: 2p 100/0, 3p 150/50/0, 4p 200/80/30/0. XP: 100/60/40/25 by rank.
 *  - multipliers: solo easy x0.5, medium x0.75, hard x1; online x1.5. Quick rules x0.6, blitz x0.4, fortress x1.25. Round to integers.
 *  - +2 coins and +2 XP per capture (max 20 each). Forfeit = 0 everything and counts as a loss.
 *  - A win is rank 1. Achievements unlocked by the new stats pay out inside the same breakdown.
 */
export function applyMatch(profile: Profile, outcome: MatchOutcome): { profile: Profile; rewards: RewardBreakdown } {
  const levelBefore = levelFor(profile.xp).level;
  const nothing: RewardBreakdown = { coins: 0, xp: 0, lines: [], levelBefore, levelAfter: levelBefore, unlocked: [] };
  if (outcome.mode === 'local') return { profile, rewards: nothing };

  const counted: Profile = { ...profile, stats: statsAfter(profile.stats, outcome) };
  // A forfeit pays nothing at all, so an achievement it happens to complete waits for the next finished match.
  if (outcome.forfeited) return { profile: counted, rewards: nothing };

  const played = matchLines(outcome);
  const { profile: withAchievements, earned } = grantAchievements(counted, outcome.finishedAt);
  const next: Profile = {
    ...withAchievements,
    coins: withAchievements.coins + sum(played, (l) => l.coins),
    xp: withAchievements.xp + sum(played, (l) => l.xp),
  };
  const lines = [...played, ...earned.map((a) => ({ label: a.name, coins: a.coins, xp: a.xp }))];
  return {
    profile: next,
    rewards: {
      coins: sum(lines, (l) => l.coins),
      xp: sum(lines, (l) => l.xp),
      lines,
      levelBefore,
      levelAfter: levelFor(next.xp).level,
      unlocked: earned.map((a) => a.id),
    },
  };
}
