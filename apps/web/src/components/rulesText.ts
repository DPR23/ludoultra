import { RULE_PRESETS, RULE_PRESET_INFO, type RulePresetId } from '@ludo/engine';

const WORDS = { 1: 'one', 2: 'two', 4: 'four' } as const;

/** The rules in plain words, generated from the same switches the engine plays by. */
export function ruleLines(preset: RulePresetId): string[] {
  const r = RULE_PRESETS[preset];
  const extra = ['a six', r.extraTurnOnCapture && 'a capture', r.extraTurnOnHome && 'bringing a token home'].filter(Boolean) as string[];
  return [
    r.tokensOutAtStart === 0 ? 'All tokens start in the yard. Roll a six to bring one out.' : `${r.tokensOutAtStart === 4 ? 'All four tokens' : 'One token'} already ${r.tokensOutAtStart === 4 ? 'stand' : 'stands'} on the start square. A six brings out the others.`,
    r.tokensToWin === 4 ? 'Bring all four tokens home to finish.' : `The first ${WORDS[r.tokensToWin]} ${r.tokensToWin === 1 ? 'token' : 'tokens'} home ${r.tokensToWin === 1 ? 'wins' : 'win'}.`,
    'Land on an opponent to send that token back to its yard.',
    r.starsAreSafe ? 'Coloured start squares and star squares are safe.' : 'Only the coloured start squares are safe.',
    `You roll again after ${extra.slice(0, -1).join(', ')} or ${extra.at(-1)}. Several reasons still give one extra roll.`,
    ...(r.threeSixesForfeit ? ['A third six in a row does not count and ends your turn.'] : []),
    ...(r.blockades ? ['Two of your tokens on one track square form a wall. Opponents cannot land on it or pass it.'] : []),
    'You need the exact number to reach the centre.',
  ];
}
export const presetName = (p: RulePresetId): string => RULE_PRESET_INFO[p].name;
