import { HOME, LAST_TRACK_STEP, RULE_PRESETS, RULE_PRESET_INFO, STAR_CELLS, START_OFFSETS, TRACK_LENGTH, pointFor, type RulePresetId, type Seat } from '@ludo/engine';
import { Play } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTitle } from '../app/hooks';
import { MiniBoard } from '../components/board/MiniBoard';
import { RulesPicker } from '../components/RulesPicker';
import { ruleLines } from '../components/rulesText';
import { Button, Panel, TopBar } from '../components/ui';
import { DiceFace } from '../fx';

const RED: Seat = 0;
const walk = (seat: Seat, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => pointFor(seat, 0, from + i));
/** How far `seat` has travelled when it stands on a given square of the shared track. */
const stepsAt = (seat: Seat, global: number) => (global - START_OFFSETS[seat] + TRACK_LENGTH) % TRACK_LENGTH;

function Rule({ n, title, children, art }: { n: number; title: string; children: ReactNode; art: ReactNode }) {
  return (
    <li className="rule-step">
      <div className="rule-art">{art}</div>
      <div className="flex gap-4 px-5 pb-5 pt-4"><span className="rule-number numerals">{n}</span><div><h2 className="text-[22px]">{title}</h2><p className="mt-1 text-base text-ink-soft">{children}</p></div></div>
    </li>
  );
}
const Pip = ({ v, off }: { v: 1 | 2 | 3 | 4 | 5 | 6; off?: boolean }) => <span className="relative inline-block" style={{ opacity: off ? 0.55 : 1 }}><DiceFace value={v} skin="classic" size={58} />{off && <svg viewBox="0 0 58 58" className="absolute inset-0"><path d="M10 10l38 38M48 10L10 48" stroke="#C4231F" strokeWidth="8" strokeLinecap="round" /></svg>}</span>;

export default function HowToPlay() {
  useTitle('How to play');
  const navigate = useNavigate();
  const [preset, setPreset] = useState<RulePresetId>('classic');
  const rules = RULE_PRESETS.classic;
  const star = STAR_CELLS[0]!;
  const blueAt = stepsAt(3, star - 2);
  return (
    <main className="page">
      <TopBar title="How to play" coins={false} />
      <ol className="rule-steps">
        <Rule n={1} title="Get out of the yard" art={<MiniBoard col={2.500} row={10.200} cols={6.500} rows={4.300} tokens={[{ seat: RED, token: 3, steps: -1 }, { seat: RED, token: 1, steps: -1, ghost: true }, { seat: RED, steps: 0 }]}><span className="absolute left-3 top-3 -rotate-6"><DiceFace value={6} skin="classic" size={46} /></span></MiniBoard>}>Roll a six to put a token on your start square.</Rule>
        <Rule n={2} title="Go once around, then home" art={<MiniBoard col={1.300} row={7.250} cols={12.400} rows={7.600} tokens={[{ seat: RED, steps: LAST_TRACK_STEP - 2 }, { seat: RED, token: 1, steps: HOME }]} path={walk(RED, LAST_TRACK_STEP - 2, HOME - 1)} />}>Tokens move clockwise. After a full lap they turn into the lane of their own colour and need the exact number to reach the centre.</Rule>
        <Rule n={3} title="Capture" art={<MiniBoard col={2.300} row={6.900} cols={5.500} rows={3.700} tokens={[{ seat: 3, steps: blueAt }, { seat: RED, steps: star - 5 }]} path={walk(RED, star - 5, star - 2)} />}>Land on an opponent and that token goes back to its yard. You roll again.</Rule>
        <Rule n={4} title="Rest on safe squares" art={<MiniBoard col={0.500} row={6.900} cols={5.500} rows={3.700} tokens={[{ seat: RED, steps: star, dx: -0.2 }, { seat: 2, steps: stepsAt(2, star), dx: 0.24 }]} />}>{rules.starsAreSafe ? 'Nobody can be captured on a star or a coloured start square. Different colours can share it.' : 'Nobody can be captured on a coloured start square.'}</Rule>
        <Rule n={5} title="Earn another roll" art={<div className="rule-plain"><Pip v={6} /><MiniBoard col={6} row={6} cols={3} rows={3} tokens={[{ seat: RED, token: 1, steps: HOME }, { seat: RED, token: 2, steps: HOME }]} /></div>}>A six, {rules.extraTurnOnCapture && 'a capture'}{rules.extraTurnOnHome && ' and bringing a token home'} each give one more roll. Two reasons at once still give one.</Rule>
        {rules.threeSixesForfeit && <Rule n={6} title="Mind the third six" art={<div className="rule-plain"><Pip v={6} /><Pip v={6} /><Pip v={6} off /></div>}>A third six in a row does not count and your turn is over.</Rule>}
      </ol>
      <h2 className="mb-3 mt-10 text-3xl">Rule sets</h2>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <RulesPicker value={preset} onChange={setPreset} />
        <Panel className="px-6 py-5" aria-live="polite"><h3 className="text-2xl">{RULE_PRESET_INFO[preset].name}</h3><p className="text-sm font-semibold text-ink-soft">About {RULE_PRESET_INFO[preset].minutes} with four players</p>
          <ul className="mt-3 space-y-2 text-base">{ruleLines(preset).map((l) => <li key={l} className="flex gap-3"><span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-marigold-600" />{l}</li>)}</ul></Panel>
      </div>
      <div className="mt-8 flex justify-center"><Button size="lg" icon={<Play size={22} fill="currentColor" strokeWidth={0} />} onClick={() => void navigate('/play')}>Play</Button></div>
    </main>
  );
}
