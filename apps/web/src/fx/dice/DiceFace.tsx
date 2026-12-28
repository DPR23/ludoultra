import type { DieValue } from '@ludo/engine';
import type { DiceSkinId } from '@ludo/shared';
import { memo, useId } from 'react';
import type { ReactNode } from 'react';
import { FaceArt, MATERIALS } from './materials';

/** SVG ids must survive url(#...) references, so React's punctuation is stripped. Callers append their own suffix after a dash. */
export function useSvgId(): string { return `fx-${useId().replace(/[^a-zA-Z0-9]/g, '')}`; }

/** Flat, static die face for shop cards, HUD chips and logos. */
export const DiceFace = memo(function DiceFace({ value, skin, size }: { value: DieValue; skin: DiceSkinId; size: number }): ReactNode {
  const uid = `${useSvgId()}-face`;
  const material = MATERIALS[skin] ?? MATERIALS.classic;
  const lip = Math.max(1, size * 0.055);
  const low = material.edge.at(-1)![1];
  return (
    <span
      role="img" aria-label={`Die showing ${value}`} className="fx-dice-face"
      style={{ width: size, height: size, paddingBottom: lip, borderRadius: size * 0.21, background: low }}
    >
      <FaceArt value={value} material={material} uid={uid} />
    </span>
  );
});
