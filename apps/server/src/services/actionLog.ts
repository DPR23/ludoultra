import type { DieValue, GameAction, Seat, TokenId } from '@ludo/engine';

/** Three characters per action (r06 = seat 0 rolled a 6, m03 = seat 0 moved token 3, f20 = seat 2 left): logs stay tiny. */
export function packActions(actions: readonly GameAction[]): string {
  return actions.map((a) => (a.type === 'ROLL' ? `r${a.seat}${a.value}` : a.type === 'MOVE' ? `m${a.seat}${a.token}` : `f${a.seat}0`)).join('');
}

export function unpackActions(log: string): GameAction[] {
  if (log.length % 3 !== 0) throw new Error('damaged action log');
  const actions: GameAction[] = [];
  for (let i = 0; i < log.length; i += 3) {
    const seat = Number(log[i + 1]) as Seat;
    const value = Number(log[i + 2]);
    switch (log[i]) {
      case 'r': actions.push({ type: 'ROLL', seat, value: value as DieValue }); break;
      case 'm': actions.push({ type: 'MOVE', seat, token: value as TokenId }); break;
      case 'f': actions.push({ type: 'FORFEIT', seat }); break;
      default: throw new Error('damaged action log');
    }
  }
  return actions;
}
