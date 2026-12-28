import { SEATS, SEAT_COLORS, type RulePresetId, type Seat } from '@ludo/engine';
import { cleanName, type AvatarId } from '@ludo/shared';
import { Bot, Play, User, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMe, useTitle } from '../app/hooks';
import { Avatar } from '../components/art/Avatar';
import { TokenArt } from '../components/art/TokenArt';
import { AvatarPicker } from '../components/AvatarPicker';
import { RulesPicker } from '../components/RulesPicker';
import { Button, ConfirmDialog, Pressable, SegmentedControl, TextField, TopBar, cx, toast } from '../components/ui';
import { useMatch } from '../match/store';

type Kind = 'human' | 'bot' | 'off';
interface SeatForm { kind: Kind; name: string; avatar: AvatarId }
const COLOR_NAMES = ['Red', 'Green', 'Yellow', 'Blue'] as const;

export default function SetupLocal() {
  useTitle('Pass and play');
  const me = useMe();
  const navigate = useNavigate();
  const [rules, setRules] = useState<RulePresetId>('classic');
  const [picking, setPicking] = useState<Seat | null>(null);
  const [asking, setAsking] = useState(false);
  const [seats, setSeats] = useState<SeatForm[]>(() => {
    const free = (['tiger', 'peacock', 'fox', 'panda', 'owl', 'elephant'] as AvatarId[]).filter((a) => a !== me.loadout.avatar);
    return SEATS.map((s) => ({ kind: s === 0 || s === 2 ? 'human' : 'off', name: s === 0 ? me.name : '', avatar: s === 0 ? me.loadout.avatar : free[s]! }));
  });
  const patch = (seat: Seat, p: Partial<SeatForm>) => setSeats((all) => all.map((f, i) => (i === seat ? { ...f, ...p } : f)));
  const active = SEATS.filter((s) => seats[s]!.kind !== 'off');
  const people = active.filter((s) => seats[s]!.kind === 'human').length;
  const nameError = (s: Seat): string | null => (seats[s]!.kind === 'human' && seats[s]!.name.trim() !== '' && cleanName(seats[s]!.name) === null ? 'Use 2 to 16 letters or numbers' : null);
  const problem = active.length < 2 ? 'Add at least one more player.' : people === 0 ? 'At least one player must be a person.' : active.some(nameError) ? 'One of the names needs fixing.' : null;

  const start = () => {
    setAsking(false);
    try {
      let bots = 0;
      useMatch.getState().startLocal({
        rules,
        players: active.map((seat) => {
          const f = seats[seat]!;
          const bot = f.kind === 'bot';
          if (bot) bots++;
          return { seat, kind: bot ? 'bot' as const : 'human' as const, avatar: f.avatar, name: bot ? `Computer ${bots}` : cleanName(f.name) ?? `${COLOR_NAMES[seat]} player`, ...(bot ? { difficulty: 'medium' as const } : {}) };
        }),
      });
      void navigate('/match');
    } catch { toast('The match could not be started. Check the players.', 'bad'); }
  };

  return (
    <main className="page setup">
      <TopBar title="Pass and play" back="/play" />
      <p className="mb-5 max-w-xl text-base">Everyone shares this device. The dice lights up in the colour of whoever plays next.</p>
      <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2">
        {/* laid out like the board: green and yellow on top, red and blue below */}
        {([1, 2, 0, 3] as const).map((seat) => {
          const f = seats[seat]!;
          return (
            <section key={seat} data-seat-color={SEAT_COLORS[seat]} className={cx('local-seat', f.kind === 'off' && 'local-seat-off')} aria-label={`${COLOR_NAMES[seat]} seat`}>
              <div className="flex items-center gap-3">
                {f.kind === 'human'
                  ? <Pressable className="relative size-16 shrink-0 rounded-full" onClick={() => setPicking(seat)} aria-label={`Change avatar of ${COLOR_NAMES[seat]}`}><Avatar id={f.avatar} ring="#FFF4DF" /></Pressable>
                  : <span className="grid size-16 shrink-0 place-items-center"><span className="block h-16 w-[51px]"><TokenArt color={SEAT_COLORS[seat]} skin={f.kind === 'bot' ? 'robot' : 'classic'} /></span></span>}
                <div className="min-w-0 flex-1">
                  {f.kind === 'human'
                    ? <TextField label={`${COLOR_NAMES[seat]} player's name`} hideLabel value={f.name} maxLength={16} placeholder={`${COLOR_NAMES[seat]} player`} error={nameError(seat)} onChange={(e) => patch(seat, { name: e.target.value })} />
                    : <p className="font-display text-xl font-extrabold leading-tight">{f.kind === 'bot' ? 'Computer' : 'Empty seat'}<span className="block font-body text-sm font-medium">{f.kind === 'bot' ? 'Medium strength' : COLOR_NAMES[seat]}</span></p>}
                </div>
              </div>
              <SegmentedControl
                label={`${COLOR_NAMES[seat]} seat`} className="mt-3" value={f.kind} onChange={(kind) => patch(seat, { kind })}
                options={[{ value: 'human', label: 'Person', icon: <User size={18} strokeWidth={2.8} /> }, { value: 'bot', label: 'Bot', icon: <Bot size={18} strokeWidth={2.6} /> }, { value: 'off', label: 'Off', icon: <X size={18} strokeWidth={3} /> }]}
              />
            </section>
          );
        })}
      </div>
      <section className="mt-7"><h2 className="mb-2 text-xl">Rules</h2><RulesPicker value={rules} onChange={setRules} /></section>
      <div className="setup-go flex-col">
        <p role="status" className="min-h-6 text-center text-base font-semibold">{problem}</p>
        <Button size="xl" className="w-full max-w-md" data-testid="start-match" disabled={problem !== null} icon={<Play size={30} fill="currentColor" strokeWidth={0} />} onClick={() => (useMatch.getState().saved ? setAsking(true) : start())}>Start match</Button>
      </div>
      {picking !== null && <AvatarPicker open title={`Avatar for ${COLOR_NAMES[picking]!.toLowerCase()}`} value={seats[picking]!.avatar} onClose={() => setPicking(null)} onPick={(avatar) => patch(picking, { avatar })} />}
      <ConfirmDialog open={asking} title="Start a new match?" body="You have an unfinished match. Starting a new one deletes it." confirm="Start new" cancel="Go back" tone="primary" onCancel={() => setAsking(false)} onConfirm={start} />
    </main>
  );
}
