import { applyAction, createGame, previewMove } from '@ludo/engine';
import type { DieValue, GameAction, GameState, RulePresetId, Seat, Steps, TokenId } from '@ludo/engine';
import type { DiceSkinId, SeatInfo, TokenSkinId } from '@ludo/shared';
import type { MatchController, MatchSnapshot, MatchStep } from '../../match/types';

/** Development and test double: the real engine behind the MatchController contract, with a scripted or seeded die. */
export interface DemoOptions {
  seats?: Seat[];
  rules?: RulePresetId;
  /** Token positions to start from. */
  tokens?: Partial<Record<Seat, [Steps, Steps, Steps, Steps]>>;
  turn?: Seat;
  dice?: DieValue[];
  seed?: number;
  /** Seats played from this device. The others move by themselves after `think` ms. */
  controllable?: Seat[];
  mySeat?: Seat | null;
  think?: number;
  /** Delay between an intent and its step, like a server round trip. */
  latency?: number;
  /** Intents vanish. */
  deaf?: boolean;
  skins?: Partial<Record<Seat, { token?: TokenSkinId; dice?: DiceSkinId }>>;
  timers?: { set(fn: () => void, ms: number): unknown; clear(h: unknown): void };
}
const NAMES = ['Asha', 'Ravi', 'Meera', 'Dev'];

export class DemoController implements MatchController {
  readonly log: { presented: number[]; steps: MatchStep[] } = { presented: [], steps: [] };
  deaf: boolean;
  private snapshot: MatchSnapshot;
  private readonly changed = new Set<() => void>();
  private readonly stepped = new Set<(s: MatchStep) => void>();
  private readonly resets = new Set<(s: GameState) => void>();
  private timer: unknown = null;
  private random: number;
  private readonly timers: NonNullable<DemoOptions['timers']>;

  constructor(private readonly o: DemoOptions = {}) {
    this.deaf = o.deaf ?? false;
    this.random = o.seed ?? 7;
    this.timers = o.timers ?? { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as number) };
    const seats = o.seats ?? [0, 1, 2, 3];
    let state = createGame({ seats, rules: o.rules ?? 'classic', firstTurn: o.turn ?? seats[0]! });
    if (o.tokens) state = { ...state, players: state.players.map((p) => ({ ...p, tokens: o.tokens![p.seat] ?? p.tokens, stats: { ...p.stats, tokensHome: (o.tokens![p.seat] ?? p.tokens).filter((s) => s === 56).length } })) };
    const controllable = o.controllable ?? [];
    this.snapshot = {
      matchId: 'demo', mode: 'solo', rules: o.rules ?? 'classic', state, controllable,
      seats: seats.map((seat): SeatInfo => ({
        seat, color: state.players.find((p) => p.seat === seat)!.color, kind: controllable.includes(seat) ? 'human' : 'bot', playerId: null, name: NAMES[seat]!, avatar: 'tiger',
        level: 3, difficulty: null, tokenSkin: o.skins?.[seat]?.token ?? 'classic', diceSkin: o.skins?.[seat]?.dice ?? 'classic', connected: true, autopilot: false,
      })),
      mySeat: o.mySeat ?? null, deadline: null, turnSeconds: null, link: o.latency ? 'online' : 'local', spectators: 0, roomCode: null, result: null, rematch: null,
    };
  }

  begin(): void { this.think(); }
  getSnapshot(): MatchSnapshot { return this.snapshot; }
  subscribe(l: () => void): () => void { this.changed.add(l); return () => this.changed.delete(l); }
  onStep(l: (s: MatchStep) => void): () => void { this.stepped.add(l); return () => this.stepped.delete(l); }
  onReset(l: (s: GameState) => void): () => void { this.resets.add(l); return () => this.resets.delete(l); }
  onReaction(): () => void { return () => {}; }
  roll(): void { this.intent(() => ({ type: 'ROLL', seat: this.snapshot.state.turn, value: this.die() })); }
  move(token: TokenId): void { this.intent(() => ({ type: 'MOVE', seat: this.snapshot.state.turn, token })); }
  react(): void {}
  leave(): void {}
  rematch(): void {}
  dispose(): void { this.timers.clear(this.timer); this.timer = null; }

  presented(seq: number): void {
    this.log.presented.push(seq);
    if (seq === this.snapshot.state.actionCount) this.think();
  }

  /** Plays an action now and tells everybody. */
  play(action: GameAction): boolean {
    const before = this.snapshot.state;
    const r = applyAction(before, action);
    if (!r.ok) return false;
    this.snapshot = { ...this.snapshot, state: r.state };
    const step: MatchStep = { seq: r.state.actionCount, action, events: r.events, before, after: r.state };
    this.log.steps.push(step);
    for (const l of [...this.stepped]) l(step);
    for (const l of [...this.changed]) l();
    return true;
  }
  resetTo(state: GameState): void {
    this.snapshot = { ...this.snapshot, state };
    for (const l of [...this.resets]) l(state);
    for (const l of [...this.changed]) l();
  }
  patch(part: Partial<MatchSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...part };
    for (const l of [...this.changed]) l();
  }

  /** What an unattended seat does next: roll, or the move that captures, else gets home, else goes furthest. */
  autoAction(): GameAction | null {
    const { state } = this.snapshot;
    if (state.phase === 'over') return null;
    if (state.phase === 'roll') return { type: 'ROLL', seat: state.turn, value: this.die() };
    const best = [...state.movable].sort((a, b) => this.worth(b) - this.worth(a))[0]!;
    return { type: 'MOVE', seat: state.turn, token: best };
  }
  private worth(token: TokenId): number {
    const m = previewMove(this.snapshot.state, token);
    return m ? m.captures.length * 100 + (m.reachesHome ? 60 : 0) + (m.releases ? 40 : 0) + m.to / 10 : -1;
  }

  private die(): DieValue {
    const scripted = this.o.dice?.shift();
    if (scripted) return scripted;
    this.random = (this.random * 1103515245 + 12345) & 0x7fffffff;
    return ((Math.floor(this.random / 65536) % 6) + 1) as DieValue;
  }
  private intent(make: () => GameAction): void {
    const { state, controllable } = this.snapshot;
    if (this.deaf || !controllable.includes(state.turn)) return;
    if (this.o.latency) this.timers.set(() => this.play(make()), this.o.latency); else this.play(make());
  }
  private think(): void {
    const { state, controllable } = this.snapshot;
    this.timers.clear(this.timer);
    if (state.phase === 'over' || controllable.includes(state.turn)) return;
    this.timer = this.timers.set(() => { const a = this.autoAction(); if (a) this.play(a); }, this.o.think ?? 250);
  }
}
