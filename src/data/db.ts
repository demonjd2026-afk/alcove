/**
 * Storage. One IndexedDB database on the device, and nothing anywhere else.
 *
 * Only two kinds of thing are stored in the clear: a person's name and colour,
 * and their public key. Everything else on disk is ciphertext.
 */
import type { PersonRecord } from '../crypto/identity';

const DB_NAME = 'alcove';
const DB_VERSION = 1;

export interface StoredItem {
  id: string;
  personId: string;
  createdAt: number;
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

export interface StoredDrop {
  id: string;
  recipientId: string;
  createdAt: number;
  ephemeralPublicKey: Uint8Array;
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('people')) {
        db.createObjectStore('people', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('items')) {
        db.createObjectStore('items', { keyPath: 'id' }).createIndex('byPerson', 'personId');
      }
      if (!db.objectStoreNames.contains('drops')) {
        db.createObjectStore('drops', { keyPath: 'id' }).createIndex('byRecipient', 'recipientId');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab is upgrading or deleting the database: let it.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function run<T>(
  store: string,
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = work(tx.objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

function runIndex<T>(store: string, index: string, key: IDBValidKey): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise<T[]>((resolve, reject) => {
        const tx = db.transaction(store, 'readonly');
        const request = tx.objectStore(store).index(index).getAll(key) as IDBRequest<T[]>;
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

export const people = {
  all: () => run<PersonRecord[]>('people', 'readonly', (s) => s.getAll() as IDBRequest<PersonRecord[]>),
  put: (record: PersonRecord) => run('people', 'readwrite', (s) => s.put(record)),
  get: (id: string) => run<PersonRecord | undefined>('people', 'readonly', (s) => s.get(id)),
  remove: (id: string) => run('people', 'readwrite', (s) => s.delete(id)),
};

export const items = {
  forPerson: (personId: string) => runIndex<StoredItem>('items', 'byPerson', personId),
  put: (item: StoredItem) => run('items', 'readwrite', (s) => s.put(item)),
  remove: (id: string) => run('items', 'readwrite', (s) => s.delete(id)),
};

export const drops = {
  forRecipient: (recipientId: string) => runIndex<StoredDrop>('drops', 'byRecipient', recipientId),
  put: (drop: StoredDrop) => run('drops', 'readwrite', (s) => s.put(drop)),
  remove: (id: string) => run('drops', 'readwrite', (s) => s.delete(id)),
};

/** Used by the "forget this device" control and by tests. */
export async function wipeEverything(): Promise<void> {
  // Close our own connection first, or the delete waits on it forever.
  if (dbPromise) {
    try {
      (await dbPromise).close();
    } catch {
      /* the open itself failed; nothing to close */
    }
  }
  dbPromise = null;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}
