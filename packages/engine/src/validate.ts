import { HOME, SEATS, SEAT_COLORS, TOKEN_IDS, YARD } from './board';
import { movableTokens, playerAt } from './moves';
import { invalidRuleFields } from './ruleset';
import type { GameState, PlayerState } from './types';

const isCount = (value: unknown): boolean => Number.isInteger(value) && (value as number) >= 0;

function playerProblems(player: PlayerState, state: GameState): string[] {
  const problems: string[] = [];
  const name = `seat ${player.seat}`;
  const { tokens, stats, status } = player;
  if (player.color !== SEAT_COLORS[player.seat]) problems.push(`${name}: wrong colour ${player.color}`);
  if (tokens.length !== 4) problems.push(`${name}: has ${tokens.length} tokens`);
  tokens.forEach((steps, i) => {
    if (!Number.isInteger(steps) || steps < YARD || steps > HOME) problems.push(`${name}: token ${i} at impossible step ${steps}`);
    if (status === 'forfeited' && steps !== YARD && steps !== HOME) problems.push(`${name}: forfeited but token ${i} is still on the board`);
  });
  for (const [key, value] of Object.entries(stats)) if (!isCount(value)) problems.push(`${name}: stat ${key} is ${value}`);

  const home = tokens.filter((s) => s === HOME).length;
  if (home !== stats.tokensHome) problems.push(`${name}: ${home} tokens home but stats say ${stats.tokensHome}`);
  if (home > state.rules.tokensToWin) problems.push(`${name}: more tokens home than needed to win`);
  if (status === 'finished' && home < state.rules.tokensToWin) problems.push(`${name}: finished with only ${home} tokens home`);
  if (status !== 'finished' && home >= state.rules.tokensToWin) problems.push(`${name}: has enough tokens home but is ${status}`);
  if (stats.sixes > stats.rolls) problems.push(`${name}: more sixes than rolls`);
  return problems;
}

function phaseProblems(state: GameState): string[] {
  const problems: string[] = [];
  const current = playerAt(state, state.turn);
  if (!current) return [`turn belongs to seat ${state.turn}, who is not in the game`];

  if (state.phase !== 'over' && current.status !== 'playing') problems.push(`turn belongs to seat ${state.turn}, who is ${current.status}`);
  if (state.phase !== 'move') {
    if (state.die !== null) problems.push(`die ${state.die} is pending in phase ${state.phase}`);
    if (state.movable.length > 0) problems.push(`movable tokens listed in phase ${state.phase}`);
  } else if (state.die === null) {
    problems.push('phase is move but there is no die');
  } else {
    const expected = movableTokens(state, current, state.die);
    if (expected.join() !== [...state.movable].join()) problems.push(`movable is [${state.movable.join()}], expected [${expected.join()}]`);
    if (expected.length === 0) problems.push('phase is move but nothing can move');
    if ((state.die === 6) !== (state.sixStreak > 0)) problems.push(`six streak ${state.sixStreak} does not match die ${state.die}`);
  }
  return problems;
}

function rankingProblems(state: GameState): string[] {
  const problems: string[] = [];
  const { ranking, players } = state;
  const playing = players.filter((p) => p.status === 'playing');
  if (new Set(ranking).size !== ranking.length) problems.push('ranking lists a seat twice');
  if (ranking.some((s) => !playerAt(state, s))) problems.push('ranking lists an unknown seat');
  if (players.some((p) => p.status === 'finished' && !ranking.includes(p.seat))) problems.push('a finished seat is missing from the ranking');
  if (state.phase === 'over') {
    if (ranking.length !== players.length) problems.push('game is over but the ranking is incomplete');
    if (playing.length > 1) problems.push('game is over while several seats are still playing');
  } else {
    if (playing.length < 2) problems.push('game should be over');
    if (ranking.some((s) => playerAt(state, s)?.status !== 'finished')) problems.push('ranking lists a seat that has not finished');
  }
  return problems;
}

/** Checks structural invariants; returns human-readable problems (empty = healthy). Used by tests and the server. */
export function validateState(state: GameState): string[] {
  try {
    const problems: string[] = [];
    if (state.version !== 1) problems.push(`unsupported version ${String(state.version)}`);
    const badRules = invalidRuleFields(state.rules);
    if (badRules.length > 0) problems.push(`invalid rules: ${badRules.join(', ')}`);

    const seats = state.players.map((p) => p.seat);
    const ordered = SEATS.filter((s) => seats.includes(s));
    if (seats.length < 2 || seats.length > 4 || ordered.join() !== seats.join()) {
      return [...problems, `players must be 2 to 4 unique seats in clockwise order, got [${seats.join()}]`];
    }
    if (!['roll', 'move', 'over'].includes(state.phase)) problems.push(`unknown phase ${String(state.phase)}`);
    if (state.die !== null && !(Number.isInteger(state.die) && state.die >= 1 && state.die <= 6)) problems.push(`impossible die ${String(state.die)}`);
    if (state.movable.some((t) => !TOKEN_IDS.includes(t))) problems.push(`unknown token in movable [${state.movable.join()}]`);
    for (const key of ['sixStreak', 'turnNumber', 'rollCount', 'actionCount'] as const) {
      if (!isCount(state[key])) problems.push(`${key} is ${String(state[key])}`);
    }
    if (state.rules.threeSixesForfeit && state.sixStreak > 2) problems.push(`six streak ${state.sixStreak} should have ended the turn`);
    const rolls = state.players.reduce((sum, p) => sum + p.stats.rolls, 0);
    if (rolls !== state.rollCount) problems.push(`rollCount is ${state.rollCount} but players rolled ${rolls} times`);
    if (state.actionCount < state.rollCount) problems.push('fewer actions than rolls');

    return [...problems, ...state.players.flatMap((p) => playerProblems(p, state)), ...phaseProblems(state), ...rankingProblems(state)];
  } catch {
    return ['state is not shaped like a game'];
  }
}
