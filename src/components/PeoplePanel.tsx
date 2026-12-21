import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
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
}

function EmptyArt() {
  return (
    <svg className="empty-art" viewBox="0 0 200 140" aria-hidden="true">
      <rect x="70" y="8" width="60" height="124" rx="12" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      {[
        { y: 30, h: 24 },
        { y: 62, h: 200 },
        { y: 94, h: 290 },
      ].map(({ y, h }) => (
        <g key={y}>
          <rect x="80" y={y} width="40" height="24" rx="7" fill={`hsl(${h} 60% 60% / 0.18)`} stroke={`hsl(${h} 60% 62%)`} strokeWidth="1.5" />
          <circle cx="90" cy={y + 12} r="4" fill={`hsl(${h} 60% 62%)`} />
        </g>
      ))}
    </svg>
  );
}

export default function PeoplePanel({ rows, failure, onAdd, onPick }: Props) {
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
          <EmptyArt />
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
