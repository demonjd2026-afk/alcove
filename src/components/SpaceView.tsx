import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import type { OpenSpace, PersonRecord } from '../crypto/identity';
import {
  addItem, listItems, saveItem, removeItem, leaveFor, cleanAmount, MAX_TEXT, type Item,
} from '../domain/space';
import { IDLE_LIMIT_MS } from '../hooks/useAutoLock';

const EASE = [0.16, 1, 0.3, 1] as const;
const amountFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

interface Props {
  person: PersonRecord;
  space: OpenSpace;
  everyone: PersonRecord[];
  arrived: Item[];
  onHandBack: () => void;
  onLeft: () => void;
}

export default function SpaceView({ person, space, everyone, arrived, onHandBack, onLeft }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const others = everyone.filter((p) => p.id !== person.id);
  const arrivedIds = new Set(arrived.map((a) => a.id));

  const refresh = useCallback(async () => {
    try {
      setItems(await listItems(space));
    } catch {
      setError('Some items in this space could not be opened.');
    }
  }, [space]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const hue = { '--hue': String(person.hue) } as React.CSSProperties;
  const idleMinutes = Math.round(IDLE_LIMIT_MS / 60000);

  return (
    <motion.section
      className="space"
      style={hue}
      aria-labelledby="space-title"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.45, ease: EASE }}
    >
      <header className="space-head glass">
        <motion.span layoutId={`glyph-${person.id}`} className="glyph big" aria-hidden="true">
          {person.name.slice(0, 1).toUpperCase()}
        </motion.span>
        <div className="space-who">
          <h1 id="space-title">{person.name}’s space</h1>
          <p className="open-state">
            <span className="pulse person-pulse" aria-hidden="true" />
            <span>
              Open · seals when you hand back or leave
              <span className="sr-only">, and after {idleMinutes} minutes untouched</span>
            </span>
          </p>
        </div>
        <button type="button" className="btn btn-primary handback" onClick={onHandBack}>
          <Icon name="lock" size={18} /> Hand back
        </button>
      </header>

      <AnimatePresence>
        {arrived.length > 0 && (
          <motion.div
            className="arrived glass"
            role="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.4, ease: EASE }}
          >
            <Icon name="envelope" size={20} />
            <span>
              {arrived.length === 1
                ? `${arrived[0]!.from ?? 'Someone'} left you something.`
                : `${arrived.length} things were left for you.`}{' '}
              They’re at the top of your list.
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="space-grid">
        <ItemsPanel
          space={space}
          items={items}
          arrivedIds={arrivedIds}
          onChange={refresh}
          onError={setError}
        />
        <LeavePanel me={person} others={others} onLeft={onLeft} />
      </div>

      <div className="handback-bar">
        <button type="button" className="btn btn-primary btn-block" onClick={onHandBack} aria-label="Hand back — seal my space">
          <Icon name="lock" size={18} /> <span>Hand back<span className="handback-more"> — seal my space</span></span>
        </button>
      </div>
    </motion.section>
  );
}

/* ------------------------------------------------------------------------ */

function ItemsPanel({
  space, items, arrivedIds, onChange, onError,
}: {
  space: OpenSpace;
  items: Item[] | null;
  arrivedIds: Set<string>;
  onChange: () => Promise<void>;
  onError: (m: string | null) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    let parsed: number | undefined;
    try {
      parsed = cleanAmount(amount);
    } catch (err) {
      setProblem((err as Error).message);
      return;
    }
    if (!text.trim()) {
      setProblem('Write something first.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await addItem(space, text, parsed);
      setText('');
      setAmount('');
      await onChange();
    } catch {
      onError('That couldn’t be saved. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  }

  const open = items?.filter((i) => !i.done).length ?? 0;

  return (
    <section className="panel glass" aria-labelledby={`${id}-h`}>
      <div className="panel-head">
        <h2 id={`${id}-h`}>Your things</h2>
        {items && <span className="count">{open} open</span>}
      </div>

      <form className="composer" onSubmit={add} noValidate>
        <label className="sr-only" htmlFor={`${id}-text`}>Something to keep</label>
        <input
          id={`${id}-text`}
          className="input"
          placeholder="Add something…"
          value={text}
          maxLength={MAX_TEXT}
          onChange={(e) => setText(e.target.value)}
        />
        <label className="sr-only" htmlFor={`${id}-amt`}>Amount, optional</label>
        <input
          id={`${id}-amt`}
          className="input amount"
          placeholder="0.00"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-invalid={problem?.startsWith('An amount') ? true : undefined}
        />
        <button type="submit" className="btn btn-primary" disabled={busy} aria-label="Add to my space">
          <Icon name="plus" size={18} /> <span className="hide-sm">Add</span>
        </button>
      </form>
      {problem && <p className="error" role="alert">{problem}</p>}

      {items === null && <p className="count">Opening…</p>}
      {items !== null && items.length === 0 && (
        <p className="quiet">Nothing here yet. What you add is sealed with your passphrase.</p>
      )}
      {items !== null && items.length > 0 && (
        <ul className="items">
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                fresh={arrivedIds.has(item.id)}
                onToggle={async () => {
                  await saveItem(space, { ...item, done: !item.done });
                  await onChange();
                }}
                onRemove={async () => {
                  await removeItem(item.id);
                  await onChange();
                }}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

function ItemRow({
  item, fresh, onToggle, onRemove,
}: {
  item: Item;
  fresh: boolean;
  onToggle: () => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = window.setTimeout(() => setConfirming(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirming]);

  return (
    <motion.li
      layout
      className={`item${item.done ? ' done' : ''}${fresh ? ' fresh' : ''}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ duration: 0.3, ease: EASE }}
    >
      <label className="tick">
        <input type="checkbox" checked={item.done} onChange={() => void onToggle()} />
        <span aria-hidden="true" className="tick-box"><Icon name="check" size={14} /></span>
        <span className="sr-only">{item.done ? 'Mark as not done' : 'Mark as done'}: {item.text}</span>
      </label>
      <div className="item-body">
        <span className="item-text">{item.text}</span>
        {item.from && (
          <span className="item-meta">
            <span className="from-chip"><Icon name="envelope" size={12} /> from {item.from}</span>
          </span>
        )}
      </div>
      <span className="item-amount">
        {item.amount !== undefined ? amountFormat.format(item.amount) : ''}
      </span>
      <button
        type="button"
        className={`icon-btn small${confirming ? ' danger' : ''}`}
        onClick={() => (confirming ? void onRemove() : setConfirming(true))}
        aria-label={confirming ? `Confirm delete: ${item.text}` : `Delete: ${item.text}`}
      >
        {confirming ? <span className="confirm-word">Delete?</span> : <Icon name="trash" size={16} />}
      </button>
    </motion.li>
  );
}

/* ------------------------------------------------------------------------ */

function LeavePanel({
  me, others, onLeft,
}: {
  me: PersonRecord;
  others: PersonRecord[];
  onLeft: () => void;
}) {
  const id = useId();
  const [to, setTo] = useState<string | null>(others[0]?.id ?? null);
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  // Changes once per thing left, so the confirmation re-announces only then.
  const [sentCount, setSentCount] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!to && others[0]) setTo(others[0].id);
  }, [others, to]);

  if (others.length === 0) {
    return (
      <section className="panel glass leave" aria-labelledby={`${id}-h`}>
        <h2 id={`${id}-h`}>Leave something for someone</h2>
        <p className="quiet">
          Once someone else is added to this phone, you can leave them a note or an amount that only
          they can open.
        </p>
      </section>
    );
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const recipient = others.find((p) => p.id === to);
    if (!recipient) {
      setProblem('Choose who it’s for.');
      return;
    }
    let parsed: number | undefined;
    try {
      parsed = cleanAmount(amount);
    } catch (err) {
      setProblem((err as Error).message);
      return;
    }
    if (!text.trim()) {
      setProblem('Write something first.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await leaveFor(recipient, me.name, text, parsed);
      setText('');
      setAmount('');
      setSentTo(recipient.name);
      setSentCount((n) => n + 1);
      onLeft();
    } catch {
      setProblem('That couldn’t be left. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel glass leave" aria-labelledby={`${id}-h`}>
      <div className="panel-head">
        <h2 id={`${id}-h`}>Leave something for someone</h2>
      </div>
      <p className="quiet">
        It waits, sealed, until they open their space. Once it’s left, you can’t read it back.
      </p>

      <form className="leave-form" onSubmit={send} noValidate>
        <fieldset className="field">
          <legend>For</legend>
          <div className="recipients">
            {others.map((p) => (
              <label key={p.id} className="recipient" style={{ '--hue': String(p.hue) } as React.CSSProperties}>
                <input
                  type="radio"
                  name={`${id}-to`}
                  value={p.id}
                  checked={to === p.id}
                  onChange={() => setTo(p.id)}
                />
                <span className="recipient-chip">
                  <span className="glyph tiny" aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>
                  {p.name}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor={`${id}-text`}>Note</label>
          <textarea
            id={`${id}-text`}
            className="input textarea"
            rows={3}
            maxLength={MAX_TEXT}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-amt`}>Amount <span className="hint">(optional)</span></label>
          <input
            id={`${id}-amt`}
            className="input"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        {problem && <p className="error" role="alert">{problem}</p>}

        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          <Icon name="envelope" size={18} /> {busy ? 'Sealing…' : 'Leave it'}
        </button>
      </form>

      <AnimatePresence>
        {sentTo && (
          <motion.p
            key={sentCount}
            className="sent"
            role="status"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <Icon name="lock" size={16} /> Left for {sentTo}, sealed. Only {sentTo} can open it now — not
            even you.
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  );
}
