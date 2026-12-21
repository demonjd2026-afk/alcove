import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';
import Hero from './components/Hero';
import Steps from './components/Steps';
import PeoplePanel, { type PersonRow } from './components/PeoplePanel';
import AddPersonDialog from './components/AddPersonDialog';
import { people as peopleStore } from './data/db';
import { countWaiting } from './domain/space';
import type { PersonRecord } from './crypto/identity';

export default function App() {
  const [rows, setRows] = useState<PersonRow[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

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

  const pick = (_person: PersonRecord) => {
    /* Unlock flow lands in the next commit. */
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="aurora" aria-hidden="true"><div className="grid" /></div>
      <a className="skip-link" href="#main">Skip to the people</a>
      <SiteHeader />
      <main id="main" className="main frame" tabIndex={-1}>
        <Hero onAdd={() => setAdding(true)} />
        <PeoplePanel rows={rows} failure={failure} onAdd={() => setAdding(true)} onPick={pick} />
        <Steps />
      </main>
      <SiteFooter />
      <AddPersonDialog
        open={adding}
        existing={rows?.map((r) => r.person) ?? []}
        onClose={() => setAdding(false)}
        onAdded={() => {
          setAdding(false);
          void load();
        }}
      />
    </MotionConfig>
  );
}
