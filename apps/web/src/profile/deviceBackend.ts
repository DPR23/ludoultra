import {
  ACHIEVEMENTS, applyMatch, claimDaily, cleanName, createProfile, equip, findItem, isUnlocked, levelFor, newSeed, purchase, rename, utcDay,
} from '@ludo/shared';
import type {
  AchievementId, HistoryEntry, ItemKind, LeaderboardEntry, LeaderboardPeriod, LifetimeStats, Loadout, MatchOutcome, Profile,
} from '@ludo/shared';
import { isRecord, readJson, writeJson } from '../match/json';
import type { ProfileBackend } from './types';

export const DEVICE_PROFILE_KEY = 'ludo-ultra:device-profile';
const VERSION = 1;
const HISTORY_LIMIT = 50;
const WEEK_MS = 7 * 86_400_000;

interface DeviceData { version: typeof VERSION; profile: Profile; history: HistoryEntry[] }

/* ---------- Repairing stored data: anything unreadable falls back field by field, never throws ---------- */

function count(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function newDeviceProfile(now: number): Profile {
  const id = newSeed();
  return createProfile(`device-${id.slice(0, 16)}`, `Guest ${1000 + (parseInt(id.slice(16, 24), 16) % 9000)}`, now);
}

function repairStats(raw: unknown, empty: LifetimeStats): LifetimeStats {
  const saved = isRecord(raw) ? raw : {};
  const stats = { ...empty };
  for (const key of Object.keys(empty) as (keyof LifetimeStats)[]) stats[key] = count(saved[key]);
  return stats;
}

function repairAchievements(raw: unknown): Profile['achievements'] {
  const saved = isRecord(raw) ? raw : {};
  const known = ACHIEVEMENTS.flatMap(({ id }): [AchievementId, { unlockedAt: number }][] => {
    const entry = saved[id];
    return isRecord(entry) ? [[id, { unlockedAt: count(entry.unlockedAt) }]] : [];
  });
  return Object.fromEntries(known);
}

function repairOwned(raw: unknown): string[] {
  const keys = Array.isArray(raw) ? raw.filter((key) => typeof key === 'string') : [];
  return [...new Set(keys)].filter((key) => {
    const [kind, id] = key.split(':');
    return findItem(kind as ItemKind, id ?? '')?.unlock.type === 'coins';
  });
}

function repairDaily(raw: unknown, now: number): Profile['daily'] {
  const saved = isRecord(raw) ? raw : {};
  if (typeof saved.lastDay !== 'number' || !Number.isInteger(saved.lastDay)) return { lastDay: null, streak: 0 };
  // A device clock that was once set ahead must not lock the daily reward for years.
  return { lastDay: Math.min(saved.lastDay, utcDay(now)), streak: count(saved.streak) % 7 };
}

function repairLoadout(raw: unknown, profile: Profile): Loadout {
  const saved = isRecord(raw) ? raw : {};
  return (Object.keys(profile.loadout) as ItemKind[]).reduce((loadout, kind) => {
    const id = saved[kind];
    return typeof id === 'string' && isUnlocked(profile, kind, id) ? { ...loadout, [kind]: id } : loadout;
  }, profile.loadout);
}

function repairProfile(raw: unknown, now: number): Profile {
  const fresh = newDeviceProfile(now);
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '') return fresh;
  const base = createProfile(raw.id, (typeof raw.name === 'string' ? cleanName(raw.name) : null) ?? fresh.name, count(raw.createdAt, now));
  const profile: Profile = {
    ...base,
    xp: count(raw.xp),
    coins: count(raw.coins, base.coins),
    owned: repairOwned(raw.owned),
    stats: repairStats(raw.stats, base.stats),
    achievements: repairAchievements(raw.achievements),
    daily: repairDaily(raw.daily, now),
  };
  return { ...profile, loadout: repairLoadout(raw.loadout, profile) };
}

function isHistoryEntry(raw: unknown): raw is HistoryEntry {
  return isRecord(raw) && typeof raw.matchId === 'string' && typeof raw.mode === 'string' && typeof raw.rules === 'string'
    && isRecord(raw.stats) && Array.isArray(raw.opponents) && typeof raw.forfeited === 'boolean'
    && [raw.playerCount, raw.rank, raw.finishedAt, raw.durationMs, raw.coins, raw.xp].every((n) => Number.isFinite(n));
}

function read(now: number): DeviceData {
  const raw = readJson(DEVICE_PROFILE_KEY);
  const saved = isRecord(raw) && raw.version === VERSION ? raw : {};
  const history = Array.isArray(saved.history) ? saved.history.filter(isHistoryEntry).slice(0, HISTORY_LIMIT) : [];
  return { version: VERSION, profile: repairProfile(saved.profile, now), history };
}

/* ---------- Backend ---------- */

function myEntry({ profile, history }: DeviceData, period: LeaderboardPeriod, now: number): LeaderboardEntry {
  const base = {
    rank: 1, playerId: profile.id, name: profile.name, avatar: profile.loadout.avatar, level: levelFor(profile.xp).level, isMe: true,
  };
  if (period === 'all') return { ...base, wins: profile.stats.wins, matches: profile.stats.matches, xp: profile.xp };
  const week = history.filter((m) => m.finishedAt > now - WEEK_MS);
  return {
    ...base,
    wins: week.filter((m) => m.rank === 1 && !m.forfeited).length,
    matches: week.length,
    xp: week.reduce((total, m) => total + m.xp, 0),
  };
}

/**
 * Profile kept on this device only, for playing without the server. It re-reads storage on every call, so two open
 * tabs cannot overwrite each other's progress with a stale copy.
 */
export function createDeviceBackend(): ProfileBackend {
  const save = (data: DeviceData): void => writeJson(DEVICE_PROFILE_KEY, data);

  /** Runs one economy function on the stored profile and saves only when it succeeded. */
  function update<R extends { ok: boolean; profile: Profile }>(change: (profile: Profile, now: number) => R): R {
    const now = Date.now();
    const data = read(now);
    const result = change(data.profile, now);
    if (result.ok) save({ ...data, profile: result.profile });
    return result;
  }

  return {
    source: 'device',
    async load() {
      const data = read(Date.now());
      save(data);
      return data.profile;
    },
    rename: async (name) => update((profile) => rename(profile, name)),
    equip: async (kind, id) => update((profile) => equip(profile, kind, id)),
    buy: async (kind, id) => update((profile) => purchase(profile, kind, id)),
    claimDaily: async () => update((profile, now) => claimDaily(profile, now)),
    history: async () => read(Date.now()).history,
    async leaderboard(period) {
      const now = Date.now();
      const me = myEntry(read(now), period, now);
      return { entries: [me], me };
    },
    beginSolo: async () => ({ matchId: `solo-${newSeed().slice(0, 16)}`, seed: newSeed() }),
    async finishSolo(matchId, _actions, outcome: MatchOutcome) {
      const data = read(Date.now());
      if (data.history.some((m) => m.matchId === matchId)) return { ok: false, error: 'already-claimed' };
      const { profile, rewards } = applyMatch(data.profile, outcome);
      const entry: HistoryEntry = { ...outcome, matchId, coins: rewards.coins, xp: rewards.xp };
      save({ version: VERSION, profile, history: [entry, ...data.history].slice(0, HISTORY_LIMIT) });
      return { ok: true, profile, rewards };
    },
  };
}
