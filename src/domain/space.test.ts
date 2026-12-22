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
  const mama = await createPerson('Mama', 24, 'mama passphrase');
  const papa = await createPerson('Papa', 200, 'papa passphrase');
  await people.put(mama);
  await people.put(papa);
  return { mama, papa };
}

describe('a person’s own space', () => {
  it('keeps items, sealed on disk and readable only when open', async () => {
    const { mama } = await household();
    const space = await unlockPerson(mama, 'mama passphrase');
    await addItem(space, 'Gas cylinder booked', 950);

    const onDisk = await itemStore.forPerson(mama.id);
    expect(onDisk).toHaveLength(1);
    expect(new TextDecoder().decode(onDisk[0]!.ciphertext)).not.toContain('Gas cylinder');

    const read = await listItems(space);
    expect(read[0]).toMatchObject({ text: 'Gas cylinder booked', amount: 950, done: false });
  });

  it('shows one person nothing of another person’s items', async () => {
    const { mama, papa } = await household();
    await addItem(await unlockPerson(mama, 'mama passphrase'), 'only mine');
    expect(await listItems(await unlockPerson(papa, 'papa passphrase'))).toEqual([]);
  });

  it('updates and removes items', async () => {
    const { mama } = await household();
    const space = await unlockPerson(mama, 'mama passphrase');
    const item = await addItem(space, 'pay school fees');
    await saveItem(space, { ...item, done: true });
    expect((await listItems(space))[0]!.done).toBe(true);
    await removeItem(item.id);
    expect(await listItems(space)).toEqual([]);
  });
});

describe('leaving something for someone', () => {
  it('waits, unread, until the recipient opens their space', async () => {
    const { mama, papa } = await household();
    await leaveFor(mama, 'Papa', 'I took 500 from the tin', 500);
    expect(await countWaiting(mama.id)).toBe(1);
    expect(await countWaiting(papa.id)).toBe(0);

    const space = await unlockPerson(mama, 'mama passphrase');
    const arrived = await collectWaiting(space, mama);
    expect(arrived[0]).toMatchObject({ from: 'Papa', text: 'I took 500 from the tin', amount: 500 });
    expect(await countWaiting(mama.id)).toBe(0);
    expect((await listItems(space)).map((i) => i.text)).toContain('I took 500 from the tin');
  });

  it('never appears in the author’s own space', async () => {
    const { mama, papa } = await household();
    await leaveFor(mama, 'Papa', 'for Mama only');
    const papaSpace = await unlockPerson(papa, 'papa passphrase');
    expect(await collectWaiting(papaSpace, papa)).toEqual([]);
    expect(await listItems(papaSpace)).toEqual([]);
  });
});

describe('input handling', () => {
  it('rejects empty text', async () => {
    const { mama } = await household();
    const space = await unlockPerson(mama, 'mama passphrase');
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
    const { mama, papa } = await household();
    await addItem(await unlockPerson(mama, 'mama passphrase'), 'Mama’s note');
    await leaveFor(mama, 'Papa', 'for Mama');
    const papaSpace = await unlockPerson(papa, 'papa passphrase');
    await addItem(papaSpace, 'Papa’s note');
    await leaveFor(papa, 'Mama', 'for Papa');

    await removePerson(mama.id);

    expect(await people.get(mama.id)).toBeUndefined();
    expect(await itemStore.forPerson(mama.id)).toEqual([]);
    expect(await countWaiting(mama.id)).toBe(0);
    expect(await people.get(papa.id)).toBeDefined();
    expect((await listItems(papaSpace)).map((i) => i.text)).toEqual(['Papa’s note']);
    expect(await countWaiting(papa.id)).toBe(1);
  });
});
