import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'motion/react';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';
import Hero from './components/Hero';
import Steps from './components/Steps';
import PeoplePanel, { type PersonRow } from './components/PeoplePanel';
import AddPersonDialog from './components/AddPersonDialog';
import UnlockDialog from './components/UnlockDialog';
import SpaceView from './components/SpaceView';
import RemovePersonDialog from './components/RemovePersonDialog';
import { people as peopleStore } from './data/db';
import { countWaiting, collectWaiting, type Item } from './domain/space';
import { useAutoLock } from './hooks/useAutoLock';
import type { OpenSpace, PersonRecord } from './crypto/identity';

interface Opened {
  person: PersonRecord;
  space: OpenSpace;
  arrived: Item[];
}

export default function App() {
  const [rows, setRows] = useState<PersonRow[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [unlocking, setUnlocking] = useState<PersonRecord | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [removing, setRemoving] = useState<PersonRecord | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const mainRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      const records = await peopleStore.all();
      const next = await Promise.all(
        records.map(async (person) => ({ person, waiting: await countWaiting(person.id) })),
      );
      next.sort((a, b) => a.person.createdAt - b.person.createdAt);
      setRows(next);
    } catch {
      setFailure('This browser won’t let Alcove store anything on the device, so it can’t keep a space here.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const seal = useCallback(
    (why: 'handback' | 'hidden' | 'idle') => {
      setOpened((current) => {
        if (current) {
          const name = current.person.name;
          setAnnouncement(
            why === 'idle'
              ? `${name}’s space sealed itself after being left untouched.`
              : `${name}’s space is sealed.`,
          );
        }
        return null;
      });
      void load();
      requestAnimationFrame(() => mainRef.current?.focus());
    },
    [load],
  );

  useAutoLock(opened !== null, (reason) => seal(reason));

  async function onOpened(space: OpenSpace) {
    const person = unlocking;
    if (!person) return;
    setUnlocking(null);
    let arrived: Item[] = [];
    try {
      arrived = await collectWaiting(space, person);
    } catch {
      /* a damaged envelope must not block the owner from their own space */
    }
    setOpened({ person, space, arrived });
    setAnnouncement(`${person.name}’s space is open.`);
    window.scrollTo({ top: 0 });
    void load();
  }

  const everyone = rows?.map((r) => r.person) ?? [];
  const auroraStyle = opened
    ? ({ '--aurora-hue': String(opened.person.hue) } as React.CSSProperties)
    : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <div className={`aurora${opened ? ' personal' : ''}`} style={auroraStyle} aria-hidden="true">
        <div className="grid" />
      </div>
      <a className="skip-link" href="#main">Skip to main content</a>
      <SiteHeader />
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      <LayoutGroup>
        <main
          id="main"
          ref={mainRef}
          className={`main frame${opened ? ' solo' : ''}`}
          tabIndex={-1}
        >
          <AnimatePresence mode="wait">
            {opened ? (
              <SpaceView
                key={opened.space.personId}
                person={opened.person}
                space={opened.space}
                everyone={everyone}
                arrived={opened.arrived}
                onHandBack={() => seal('handback')}
                onLeft={() => void load()}
              />
            ) : (
              <motion.div
                key="home"
                className="home"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <Hero onAdd={() => setAdding(true)} />
                <PeoplePanel rows={rows} failure={failure} onAdd={() => setAdding(true)} onPick={setUnlocking} onRemove={setRemoving} />
                <Steps />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </LayoutGroup>

      <SiteFooter />

      <AddPersonDialog
        open={adding}
        existing={everyone}
        onClose={() => setAdding(false)}
        onAdded={(p) => {
          setAdding(false);
          setAnnouncement(`${p.name} was added. Their space is sealed.`);
          void load();
        }}
      />
      <UnlockDialog person={unlocking} onClose={() => setUnlocking(null)} onOpened={(s) => void onOpened(s)} />
      <RemovePersonDialog
        person={removing}
        onClose={() => setRemoving(null)}
        onRemoved={(p) => {
          setRemoving(null);
          setAnnouncement(`${p.name}’s space was removed.`);
          void load();
        }}
      />
    </MotionConfig>
  );
}
