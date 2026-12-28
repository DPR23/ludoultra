import { playerAt } from '@ludo/engine';
import type { GameAction, GameState, Seat } from '@ludo/engine';
import { DIFFICULTIES } from '@ludo/ai';
import { commitmentFor } from '@ludo/shared';
import type { MatchOutcome, MatchResult } from '@ludo/shared';
import type { LocalMatchSetup } from './setup';

function strongestBot({ seats }: LocalMatchSetup): MatchOutcome['botDifficulty'] {
  return DIFFICULTIES.findLast((d) => seats.some((s) => s.kind === 'bot' && s.difficulty === d)) ?? null;
}

/** The finished match as `mySeat` experienced it. Only meaningful once the game is over. */
export function buildOutcome(setup: LocalMatchSetup, mySeat: Seat, state: GameState, time: { finishedAt: number; durationMs: number }): MatchOutcome {
  const rankOf = (seat: Seat): number => state.ranking.indexOf(seat) + 1;
  const me = playerAt(state, mySeat)!;
  return {
    matchId: setup.matchId,
    mode: setup.mode,
    rules: setup.rules,
    playerCount: state.players.length as MatchOutcome['playerCount'],
    rank: rankOf(mySeat),
    forfeited: me.status === 'forfeited',
    seat: mySeat,
    stats: { ...me.stats },
    botDifficulty: strongestBot(setup),
    opponents: setup.seats
      .filter((s) => s.seat !== mySeat)
      .map((s) => ({ name: s.name, avatar: s.avatar, rank: rankOf(s.seat), bot: s.kind === 'bot' }))
      .sort((a, b) => a.rank - b.rank),
    ...time,
  };
}

export function revealDice(seed: string, actions: readonly GameAction[]): NonNullable<MatchResult['fairness']> {
  return { seed, commitment: commitmentFor(seed), rolls: actions.flatMap((a) => (a.type === 'ROLL' ? a.value : [])) };
}
