import { people as peopleStore } from '../data/db';
import { countWaiting } from './space';
import type { PersonRecord } from '../crypto/identity';

export interface PersonRow {
  person: PersonRecord;
  waiting: number;
}

export interface InitialRoster {
  rows: PersonRow[] | null;
  failure: string | null;
}

export const STORAGE_UNAVAILABLE =
  'This browser won’t let Alcove store anything on the device, so it can’t keep a space here.';

/** Everyone on this device, oldest first, with how many things wait for each. */
export async function loadRoster(): Promise<PersonRow[]> {
  const records = await peopleStore.all();
  const rows = await Promise.all(records.map(async (person) => ({ person, waiting: await countWaiting(person.id) })));
  return rows.sort((a, b) => a.person.createdAt - b.person.createdAt);
}

/** Read once before the first render, so the first paint is already right and
 *  nothing on the page shifts when the roster arrives. */
export async function loadInitialRoster(): Promise<InitialRoster> {
  try {
    return { rows: await loadRoster(), failure: null };
  } catch {
    return { rows: null, failure: STORAGE_UNAVAILABLE };
  }
}
