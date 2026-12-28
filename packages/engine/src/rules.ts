import type { RulePresetId, RuleSet, Seat } from './types';

export const RULE_PRESETS: Readonly<Record<RulePresetId, RuleSet>> = {
  classic: { tokensToWin: 4, tokensOutAtStart: 0, starsAreSafe: true, extraTurnOnCapture: true, extraTurnOnHome: true, threeSixesForfeit: true, blockades: false },
  quick: { tokensToWin: 2, tokensOutAtStart: 1, starsAreSafe: true, extraTurnOnCapture: true, extraTurnOnHome: true, threeSixesForfeit: true, blockades: false },
  blitz: { tokensToWin: 1, tokensOutAtStart: 4, starsAreSafe: true, extraTurnOnCapture: true, extraTurnOnHome: true, threeSixesForfeit: true, blockades: false },
  fortress: { tokensToWin: 4, tokensOutAtStart: 0, starsAreSafe: true, extraTurnOnCapture: true, extraTurnOnHome: true, threeSixesForfeit: true, blockades: true },
};

export const RULE_PRESET_INFO: Readonly<Record<RulePresetId, { name: string; blurb: string; minutes: string }>> = {
  classic: { name: 'Classic', blurb: 'Bring all four tokens home.', minutes: '20-30 min' },
  quick: { name: 'Quick', blurb: 'One token starts out. Get two home to win.', minutes: '8-12 min' },
  blitz: { name: 'Blitz', blurb: 'All tokens start out. Get one home to win.', minutes: '3-5 min' },
  fortress: { name: 'Fortress', blurb: 'Two of your tokens on one square form a wall.', minutes: '25-35 min' },
};

/** Seats used for each player count. Two players sit on opposite corners. */
export const SEATS_FOR: Readonly<Record<2 | 3 | 4, readonly Seat[]>> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
