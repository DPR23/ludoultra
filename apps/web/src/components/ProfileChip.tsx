import { levelFor } from '@ludo/shared';
import { useNavigate } from 'react-router';
import { useMe } from '../app/hooks';
import { Avatar } from './art/Avatar';
import { LevelBadge } from './art/Trinkets';
import { Pressable, ProgressBar } from './ui';

/** Who I am and how far to the next level. Opens the profile. */
export function ProfileChip({ className = '' }: { className?: string }) {
  const me = useMe();
  const navigate = useNavigate();
  const { level, intoLevel, needed } = levelFor(me.xp);
  return (
    <Pressable data-testid="open-profile" className={`flex min-w-0 items-center rounded-full ${className}`} onClick={() => void navigate('/profile')} aria-label={`${me.name}, level ${level}. Open profile`}>
      <span className="relative z-10 shrink-0"><Avatar id={me.loadout.avatar} size={60} ring="#FFC53D" /><LevelBadge level={level} size={28} className="absolute -bottom-1.5 -right-1.5" /></span>
      <span className="-ml-6 min-w-0 flex-1 rounded-r-full py-1.5 pl-8 pr-4" style={{ background: 'rgb(2 28 36 / .5)', boxShadow: 'inset 0 2px 4px rgb(0 0 0 / .3), inset 0 -1px 0 rgb(255 255 255 / .1)' }}>
        <span className="block truncate font-display text-[17px] font-bold leading-tight text-cream-50">{me.name}</span>
        <ProgressBar value={intoLevel} max={needed} height={9} label={`${intoLevel} of ${needed} XP to level ${level + 1}`} className="mt-0.5" />
      </span>
    </Pressable>
  );
}
