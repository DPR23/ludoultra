import { SEAT_COLORS } from '@ludo/engine';
import { BookOpen, ChevronRight, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTitle } from '../app/hooks';
import { playSfx } from '../audio';
import { Logo } from '../components/art/Logo';
import { TokenArt } from '../components/art/TokenArt';
import { SettingRow } from '../components/match/MatchMenu';
import { Button, ConfirmDialog, Panel, Pressable, SegmentedControl, Slider, Toggle, TopBar, toast } from '../components/ui';
import { useProfile } from '../profile/store';
import { useSettings, type GameSpeed, type MotionPreference } from '../stores/settings';

export default function Settings() {
  useTitle('Settings');
  const s = useSettings();
  const skin = useProfile((p) => p.profile?.loadout.token ?? 'classic');
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  return (
    <main className="page">
      <TopBar title="Settings" coins={false} />
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Panel className="px-5 py-5">
          <h2 className="mb-1 text-2xl">Sound</h2>
          <SettingRow label="Sound effects"><Toggle label="Sound effects" checked={s.sound} onChange={(sound) => s.set({ sound })} data-testid="toggle-sound" /></SettingRow>
          <Slider label="Sound effects volume" value={Math.round(s.soundVolume * 100)} disabled={!s.sound} onChange={(v) => s.set({ soundVolume: v / 100 })} onCommit={() => playSfx('coin')} />
          <SettingRow label="Music"><Toggle label="Music" checked={s.music} onChange={(music) => s.set({ music })} data-testid="toggle-music" /></SettingRow>
          <Slider label="Music volume" value={Math.round(s.musicVolume * 100)} disabled={!s.music} onChange={(v) => s.set({ musicVolume: v / 100 })} />
          <SettingRow label="Vibration" note="On phones that support it"><Toggle label="Vibration" checked={s.haptics} onChange={(haptics) => s.set({ haptics })} /></SettingRow>
        </Panel>
        <Panel className="px-5 py-5">
          <h2 className="mb-1 text-2xl">Play</h2>
          <p className="mb-1.5 mt-2 font-display text-lg font-bold">Game speed</p>
          <SegmentedControl<GameSpeed> label="Game speed" value={s.speed} onChange={(speed) => s.set({ speed })} options={[{ value: 'relaxed', label: 'Relaxed' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }]} />
          <div className="mt-3"><SettingRow label="Move for me" note="When only one token can move"><Toggle label="Move for me when only one token can move" checked={s.autoMove} onChange={(autoMove) => s.set({ autoMove })} /></SettingRow></div>
          <p className="mb-1.5 mt-3 font-display text-lg font-bold">Animation</p>
          <SegmentedControl<MotionPreference> label="Animation" value={s.motion} onChange={(motion) => s.set({ motion })} options={[{ value: 'system', label: 'Like device' }, { value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced' }]} />
          <div className="mt-3"><SettingRow label="Shapes on tokens" note="Tell players apart without colour"><Toggle label="Shapes on tokens" checked={s.colorAssist} onChange={(colorAssist) => s.set({ colorAssist })} /></SettingRow></div>
          <div className="well flex justify-center gap-3 py-3" aria-hidden="true">{SEAT_COLORS.map((c) => <span key={c} className="h-[70px] w-14"><TokenArt color={c} skin={skin} assist={s.colorAssist} /></span>)}</div>
        </Panel>
        <Pressable className="plate flex min-h-16 items-center gap-4 rounded-[22px] px-5 py-3" onClick={() => void navigate('/how-to-play')}><BookOpen size={26} strokeWidth={2.4} color="#0F6172" aria-hidden="true" /><span className="flex-1 font-display text-xl font-extrabold">How to play</span><ChevronRight size={24} strokeWidth={3} aria-hidden="true" /></Pressable>
        <Button variant="secondary" size="lg" icon={<RotateCcw size={21} strokeWidth={3} />} onClick={() => setAsking(true)}>Reset settings</Button>
      </div>
      <footer className="mt-10 flex flex-col items-center gap-3 text-center">
        <Logo className="w-44" />
        <p className="text-sm font-medium">Version 1.0.0{__STANDALONE__ && ', offline edition'}. Fonts: Baloo 2 by Ek Type and Figtree by Erik Kennedy, SIL Open Font License. Icons: Lucide, ISC License.</p>
        <p className="text-sm font-medium">Coins are earned by playing. There is nothing to buy with real money.</p>
      </footer>
      <ConfirmDialog open={asking} title="Reset settings?" body="Sound, speed, animation and display go back to how they were at first. Your profile, coins and items stay." confirm="Reset" cancel="Cancel" onCancel={() => setAsking(false)} onConfirm={() => { s.reset(); setAsking(false); toast('Settings reset', 'good'); }} />
    </main>
  );
}
