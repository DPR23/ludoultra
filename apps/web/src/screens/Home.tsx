import { RULE_PRESET_INFO } from '@ludo/engine';
import { achievementProgress, dailyStatus } from '@ludo/shared';
import { BookOpen, Play, Settings, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ConnectionPill } from '../app/ConnectionPill';
import { ago, MODE_NAMES } from '../app/format';
import { useMe, useTitle } from '../app/hooks';
import { HeroBoard } from '../components/art/HeroBoard';
import { Logo } from '../components/art/Logo';
import { Chest, Coin, Trophy } from '../components/art/Trinkets';
import { TokenArt } from '../components/art/TokenArt';
import { ModeCard } from '../components/ModeCard';
import { ProfileChip } from '../components/ProfileChip';
import { Button, CoinPill, ConfirmDialog, Dot, IconButton, Pressable, toast } from '../components/ui';
import { DiceFace } from '../fx';
import { useMatch } from '../match/store';

function ShopArt({ size = 46 }: { size?: number }) {
  return (
    <span className="relative inline-block" style={{ width: size, height: size }}>
      <span className="absolute bottom-0 left-0" style={{ width: size * 0.62, height: size * 0.62 * 1.25 }}><TokenArt color="blue" skin="gem" /></span>
      <span className="absolute bottom-0 right-0 rotate-12"><DiceFace value={5} skin="ruby" size={size * 0.52} /></span>
    </span>
  );
}
function RulesArt({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 13C18 8 10 8 4 10v30c6-2 14-2 20 3 6-5 14-5 20-3V10c-6-2-14-2-20 3z" fill="#8A6A2E" transform="translate(0 2.500)" /><path d="M24 13C18 8 10 8 4 10v30c6-2 14-2 20 3z" fill="#FFF8EC" /><path d="M24 13c6-5 14-5 20-3v30c-6-2-14-2-20 3z" fill="#F0DAB0" />
      <path d="M9 17c4-1 7-.500 11 1.500M9 24c4-1 7-.500 11 1.500M9 31c4-1 7-.500 11 1.500" stroke="#CDAE74" strokeWidth="2.400" strokeLinecap="round" fill="none" /><rect x="29" y="18" width="10" height="10" rx="2.500" fill="#E5322D" /><path d="M29 34c3-1.300 6-1.500 10-.8" stroke="#B9975A" strokeWidth="2.400" strokeLinecap="round" />
    </svg>
  );
}

function DockButton({ label, art, onClick, dot, testId }: { label: string; art: ReactNode; onClick: () => void; dot?: string | null; testId?: string }) {
  return (
    <Pressable className="dock-button" onClick={onClick} data-testid={testId}>
      <span className="relative">{art}{dot && <Dot label={dot} />}</span>
      <span className="font-display text-[15px] font-bold leading-none">{label}</span>
    </Pressable>
  );
}

function ContinueCard() {
  const saved = useMatch((s) => s.saved);
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  if (!saved) return null;
  const go = () => { if (useMatch.getState().resume()) void navigate('/match'); else toast('That match could not be restored.', 'bad'); };
  return (
    <div className="continue-card">
      <button type="button" className="press flex min-w-0 flex-1 items-center gap-3 text-left" onClick={go} aria-label={`Continue match: ${MODE_NAMES[saved.mode]}, ${RULE_PRESET_INFO[saved.rules].name}`}>
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#137A36] text-white shadow-[inset_0_2px_0_rgb(255_255_255/.35),0_3px_0_#0A5226]"><Play size={22} fill="currentColor" strokeWidth={0} className="ml-0.5" /></span>
        <span className="min-w-0"><span className="block font-display text-lg font-extrabold leading-tight">Continue match</span><span className="block truncate text-sm font-medium text-ink-soft">{MODE_NAMES[saved.mode]}, {RULE_PRESET_INFO[saved.rules].name}, {ago(saved.savedAt)}</span></span>
      </button>
      <IconButton label="Discard saved match" size="sm" onClick={() => setAsking(true)}><X size={20} strokeWidth={3} /></IconButton>
      <ConfirmDialog open={asking} title="Discard this match?" body="The unfinished match will be deleted. This cannot be undone." confirm="Discard" cancel="Keep it" onCancel={() => setAsking(false)} onConfirm={() => { useMatch.getState().discardSaved(); setAsking(false); }} />
    </div>
  );
}

function DailyCard({ claimable, coins }: { claimable: boolean; coins: number }) {
  const navigate = useNavigate();
  return (
    <Pressable className="daily-card tray" onClick={() => void navigate('/rewards')} data-testid="open-daily">
      <Chest size={104} open={claimable} className={claimable ? 'daily-chest' : undefined} />
      <span className="flex-1">
        <span className="block font-display text-xl font-extrabold leading-tight">Daily reward</span>
        <span className="mt-1 flex items-center gap-1.5 text-base font-semibold">{claimable ? <><Coin size={22} /> {coins} coins waiting</> : <>Next: <Coin size={22} /> {coins} tomorrow</>}</span>
      </span>
      {claimable && <span className="btn btn-sm pointer-events-none">Claim</span>}
    </Pressable>
  );
}

export default function Home() {
  useTitle();
  const me = useMe();
  const navigate = useNavigate();
  const go = (to: string) => () => void navigate(to);
  const daily = dailyStatus(me, Date.now());
  const fresh = achievementProgress(me, 'first-win').unlocked === false && me.stats.matches === 0;
  const dailyDot = daily.claimable ? 'Reward ready' : null;
  return (
    <main className="home">
      <header className="home-top">
        <ProfileChip className="home-chip" />
        <nav className="home-links" aria-label="Main">
          <button type="button" className="home-link" onClick={go('/shop')}>Shop</button>
          <button type="button" className="home-link" onClick={go('/rewards')}><span className="relative">Rewards{dailyDot && <span className="absolute -right-3 -top-0.5 size-2.5 rounded-full bg-seat-red" />}</span></button>
          <button type="button" className="home-link" onClick={go('/leaderboard')}>Leaderboard</button>
          <button type="button" className="home-link" onClick={go('/how-to-play')}>How to play</button>
        </nav>
        <ConnectionPill className="home-pill-top" />
        <CoinPill />
        <IconButton label="Settings" data-testid="open-settings" onClick={go('/settings')}><Settings size={24} strokeWidth={2.4} /></IconButton>
      </header>

      <div className="home-scene">
        <HeroBoard className="home-board" />
      </div>
      <div className="home-brand">
        <h1 className="contents"><Logo className="home-logo" /></h1>
        <ConnectionPill className="home-pill" />
      </div>

      <div className="home-actions">
        <ContinueCard />
        <Button size="xl" className="home-play" data-testid="play-button" icon={<Play size={34} fill="currentColor" strokeWidth={0} />} onClick={go('/play')}>Play</Button>
        {fresh && <button type="button" className="home-learn" onClick={go('/how-to-play')}><BookOpen size={18} strokeWidth={2.6} aria-hidden="true" />New to Ludo? See the rules</button>}
      </div>

      <section className="home-modes" aria-label="Game modes">
        <ModeCard mode="solo" tone="blue" title="Vs computer" note="Three levels" testId="mode-solo" onClick={go('/play/solo')} />
        <ModeCard mode="local" tone="green" title="Pass and play" note="One device" testId="mode-local" onClick={go('/play/local')} />
        <ModeCard mode="online" tone="yellow" title="Play online" note="Quick match" testId="mode-online" onClick={go('/online')} />
        <ModeCard mode="room" tone="red" title="Private room" note="Invite friends" testId="mode-room" onClick={go('/online?tab=room')} />
      </section>

      <div className="home-daily"><DailyCard claimable={daily.claimable} coins={daily.next.coins} /></div>

      <nav className="home-dock" aria-label="More">
        <DockButton label="Shop" art={<ShopArt />} onClick={go('/shop')} />
        <DockButton label="Rewards" art={<Chest size={46} open={daily.claimable} className={daily.claimable ? 'daily-chest' : undefined} />} onClick={go('/rewards')} dot={dailyDot} />
        <DockButton label="Ranks" art={<Trophy size={46} />} onClick={go('/leaderboard')} />
        <DockButton label="Rules" art={<RulesArt />} onClick={go('/how-to-play')} />
      </nav>
    </main>
  );
}
