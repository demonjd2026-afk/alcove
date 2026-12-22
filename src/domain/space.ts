/**
 * What a person can do with their own open space, and what anyone can leave
 * for someone else. This layer turns plaintext objects into ciphertext and
 * back; nothing above it touches a key, and nothing below it sees plaintext.
 */
import { seal, open } from '../crypto/primitives';
import { createDrop, openDrop } from '../crypto/drop';
import type { OpenSpace, PersonRecord } from '../crypto/identity';
import { items as itemStore, drops as dropStore, people as peopleStore, type StoredItem } from '../data/db';

export interface Item {
  id: string;
  text: string;
  amount?: number;
  done: boolean;
  createdAt: number;
  /** Set when the item arrived as something left by another person. */
  from?: string;
}

/** What travels inside a drop envelope. The sender's name is inside the
 *  ciphertext, so the device shows only that *something* is waiting. */
interface DropPayload {
  from: string;
  text: string;
  amount?: number;
  at: number;
}

export const MAX_TEXT = 500;

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Bind each ciphertext to its own id, so sealed items cannot be swapped. */
const aadFor = (id: string) => enc.encode(`alcove/item/v1/${id}`);

export function cleanText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

export function cleanAmount(raw: string): number | undefined {
  const trimmed = raw.replace(/[,\s]/g, '').trim();
  if (trimmed === '') return undefined;
  // Whole numbers, up to two decimals, and a leading point (".5") as people type it.
  if (!/^(\d{1,9}(\.\d{1,2})?|\.\d{1,2})$/.test(trimmed)) {
    throw new RangeError('An amount is a number, like 500 or 120.50.');
  }
  return Number(trimmed);
}

async function sealItem(space: OpenSpace, item: Item): Promise<StoredItem> {
  const { iv, ciphertext } = await seal(space.spaceKey, enc.encode(JSON.stringify(item)), aadFor(item.id));
  return { id: item.id, personId: space.personId, createdAt: item.createdAt, iv, ciphertext };
}

export async function listItems(space: OpenSpace): Promise<Item[]> {
  const stored = await itemStore.forPerson(space.personId);
  const opened = await Promise.all(
    stored.map(async (s) => {
      const bytes = await open(space.spaceKey, { iv: s.iv, ciphertext: s.ciphertext }, aadFor(s.id));
      return JSON.parse(dec.decode(bytes)) as Item;
    }),
  );
  return opened.sort((a, b) => Number(a.done) - Number(b.done) || b.createdAt - a.createdAt);
}

export async function addItem(space: OpenSpace, text: string, amount?: number): Promise<Item> {
  const body = cleanText(text);
  if (!body) throw new RangeError('Write something first.');
  const item: Item = { id: crypto.randomUUID(), text: body, done: false, createdAt: Date.now() };
  if (amount !== undefined) item.amount = amount;
  await itemStore.put(await sealItem(space, item));
  return item;
}

export async function saveItem(space: OpenSpace, item: Item): Promise<void> {
  await itemStore.put(await sealItem(space, item));
}

export async function removeItem(id: string): Promise<void> {
  await itemStore.remove(id);
}

/** Leave something in another person's space. Needs only their public key;
 *  after this returns, the author holds nothing that can read it. */
export async function leaveFor(
  recipient: PersonRecord,
  fromName: string,
  text: string,
  amount?: number,
): Promise<void> {
  const body = cleanText(text);
  if (!body) throw new RangeError('Write something first.');
  const payload: DropPayload = { from: cleanText(fromName), text: body, at: Date.now() };
  if (amount !== undefined) payload.amount = amount;
  const envelope = await createDrop(recipient.publicKey, enc.encode(JSON.stringify(payload)));
  await dropStore.put({ id: crypto.randomUUID(), recipientId: recipient.id, createdAt: payload.at, ...envelope });
}

export async function countWaiting(personId: string): Promise<number> {
  return (await dropStore.forRecipient(personId)).length;
}

/**
 * Open everything waiting for this person and move it into their own space.
 * Each drop becomes an ordinary item sealed under their space key, and the
 * envelope is deleted. Returns the new items so the screen can announce them.
 */
export async function collectWaiting(space: OpenSpace, me: PersonRecord): Promise<Item[]> {
  const waiting = await dropStore.forRecipient(me.id);
  const arrived: Item[] = [];
  for (const drop of waiting) {
    const bytes = await openDrop(space.privateKey, me.publicKey, drop);
    const payload = JSON.parse(dec.decode(bytes)) as DropPayload;
    const item: Item = {
      id: crypto.randomUUID(),
      text: cleanText(payload.text),
      done: false,
      createdAt: payload.at,
      from: cleanText(payload.from),
    };
    if (typeof payload.amount === 'number' && Number.isFinite(payload.amount)) item.amount = payload.amount;
    await itemStore.put(await sealItem(space, item));
    await dropStore.remove(drop.id);
    arrived.push(item);
  }
  return arrived;
}

/**
 * Remove a person and everything that belongs to them: their record, their
 * sealed items and anything waiting for them. Nothing is decrypted, because
 * nothing needs to be: this is how a household deals with a forgotten
 * passphrase. The space can be removed, never opened.
 */
export async function removePerson(personId: string): Promise<void> {
  const [own, waiting] = await Promise.all([itemStore.forPerson(personId), dropStore.forRecipient(personId)]);
  await Promise.all([...own.map((i) => itemStore.remove(i.id)), ...waiting.map((d) => dropStore.remove(d.id))]);
  await peopleStore.remove(personId);
}
