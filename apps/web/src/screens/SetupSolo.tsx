import { RULE_PRESET_INFO, SEATS_FOR, SEAT_COLORS, type RulePresetId } from '@ludo/engine';
import type { Difficulty } from '@ludo/shared';
import { Play } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { DIFFICULTY_NAMES } from '../app/format';
import { useMe, useTitle } from '../app/hooks';
import { Avatar } from '../components/art/Avatar';
import { TokenArt } from '../components/art/TokenArt';
import { Board } from '../components/board';
import { RulesPicker } from '../components/RulesPicker';
import { Button, ConfirmDialog, RadioCards, SegmentedControl, TopBar, toast } from '../components/ui';
import { useMatch } from '../match/store';
import { safeStorage } from '../lib/storage';

const KEY = 'ludo-ultra:last-solo';
interface Choice { playerCount: 2 | 3 | 4; difficulty: Difficulty; rules: RulePresetId }
function lastChoice(): Choice {
  try {
    const v = JSON.parse(String(safeStorage.getItem(KEY) ?? 'null')) as Partial<Choice> | null;
    return { playerCount: v?.playerCount && [2, 3, 4].includes(v.playerCount) ? v.playerCount : 4, difficulty: v?.difficulty && v.difficulty in DIFFICULTY_NAMES ? v.difficulty : 'medium', rules: v?.rules && v.rules in RULE_PRESET_INFO ? v.rules : 'classic' };
  } catch { return { playerCount: 4, difficulty: 'medium', rules: 'classic' }; }
}

const LEVELS: { id: Difficulty; note: string; color: 'green' | 'yellow' | 'red' }[] = [
  { id: 'easy', note: 'Plays on instinct and misses chances.', color: 'green' },
  { id: 'medium', note: 'Captures when it can, plays it safe.', color: 'yellow' },
  { id: 'hard', note: 'Weighs every move and hunts you down.', color: 'red' },
];

export default function SetupSolo() {
  useTitle('Vs computer');
  const me = useMe();
  const navigate = useNavigate();
  const [choice, setChoice] = useState(lastChoice);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const patch = (p: Partial<Choice>) => setChoice((c) => ({ ...c, ...p }));
  const seats = SEATS_FOR[choice.playerCount];

  const start = async () => {
    setAsking(false); setBusy(true);
    safeStorage.setItem(KEY, JSON.stringify(choice));
    try { await useMatch.getState().startSolo(choice); void navigate('/match'); }
    catch { toast('The match could not be started. Try again.', 'bad'); setBusy(false); }
  };
  const ask = () => { if (useMatch.getState().saved) setAsking(true); else void start(); };

  return (
    <main className="page setup">
      <TopBar title="Vs computer" back="/play" />
      <div className="setup-grid">
        <div className="setup-preview" aria-hidden="true">
          <Board theme={me.loadout.board} />
          {([0, 1, 2, 3] as const).map((seat) => {
            const on = seats.includes(seat);
            return (
              <div key={seat} className={`setup-seat setup-seat-${seat}`} data-seat-color={SEAT_COLORS[seat]} data-off={!on}>
                {seat === 0 ? <Avatar id={me.loadout.avatar} ring="var(--seat)" /> : <span className="block h-full w-full scale-90"><TokenArt color={SEAT_COLORS[seat]} skin="robot" /></span>}
              </div>
            );
          })}
        </div>
        <div className="space-y-6">
          <section><h2 className="mb-2 text-xl">Players</h2>
            <SegmentedControl label="Players" value={choice.playerCount} onChange={(v) => patch({ playerCount: v })} options={[{ value: 2, label: '2 players' }, { value: 3, label: '3 players' }, { value: 4, label: '4 players' }]} />
          </section>
          <section><h2 className="mb-2 text-xl">Computer strength</h2>
            <RadioCards
              label="Computer strength" value={choice.difficulty} options={LEVELS.map((l) => l.id)} onChange={(v) => patch({ difficulty: v })} className="grid grid-cols-3 gap-3" cardClassName="level-card"
              render={(id) => { const l = LEVELS.find((x) => x.id === id)!; return <><span className="block h-16 w-14"><TokenArt color={l.color} skin="robot" /></span><span className="mt-2 font-display text-xl font-extrabold leading-none">{DIFFICULTY_NAMES[id]}</span></>; }}
            />
            <p className="mt-3 min-h-6 text-base">{LEVELS.find((l) => l.id === choice.difficulty)!.note}</p>
          </section>
          <section><h2 className="mb-2 text-xl">Rules</h2><RulesPicker value={choice.rules} onChange={(rules) => patch({ rules })} /></section>
        </div>
      </div>
      <div className="setup-go"><Button size="xl" className="w-full max-w-md" busy={busy} data-testid="start-match" icon={<Play size={30} fill="currentColor" strokeWidth={0} />} onClick={ask}>Start match</Button></div>
      <ConfirmDialog open={asking} title="Start a new match?" body="You have an unfinished match. Starting a new one deletes it." confirm="Start new" cancel="Go back" tone="primary" onCancel={() => setAsking(false)} onConfirm={() => void start()} />
    </main>
  );
}
