import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTitle } from '../app/hooks';
import { ModeCard } from '../components/ModeCard';
import { Button, CodeInput, Modal, Pill, TopBar } from '../components/ui';
import { ROOM_CODE_LENGTH } from '@ludo/shared';

/** Asks for a code, then opens the room. Shared by the mode list and the online screen. */
export function JoinCodeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const ready = code.length === ROOM_CODE_LENGTH;
  const go = () => { if (ready) void navigate(`/room/${code}`); };
  return (
    <Modal open={open} onClose={onClose} title="Join with a code" kind="sheet">
      <p className="mb-4 text-base text-ink-soft">Ask the host for the six characters shown in their room.</p>
      <CodeInput value={code} onChange={setCode} onSubmit={go} autoFocus />
      <Button block size="lg" className="mt-6" disabled={!ready} onClick={go}>Join room</Button>
    </Modal>
  );
}

export default function ModeSelect() {
  useTitle('Play');
  const navigate = useNavigate();
  const [joining, setJoining] = useState(false);
  return (
    <main className="page">
      <TopBar title="Play" back="/" />
      <div className="modes">
        <ModeCard size="lg" mode="solo" tone="blue" title="Vs computer" note="One to three bots, from easy to hard. Earns coins and XP." testId="mode-solo" onClick={() => void navigate('/play/solo')} />
        <ModeCard size="lg" mode="online" tone="yellow" title="Play online" note="Get matched with other players. Best rewards." testId="mode-online" onClick={() => void navigate('/online')} />
        <ModeCard mode="local" tone="green" title="Pass and play" note="Up to four people on this device" testId="mode-local" onClick={() => void navigate('/play/local')} />
        <ModeCard mode="room" tone="red" title="Private room" note="Create one and send the link" testId="mode-room" onClick={() => void navigate('/online?tab=room')} />
        <ModeCard mode="code" tone="teal" title="Join with code" note="Six characters from the host" testId="mode-join" onClick={() => setJoining(true)} />
        <ModeCard mode="tournament" tone="teal" title="Tournament" disabled badge={<Pill tone="dark">Coming soon</Pill>} />
      </div>
      <JoinCodeModal open={joining} onClose={() => setJoining(false)} />
    </main>
  );
}
