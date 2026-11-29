import { identityToRecipient } from '../../wallet/src/age';
import { canonical, UserError } from '../../wallet/src/domain';
import { randomBytes, utf8 } from '../../wallet/src/primitives';
import type { DeriveKey } from './vault-proof';

export type Envelope = { version?: 2 | 3; salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; ciphertext: Uint8Array<ArrayBuffer> };
export type PasskeyAlgorithm = -7 | -257;
export type RegisteredPasskey = { id: string; evaluation: number[]; rpId?: 'bleib.dev'; algorithm?: PasskeyAlgorithm; publicKey?: number[] };
export type Passkey = RegisteredPasskey & { envelope: Envelope };
export type Wrappers = { passphrase: Envelope; passkey?: Passkey } | { passphrase?: undefined; passkey: Passkey };
type Binding = RegisteredPasskey & { vaultId: string; rp: string };

let deriveKey: DeriveKey | undefined;

// The background serializes owner commands, including any proof requested by the wallet core.
export async function withProofDerivation<T>(derive: DeriveKey | undefined, run: () => Promise<T>) {
  deriveKey = derive;
  try { return await run(); }
  finally { deriveKey = undefined; }
}

async function wrappingKey(proof: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, credential: string, version?: Envelope['version']) {
  try {
    if (credential && proof.length !== 32) throw new Error('Invalid passkey output');
    if (version === 2) {
      if (credential) throw new Error('Invalid passkey envelope');
      if (!deriveKey) throw new UserError('unavailable');
      const key = await deriveKey(proof, salt);
      try {
        return await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
      } finally {
        key.fill(0);
      }
    }
    if (version !== undefined && (version !== 3 || !credential)) throw new Error('Unknown envelope version');
    const name = credential ? 'HKDF' : 'PBKDF2';
    const material = await crypto.subtle.importKey('raw', proof, name, false, ['deriveKey']);
    const parameters = credential
      ? { name, salt, info: utf8(version === 3 ? 'bleib extension identity PRF v3' : 'bleib extension identity PRF v1'), hash: 'SHA-256' }
      : { name, salt, iterations: 600_000, hash: 'SHA-256' };
    return await crypto.subtle.deriveKey(parameters, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } finally {
    proof.fill(0);
  }
}

export function phraseBytes(passphrase: string) {
  const bytes = utf8(passphrase);
  if (passphrase.length < 12) throw new UserError('passphrase_length');
  if (bytes.length > 1024) throw new UserError('passphrase_too_long');
  return bytes;
}

function binding(recipient: string, credential: string | Binding, version: Envelope['version']) {
  if (version === 3) {
    if (typeof credential === 'string' || !credential.publicKey || !credential.algorithm) throw new Error('Missing passkey binding');
    return utf8(canonical(['bleib extension identity v3', recipient, credential.vaultId, credential.rp,
      credential.id, credential.evaluation, credential.algorithm, credential.publicKey]));
  }
  const id = typeof credential === 'string' ? credential : credential.id;
  return utf8([`bleib extension identity v${version ?? 1}`, recipient, id ? 'passkey' : 'phrase', id].join('\0'));
}

export async function wrap(identity: string, recipient: string, proof: Uint8Array<ArrayBuffer>, credential: '' | Binding = ''): Promise<Envelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const version = credential ? 3 : 2;
  const key = await wrappingKey(proof, salt, typeof credential === 'string' ? credential : credential.id, version);
  const bytes = utf8(identity);
  try {
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: binding(recipient, credential, version) }, key, bytes);
    return { version, salt, iv, ciphertext: new Uint8Array(ciphertext) };
  } finally {
    bytes.fill(0);
  }
}

export async function unwrap(recipient: string, envelope: Envelope, proof: Uint8Array<ArrayBuffer>, credential: '' | Binding = '') {
  try {
    const { version, salt, iv, ciphertext } = envelope;
    if (salt?.length !== 16 || iv?.length !== 12 || ciphertext?.length !== 90) throw new Error('Invalid envelope');
    const key = await wrappingKey(proof, salt, typeof credential === 'string' ? credential : credential.id, version);
    const bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: binding(recipient, credential, version) }, key, ciphertext));
    try {
      const identity = new TextDecoder().decode(bytes);
      if (await identityToRecipient(identity) !== recipient) throw new Error('Recovery key mismatch');
      return identity;
    } finally {
      bytes.fill(0);
    }
  } catch {
    throw new UserError('proof_failed');
  } finally {
    proof.fill(0);
  }
}
