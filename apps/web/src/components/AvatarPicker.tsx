import { AVATARS, isUnlocked, type AvatarId } from '@ludo/shared';
import { Lock } from 'lucide-react';
import { useMe } from '../app/hooks';
import { Avatar } from './art/Avatar';
import { Modal, RadioCards } from './ui';

/** Picks one of the avatars this profile may use. Locked ones are shown so people know they exist. */
export function AvatarPicker({ open, onClose, value, onPick, title = 'Choose an avatar' }: { open: boolean; onClose: () => void; value: AvatarId; onPick: (id: AvatarId) => void; title?: string }) {
  const me = useMe();
  const mine = AVATARS.filter((a) => isUnlocked(me, 'avatar', a.id)), locked = AVATARS.filter((a) => !isUnlocked(me, 'avatar', a.id));
  return (
    <Modal open={open} onClose={onClose} title={title} kind="sheet" width={480}>
      <RadioCards
        label={title} value={value} options={mine.map((a) => a.id)} onChange={(id) => { onPick(id); onClose(); }} className="grid grid-cols-4 gap-x-3 gap-y-4 pt-2" cardClassName="avatar-choice"
        render={(id) => <><Avatar id={id} ring="var(--ring)" /><span className="mt-1.5 block text-center font-display text-[15px] font-bold">{AVATARS.find((a) => a.id === id)!.name}</span></>}
      />
      {locked.length > 0 && (
        <>
          <h3 className="mt-6 text-lg">Still to unlock in the shop</h3>
          <ul className="mt-3 flex flex-wrap gap-3">{locked.map((a) => <li key={a.id} className="relative size-14"><Avatar id={a.id} ring="#CDBE9C" dim /><span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-[#5A5240] text-white"><Lock size={13} strokeWidth={3} aria-hidden="true" /></span><span className="sr-only">{a.name}</span></li>)}</ul>
        </>
      )}
    </Modal>
  );
}
