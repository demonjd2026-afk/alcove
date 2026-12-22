import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import AlcoveArt from './AlcoveArt';
import type { PersonRecord } from '../crypto/identity';
import type { PersonRow } from '../domain/roster';

interface Props {
  rows: PersonRow[] | null;
  failure: string | null;
  onAdd: () => void;
  onPick: (person: PersonRecord) => void;
  onRemove: (person: PersonRecord) => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;

export default function PeoplePanel({ rows, failure, onAdd, onPick, onRemove }: Props) {
  // Removing lives behind an explicit mode, so the tap that opens your own
  // space can never land on a delete control.
  const [managing, setManaging] = useState(false);
  const count = rows?.length ?? 0;
  // Any change to who is on the phone ends Manage mode, so after a removal the
  // next tap on a name opens that space instead of offering to remove it.
  useEffect(() => {
    setManaging(false);
  }, [count]);

  return (
    <section className={`panel glass${managing ? ' managing' : ''}`} aria-labelledby="people-title">
      <div className="panel-head">
        <h2 id="people-title">Who’s holding the phone?</h2>
        {count > 0 && (
          <div className="panel-tools">
            <span className="count">{count} {count === 1 ? 'person' : 'people'}</span>
            <button
              type="button"
              className="link-btn"
              aria-pressed={managing}
              onClick={() => setManaging((m) => !m)}
            >
              {managing ? 'Done' : 'Manage'}
            </button>
          </div>
        )}
      </div>

      {failure && <p className="error" role="alert">{failure}</p>}

      {rows !== null && rows.length === 0 && (
        <div className="empty">
          <AlcoveArt className="empty-art" />
          <h3>Nobody here yet</h3>
          <p>Add each person who uses this phone. Everyone gets a space only they can open.</p>
          <button type="button" className="btn btn-primary" onClick={onAdd}>
            <Icon name="plus" size={18} /> Add the first person
          </button>
        </div>
      )}

      {rows !== null && rows.length > 0 && (
        <>
          {managing && (
            <p className="manage-note" role="status">
              Tap someone to remove their space. It is deleted without being opened.
            </p>
          )}
          <ul className="alcoves">
            <AnimatePresence initial={false}>
              {rows.map(({ person, waiting }) => (
                <motion.li
                  key={person.id}
                  layout
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <button
                    type="button"
                    className={`alcove${managing ? ' is-managing' : ''}`}
                    style={{ '--hue': String(person.hue) } as React.CSSProperties}
                    onClick={() => (managing ? onRemove(person) : onPick(person))}
                  >
                    <motion.span layoutId={`glyph-${person.id}`} className="glyph arch" aria-hidden="true">
                      {person.name.slice(0, 1).toUpperCase()}
                    </motion.span>
                    <span className="alcove-name">{person.name}</span>
                    {managing ? (
                      <span className="alcove-state danger"><Icon name="trash" size={13} /> Remove</span>
                    ) : (
                      <span className="alcove-state"><Icon name="lock" size={13} /> Sealed</span>
                    )}
                    {waiting > 0 && !managing && (
                      <span className="waiting">
                        {waiting} new<span className="sr-only">, waiting to be opened</span>
                      </span>
                    )}
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
            {!managing && (
              <li>
                <button type="button" className="alcove add-alcove" onClick={onAdd}>
                  <span className="glyph arch" aria-hidden="true"><Icon name="plus" size={22} /></span>
                  <span className="alcove-name">Add person</span>
                  <span className="alcove-state">Their own space</span>
                </button>
              </li>
            )}
          </ul>
        </>
      )}
    </section>
  );
}
