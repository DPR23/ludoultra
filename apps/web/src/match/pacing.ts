import type { GameState } from '@ludo/engine';
import type { GameSpeed } from '../stores/settings';

/** Longest wait for the screen to report a step as shown. Without it a hidden tab or a missing screen would stall the match. */
export const PRESENTATION_TIMEOUT_MS = 6000;
/** Between bot actions once no human is left playing: the remaining places are settled in seconds, not minutes. */
export const FAST_FORWARD_MS = 25;
const AUTO_MOVE_MS = 350;
const SPEED_FACTOR: Readonly<Record<GameSpeed, number>> = { relaxed: 1.3, normal: 1, fast: 0.5 };

/** How long a bot "thinks": quick when the choice is obvious, longer when there is something to weigh. */
export function thinkTime(state: GameState, speed: GameSpeed, random: () => number): number {
  const [base, spread] = state.phase === 'roll' ? [320, 260] : state.movable.length === 1 ? [260, 160] : [480, 420];
  return (base + spread * random()) * SPEED_FACTOR[speed];
}

export function autoMoveBeat(speed: GameSpeed): number {
  return AUTO_MOVE_MS * SPEED_FACTOR[speed];
}

interface Task { seq: number; timer: ReturnType<typeof setTimeout>; /** null once the wait for the screen is over */ release: (() => void) | null }

/** Holds work back until the screen has shown a given step, then lets a delay pass before running it. */
export class PresentationGate {
  private readonly tasks = new Set<Task>();

  /** `shownSeq`: last step that needs no animation because it is on screen already. */
  constructor(private shownSeq: number) {}

  after(seq: number, delayMs: number, run: () => void): () => void {
    const start = () => {
      clearTimeout(task.timer);
      task.release = null;
      task.timer = setTimeout(() => { this.tasks.delete(task); run(); }, delayMs);
    };
    const task: Task = { seq, release: start, timer: setTimeout(start, PRESENTATION_TIMEOUT_MS) };
    this.tasks.add(task);
    if (seq <= this.shownSeq) start();
    return () => { clearTimeout(task.timer); this.tasks.delete(task); };
  }

  shown(seq: number): void {
    if (!(seq > this.shownSeq)) return;
    this.shownSeq = seq;
    for (const task of [...this.tasks]) if (task.seq <= seq) task.release?.();
  }

  dispose(): void {
    for (const task of this.tasks) clearTimeout(task.timer);
    this.tasks.clear();
  }
}
