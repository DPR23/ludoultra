import type { GameEvent } from '@ludo/engine';

/**
 * How long a client at normal speed needs to show an action (mirrors apps/web/src/fx/timing.ts). Turn deadlines and
 * bots start counting only after this, so nobody loses thinking time to an animation. Nothing is ever rejected for
 * arriving earlier: players with fast or reduced motion simply act sooner.
 */
export function animationMs(events: readonly GameEvent[]): number {
  let ms = 0;
  for (const e of events) {
    switch (e.type) {
      case 'DICE_ROLLED': ms += 740; break;
      case 'TOKEN_RELEASED': ms += 380; break;
      case 'TOKEN_MOVED': ms += 150 * e.path.length; break;
      case 'TOKEN_CAPTURED': ms += 1000; break;
      case 'TOKEN_HOME': ms += 800; break;
      case 'THREE_SIXES': ms += 900; break;
      case 'EXTRA_TURN': ms += 160; break;
      case 'PLAYER_FINISHED': ms += 700; break;
      case 'TURN_PASSED': ms += e.reason === 'no-moves' ? 810 : 250; break;
      default: break;
    }
  }
  return ms;
}
