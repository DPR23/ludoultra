import { ACHIEVEMENTS, levelFor } from '@ludo/shared';
import type { RewardBreakdown } from '@ludo/shared';
import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { haptic, playSfx } from '../audio';
import { AchievementArt, Coin, LevelBadge } from '../components/art/Trinkets';
import { useProfile } from '../profile/store';
import { useReducedMotion } from '../stores/settings';
import { AnimatedNumber } from './AnimatedNumber';
import './fx.css';

const FIRST_LINE_MS = 250;
const PER_LINE_MS = 260;
const COUNT_MS = 900;
const LEVEL_MS = 850;
const PER_AWARD_MS = 420;

interface LevelFill { level: number; from: number; to: number }

/** One entry per level the bar passes through, each from and to a fraction of the bar. */
export function levelFills(xpBefore: number, xpAfter: number): LevelFill[] {
  const a = levelFor(xpBefore);
  const b = levelFor(xpAfter);
  const fills: LevelFill[] = [];
  for (let level = a.level; level <= b.level; level++) {
    fills.push({ level, from: level === a.level ? a.intoLevel / a.needed : 0, to: level === b.level ? b.intoLevel / b.needed : 1 });
  }
  return fills;
}

export interface RewardRevealProps {
  rewards: RewardBreakdown;
  /** Lifetime XP after the reward. Defaults to the loaded profile, which has already been paid. */
  xpAfter?: number;
  onDone?: () => void;
}

/** The result screen's payoff: lines drop in, coins and XP run up, the level bar fills (and overflows), medals land. */
export function RewardReveal({ rewards, xpAfter, onDone }: RewardRevealProps): ReactNode {
  const reduced = useReducedMotion();
  const profileXp = useProfile((s) => s.profile?.xp);
  const [paidXp] = useState(() => xpAfter ?? profileXp ?? 0);
  const fills = useMemo(() => {
    // The profile may arrive a moment after the reward; the level tells which of the two it is.
    const after = levelFor(paidXp).level === rewards.levelAfter ? paidXp : paidXp + rewards.xp;
    const list = levelFills(Math.max(0, after - rewards.xp), after);
    return list.length > 0 ? list : [{ level: rewards.levelAfter, from: 0, to: 0 }];
  }, [paidXp, rewards]);

  const lines = rewards.lines;
  const countAt = FIRST_LINE_MS + lines.length * PER_LINE_MS;
  const levelAt = countAt + 350;
  const awardsAt = levelAt + fills.length * LEVEL_MS + 150;
  const lastStep = lines.length + 1 + fills.length + rewards.unlocked.length;
  const [step, setStep] = useState(0);
  const now = reduced ? lastStep : step;

  useEffect(() => {
    if (reduced) { onDone?.(); return; }
    const at = [
      ...lines.map((_, i) => FIRST_LINE_MS + i * PER_LINE_MS), countAt,
      ...fills.map((_, i) => levelAt + i * LEVEL_MS), ...rewards.unlocked.map((_, i) => awardsAt + i * PER_AWARD_MS),
    ];
    const timers = at.map((ms, i) => setTimeout(() => {
      setStep(i + 1);
      const fill = i - lines.length - 1;
      if (i < lines.length) playSfx('coin');
      else if (fill > 0 && fill < fills.length) { playSfx('level-up'); haptic('success'); }
      else if (fill >= fills.length) { playSfx('unlock'); haptic('medium'); }
      if (i === at.length - 1) onDone?.();
    }, ms));
    return () => timers.forEach(clearTimeout);
    // Runs once per reward; the callback is not a reason to start over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rewards, reduced]);

  const counting = now > lines.length;
  const reached = Math.min(fills.length, Math.max(1, now - lines.length - 1));
  const fill = fills[reached - 1]!;
  const filling = now > lines.length + 1;
  const { intoLevel, needed } = levelFor(levelFor(paidXp).level === rewards.levelAfter ? paidXp : paidXp + rewards.xp);
  const done = now >= lines.length + 1 + fills.length;

  return (
    <div className="fx-reward" data-testid="reward-reveal" data-reduced={reduced || undefined}>
      <div className="fx-reward-totals">
        <span className="fx-reward-total" data-on={counting || undefined}><Coin size={38} /><b>+<AnimatedNumber value={counting ? rewards.coins : 0} ms={COUNT_MS} /></b><small>coins</small></span>
        <span className="fx-reward-total" data-on={counting || undefined}><Spark /><b>+<AnimatedNumber value={counting ? rewards.xp : 0} ms={COUNT_MS} /></b><small>XP</small></span>
      </div>

      {lines.length > 0 && (
        <ul className="fx-reward-lines">
          {lines.map((l, i) => (
            <li key={`${i}-${l.label}`} data-on={now > i || undefined}><span>{l.label}</span><i>{l.coins !== 0 && `${signed(l.coins)} coins`}</i><i>{l.xp !== 0 && `${signed(l.xp)} XP`}</i></li>
          ))}
        </ul>
      )}

      <div className="fx-reward-level">
        <span key={fill.level} className="fx-reward-badge" data-up={(filling && reached > 1) || undefined}><LevelBadge level={fill.level} size={52} /></span>
        <div className="fx-reward-track">
          <p><b>{rewards.levelAfter > rewards.levelBefore && filling && reached > 1 ? `Level ${fill.level} reached` : `Level ${fill.level}`}</b><span>{done ? `${needed - intoLevel} XP to level ${levelFor(paidXp).level + 1}` : ' '}</span></p>
          <div className="fx-reward-bar" role="progressbar" aria-label={`Level ${rewards.levelAfter}`} aria-valuemin={0} aria-valuemax={needed} aria-valuenow={intoLevel}>
            <i key={fill.level} style={{ '--from': fill.from, '--to': fill.to } as CSSProperties} data-on={filling || undefined} />
          </div>
        </div>
      </div>

      {rewards.unlocked.length > 0 && (
        <ul className="fx-reward-awards">
          {rewards.unlocked.map((id, i) => {
            const a = ACHIEVEMENTS.find((x) => x.id === id);
            return (
              <li key={id} data-on={now > lines.length + 1 + fills.length + i || undefined}>
                <span className="fx-reward-medal"><AchievementArt id={id} size={56} /></span>
                <span><b>{a?.name ?? id}</b><small>{a?.description}</small></span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

function Spark(): ReactNode {
  return (
    <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 4l5.600 13.200L44 18.600 33.200 28l3.300 14L24 34.600 11.500 42l3.300-14L4 18.600l14.400-1.400Z" fill="#0F6172" stroke="#0F6172" strokeWidth="5" strokeLinejoin="round" />
      <path d="M24 4l5.600 13.200L44 18.600 33.200 28l3.300 14L24 34.600 11.500 42l3.300-14L4 18.600l14.400-1.400Z" fill="#5fe0d2" /><path d="M24 4l5.600 13.200L24 22.500Z M4 18.600l14.400-1.400L24 22.500Z" fill="#c9fff6" /><path d="M24 34.600L36.500 42l-3.300-14L24 22.500Z" fill="#25a99c" />
    </svg>
  );
}
