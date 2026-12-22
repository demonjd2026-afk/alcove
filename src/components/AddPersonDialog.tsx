import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Icon from './Icon';
import { createPerson, type PersonRecord } from '../crypto/identity';
import { people } from '../data/db';

/** Colours chosen to stay distinguishable from one another in both themes,
 *  each with a name so the choice is not colour-only. */
export const HUES: { hue: number; name: string }[] = [
  { hue: 18, name: 'Clay' },
  { hue: 42, name: 'Marigold' },
  { hue: 140, name: 'Leaf' },
  { hue: 178, name: 'Teal' },
  { hue: 205, name: 'Sky' },
  { hue: 236, name: 'Indigo' },
  { hue: 275, name: 'Violet' },
  { hue: 330, name: 'Rose' },
];

/** Pick the colour furthest round the wheel from everyone already on the
 *  phone, so two people are never told apart by a near-identical shade. */
export function mostDistinctHue(used: number[]): number {
  if (used.length === 0) return HUES[0]!.hue;
  const gap = (a: number, b: number) => {
    const d = Math.abs(a - b) % 360;
    return Math.min(d, 360 - d);
  };
  let best = HUES[0]!.hue;
  let bestScore = -1;
  for (const { hue } of HUES) {
    const score = Math.min(...used.map((u) => gap(hue, u)));
    if (score > bestScore) {
      bestScore = score;
      best = hue;
    }
  }
  return best;
}

export const MIN_PASSPHRASE = 8;

/** Rejects passphrases that anyone holding the phone could guess from what is
 *  on the screen, or that repeat a single character or a run of digits. A
 *  short check, not a strength meter: the real defence is length. */
export function weakPassphraseReason(pass: string, name: string): string | null {
  const p = pass.toLowerCase().replace(/\s+/g, '');
  const n = name.toLowerCase().replace(/\s+/g, '');
  if (n && p.includes(n)) return 'Don’t use the person’s name in the passphrase. Anyone holding the phone can see it.';
  if (/^(.)\1+$/.test(p)) return 'That passphrase is one character repeated. Use a short sentence instead.';
  if (/^\d+$/.test(p) && p.length < 12) return 'A number this short is easy to guess. Use a short sentence instead.';
  if (/^(password|passphrase|alcove|12345678|qwertyui)/.test(p)) return 'That passphrase is one of the first anyone would try.';
  return null;
}
export const MAX_NAME = 24;

interface Props {
  open: boolean;
  existing: PersonRecord[];
  onClose: () => void;
  onAdded: (person: PersonRecord) => void;
}

export default function AddPersonDialog({ open, existing, onClose, onAdded }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // A dialog's close event is queued, not immediate. If the sheet is reopened
  // before it arrives, the stale event must not close the new one.
  const closedForReal = () => {
    if (!ref.current?.open) onClose();
  };
  const nameRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [name, setName] = useState('');
  const [hue, setHue] = useState(HUES[0]!.hue);
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState<'name' | 'pass' | 'confirm' | 'ack' | null>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const ackRef = useRef<HTMLInputElement>(null);
  const fieldRefs = { name: nameRef, pass: passRef, confirm: confirmRef, ack: ackRef };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setName('');
      setPass('');
      setConfirm('');
      setUnderstood(false);
      setError(null);
      setInvalid(null);
      setHue(mostDistinctHue(existing.map((p) => p.hue)));
      dialog.showModal();
      // Focus synchronously, as the sheet opens. Deferring it (to a later frame)
      // can pull focus out of a field someone is already typing in, and put a
      // passphrase into the plain-text Name field.
      nameRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, existing]);

  type Field = 'name' | 'pass' | 'confirm' | 'ack';
  function problem(): { message: string; field: Field } | null {
    const trimmed = name.trim();
    if (!trimmed) return { message: 'Add a name.', field: 'name' };
    if (trimmed.length > MAX_NAME) return { message: `Keep the name under ${MAX_NAME} characters.`, field: 'name' };
    if (existing.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      return { message: `${trimmed} is already on this phone.`, field: 'name' };
    }
    if (pass.length < MIN_PASSPHRASE) return { message: `The passphrase needs at least ${MIN_PASSPHRASE} characters.`, field: 'pass' };
    const weak = weakPassphraseReason(pass, trimmed);
    if (weak) return { message: weak, field: 'pass' };
    if (pass !== confirm) return { message: 'The two passphrases don’t match.', field: 'confirm' };
    if (!understood) return { message: 'Tick the box to confirm you understand the passphrase can’t be recovered.', field: 'ack' };
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const issue = problem();
    if (issue) {
      setError(issue.message);
      setInvalid(issue.field);
      // Send focus to the field that needs fixing, not wherever it was.
      fieldRefs[issue.field].current?.focus();
      return;
    }
    setInvalid(null);
    setBusy(true);
    setError(null);
    try {
      const record = await createPerson(name, hue, pass);
      await people.put(record);
      setPass('');
      setConfirm('');
      onAdded(record);
    } catch {
      setError('Something went wrong while sealing this space. Nothing was saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="sheet" aria-labelledby={`${id}-title`} onClose={closedForReal} onCancel={onClose}>
      <form className="sheet-body glass" onSubmit={submit} noValidate autoComplete="off">
        <div className="sheet-head">
          <div>
            <h2 id={`${id}-title`}>Add a person</h2>
            <p>Their space lives on this phone, sealed with a passphrase only they know.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        <div className="field">
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            className="input"
            value={name}
            maxLength={MAX_NAME}
            ref={nameRef}
            aria-invalid={invalid === 'name' || undefined}
            aria-describedby={invalid === 'name' ? `${id}-err` : undefined}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <fieldset className="field">
          <legend>Colour</legend>
          <div className="swatches">
            {HUES.map((h) => (
              <label key={h.hue} className="swatch" style={{ '--hue': String(h.hue) } as React.CSSProperties}>
                <input
                  type="radio"
                  name={`${id}-hue`}
                  value={h.hue}
                  checked={hue === h.hue}
                  onChange={() => setHue(h.hue)}
                  aria-label={h.name}
                />
                <span aria-hidden="true" />
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor={`${id}-pass`}>Passphrase</label>
          <input
            id={`${id}-pass`}
            ref={passRef}
            aria-invalid={invalid === 'pass' || undefined}
            className="input"
            type="password"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore="true"
            data-bwignore=""
            data-form-type="other"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            aria-describedby={invalid === 'pass' ? `${id}-pass-hint ${id}-err` : `${id}-pass-hint`}
            required
          />
          <span id={`${id}-pass-hint`} className="hint">
            At least {MIN_PASSPHRASE} characters. A short sentence is easier to remember than a code.
          </span>
        </div>

        <div className="field">
          <label htmlFor={`${id}-confirm`}>Type it again</label>
          <input
            id={`${id}-confirm`}
            ref={confirmRef}
            aria-invalid={invalid === 'confirm' || undefined}
            aria-describedby={invalid === 'confirm' ? `${id}-err` : undefined}
            className="input"
            type="password"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore="true"
            data-bwignore=""
            data-form-type="other"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>

        <label className="check">
          <input
            ref={ackRef}
            type="checkbox"
            checked={understood}
            aria-invalid={invalid === 'ack' || undefined}
            onChange={(e) => setUnderstood(e.target.checked)}
          />
          <span>
            I understand that if this passphrase is forgotten, nobody can open this space. Not
            another person on this phone, and not Alcove.
          </span>
        </label>

        {error && <p id={`${id}-err`} className="error" role="alert">{error}</p>}

        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Sealing…' : (<><Icon name="lock" size={18} /> Create space</>)}
          </button>
        </div>
      </form>
    </dialog>
  );
}
