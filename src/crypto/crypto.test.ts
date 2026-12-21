import { describe, it, expect } from 'vitest';
import { createPerson, unlockPerson, WrongPassphraseError } from './identity';
import { createDrop, openDrop } from './drop';
import { seal, open } from './primitives';

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

describe('a person on a shared device', () => {
  it('opens their own space with their own passphrase', async () => {
    const amma = await createPerson('Amma', 24, 'correct horse battery');
    const space = await unlockPerson(amma, 'correct horse battery');
    expect(space.personId).toBe(amma.id);
  });

  it('refuses a wrong passphrase instead of showing an empty space', async () => {
    const amma = await createPerson('Amma', 24, 'correct horse battery');
    await expect(unlockPerson(amma, 'wrong horse battery')).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('stores nothing that reveals the passphrase or the keys', async () => {
    const passphrase = 'a memorable passphrase';
    const amma = await createPerson('Amma', 24, passphrase);
    const bytes = [
      amma.salt, amma.publicKey, amma.wrappedSpaceKey, amma.wrappedPrivateKey, amma.verifier,
    ].map((b) => Array.from(b).join(','));
    const needle = Array.from(enc(passphrase)).join(',');
    for (const haystack of bytes) expect(haystack).not.toContain(needle);
  });

  it('keeps its own items unreadable to another person', async () => {
    const amma = await createPerson('Amma', 24, 'one');
    const appa = await createPerson('Appa', 180, 'two');
    const ammaSpace = await unlockPerson(amma, 'one');
    const appaSpace = await unlockPerson(appa, 'two');

    const sealed = await seal(ammaSpace.spaceKey, enc('pension papers in the blue folder'));
    await expect(open(appaSpace.spaceKey, sealed)).rejects.toBeTruthy();
    expect(dec(await open(ammaSpace.spaceKey, sealed))).toBe('pension papers in the blue folder');
  });
});

describe('the write-only drop', () => {
  it('lets the recipient read what was left for them', async () => {
    const amma = await createPerson('Amma', 24, 'one');
    const envelope = await createDrop(amma.publicKey, enc('the electricity bill is due Friday'));

    const ammaSpace = await unlockPerson(amma, 'one');
    const read = await openDrop(ammaSpace.privateKey, amma.publicKey, envelope);
    expect(dec(read)).toBe('the electricity bill is due Friday');
  });

  it('does not let the author read back what they left', async () => {
    const amma = await createPerson('Amma', 24, 'one');
    const appa = await createPerson('Appa', 180, 'two');

    // Appa leaves something in Amma's space.
    const envelope = await createDrop(amma.publicKey, enc('I borrowed 500 from the tin'));

    // Appa holds his own keys and the envelope. That is not enough.
    const appaSpace = await unlockPerson(appa, 'two');
    await expect(openDrop(appaSpace.privateKey, amma.publicKey, envelope)).rejects.toBeTruthy();
  });

  it('is bound to its recipient and cannot be replayed at another space', async () => {
    const amma = await createPerson('Amma', 24, 'one');
    const appa = await createPerson('Appa', 180, 'two');
    const envelope = await createDrop(amma.publicKey, enc('for Amma only'));

    const appaSpace = await unlockPerson(appa, 'two');
    await expect(openDrop(appaSpace.privateKey, appa.publicKey, envelope)).rejects.toBeTruthy();
  });

  it('produces a different envelope every time, so repeats are not recognisable', async () => {
    const amma = await createPerson('Amma', 24, 'one');
    const a = await createDrop(amma.publicKey, enc('same words'));
    const b = await createDrop(amma.publicKey, enc('same words'));
    expect(Array.from(a.ciphertext).join()).not.toBe(Array.from(b.ciphertext).join());
    expect(Array.from(a.ephemeralPublicKey).join()).not.toBe(Array.from(b.ephemeralPublicKey).join());
  });
});
