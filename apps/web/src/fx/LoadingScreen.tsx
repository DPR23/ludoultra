import type { DieValue } from '@ludo/engine';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Dice } from './dice/Dice';
import './fx.css';

/** Boot and long-wait screen: one die that keeps being thrown. Appears after a blink, so quick loads show nothing at all. */
export function LoadingScreen({ label = 'Loading' }: { label?: string }): ReactNode {
  const [value, setValue] = useState<DieValue>(6);
  const [rolling, setRolling] = useState(false);
  useEffect(() => {
    // Up, down on a new face, a rest, up again.
    const timer = setTimeout(() => {
      if (rolling) setValue((v) => ((v + 1 + Math.floor(Math.random() * 4)) % 6 + 1) as DieValue);
      setRolling(!rolling);
    }, rolling ? 620 : 780);
    return () => clearTimeout(timer);
  }, [rolling]);
  return (
    <div className="fx-loading" role="status" aria-live="polite" data-testid="loading">
      <div aria-hidden="true"><Dice value={value} rolling={rolling} skin="classic" size={104} /></div>
      <p>{label}</p>
    </div>
  );
}
