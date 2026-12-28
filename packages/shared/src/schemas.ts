import type { Difficulty } from '@ludo/ai';
import type { GameAction, RulePresetId, Seat, TokenId } from '@ludo/engine';
import { z } from 'zod';
import type { ItemKind, ReactionId } from './catalog';
import { REACTIONS } from './catalog';
import type { LeaderboardPeriod } from './profile';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type RoomSettings } from './protocol';

/**
 * Runtime validation of everything that crosses the wire towards the server (owner: Agent 4).
 * Every object is strict: unknown keys are rejected instead of silently ignored.
 */

/** Hard ceiling for a submitted solo log. The longest honest 4-player fortress games stay well below it. */
export const MAX_SOLO_ACTIONS = 6000;

const intUnion = <T extends number>(...values: [T, T, ...T[]]) =>
  z.union(values.map((v) => z.literal(v)) as unknown as [z.ZodLiteral<T>, z.ZodLiteral<T>, ...z.ZodLiteral<T>[]]) as unknown as z.ZodType<T>;

export const seatSchema: z.ZodType<Seat> = intUnion(0, 1, 2, 3);
export const tokenSchema: z.ZodType<TokenId> = intUnion(0, 1, 2, 3);
export const difficultySchema: z.ZodType<Difficulty> = z.enum(['easy', 'medium', 'hard']);
export const rulesSchema: z.ZodType<RulePresetId> = z.enum(['classic', 'quick', 'blitz', 'fortress']);
export const itemKindSchema: z.ZodType<ItemKind> = z.enum(['dice', 'token', 'board', 'avatar']);
export const reactionSchema: z.ZodType<ReactionId> = z.enum(REACTIONS.map((r) => r.id) as [ReactionId, ...ReactionId[]]);
/** Match ids are server-generated UUIDs. */
export const matchIdSchema = z.uuid();
export const roomCodeSchema = z.string().max(16)
  .transform((raw) => raw.trim().toUpperCase())
  .pipe(z.string().regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`), 'Room codes have 6 letters or digits.'));

export const roomSettingsSchema: z.ZodType<RoomSettings> = z.strictObject({
  playerCount: intUnion(2, 3, 4),
  rules: rulesSchema,
  turnSeconds: intUnion(15, 20, 30),
  allowSpectators: z.boolean(),
});

export const gameActionSchema: z.ZodType<GameAction> = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ROLL'), seat: seatSchema, value: intUnion(1, 2, 3, 4, 5, 6) }),
  z.strictObject({ type: z.literal('MOVE'), seat: seatSchema, token: tokenSchema }),
  z.strictObject({ type: z.literal('FORFEIT'), seat: seatSchema }),
]) as unknown as z.ZodType<GameAction>;

const seqSchema = z.number().int().min(0).max(1_000_000);
const none = z.strictObject({});

/** Payload schema for every client-to-server socket event. */
export const socketSchemas = {
  'room:create': z.strictObject({ settings: roomSettingsSchema }),
  'room:join': z.strictObject({ code: roomCodeSchema, as: z.enum(['player', 'spectator']) }),
  'room:leave': none,
  'room:ready': z.strictObject({ ready: z.boolean() }),
  'room:settings': z.strictObject({ settings: roomSettingsSchema }),
  'room:add-bot': z.strictObject({ difficulty: difficultySchema }),
  'room:remove-seat': z.strictObject({ seat: seatSchema }),
  'room:start': none,
  'mm:join': z.strictObject({ playerCount: intUnion(2, 4), rules: rulesSchema }),
  'mm:cancel': none,
  'match:roll': z.strictObject({ matchId: matchIdSchema, seq: seqSchema }),
  'match:move': z.strictObject({ matchId: matchIdSchema, seq: seqSchema, token: tokenSchema }),
  'match:react': z.strictObject({ matchId: matchIdSchema, reaction: reactionSchema }),
  'match:leave': z.strictObject({ matchId: matchIdSchema }),
  'match:sync': z.strictObject({ matchId: matchIdSchema }),
  'match:rematch': z.strictObject({ matchId: matchIdSchema }),
} as const;

const itemRef = z.strictObject({ kind: itemKindSchema, id: z.string().min(1).max(32) });

/** Body / query schemas for the REST routes. The name rules themselves live in `cleanName`. */
export const restSchemas = {
  guest: z.strictObject({ name: z.string().max(64).optional() }),
  rename: z.strictObject({ name: z.string().max(64) }),
  item: itemRef,
  empty: none,
  leaderboard: z.strictObject({ period: z.enum(['all', 'week'] satisfies LeaderboardPeriod[]).default('all') }),
  soloStart: z.strictObject({ playerCount: intUnion(2, 3, 4), rules: rulesSchema, difficulty: difficultySchema }),
  soloFinish: z.strictObject({ matchId: matchIdSchema, actions: z.array(gameActionSchema).min(1).max(MAX_SOLO_ACTIONS) }),
} as const;

/** `Authorization: Bearer <43 base64url characters>` (256 random bits). */
export const bearerTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
