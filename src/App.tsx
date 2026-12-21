import { useEffect, useState } from 'react';
import ThemeToggle from './components/ThemeToggle';
import { people as peopleStore, drops as dropStore } from './data/db';
import type { PersonRecord } from './crypto/identity';

interface Row {
  person: PersonRecord;
  waiting: number;
}

export default function App() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const records = await peopleStore.all();
        const withCounts = await Promise.all(
          records.map(async (person) => ({
            person,
            waiting: (await dropStore.forRecipient(person.id)).length,
          })),
        );
        if (!cancelled) {
          withCounts.sort((a, b) => a.person.createdAt - b.person.createdAt);
          setRows(withCounts);
        }
      } catch {
        if (!cancelled) setFailure('This browser will not let Alcove store anything on the device.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">Skip to the people</a>
      <div className="shell">
        <header className="masthead">
          <div>
            <h1 className="wordmark">
              Alcove<span className="dot">.</span>
            </h1>
            <p className="tagline">A private space for each person on a shared phone.</p>
          </div>
          <ThemeToggle />
        </header>

        <main id="main" tabIndex={-1}>
          <h2 className="eyebrow">Who is holding the phone?</h2>

          {failure && <p role="alert">{failure}</p>}

          {rows === null && !failure && (
            <p className="state" aria-live="polite">
              Looking for the people on this device…
            </p>
          )}

          {rows !== null && rows.length === 0 && (
            <div className="empty">
              <h2>Nobody uses this phone yet</h2>
              <p>
                Add the people who share it. Each one gets a space only they can open, on this
                device, with nothing sent anywhere.
              </p>
              <button type="button" className="btn btn-primary" disabled>
                Add the first person
              </button>
            </div>
          )}

          {rows !== null && rows.length > 0 && (
            <ul className="people">
              {rows.map(({ person, waiting }) => (
                <li key={person.id}>
                  <button
                    type="button"
                    className="person"
                    style={{ '--hue': String(person.hue) } as React.CSSProperties}
                  >
                    <span className="glyph" aria-hidden="true">
                      {person.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="who">
                      <span className="name">{person.name}</span>
                      <span className="state">Locked</span>
                    </span>
                    {waiting > 0 && (
                      <span className="waiting">
                        {waiting} waiting<span className="sr-only"> to be opened</span>
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </main>

        <footer className="ground">
          <p>
            Everything lives on this device. Alcove has no account, no sign-in and no server to
            send anything to.
          </p>
        </footer>
      </div>
    </>
  );
}
