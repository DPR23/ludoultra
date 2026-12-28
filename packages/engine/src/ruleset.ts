import { RULE_PRESETS } from './rules';
import type { GameConfig, RuleSet } from './types';

const isBoolean = (value: unknown): boolean => typeof value === 'boolean';
const oneOf = (...allowed: number[]) => (value: unknown): boolean => allowed.some((a) => a === value);

const FIELD_CHECKS: Readonly<Record<keyof RuleSet, (value: unknown) => boolean>> = {
  tokensToWin: oneOf(1, 2, 4),
  tokensOutAtStart: oneOf(0, 1, 4),
  starsAreSafe: isBoolean,
  extraTurnOnCapture: isBoolean,
  extraTurnOnHome: isBoolean,
  threeSixesForfeit: isBoolean,
  blockades: isBoolean,
};
const RULE_FIELDS = Object.keys(FIELD_CHECKS) as (keyof RuleSet)[];

export function invalidRuleFields(rules: Partial<RuleSet>): (keyof RuleSet)[] {
  return RULE_FIELDS.filter((field) => !FIELD_CHECKS[field](rules[field]));
}

/** Preset name or partial overrides (on top of classic) -> complete rule set. Throws RangeError on anything else. */
export function resolveRules(rules: GameConfig['rules'] = 'classic'): RuleSet {
  if (typeof rules === 'string') {
    if (!Object.hasOwn(RULE_PRESETS, rules)) throw new RangeError(`Unknown rule preset: ${rules}`);
    return { ...RULE_PRESETS[rules] };
  }
  const overrides = Object.fromEntries(
    RULE_FIELDS.filter((field) => rules[field] !== undefined).map((field) => [field, rules[field]]),
  ) as Partial<RuleSet>;
  const resolved: RuleSet = { ...RULE_PRESETS.classic, ...overrides };
  const invalid = invalidRuleFields(resolved);
  if (invalid.length > 0) throw new RangeError(`Invalid rules: ${invalid.join(', ')}`);
  return resolved;
}
