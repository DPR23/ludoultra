import type { ReactionId, SeatInfo } from '@ludo/shared';
import { WifiOff } from 'lucide-react';
import { memo } from 'react';
import { ReactionBubble } from '../../fx';
import { ordinal } from '../../app/format';
import { Avatar } from '../art/Avatar';
import { RankBadge } from '../art/Trinkets';
import { cx } from '../ui';
import { TimerRing } from './TimerRing';

const COLOR_NAME = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' } as const;

export interface SeatCardProps {
  info: SeatInfo; active: boolean; me: boolean; home: number; goal: number; rank: number | null; out: boolean;
  deadline: number | null; turnSeconds: number | null; reaction: { reaction: ReactionId; key: number } | null; avatar: number; compact: boolean; bubble: 'top' | 'bottom';
}

/** A player at the table. The whole card lights up in the seat colour while it is their turn. */
export const SeatCard = memo(function SeatCard({ info, active, me, home, goal, rank, out, deadline, turnSeconds, reaction, avatar, compact, bubble }: SeatCardProps) {
  const right = info.seat === 2 || info.seat === 3;
  const away = info.kind === 'human' && (!info.connected || info.autopilot);
  const status = out ? 'Left the match' : rank ? `Finished ${ordinal(rank)}` : away ? (info.connected ? 'Bot is playing' : 'Away, bot is playing') : null;
  return (
    <section
      className={cx('seat-card', right && 'seat-card-right')} data-testid={`seat-${info.seat}`} data-seat-color={info.color} data-active={active} data-out={out || undefined}
      aria-label={`${COLOR_NAME[info.color]}: ${info.name}${me ? ' (you)' : ''}, ${home} of ${goal} home${status ? `, ${status}` : ''}${active ? ', playing now' : ''}`}
    >
      <span className="seat-avatar" style={{ width: avatar, height: avatar }}>
        <Avatar id={info.avatar} ring={active ? '#FFFBF2' : 'var(--seat)'} dim={out} />
        {active && deadline !== null && turnSeconds !== null && <TimerRing key={deadline} deadline={deadline} total={turnSeconds} mine={me} />}
        {rank !== null && !out && <RankBadge rank={rank} size={avatar * 0.62} className="absolute -bottom-1.5 -right-2" />}
        {away && !out && <span className="seat-away"><WifiOff size={14} strokeWidth={3} aria-hidden="true" /></span>}
        {reaction && <span className={cx('seat-reaction', right && 'seat-reaction-right')}><ReactionBubble key={reaction.key} reaction={reaction.reaction} seat={info.seat} side={bubble} /></span>}
      </span>
      <span className="seat-text">
        <span className="seat-name"><span className="truncate">{me ? 'You' : info.name}</span></span>
        {status && !rank
          ? <span className="seat-status">{status}</span>
          : <span className="seat-pips" aria-hidden="true">{Array.from({ length: goal }, (_, i) => <i key={i} data-on={i < home} />)}{!compact && <em>Level {info.level}</em>}</span>}
      </span>
    </section>
  );
});
