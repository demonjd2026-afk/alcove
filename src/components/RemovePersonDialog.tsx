import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Icon from './Icon';
import type { PersonRecord } from '../crypto/identity';
import { removePerson } from '../domain/space';

interface Props {
  person: PersonRecord | null;
  onClose: () => void;
  onRemoved: (person: PersonRecord) => void;
}

/**
 * The household's way out of a forgotten passphrase. Removing never opens
 * anything: it deletes the sealed space, and asks for the name to be typed so
 * it can't happen by accident.
 */
export default function RemovePersonDialog({ person, onClose, onRemoved }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // A dialog's close event is queued, not immediate. If the sheet is reopened
  // before it arrives, the stale event must not close the new one.
  const closedForReal = () => {
    if (!ref.current?.open) onClose();
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (person && !dialog.open) {
      setTyped('');
      setError(null);
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!person && dialog.open) {
      dialog.close();
    }
  }, [person]);

  const matches = !!person && typed.trim().toLowerCase() === person.name.toLowerCase();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!person || !matches || busy) return;
    setBusy(true);
    try {
      await removePerson(person.id);
      onRemoved(person);
    } catch {
      setError('Something went wrong. Nothing was removed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="sheet" aria-labelledby={`${id}-title`} onClose={closedForReal} onCancel={onClose}>
      <form className="sheet-body glass" onSubmit={submit} noValidate autoComplete="off">
        <div className="sheet-head">
          <div>
            <h2 id={`${id}-title`}>Remove {person?.name}’s space?</h2>
            <p>
              Everything in it, and anything waiting for {person?.name}, is deleted. It is never
              opened first. Nobody can get it back — not {person?.name}, and not Alcove.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p className="quiet">Use this when a passphrase has been forgotten, or someone no longer uses this phone.</p>
        <div className="field">
          <label htmlFor={`${id}-confirm`}>Type <strong>{person?.name}</strong> to confirm</label>
          <input
            ref={inputRef}
            id={`${id}-confirm`}
            className="input"
            value={typed}
            autoCapitalize="off"
            spellCheck={false}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Keep it</button>
          <button type="submit" className="btn btn-danger" disabled={!matches || busy}>
            <Icon name="trash" size={18} /> {busy ? 'Removing…' : 'Remove for good'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
