import type { GameEvent, Seat } from '@ludo/engine';
import { AVATARS, seededRandom } from '@ludo/shared';
import type { AvatarId, Difficulty, ReactionId, SeatInfo } from '@ludo/shared';

const BOT_NAMES = ['Kavi', 'Mira', 'Zuri', 'Otto', 'Nila', 'Remy', 'Tara', 'Hugo', 'Ines', 'Juno', 'Arlo', 'Suri'] as const;
const BOT_LEVELS: Readonly<Record<Difficulty, { from: number; to: number }>> = {
  easy: { from: 1, to: 6 },
  medium: { from: 8, to: 20 },
  hard: { from: 24, to: 48 },
};

export interface BotIdentity { name: string; avatar: AvatarId; level: number }

function takeRandom<T>(pool: T[], random: () => number): T {
  return pool.splice(Math.floor(random() * pool.length), 1)[0]!;
}

export function botLevel(difficulty: Difficulty, random: () => number): number {
  const { from, to } = BOT_LEVELS[difficulty];
  return from + Math.floor(random() * (to - from + 1));
}

/** Same seed, same opponents - so a resumed match shows the faces it started with. Nobody shares a face or a name. */
export function createBots(seed: string, howMany: number, difficulty: Difficulty, humanAvatar: AvatarId): BotIdentity[] {
  const random = seededRandom(`${seed}:bot-identities`);
  const names = [...BOT_NAMES];
  const avatars = AVATARS.map((a) => a.id).filter((id) => id !== humanAvatar);
  return Array.from({ length: howMany }, () => ({
    name: `Bot ${takeRandom(names, random)}`,
    avatar: takeRandom(avatars, random),
    level: botLevel(difficulty, random),
  }));
}

/* ---------- Reactions ---------- */

const REPLIES = {
  captured: { chance: 0.3, reactions: ['cry', 'angry', 'shock', 'oops'] },
  capturing: { chance: 0.2, reactions: ['laugh', 'cool'] },
  finish: { chance: 0.5, reactions: ['clap', 'well-played'] },
} as const satisfies Record<string, { chance: number; reactions: readonly ReactionId[] }>;

function maybe(kind: keyof typeof REPLIES, bots: readonly Seat[], random: () => number): { seat: Seat; reaction: ReactionId } | null {
  const { chance, reactions } = REPLIES[kind];
  if (bots.length === 0 || random() >= chance) return null;
  return { seat: bots[Math.floor(random() * bots.length)]!, reaction: reactions[Math.floor(random() * reactions.length)]! };
}

/** What a bot might say about the last action, if anything. Finishes matter more than captures. */
export function botReactionTo(events: readonly GameEvent[], seats: readonly SeatInfo[], random: () => number) {
  const bots = seats.filter((s) => s.kind === 'bot').map((s) => s.seat);
  const finish = events.find((e) => e.type === 'PLAYER_FINISHED');
  if (finish) return maybe('finish', bots.filter((b) => b !== finish.seat), random);
  const capture = events.find((e) => e.type === 'TOKEN_CAPTURED');
  if (!capture) return null;
  return maybe('captured', bots.filter((b) => b === capture.victimSeat), random)
    ?? maybe('capturing', bots.filter((b) => b === capture.seat), random);
}
