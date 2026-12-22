import { describe, it, expect, beforeEach } from 'vitest';
import { createPerson, unlockPerson } from '../crypto/identity';
import { people, wipeEverything, items as itemStore } from '../data/db';
import {
  addItem, listItems, saveItem, removeItem, leaveFor, countWaiting, collectWaiting,
  cleanAmount, cleanText, MAX_TEXT, removePerson,
} from './space';

beforeEach(async () => {
  await wipeEverything();
});

async function household() {
  const amma = await createPerson('Amma', 24, 'amma passphrase');
  const appa = await createPerson('Appa', 200, 'appa passphrase');
  await people.put(amma);
  await people.put(appa);
  return { amma, appa };
}

describe('a person’s own space', () => {
  it('keeps items, sealed on disk and readable only when open', async () => {
    const { amma } = await household();
    const space = await unlockPerson(amma, 'amma passphrase');
    await addItem(space, 'Gas cylinder booked', 950);

    const onDisk = await itemStore.forPerson(amma.id);
    expect(onDisk).toHaveLength(1);
    expect(new TextDecoder().decode(onDisk[0]!.ciphertext)).not.toContain('Gas cylinder');

    const read = await listItems(space);
    expect(read[0]).toMatchObject({ text: 'Gas cylinder booked', amount: 950, done: false });
  });

  it('shows one person nothing of another person’s items', async () => {
    const { amma, appa } = await household();
    await addItem(await unlockPerson(amma, 'amma passphrase'), 'only mine');
    expect(await listItems(await unlockPerson(appa, 'appa passphrase'))).toEqual([]);
  });

  it('updates and removes items', async () => {
    const { amma } = await household();
    const space = await unlockPerson(amma, 'amma passphrase');
    const item = await addItem(space, 'pay school fees');
    await saveItem(space, { ...item, done: true });
    expect((await listItems(space))[0]!.done).toBe(true);
    await removeItem(item.id);
    expect(await listItems(space)).toEqual([]);
  });
});

describe('leaving something for someone', () => {
  it('waits, unread, until the recipient opens their space', async () => {
    const { amma, appa } = await household();
    await leaveFor(amma, 'Appa', 'I took 500 from the tin', 500);
    expect(await countWaiting(amma.id)).toBe(1);
    expect(await countWaiting(appa.id)).toBe(0);

    const space = await unlockPerson(amma, 'amma passphrase');
    const arrived = await collectWaiting(space, amma);
    expect(arrived[0]).toMatchObject({ from: 'Appa', text: 'I took 500 from the tin', amount: 500 });
    expect(await countWaiting(amma.id)).toBe(0);
    expect((await listItems(space)).map((i) => i.text)).toContain('I took 500 from the tin');
  });

  it('never appears in the author’s own space', async () => {
    const { amma, appa } = await household();
    await leaveFor(amma, 'Appa', 'for Amma only');
    const appaSpace = await unlockPerson(appa, 'appa passphrase');
    expect(await collectWaiting(appaSpace, appa)).toEqual([]);
    expect(await listItems(appaSpace)).toEqual([]);
  });
});

describe('input handling', () => {
  it('rejects empty text', async () => {
    const { amma } = await household();
    const space = await unlockPerson(amma, 'amma passphrase');
    await expect(addItem(space, '   ')).rejects.toThrow(RangeError);
  });

  it('caps text length and collapses whitespace', () => {
    expect(cleanText('  a\n\n  b  ')).toBe('a b');
    expect(cleanText('x'.repeat(MAX_TEXT + 50))).toHaveLength(MAX_TEXT);
  });

  it('accepts plain amounts and refuses anything else', () => {
    expect(cleanAmount('')).toBeUndefined();
    expect(cleanAmount('1,200')).toBe(1200);
    expect(cleanAmount('120.50')).toBe(120.5);
    expect(cleanAmount('.5')).toBe(0.5);
    for (const bad of ['-5', '1e9', 'abc', '12.345', '0x10', '1234567890', '.', '5.', '.123']) {
      expect(() => cleanAmount(bad)).toThrow(RangeError);
    }
  });
});

describe('removing a person', () => {
  it('deletes their record, their items and what was waiting for them, and nobody else’s', async () => {
    const { amma, appa } = await household();
    await addItem(await unlockPerson(amma, 'amma passphrase'), 'Amma’s note');
    await leaveFor(amma, 'Appa', 'for Amma');
    const appaSpace = await unlockPerson(appa, 'appa passphrase');
    await addItem(appaSpace, 'Appa’s note');
    await leaveFor(appa, 'Amma', 'for Appa');

    await removePerson(amma.id);

    expect(await people.get(amma.id)).toBeUndefined();
    expect(await itemStore.forPerson(amma.id)).toEqual([]);
    expect(await countWaiting(amma.id)).toBe(0);
    expect(await people.get(appa.id)).toBeDefined();
    expect((await listItems(appaSpace)).map((i) => i.text)).toEqual(['Appa’s note']);
    expect(await countWaiting(appa.id)).toBe(1);
  });
});
