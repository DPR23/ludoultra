import type { BoardThemeId } from '@ludo/shared';
import type { CSSProperties } from 'react';
import { Rangoli } from '../art/Rangoli';
import { BOARD_THEME_SPECS } from './themes';

export function roomVars(theme: BoardThemeId): CSSProperties {
  return (BOARD_THEME_SPECS[theme] ?? BOARD_THEME_SPECS.classic).room as CSSProperties;
}

/** The lit room behind the interface: one warm pool of light and a faint rangoli on the wall. */
export function RoomBackdrop({ className, x = '50%', y = '38%' }: { className?: string; x?: string; y?: string }) {
  return (
    <div aria-hidden="true" className={`room-backdrop ${className ?? ''}`} style={{ '--light-x': x, '--light-y': y } as CSSProperties}>
      <Rangoli className="room-rangoli" />
    </div>
  );
}
