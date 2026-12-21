/**
 * The write-only drop.
 *
 * Leaving something in someone else's space encrypts it to that person's
 * public key using a one-time ECDH agreement. The ephemeral private key and
 * the derived content key are discarded when this function returns, so the
 * author cannot read back what they left. That is the point, not a side
 * effect: see the test suite, which asserts it.
 */
import {
  generateIdentityKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveDropKey,
  seal,
  open,
  type Sealed,
} from './primitives';

const CONTEXT = new TextEncoder().encode('alcove/drop/v1');

export interface DropEnvelope {
  ephemeralPublicKey: Uint8Array;
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

/** Bind the derived key to the context string and both public keys, so an
 *  envelope cannot be replayed against a different recipient. */
function bindingInfo(ephemeralPublicKey: Uint8Array, recipientPublicKey: Uint8Array): Uint8Array {
  const info = new Uint8Array(CONTEXT.length + ephemeralPublicKey.length + recipientPublicKey.length);
  info.set(CONTEXT, 0);
  info.set(ephemeralPublicKey, CONTEXT.length);
  info.set(recipientPublicKey, CONTEXT.length + ephemeralPublicKey.length);
  return info;
}

export async function createDrop(
  recipientPublicKeyRaw: Uint8Array,
  plaintext: Uint8Array,
): Promise<DropEnvelope> {
  const recipientPublicKey = await importPublicKey(recipientPublicKeyRaw);
  const ephemeral = await generateIdentityKeyPair();
  const ephemeralPublicKey = await exportPublicKey(ephemeral.publicKey);

  const info = bindingInfo(ephemeralPublicKey, recipientPublicKeyRaw);
  const contentKey = await deriveDropKey(ephemeral.privateKey, recipientPublicKey, info);
  const sealed: Sealed = await seal(contentKey, plaintext);

  // ephemeral.privateKey and contentKey go out of scope here and are never
  // stored. Nothing retained below can reopen the envelope.
  return { ephemeralPublicKey, iv: sealed.iv, ciphertext: sealed.ciphertext };
}

export async function openDrop(
  recipientPrivateKey: CryptoKey,
  recipientPublicKeyRaw: Uint8Array,
  envelope: DropEnvelope,
): Promise<Uint8Array> {
  const ephemeralPublicKey = await importPublicKey(envelope.ephemeralPublicKey);
  const info = bindingInfo(envelope.ephemeralPublicKey, recipientPublicKeyRaw);
  const contentKey = await deriveDropKey(recipientPrivateKey, ephemeralPublicKey, info);
  return open(contentKey, { iv: envelope.iv, ciphertext: envelope.ciphertext });
}
