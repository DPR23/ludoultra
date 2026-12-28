import { randomUUID } from 'node:crypto';
import { setImmediate as yieldToEventLoop } from 'node:timers/promises';
import { chooseMove } from '@ludo/ai';
import type { Difficulty } from '@ludo/ai';
import { applyAction, createGame } from '@ludo/engine';
import type { GameAction, GameState, RulePresetId } from '@ludo/engine';
import { SOLO_HUMAN_SEAT, botRandom, dieAt, newSeed, soloGameConfig } from '@ludo/shared';
import type { Profile, RewardBreakdown } from '@ludo/shared';
import type { SoloLimits } from '../config';
import type { Database } from '../db/database';
import { HttpError } from '../errors';
import type { Logger } from '../logger';
import { soloBots } from './bots';
import { settleMatch } from './results';

export interface SoloSetup { playerCount: 2 | 3 | 4; rules: RulePresetId; difficulty: Difficulty }

export type Verdict = { ok: true; state: GameState } | { ok: false; at: number; reason: string };

const MAX_ATTEMPTS = 5;
const DAY_MS = 86_400_000;
/** Keep the event loop responsive while re-deriving hundreds of Hard decisions. */
const SLICE_MS = 12;

/** Replays a solo log and re-derives every die and every bot decision from the seed. */
export async function verifySoloLog(setup: SoloSetup, seed: string, actions: readonly GameAction[]): Promise<Verdict> {
  let state = createGame(soloGameConfig(setup.playerCount, setup.rules));
  let sliceStart = performance.now();
  for (const [at, action] of actions.entries()) {
    const fail = (reason: string): Verdict => ({ ok: false, at, reason });
    if (action.type === 'FORFEIT') return fail('leaving is never part of a finished solo match');
    if (action.type === 'ROLL' && action.value !== dieAt(seed, state.rollCount)) return fail('die does not match the seed');
    if (action.type === 'MOVE' && action.seat !== SOLO_HUMAN_SEAT) {
      if (state.phase !== 'move' || action.seat !== state.turn) return fail('move out of turn');
      if (action.token !== chooseMove(state, setup.difficulty, botRandom(seed, state.actionCount))) return fail('the computer would have moved differently');
    }
    const result = applyAction(state, action);
    if (!result.ok) return fail(`illegal action: ${result.reason}`);
    state = result.state;
    if (performance.now() - sliceStart > SLICE_MS) {
      await yieldToEventLoop();
      sliceStart = performance.now();
    }
  }
  return state.phase === 'over' ? { ok: true, state } : { ok: false, at: actions.length, reason: 'the match is not finished' };
}

interface SoloRow { player_id: string; seed: string; player_count: 2 | 3 | 4; rules: RulePresetId; difficulty: Difficulty; created_at: number; expires_at: number; attempts: number; status: string }

export class SoloService {
  /** One verification per player at a time; the rest of the CPU stays available for live matches. */
  private readonly verifying = new Set<string>();

  constructor(private readonly db: Database, private readonly limits: SoloLimits, private readonly log: Logger, private readonly now: () => number = Date.now) {}

  async start(playerId: string, setup: SoloSetup): Promise<{ matchId: string; seed: string }> {
    const now = this.now();
    const matchId = randomUUID();
    const seed = newSeed();
    await this.db.query(
      `INSERT INTO solo_matches (id, player_id, seed, player_count, rules, difficulty, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [matchId, playerId, seed, setup.playerCount, setup.rules, setup.difficulty, now, now + this.limits.expiryMs]);
    return { matchId, seed };
  }

  async finish(playerId: string, matchId: string, actions: GameAction[]): Promise<{ profile: Profile; rewards: RewardBreakdown }> {
    if (this.verifying.has(playerId)) throw new HttpError(429, 'busy', 'Your last match is still being checked.');
    this.verifying.add(playerId);
    try {
      return await this.verifyAndPay(playerId, matchId, actions);
    } finally {
      this.verifying.delete(playerId);
    }
  }

  private async verifyAndPay(playerId: string, matchId: string, actions: GameAction[]): Promise<{ profile: Profile; rewards: RewardBreakdown }> {
    const [row] = await this.db.query<SoloRow>('SELECT * FROM solo_matches WHERE id = $1 AND player_id = $2', [matchId, playerId]);
    if (!row) throw new HttpError(404, 'match-not-found', 'This match is unknown.');
    this.assertOpen(row);
    const now = this.now();
    if (now - row.created_at < actions.length * this.limits.minMsPerAction) {
      throw new HttpError(422, 'verification-failed', 'This match finished faster than it can be played.');
    }
    const setup: SoloSetup = { playerCount: row.player_count, rules: row.rules, difficulty: row.difficulty };
    const verdict = await verifySoloLog(setup, row.seed, actions);
    if (!verdict.ok) {
      await this.db.query(
        `UPDATE solo_matches SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= $2 THEN 'rejected' ELSE status END WHERE id = $1 AND status = 'open'`,
        [matchId, MAX_ATTEMPTS]);
      this.log.warn({ playerId, matchId, at: verdict.at, reason: verdict.reason }, 'solo match rejected');
      throw new HttpError(422, 'verification-failed', 'This match could not be verified, so it earns no rewards.');
    }
    return this.db.transaction(async (tx) => {
      // The profile lock comes first everywhere; it also serialises the daily count below.
      const [profile] = await tx.query<{ data: Profile }>('SELECT data FROM profiles WHERE player_id = $1 FOR UPDATE', [playerId]);
      const [locked] = await tx.query<SoloRow>('SELECT * FROM solo_matches WHERE id = $1 FOR UPDATE', [matchId]);
      if (!profile || !locked) throw new HttpError(404, 'match-not-found', 'This match is unknown.');
      this.assertOpen(locked);
      const [paid] = await tx.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM solo_matches WHERE player_id = $1 AND status = 'paid' AND finished_at >= $2`, [playerId, now - (now % DAY_MS)]);
      if ((paid?.n ?? 0) >= this.limits.dailyCap) {
        throw new HttpError(429, 'daily-cap', 'You have reached today\'s limit for computer match rewards. Come back tomorrow.');
      }
      await tx.query(`UPDATE solo_matches SET status = 'paid', finished_at = $2 WHERE id = $1`, [matchId, now]);
      const bots = soloBots(row.seed, setup.playerCount - 1, profile.data.loadout.avatar);
      const payouts = await settleMatch(tx, {
        matchId, mode: 'solo', rules: setup.rules, seed: row.seed, firstTurn: SOLO_HUMAN_SEAT, startedAt: row.created_at, finishedAt: now, state: verdict.state, actions,
        seats: verdict.state.players.map((p, i) => (p.seat === SOLO_HUMAN_SEAT
          ? { seat: p.seat, playerId, name: profile.data.name, avatar: profile.data.loadout.avatar, difficulty: null }
          : { ...bots[i - 1]!, seat: p.seat, playerId: null, difficulty: setup.difficulty })),
      });
      return payouts.get(playerId)!;
    });
  }

  private assertOpen(row: SoloRow): void {
    if (row.status === 'paid') throw new HttpError(409, 'already-finished', 'This match was already rewarded.');
    if (row.status !== 'open') throw new HttpError(422, 'verification-failed', 'This match can no longer be verified.');
    if (row.expires_at < this.now()) throw new HttpError(410, 'expired', 'This match was started too long ago to earn rewards.');
  }

  /** Housekeeping: abandoned and old solo rows have no further use. */
  async cleanUp(): Promise<void> {
    await this.db.query(`DELETE FROM solo_matches WHERE (status = 'open' AND expires_at < $1) OR (status <> 'open' AND created_at < $2)`, [this.now(), this.now() - 7 * DAY_MS]);
  }
}
