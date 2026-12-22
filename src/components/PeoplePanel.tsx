import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import AlcoveArt from './AlcoveArt';
import type { PersonRecord } from '../crypto/identity';

export interface PersonRow {
  person: PersonRecord;
  waiting: number;
}

interface Props {
  rows: PersonRow[] | null;
  failure: string | null;
  onAdd: () => void;
  onPick: (person: PersonRecord) => void;
  onRemove: (person: PersonRecord) => void;
}

export default function PeoplePanel({ rows, failure, onAdd, onPick, onRemove }: Props) {
  const count = rows?.length ?? 0;
  return (
    <section className="panel glass" aria-labelledby="people-title">
      <div className="panel-head">
        <h2 id="people-title">Who’s holding the phone?</h2>
        {rows && rows.length > 0 && <span className="count">{count} {count === 1 ? 'person' : 'people'}</span>}
      </div>

      {failure && <p className="error" role="alert">{failure}</p>}

      {rows === null && !failure && <p className="count" aria-live="polite">Looking for people on this device…</p>}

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
        <ul className="people">
          <AnimatePresence initial={false}>
            {rows.map(({ person, waiting }) => (
              <motion.li
                key={person.id}
                className="person-row"
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                <button
                  type="button"
                  className="person"
                  style={{ '--hue': String(person.hue) } as React.CSSProperties}
                  onClick={() => onPick(person)}
                  aria-label={`${person.name}. Locked.${waiting ? ` ${waiting} waiting to be opened.` : ''} Open space.`}
                >
                  <motion.span layoutId={`glyph-${person.id}`} className="glyph" aria-hidden="true">
                    {person.name.slice(0, 1).toUpperCase()}
                  </motion.span>
                  <span className="who" aria-hidden="true">
                    <span className="name">{person.name}</span>
                    <span className="state"><Icon name="lock" size={13} /> Sealed</span>
                  </span>
                  {waiting > 0 && <span className="waiting" aria-hidden="true">{waiting} new</span>}
                </button>
                <button
                  type="button"
                  className="icon-btn small remove-person"
                  onClick={() => onRemove(person)}
                  aria-label={`Remove ${person.name}’s space`}
                  title={`Remove ${person.name}’s space`}
                >
                  <Icon name="trash" size={16} />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
          <li>
            <button type="button" className="add-tile" onClick={onAdd}>
              <Icon name="plus" size={18} /> Add person
            </button>
          </li>
        </ul>
      )}
    </section>
  );
}
