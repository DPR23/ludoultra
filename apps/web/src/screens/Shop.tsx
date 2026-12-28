import { SEAT_COLORS, type DieValue } from '@ludo/engine';
import {
  ACHIEVEMENTS, AVATARS, BOARD_THEMES, DICE_SKINS, TOKEN_SKINS, achievementProgress, isUnlocked, levelFor,
  type AvatarId, type BoardThemeId, type CatalogItem, type DiceSkinId, type ItemKind, type Profile, type TokenSkinId,
} from '@ludo/shared';
import { Check, Dices, Grid2x2, Lock, PawPrint, ChessPawn } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { applyProfileChange, useMe, useTitle } from '../app/hooks';
import { playSfx } from '../audio';
import { Avatar } from '../components/art/Avatar';
import { HeroBoard } from '../components/art/HeroBoard';
import { TokenArt } from '../components/art/TokenArt';
import { Coin } from '../components/art/Trinkets';
import { Board, BoardArt, roomVars } from '../components/board';
import { Button, ConfirmDialog, Pressable, ProgressBar, Tabs, TopBar, cx, toast } from '../components/ui';
import { Dice, DiceFace } from '../fx';
import { useProfile } from '../profile/store';

const SHELVES: Record<ItemKind, readonly CatalogItem[]> = { dice: DICE_SKINS, token: TOKEN_SKINS, board: BOARD_THEMES, avatar: AVATARS };
const KIND_WORD: Record<ItemKind, string> = { dice: 'this die', token: 'all four colours', board: 'this board', avatar: 'this avatar' };
const isKind = (v: string): v is ItemKind => v in SHELVES;

/** Why an item is not usable yet, in one line, with progress where there is any. */
function lockInfo(me: Profile, item: CatalogItem): { text: string; value: number; goal: number } | null {
  if (isUnlocked(me, item.kind, item.id)) return null;
  if (item.unlock.type === 'level') return { text: `Reach level ${item.unlock.level}`, value: levelFor(me.xp).level, goal: item.unlock.level };
  if (item.unlock.type === 'achievement') {
    const { achievement } = item.unlock;
    const a = ACHIEVEMENTS.find((x) => x.id === achievement)!, p = achievementProgress(me, achievement);
    return { text: `${a.name}: ${a.description.replace(/\.$/, '').toLowerCase()}`, value: p.value, goal: p.goal };
  }
  return null;
}

function Thumb({ item }: { item: CatalogItem }) {
  switch (item.kind) {
    case 'dice': return <span className="flex items-center justify-center"><DiceFace value={5} skin={item.id as DiceSkinId} size={68} /></span>;
    case 'token': return <span className="flex items-end justify-center"><span className="h-[76px] w-[61px]"><TokenArt color="red" skin={item.id as TokenSkinId} /></span><span className="-ml-3 h-[62px] w-[50px]"><TokenArt color="blue" skin={item.id as TokenSkinId} /></span></span>;
    case 'board': return <span className="relative mx-auto block size-[84px]"><BoardArt theme={item.id as BoardThemeId} /></span>;
    case 'avatar': return <span className="mx-auto block size-[84px]"><Avatar id={item.id as AvatarId} ring="#FFF4DF" /></span>;
  }
}

/** The item as it looks in a match: a die you can throw, a full set of tokens, a board on its table. */
function Stage({ item, token, board }: { item: CatalogItem; token: TokenSkinId; board: BoardThemeId }) {
  const [die, setDie] = useState<{ value: DieValue; rolling: boolean }>({ value: 5, rolling: false });
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const roll = () => {
    if (die.rolling) return;
    playSfx('dice-shake');
    setDie((d) => ({ ...d, rolling: true }));
    timer.current = window.setTimeout(() => { playSfx('dice-land'); setDie({ value: (1 + Math.floor(Math.random() * 6)) as DieValue, rolling: false }); }, 750);
  };
  if (item.kind === 'dice') return <div className="flex flex-col items-center gap-4"><Dice value={die.value} rolling={die.rolling} skin={item.id as DiceSkinId} size={150} onRoll={roll} label="Try a roll" /><span className="text-base font-semibold">Tap the dice to try it</span></div>;
  if (item.kind === 'token') return <div className="flex items-end justify-center">{SEAT_COLORS.map((c, i) => <span key={c} className={cx('w-[88px] md:w-[104px]', i > 0 && '-ml-3')} style={{ aspectRatio: '64 / 80' }}><TokenArt color={c} skin={item.id as TokenSkinId} /></span>)}</div>;
  if (item.kind === 'board') return <><HeroBoard theme={item.id as BoardThemeId} skin={token} live={false} className="stage-board-tilt" cy="50%" /><div className="stage-board-flat"><Board theme={item.id as BoardThemeId} /></div></>;
  return <span className="block size-48 md:size-60" data-board={board}><Avatar id={item.id as AvatarId} ring="#FFC53D" /></span>;
}

export default function Shop() {
  useTitle('Shop');
  const me = useMe();
  const [kind, setKind] = useState<ItemKind>('dice');
  const [picked, setPicked] = useState<Partial<Record<ItemKind, string>>>({});
  const [buying, setBuying] = useState(false);
  const [busy, setBusy] = useState(false);
  const shelf = SHELVES[kind];
  const item = shelf.find((i) => i.id === (picked[kind] ?? me.loadout[kind])) ?? shelf[0]!;
  const equipped = me.loadout[kind] === item.id, usable = isUnlocked(me, kind, item.id), lock = lockInfo(me, item);
  const price = item.unlock.type === 'coins' ? item.unlock.price : 0;
  const short = price - me.coins;
  const stage = useRef<HTMLElement>(null);

  const equip = async () => { setBusy(true); const ok = await applyProfileChange(() => useProfile.getState().backend!.equip(kind, item.id)); setBusy(false); if (ok) { playSfx('unlock'); toast(`${item.name} is in use`, 'good'); } };
  const buy = async () => {
    setBusy(true);
    const ok = await applyProfileChange(() => useProfile.getState().backend!.buy(kind, item.id));
    setBusy(false); setBuying(false);
    if (ok) { playSfx('unlock'); await equip(); }
  };
  const choose = (id: string) => {
    setPicked((p) => ({ ...p, [kind]: id }));
    if (stage.current && stage.current.getBoundingClientRect().top < 0) stage.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  return (
    <main className="page">
      <TopBar title="Shop" />
      <Tabs
        label="Shelves" className="mb-5" value={kind} onChange={(v) => { if (isKind(v)) setKind(v); }}
        options={[{ value: 'dice', label: 'Dice', icon: <Dices size={19} strokeWidth={2.4} className="max-sm:hidden" /> }, { value: 'token', label: 'Tokens', icon: <ChessPawn size={19} strokeWidth={2.4} className="max-sm:hidden" /> }, { value: 'board', label: 'Boards', icon: <Grid2x2 size={18} strokeWidth={2.4} className="max-sm:hidden" /> }, { value: 'avatar', label: 'Avatars', icon: <PawPrint size={19} strokeWidth={2.4} className="max-sm:hidden" /> }]}
      />
      <div role="tabpanel" id={`panel-${kind}`} aria-labelledby={`tab-${kind}`} className="shop">
        <section ref={stage} className="shop-stage" aria-label={`${item.name} preview`} style={kind === 'board' ? roomVars(item.id as BoardThemeId) : undefined}>
          <div className="shop-show" data-kind={kind}><Stage key={`${kind}-${item.id}`} item={item} token={me.loadout.token} board={me.loadout.board} /></div>
          <div className="shop-info">
            <div className="min-w-0 flex-1"><h2 className="text-3xl">{item.name}</h2>{item.blurb && <p className="text-base font-medium">{item.blurb}</p>}</div>
            {equipped ? <span className="shop-inuse"><Check size={20} strokeWidth={4} aria-hidden="true" />In use</span>
              : usable ? <Button size="lg" busy={busy} onClick={() => void equip()}>Use</Button>
                : lock ? <div className="w-full"><p className="mb-1.5 flex items-center gap-2 font-semibold"><Lock size={18} strokeWidth={3} aria-hidden="true" />{lock.text}</p><div className="flex items-center gap-3"><ProgressBar className="flex-1" height={13} value={lock.value} max={lock.goal} label={lock.text} /><span className="numerals text-lg">{Math.min(lock.value, lock.goal)}/{lock.goal}</span></div></div>
                  : <div className="flex flex-col items-end gap-1"><Button size="lg" disabled={short > 0} onClick={() => setBuying(true)} icon={<Coin size={27} />}>{price.toLocaleString('en')}</Button>{short > 0 && <span className="text-sm font-bold">{short.toLocaleString('en')} coins short</span>}</div>}
          </div>
        </section>
        <ul className="shop-grid" data-kind={kind}>
          {shelf.map((i) => {
            const open = isUnlocked(me, kind, i.id), on = me.loadout[kind] === i.id;
            const state = on ? 'In use' : open ? 'Yours' : i.unlock.type === 'coins' ? `${i.unlock.price} coins` : i.unlock.type === 'level' ? `Level ${i.unlock.level}` : 'Achievement';
            return (
              <li key={i.id}>
                <Pressable className="shop-item" aria-pressed={i.id === item.id} aria-label={`${i.name}, ${state}`} onClick={() => choose(i.id)}>
                  <span className={cx('shop-thumb', !open && i.unlock.type !== 'coins' && 'shop-thumb-locked')} style={kind === 'board' ? { ...roomVars(i.id as BoardThemeId), background: 'radial-gradient(circle at 50% 35%, var(--room-glow), var(--room-mid))' } : undefined}><Thumb item={i} /></span>
                  <span className="mt-2 block truncate text-center font-display text-lg font-extrabold leading-tight">{i.name}</span>
                  <span className="shop-price" data-on={on || undefined}>{on ? <><Check size={15} strokeWidth={4} />In use</> : open ? 'Yours' : i.unlock.type === 'coins' ? <><Coin size={18} />{i.unlock.price.toLocaleString('en')}</> : <><Lock size={13} strokeWidth={3} />{i.unlock.type === 'level' ? `Level ${i.unlock.level}` : 'Award'}</>}</span>
                </Pressable>
              </li>
            );
          })}
        </ul>
      </div>
      <ConfirmDialog
        open={buying} tone="primary" title={`Buy ${item.name}?`} confirm="Buy and use" cancel="Not now" busy={busy} onCancel={() => setBuying(false)} onConfirm={() => void buy()}
        body={<div><div className="shop-confirm"><Thumb item={item} /></div><p className="mt-3 flex items-center justify-center gap-1.5 text-lg font-bold text-ink"><Coin size={24} />{price.toLocaleString('en')} for {KIND_WORD[kind]}</p><p className="mt-1 text-center">You keep {(me.coins - price).toLocaleString('en')} coins.</p></div>}
      />
    </main>
  );
}
