import { SEAT_COLORS } from '@ludo/engine';
import { ACHIEVEMENTS, AVATARS, BOARD_THEMES, TOKEN_SKINS } from '@ludo/shared';
import { Avatar } from '../../components/art/Avatar';
import { Logo } from '../../components/art/Logo';
import { TokenArt } from '../../components/art/TokenArt';
import { AchievementArt, Chest, Coin, DieArt, LevelBadge, RankBadge, Trophy } from '../../components/art/Trinkets';
import { Board, roomVars } from '../../components/board';

/** Dev-only contact sheet (/dev/gallery) used to judge the artwork side by side. */
export default function Gallery() {
  return (
    <div className="space-y-6 p-6" style={{ background: '#0A4A58' }}>
      <div id="g-logo" className="flex flex-wrap items-center gap-8"><Logo className="w-[420px]" /><Logo className="w-[160px]" /></div>
      <div id="g-trinkets" className="flex flex-wrap items-end gap-5">
        <Coin size={64} /><Coin size={24} /><Trophy size={96} /><Chest size={96} /><Chest size={96} open /><DieArt size={90} /><DieArt size={40} />
        {[1, 2, 3, 4, 12].map((r) => <RankBadge key={r} rank={r} size={56} />)}<LevelBadge level={7} size={44} /><LevelBadge level={42} size={30} />
        {ACHIEVEMENTS.map((a) => <AchievementArt key={a.id} id={a.id} size={64} />)}<AchievementArt id="hunter" locked size={64} />
      </div>
      <div id="g-avatars" className="grid grid-cols-6 gap-6" style={{ width: 960 }}>{AVATARS.map((a) => <Avatar key={a.id} id={a.id} size={136} />)}</div>
      <div id="g-avatars-small" className="flex gap-3">{AVATARS.map((a) => <Avatar key={a.id} id={a.id} size={44} />)}</div>
      <div id="g-tokens" className="space-y-3" style={{ width: 1100 }}>
        {TOKEN_SKINS.map((s) => (
          <div key={s.id} className="flex items-end gap-4">
            {SEAT_COLORS.map((c) => <div key={c} style={{ width: 88, height: 110 }}><TokenArt color={c} skin={s.id} /></div>)}
            {SEAT_COLORS.map((c) => <div key={c} style={{ width: 88, height: 110 }}><TokenArt color={c} skin={s.id} assist /></div>)}
            {SEAT_COLORS.map((c) => <div key={c} style={{ width: 24, height: 30 }}><TokenArt color={c} skin={s.id} /></div>)}
          </div>
        ))}
      </div>
      <div id="g-boards" className="grid grid-cols-3 gap-0" style={{ width: 1380 }}>
        {BOARD_THEMES.map((b) => <div key={b.id} style={{ ...roomVars(b.id), background: 'radial-gradient(circle, var(--room-glow), var(--room-mid) 60%, var(--room-edge))', padding: 30 }}><Board theme={b.id} /></div>)}
      </div>
    </div>
  );
}
