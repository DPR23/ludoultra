import { REACTIONS, type ReactionId } from '@ludo/shared';
import { EmoteArt } from '../../fx';
import { Modal, Pressable } from '../ui';

export function ReactionPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: ReactionId) => void }) {
  const pick = (id: ReactionId) => { onPick(id); onClose(); };
  return (
    <Modal open={open} onClose={onClose} title="Send a reaction" kind="sheet" width={460}>
      <div className="grid grid-cols-4 gap-2">
        {REACTIONS.filter((r) => r.kind === 'emote').map((r) => (
          <Pressable key={r.id} sfx={null} aria-label={r.text} className="reaction-tile" onClick={() => pick(r.id)}><EmoteArt reaction={r.id} size={60} /></Pressable>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {REACTIONS.filter((r) => r.kind === 'chat').map((r) => <Pressable key={r.id} sfx={null} className="reaction-line" onClick={() => pick(r.id)}>{r.text}</Pressable>)}
      </div>
    </Modal>
  );
}
