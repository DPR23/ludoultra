import { RULE_PRESET_INFO, type RulePresetId } from '@ludo/engine';
import { TokenArt } from './art/TokenArt';
import { RadioCards, cx } from './ui';

const PRESETS: readonly RulePresetId[] = ['classic', 'quick', 'blitz', 'fortress'];

/** One picture per rule set: how many tokens must come home, and how the match starts. */
export function RulesArt({ preset, size = 56 }: { preset: RulePresetId; size?: number }) {
  const piece = (key: number, left: string, w: number, color: 'red' | 'blue', top = '12%', dim = false) => (
    <span key={key} className="absolute" style={{ left, top, width: `${w}%`, aspectRatio: '64 / 80', opacity: dim ? 0.35 : 1, filter: dim ? 'grayscale(1)' : undefined }}><TokenArt color={color} skin="classic" /></span>
  );
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      {preset === 'classic' && [0, 1, 2, 3].map((i) => piece(i, `${i * 20 - 2}%`, 42, 'red', `${i % 2 ? 34 : 14}%`))}
      {preset === 'quick' && [2, 3, 0, 1].map((i, k) => piece(i, `${[4, 54, 14, 46][k]}%`, 44, 'red', `${[2, 2, 34, 34][k]}%`, i > 1))}
      {preset === 'blitz' && <><svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full"><path d="M34 2L10 32h14l-6 22 28-32H30z" fill="#FFAE0D" stroke="#8A4800" strokeWidth="2.500" strokeLinejoin="round" /></svg>{piece(0, '44%', 48, 'red', '34%')}</>}
      {preset === 'fortress' && <><svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full"><path d="M4 52V18h8v7h8v-7h16v7h8v-7h8v34z" fill="#B9A27A" stroke="#5E4A24" strokeWidth="2.200" strokeLinejoin="round" /><path d="M4 36h48M20 25v11M36 25v11M28 36v16M12 36v16M44 36v16" stroke="#5E4A24" strokeOpacity=".5" strokeWidth="2" /></svg>{piece(0, '8%', 48, 'blue', '30%')}{piece(1, '42%', 48, 'blue', '30%')}</>}
    </span>
  );
}

export function RulesPicker({ value, onChange, disabled, compact }: { value: RulePresetId; onChange: (v: RulePresetId) => void; disabled?: boolean; compact?: boolean }) {
  return (
    <RadioCards
      label="Rules" value={value} options={PRESETS} onChange={onChange} disabled={disabled} className={cx('grid gap-3', compact ? 'grid-cols-2' : 'sm:grid-cols-2')} cardClassName="rule-card"
      render={(id, on) => {
        const info = RULE_PRESET_INFO[id];
        return (
          <>
            <RulesArt preset={id} size={compact ? 44 : 58} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="font-display text-xl font-extrabold leading-tight">{info.name}</span><span className={cx('text-[13px] font-bold', on ? 'opacity-90' : 'text-ink-soft')}>{info.minutes}</span></span>
              {!compact && <span className={cx('mt-0.5 block text-sm leading-snug', !on && 'text-ink-soft')}>{info.blurb}</span>}
            </span>
          </>
        );
      }}
    />
  );
}
