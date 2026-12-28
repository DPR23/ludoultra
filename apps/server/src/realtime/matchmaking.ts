import type { RulePresetId } from '@ludo/engine';
import type { MatchmakingState } from '@ludo/shared';
import { IntentError } from '../errors';
import type { Logger } from '../logger';
import type { Outbox } from './outbox';

interface Queue { playerCount: 2 | 4; rules: RulePresetId; waiting: { playerId: string; since: number }[]; timer?: NodeJS.Timeout }

type Launch = (playerIds: readonly string[], playerCount: 2 | 4, rules: RulePresetId, announce: (matchId: string) => void) => Promise<void>;

/** One queue per table size and rule set. A full table starts at once; otherwise computer players fill it after `fillMs`. */
export class Matchmaking {
  private readonly queues = new Map<string, Queue>();
  /** Players whose match is being created right now: they are in no queue any more and at no table yet. */
  private readonly launching = new Set<string>();
  private closed = false;

  constructor(private readonly out: Outbox, private readonly fillMs: number, private readonly launch: Launch, private readonly log: Logger) {}

  join(playerId: string, playerCount: 2 | 4, rules: RulePresetId): void {
    if (this.launching.has(playerId)) throw new IntentError('already-in-match', 'Your match is about to start.');
    this.cancel(playerId);
    const key = `${playerCount}:${rules}`;
    let queue = this.queues.get(key);
    if (!queue) this.queues.set(key, queue = { playerCount, rules, waiting: [] });
    queue.waiting.push({ playerId, since: Date.now() });
    if (queue.waiting.length >= playerCount) this.form(queue);
    else this.refresh(queue);
  }

  /** Returns true when the player was actually searching. */
  cancel(playerId: string): boolean {
    for (const queue of this.queues.values()) {
      const at = queue.waiting.findIndex((w) => w.playerId === playerId);
      if (at < 0) continue;
      queue.waiting.splice(at, 1);
      this.out.send([playerId], 'mm:state', { status: 'idle' });
      this.refresh(queue);
      return true;
    }
    return false;
  }

  stateFor(playerId: string): MatchmakingState {
    for (const queue of this.queues.values()) {
      const me = queue.waiting.find((w) => w.playerId === playerId);
      if (me) return { status: 'searching', since: me.since, playerCount: queue.playerCount, found: queue.waiting.length, fillsAt: this.fillsAt(queue) };
    }
    return { status: 'idle' };
  }

  /** Everybody in the queue starts together when the longest-waiting player has waited long enough. */
  private fillsAt(queue: Queue): number { return queue.waiting[0]!.since + this.fillMs; }

  private refresh(queue: Queue): void {
    clearTimeout(queue.timer);
    if (queue.waiting.length === 0 || this.closed) return;
    queue.timer = setTimeout(() => this.form(queue), Math.max(0, this.fillsAt(queue) - Date.now()));
    for (const w of queue.waiting) this.out.send([w.playerId], 'mm:state', this.stateFor(w.playerId));
  }

  private form(queue: Queue): void {
    if (this.closed) return;
    const group = queue.waiting.splice(0, queue.playerCount).map((w) => w.playerId);
    this.refresh(queue);
    if (group.length === 0) return;
    for (const id of group) this.launching.add(id);
    this.launch(group, queue.playerCount, queue.rules, (matchId) => this.out.send(group, 'mm:state', { status: 'found', matchId }))
      .catch((err: unknown) => {
        this.log.error({ err }, 'matchmaking could not start a match');
        this.out.send(group, 'mm:state', { status: 'idle' });
      })
      .finally(() => { for (const id of group) this.launching.delete(id); });
  }

  close(): void {
    this.closed = true;
    for (const q of this.queues.values()) clearTimeout(q.timer);
  }
}
