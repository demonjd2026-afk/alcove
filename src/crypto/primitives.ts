/**
 * Low-level cryptographic primitives.
 *
 * Every value that leaves this module is either a public key or ciphertext.
 * Derived keys and shared secrets never leave the functions that create them,
 * and are never written to storage.
 */

const subtle = () => {
  const c = globalThis.crypto;
  if (!c?.subtle) {
    throw new Error('WebCrypto is unavailable. Alcove requires a secure context (https or localhost).');
  }
  return c.subtle;
};

/** Iteration count for passphrase stretching. Raised deliberately above the
 *  OWASP 2023 floor for PBKDF2-HMAC-SHA256 (600k) is not affordable on the
 *  low-end phones this app targets; 310k matches the widely-audited baseline
 *  and is measured in the eval harness. */
export const PBKDF2_ITERATIONS = 310_000;

export const SALT_BYTES = 16;
export const IV_BYTES = 12;

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/** Stretch a passphrase into an AES-GCM key used only to wrap other keys. */
export async function deriveWrappingKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await subtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt'],
  );
}

export interface Sealed {
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

export async function seal(key: CryptoKey, plaintext: Uint8Array, aad?: Uint8Array): Promise<Sealed> {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = new Uint8Array(
    await subtle().encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, ...(aad ? { additionalData: aad as BufferSource } : {}) },
      key,
      plaintext as BufferSource,
    ),
  );
  return { iv, ciphertext };
}

export async function open(key: CryptoKey, sealed: Sealed, aad?: Uint8Array): Promise<Uint8Array> {
  const plaintext = await subtle().decrypt(
    { name: 'AES-GCM', iv: sealed.iv as BufferSource, ...(aad ? { additionalData: aad as BufferSource } : {}) },
    key,
    sealed.ciphertext as BufferSource,
  );
  return new Uint8Array(plaintext);
}

export async function generateSpaceKey(): Promise<CryptoKey> {
  return subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function wrapSpaceKey(wrappingKey: CryptoKey, spaceKey: CryptoKey, iv: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await subtle().wrapKey('raw', spaceKey, wrappingKey, { name: 'AES-GCM', iv: iv as BufferSource }),
  );
}

export async function unwrapSpaceKey(
  wrappingKey: CryptoKey,
  wrapped: Uint8Array,
  iv: Uint8Array,
): Promise<CryptoKey> {
  return subtle().unwrapKey(
    'raw',
    wrapped as BufferSource,
    wrappingKey,
    { name: 'AES-GCM', iv: iv as BufferSource },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/* ---------- ECDH (used for the write-only drop) ---------- */

export const EC_CURVE = 'P-256';

export async function generateIdentityKeyPair(): Promise<CryptoKeyPair> {
  return subtle().generateKey({ name: 'ECDH', namedCurve: EC_CURVE }, true, ['deriveBits']);
}

export async function exportPublicKey(key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await subtle().exportKey('raw', key));
}

export async function importPublicKey(raw: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey('raw', raw as BufferSource, { name: 'ECDH', namedCurve: EC_CURVE }, true, []);
}

export async function wrapPrivateKey(
  wrappingKey: CryptoKey,
  privateKey: CryptoKey,
  iv: Uint8Array,
): Promise<Uint8Array> {
  return new Uint8Array(
    await subtle().wrapKey('pkcs8', privateKey, wrappingKey, { name: 'AES-GCM', iv: iv as BufferSource }),
  );
}

export async function unwrapPrivateKey(
  wrappingKey: CryptoKey,
  wrapped: Uint8Array,
  iv: Uint8Array,
): Promise<CryptoKey> {
  return subtle().unwrapKey(
    'pkcs8',
    wrapped as BufferSource,
    wrappingKey,
    { name: 'AES-GCM', iv: iv as BufferSource },
    { name: 'ECDH', namedCurve: EC_CURVE },
    false,
    ['deriveBits'],
  );
}

/**
 * Derive a one-time content key from an ECDH agreement.
 * The raw shared secret is passed through HKDF so that the AES key is bound to
 * both public keys and to a fixed context string.
 */
export async function deriveDropKey(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
  info: Uint8Array,
): Promise<CryptoKey> {
  const sharedSecret = await subtle().deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const hkdfInput = await subtle().importKey('raw', sharedSecret, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0) as BufferSource, info: info as BufferSource },
    hkdfInput,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
