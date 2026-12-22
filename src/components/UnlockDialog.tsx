import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Icon from './Icon';
import { unlockPerson, WrongPassphraseError, type OpenSpace, type PersonRecord } from '../crypto/identity';

/** Wrong guesses are free up to this many, then each costs a growing wait.
 *  This slows casual guessing at the screen; the real protection against a
 *  determined attacker is the cost of PBKDF2, which this does not replace. */
const FREE_ATTEMPTS = 3;
const attempts = new Map<string, number>();
const waitUntil = new Map<string, number>();

interface Props {
  person: PersonRecord | null;
  onClose: () => void;
  onOpened: (space: OpenSpace) => void;
}

export default function UnlockDialog({ person, onClose, onOpened }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // A dialog's close event is queued, not immediate. If the sheet is reopened
  // before it arrives, the stale event must not close the new one.
  const closedForReal = () => {
    if (!ref.current?.open) onClose();
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (person && !dialog.open) {
      setPass('');
      setError(null);
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!person && dialog.open) {
      dialog.close();
    }
  }, [person]);

  const blockedFor = person ? Math.max(0, (waitUntil.get(person.id) ?? 0) - now) : 0;
  useEffect(() => {
    if (blockedFor <= 0) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [blockedFor]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!person || busy || blockedFor > 0) return;
    if (!pass) {
      setError('Type your passphrase.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const space = await unlockPerson(person, pass);
      attempts.delete(person.id);
      waitUntil.delete(person.id);
      setPass('');
      onOpened(space);
    } catch (e) {
      if (e instanceof WrongPassphraseError) {
        const n = (attempts.get(person.id) ?? 0) + 1;
        attempts.set(person.id, n);
        if (n >= FREE_ATTEMPTS) {
          const seconds = Math.min(60, 2 ** (n - FREE_ATTEMPTS + 1));
          waitUntil.set(person.id, Date.now() + seconds * 1000);
          setNow(Date.now());
          setError(`That passphrase doesn’t open this space. Try again in ${seconds} seconds.`);
        } else {
          setError('That passphrase doesn’t open this space.');
        }
        setPass('');
        inputRef.current?.focus();
      } else {
        setError('Something went wrong opening this space. Nothing was changed.');
      }
    } finally {
      setBusy(false);
    }
  }

  const hueStyle = person ? ({ '--hue': String(person.hue) } as React.CSSProperties) : undefined;
  const waitLeft = Math.ceil(blockedFor / 1000);

  return (
    <dialog ref={ref} className="sheet" aria-labelledby={`${id}-title`} onClose={closedForReal} onCancel={onClose}>
      <form className="sheet-body glass unlock" onSubmit={submit} noValidate autoComplete="off" style={hueStyle}>
        <div className="sheet-head">
          <div className="unlock-who">
            <span className="glyph big" aria-hidden="true">{person?.name.slice(0, 1).toUpperCase()}</span>
            <div>
              <h2 id={`${id}-title`}>Open {person?.name}’s space</h2>
              <p>Only {person?.name}’s passphrase opens it.</p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        <div className="field">
          <label htmlFor={`${id}-pass`}>Passphrase</label>
          <input
            ref={inputRef}
            id={`${id}-pass`}
            className="input"
            type="password"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore="true"
            data-bwignore=""
            data-form-type="other"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-err` : undefined}
          />
        </div>

        {error && <p id={`${id}-err`} className="error" role="alert">{error}</p>}

        <p className="hint shared-warning">
          <Icon name="shield" size={14} /> If your browser offers to save this passphrase, choose
          Never. Anyone who uses this phone could use it.
        </p>

        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Not me</button>
          <button type="submit" className="btn btn-primary" disabled={busy || blockedFor > 0} aria-busy={busy}>
            {busy ? 'Opening…' : blockedFor > 0 ? `Wait ${waitLeft}s` : (<><Icon name="unlock" size={18} /> Open</>)}
          </button>
        </div>
      </form>
    </dialog>
  );
}
