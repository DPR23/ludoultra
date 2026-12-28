export interface Rule { /** burst size */ max: number; /** time to refill the whole burst */ perMs: number }

/** Token buckets in memory. Limits are per process, which is enough for a single game server. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number; perMs: number }>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(private readonly scale: number, private readonly now: () => number = Date.now) {
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }

  /** Takes one token. Returns 0 when allowed, otherwise the milliseconds until the next one is available. */
  take(name: string, who: string, rule: Rule): number { return this.check(name, who, rule, 1); }

  /** Same answer without taking anything: for limits that only count failures. */
  peek(name: string, who: string, rule: Rule): number { return this.check(name, who, rule, 0); }

  private check(name: string, who: string, rule: Rule, cost: 0 | 1): number {
    const max = rule.max * this.scale;
    const key = `${name}|${who}`;
    const now = this.now();
    const b = this.buckets.get(key) ?? { tokens: max, at: now, perMs: rule.perMs };
    b.tokens = Math.min(max, b.tokens + ((now - b.at) / rule.perMs) * max);
    b.at = now;
    this.buckets.set(key, b);
    if (b.tokens >= 1) { b.tokens -= cost; return 0; }
    return Math.ceil(((1 - b.tokens) / max) * rule.perMs);
  }

  private sweep(): void {
    const now = this.now();
    for (const [key, b] of this.buckets) if (now - b.at > b.perMs) this.buckets.delete(key);
  }

  close(): void { clearInterval(this.sweeper); }
}

const MINUTE = 60_000;
export const LIMITS = {
  /** REST, per IP and per player. */
  api: { max: 240, perMs: MINUTE },
  player: { max: 120, perMs: MINUTE },
  guest: { max: 30, perMs: 10 * MINUTE },
  soloStart: { max: 20, perMs: MINUTE },
  soloFinish: { max: 12, perMs: MINUTE },
  /** Wrong tokens, per IP. */
  badAuth: { max: 30, perMs: MINUTE },
  /** Socket.IO, per IP / per player. Far above what the fastest human or a reload loop produces. */
  connect: { max: 120, perMs: MINUTE },
  intent: { max: 60, perMs: 5_000 },
  reaction: { max: 6, perMs: 9_000 },
  roomCreate: { max: 20, perMs: MINUTE },
  /** Guessing room codes: failed joins only. */
  wrongCode: { max: 10, perMs: MINUTE },
} as const satisfies Record<string, Rule>;
