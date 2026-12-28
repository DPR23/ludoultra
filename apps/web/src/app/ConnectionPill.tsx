import { WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Button, Modal, Pressable, Spinner } from '../components/ui';
import { useOnline } from '../net/online';
import { useProfile } from '../profile/store';

/** Says nothing while everything works. Otherwise: one short label, and the full story on tap. */
export function ConnectionPill({ className = '' }: { className?: string }) {
  const source = useProfile((s) => s.source);
  const status = useOnline((s) => s.status);
  const connect = useOnline((s) => s.connect);
  const [open, setOpen] = useState(false);
  const [trying, setTrying] = useState(false);
  const offline = source === 'device';
  if (!offline && status !== 'reconnecting' && status !== 'unavailable') return null;
  const label = status === 'reconnecting' ? 'Reconnecting' : offline ? 'Offline profile' : 'No connection';
  const retry = async () => { setTrying(true); try { await useProfile.getState().init(); if (await connect()) setOpen(false); } finally { setTrying(false); } };
  return (
    <>
      <Pressable onClick={() => setOpen(true)} className={`conn-pill ${className}`}>
        <span className="pill" style={{ background: 'rgb(2 28 36 / .55)', color: 'var(--cream-100)', minHeight: 32 }}>
          {status === 'reconnecting' ? <Spinner size={15} /> : <WifiOff size={15} strokeWidth={2.6} color="#FFC53D" aria-hidden="true" />}{label}
        </span>
      </Pressable>
      <Modal open={open} onClose={() => setOpen(false)} title={label}>
        <div className="space-y-3 text-base text-ink-soft">
          {offline ? (
            <><p>Your coins, level and items are saved on this device only. You can play the computer and pass and play as usual.</p><p>Online matches and global ranks need the game server{__STANDALONE__ ? ', which this version does not have.' : '. This profile stays separate from your online one.'}</p></>
          ) : <p>The game server cannot be reached right now. Matches against the computer still work.</p>}
        </div>
        <div className="mt-6 flex gap-3">
          {!__STANDALONE__ && <Button variant="cream" className="flex-1" busy={trying} onClick={() => void retry()}>Try again</Button>}
          <Button className="flex-1" onClick={() => setOpen(false)}>Got it</Button>
        </div>
      </Modal>
    </>
  );
}
