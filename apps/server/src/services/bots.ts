import { AVATARS, seededRandom } from '@ludo/shared';
import type { AvatarId, Difficulty } from '@ludo/shared';

/** "Bot" is part of every name, so computer players can never be mistaken for people - not even in a match history. */
const BOT_NAMES = ['Kavi', 'Mira', 'Zuri', 'Otto', 'Nila', 'Remy', 'Tara', 'Hugo', 'Ines', 'Juno', 'Arlo', 'Suri'] as const;
const BOT_LEVEL: Readonly<Record<Difficulty, number>> = { easy: 3, medium: 14, hard: 36 };

export interface BotIdentity { name: string; avatar: AvatarId }

const take = <T>(pool: T[], random: () => number): T => pool.splice(Math.floor(random() * pool.length), 1)[0]!;

export const botLevel = (difficulty: Difficulty): number => BOT_LEVEL[difficulty];

/** An identity nobody at the table uses yet. */
export function pickBot(taken: readonly BotIdentity[], random: () => number = Math.random): BotIdentity {
  const names = BOT_NAMES.map((n) => `Bot ${n}`).filter((n) => !taken.some((t) => t.name === n));
  const avatars = AVATARS.map((a) => a.id).filter((a) => !taken.some((t) => t.avatar === a));
  return { name: take(names, random), avatar: take(avatars, random) };
}

/** Same derivation as the browser (apps/web/src/match/bots.ts), so the history lists the opponents the player saw. */
export function soloBots(seed: string, howMany: number, humanAvatar: AvatarId): BotIdentity[] {
  const random = seededRandom(`${seed}:bot-identities`);
  const names = [...BOT_NAMES];
  const avatars = AVATARS.map((a) => a.id).filter((id) => id !== humanAvatar);
  return Array.from({ length: howMany }, () => {
    const bot = { name: `Bot ${take(names, random)}`, avatar: take(avatars, random) };
    random(); // the browser draws a level here
    return bot;
  });
}
