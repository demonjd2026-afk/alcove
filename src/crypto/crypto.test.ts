import { describe, it, expect } from 'vitest';
import { createPerson, unlockPerson, WrongPassphraseError } from './identity';
import { createDrop, openDrop } from './drop';
import { seal, open } from './primitives';

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

describe('a person on a shared device', () => {
  it('opens their own space with their own passphrase', async () => {
    const mama = await createPerson('Mama', 24, 'correct horse battery');
    const space = await unlockPerson(mama, 'correct horse battery');
    expect(space.personId).toBe(mama.id);
  });

  it('refuses a wrong passphrase instead of showing an empty space', async () => {
    const mama = await createPerson('Mama', 24, 'correct horse battery');
    await expect(unlockPerson(mama, 'wrong horse battery')).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('stores nothing that reveals the passphrase or the keys', async () => {
    const passphrase = 'a memorable passphrase';
    const mama = await createPerson('Mama', 24, passphrase);
    const bytes = [
      mama.salt, mama.publicKey, mama.wrappedSpaceKey, mama.wrappedPrivateKey, mama.verifier,
    ].map((b) => Array.from(b).join(','));
    const needle = Array.from(enc(passphrase)).join(',');
    for (const haystack of bytes) expect(haystack).not.toContain(needle);
  });

  it('keeps its own items unreadable to another person', async () => {
    const mama = await createPerson('Mama', 24, 'one');
    const papa = await createPerson('Papa', 180, 'two');
    const mamaSpace = await unlockPerson(mama, 'one');
    const papaSpace = await unlockPerson(papa, 'two');

    const sealed = await seal(mamaSpace.spaceKey, enc('pension papers in the blue folder'));
    await expect(open(papaSpace.spaceKey, sealed)).rejects.toBeTruthy();
    expect(dec(await open(mamaSpace.spaceKey, sealed))).toBe('pension papers in the blue folder');
  });
});

describe('the write-only drop', () => {
  it('lets the recipient read what was left for them', async () => {
    const mama = await createPerson('Mama', 24, 'one');
    const envelope = await createDrop(mama.publicKey, enc('the electricity bill is due Friday'));

    const mamaSpace = await unlockPerson(mama, 'one');
    const read = await openDrop(mamaSpace.privateKey, mama.publicKey, envelope);
    expect(dec(read)).toBe('the electricity bill is due Friday');
  });

  it('does not let the author read back what they left', async () => {
    const mama = await createPerson('Mama', 24, 'one');
    const papa = await createPerson('Papa', 180, 'two');

    // Papa leaves something in Mama's space.
    const envelope = await createDrop(mama.publicKey, enc('I borrowed 500 from the tin'));

    // Papa holds his own keys and the envelope. That is not enough.
    const papaSpace = await unlockPerson(papa, 'two');
    await expect(openDrop(papaSpace.privateKey, mama.publicKey, envelope)).rejects.toBeTruthy();
  });

  it('is bound to its recipient and cannot be replayed at another space', async () => {
    const mama = await createPerson('Mama', 24, 'one');
    const papa = await createPerson('Papa', 180, 'two');
    const envelope = await createDrop(mama.publicKey, enc('for Mama only'));

    const papaSpace = await unlockPerson(papa, 'two');
    await expect(openDrop(papaSpace.privateKey, papa.publicKey, envelope)).rejects.toBeTruthy();
  });

  it('produces a different envelope every time, so repeats are not recognisable', async () => {
    const mama = await createPerson('Mama', 24, 'one');
    const a = await createDrop(mama.publicKey, enc('same words'));
    const b = await createDrop(mama.publicKey, enc('same words'));
    expect(Array.from(a.ciphertext).join()).not.toBe(Array.from(b.ciphertext).join());
    expect(Array.from(a.ephemeralPublicKey).join()).not.toBe(Array.from(b.ephemeralPublicKey).join());
  });
});
