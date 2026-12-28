import type { ReactNode } from 'react';
import { ModeArt, type ModeId } from './art/ModeArt';
import { Pressable, cx } from './ui';

export type CardTone = 'red' | 'green' | 'yellow' | 'blue' | 'teal' | 'cream';

/** A way to play. The picture stands on the card and breaks its top edge. */
export function ModeCard({ mode, title, note, tone, onClick, disabled, badge, testId, size = 'md', className }: {
  mode: ModeId; title: string; note?: ReactNode; tone: CardTone; onClick?: () => void; disabled?: boolean; badge?: ReactNode; testId?: string; size?: 'md' | 'lg'; className?: string;
}) {
  return (
    <Pressable onClick={onClick} disabled={disabled} data-testid={testId} className={cx('mode-card', `mode-${tone}`, size === 'lg' && 'mode-card-lg', className)}>
      <span className="mode-card-text">
        <span className="mode-card-title">{title}</span>
        {note && <span className="mode-card-note">{note}</span>}
        {badge && <span className="mt-2 block">{badge}</span>}
      </span>
      <ModeArt mode={mode} className="mode-card-art" />
    </Pressable>
  );
}
