import { RULE_PRESET_INFO, type RulePresetId } from '@ludo/engine';
import { BookOpen, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSettings, type GameSpeed } from '../../stores/settings';
import { Button, Modal, SegmentedControl, Toggle } from '../ui';

export function SettingRow({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center gap-4">
      <div className="min-w-0 flex-1"><p className="font-display text-lg font-bold leading-tight">{label}</p>{note && <p className="text-sm text-ink-soft">{note}</p>}</div>
      {children}
    </div>
  );
}

export function MatchMenu({ open, onClose, rules, canSpeed, onRules, onLeave }: { open: boolean; onClose: () => void; rules: RulePresetId; canSpeed: boolean; onRules: () => void; onLeave: () => void }) {
  const s = useSettings();
  return (
    <Modal open={open} onClose={onClose} title="Game menu" kind="sheet">
      <SettingRow label="Sound"><Toggle label="Sound" checked={s.sound} onChange={(sound) => s.set({ sound })} data-testid="toggle-sound" /></SettingRow>
      <SettingRow label="Music"><Toggle label="Music" checked={s.music} onChange={(music) => s.set({ music })} data-testid="toggle-music" /></SettingRow>
      <SettingRow label="Move for me" note="When only one token can move"><Toggle label="Move for me when only one token can move" checked={s.autoMove} onChange={(autoMove) => s.set({ autoMove })} /></SettingRow>
      {canSpeed && (
        <div className="pt-2">
          <p className="mb-1.5 font-display text-lg font-bold leading-tight">Game speed</p>
          <SegmentedControl<GameSpeed> label="Game speed" value={s.speed} onChange={(speed) => s.set({ speed })} options={[{ value: 'relaxed', label: 'Relaxed' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }]} />
        </div>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button variant="secondary" icon={<BookOpen size={20} strokeWidth={2.6} />} onClick={onRules}>{RULE_PRESET_INFO[rules].name} rules</Button>
        <Button variant="danger" icon={<LogOut size={20} strokeWidth={2.8} />} onClick={onLeave} data-testid="leave-match">Leave</Button>
      </div>
    </Modal>
  );
}
