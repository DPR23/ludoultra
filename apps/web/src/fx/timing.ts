/** Every duration of the presentation, in ms at normal speed. The table in docs/integration/agent-3.md mirrors this. */
export const TIMING = {
  /** Die in the air. A roll the player started locally counts the time already spent tumbling. */
  tumble: 520,
  /** Shortest tumble left once the answer is known, so the die never snaps out of the hand. */
  tumbleMin: 200,
  /** Die has shown its value: landing wobble plus a beat to read it. */
  settle: 220,
  hop: 150,
  release: 380,
  home: 440,
  /** Hold after a token arrived home. */
  homeHold: 360,
  capture: 600,
  captureStagger: 90,
  recall: 420,
  extraTurn: 160,
  turnChange: 250,
  /** Reading time for "no moves" and "three sixes". */
  noMoves: 560,
  threeSixes: 900,
  finishHold: 700,
  gameOver: 1300,
  /** Pause before a lone legal token moves by itself. */
  autoMove: 280,
} as const;

/** Reduced motion keeps the order of information and drops the travel. */
export const REDUCED = {
  tumble: 200, tumbleMin: 80, settle: 160, move: 200, capture: 260, captureStagger: 0, recall: 200, home: 200, homeHold: 260,
} as const;

export const SPEED = { relaxed: 1.25, normal: 1, fast: 0.6 } as const;

/** How long the die may tumble without an answer before the player gets the roll back. */
export const ANSWER_TIMEOUT = { local: 1200, online: 5000 } as const;

/** Queued steps (not counting the one playing) beyond which the queue stops animating each step and glides ahead. */
export const SNAP_BACKLOG = 14;
/** ...keeping this many so the player still sees how the latest turn happened. */
export const KEEP_AFTER_SNAP = 2;
/** Same, once nobody on this device is still playing: bots settle the last places at 25 ms per action. */
export const LAPSE_BACKLOG = 3;
/** One glide of the time-lapse. Slow enough to read as movement, not as flicker. */
export const LAPSE_MS = 380;
/** Below this pace only the sounds that matter are played. */
export const QUIET_PACE = 0.5;

/** Duration multiplier for a backlog: 1 up to two waiting steps, then progressively shorter. */
export function catchUp(waiting: number): number {
  return waiting <= 2 ? 1 : Math.max(0.12, 1 / (1 + (waiting - 2) * 0.55));
}
