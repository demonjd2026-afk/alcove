/**
 * A person's identity on a shared device.
 *
 * Everything in a PersonRecord is safe to store in the clear: it is either
 * public (name, colour, public key) or ciphertext that cannot be opened
 * without that person's passphrase. The passphrase itself is never stored,
 * never hashed into storage, and never leaves the unlock call.
 */
import {
  SALT_BYTES,
  IV_BYTES,
  randomBytes,
  deriveWrappingKey,
  generateSpaceKey,
  wrapSpaceKey,
  unwrapSpaceKey,
  generateIdentityKeyPair,
  exportPublicKey,
  wrapPrivateKey,
  unwrapPrivateKey,
  seal,
  open,
} from './primitives';

const VERIFIER_PLAINTEXT = new TextEncoder().encode('alcove/verifier/v1');

export interface PersonRecord {
  id: string;
  name: string;
  hue: number;
  createdAt: number;
  salt: Uint8Array;
  publicKey: Uint8Array;
  wrappedSpaceKey: Uint8Array;
  spaceKeyIv: Uint8Array;
  wrappedPrivateKey: Uint8Array;
  privateKeyIv: Uint8Array;
  verifier: Uint8Array;
  verifierIv: Uint8Array;
}

/** Keys held in memory only, for as long as a space is open. */
export interface OpenSpace {
  personId: string;
  spaceKey: CryptoKey;
  privateKey: CryptoKey;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase does not open this space.');
    this.name = 'WrongPassphraseError';
  }
}

export async function createPerson(
  name: string,
  hue: number,
  passphrase: string,
): Promise<PersonRecord> {
  const salt = randomBytes(SALT_BYTES);
  const wrappingKey = await deriveWrappingKey(passphrase, salt);

  const spaceKey = await generateSpaceKey();
  const spaceKeyIv = randomBytes(IV_BYTES);
  const wrappedSpaceKey = await wrapSpaceKey(wrappingKey, spaceKey, spaceKeyIv);

  const identity = await generateIdentityKeyPair();
  const privateKeyIv = randomBytes(IV_BYTES);
  const wrappedPrivateKey = await wrapPrivateKey(wrappingKey, identity.privateKey, privateKeyIv);
  const publicKey = await exportPublicKey(identity.publicKey);

  const sealedVerifier = await seal(wrappingKey, VERIFIER_PLAINTEXT);

  return {
    id: crypto.randomUUID(),
    name: name.trim(),
    hue,
    createdAt: Date.now(),
    salt,
    publicKey,
    wrappedSpaceKey,
    spaceKeyIv,
    wrappedPrivateKey,
    privateKeyIv,
    verifier: sealedVerifier.ciphertext,
    verifierIv: sealedVerifier.iv,
  };
}

export async function unlockPerson(record: PersonRecord, passphrase: string): Promise<OpenSpace> {
  const wrappingKey = await deriveWrappingKey(passphrase, record.salt);

  // Check the passphrase before unwrapping, so a wrong one reports itself
  // instead of surfacing as an empty space.
  try {
    await open(wrappingKey, { iv: record.verifierIv, ciphertext: record.verifier });
  } catch {
    throw new WrongPassphraseError();
  }

  const spaceKey = await unwrapSpaceKey(wrappingKey, record.wrappedSpaceKey, record.spaceKeyIv);
  const privateKey = await unwrapPrivateKey(wrappingKey, record.wrappedPrivateKey, record.privateKeyIv);

  return { personId: record.id, spaceKey, privateKey };
}

/** The public half of a person, which is all another person ever needs. */
export function publicFaceOf(record: PersonRecord) {
  return { id: record.id, name: record.name, hue: record.hue, publicKey: record.publicKey };
}
