import { as64, from64 } from '../../../src/sync/codec.js';

// Test-only: imports a raw 32-byte Ed25519 seed as a signing key through PKCS#8. Production install keys are generated
// by Web Crypto and stay non-extractable.
const pkcs8Prefix = Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32]);

export function signingKeyFromSeed(seed: string, extractable = false) {
  const pkcs8 = new Uint8Array(48);
  pkcs8.set(pkcs8Prefix);
  pkcs8.set(from64(seed), 16);
  return crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', extractable, ['sign']);
}

export async function publicKeyFromSeed(seed: string) {
  const jwk = await crypto.subtle.exportKey('jwk', await signingKeyFromSeed(seed, true));
  if (typeof jwk.x !== 'string') throw new Error('Missing public key');
  return jwk.x;
}

export const fixedSeed = (n: number) => as64(new Uint8Array(32).fill(n));
