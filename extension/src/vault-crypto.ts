import { hybridIdentityLength, identityToRecipient, isHybridIdentity, isHybridRecipient } from '../../wallet/src/age';
import { canonical, UserError } from '../../wallet/src/domain';
import { randomBytes, utf8 } from '../../wallet/src/primitives';
import type { DeriveKey } from './vault-proof';

const envelopeVersion = 4;
export const identityCiphertextLength = hybridIdentityLength + 16;
export type Envelope = { version: typeof envelopeVersion; salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; ciphertext: Uint8Array<ArrayBuffer> };
export type PasskeyAlgorithm = -7 | -257;
// Callers verify the relying party at their WebAuthn boundary before using the wrapper.
export type WrapperCredential = { id: string; evaluation: number[]; rpId: string; algorithm: PasskeyAlgorithm; publicKey: number[] };
export type RegisteredPasskey = WrapperCredential & { rpId: 'bleib.dev' };
export type Passkey = RegisteredPasskey & { envelope: Envelope };
export type Wrappers = { passphrase: Envelope; passkey?: Passkey } | { passphrase?: undefined; passkey: Passkey };

export function isHybridEnvelope(envelope?: Envelope) {
  return envelope?.version === envelopeVersion &&
    envelope.salt instanceof Uint8Array && envelope.salt.length === 16 &&
    envelope.iv instanceof Uint8Array && envelope.iv.length === 12 &&
    envelope.ciphertext instanceof Uint8Array && envelope.ciphertext.length === identityCiphertextLength;
}

let deriveKey: DeriveKey | undefined;

// The background serializes owner commands, including any proof requested by the wallet core.
export async function withProofDerivation<T>(derive: DeriveKey | undefined, run: () => Promise<T>) {
  deriveKey = derive;
  try { return await run(); }
  finally { deriveKey = undefined; }
}

async function wrappingKey(proof: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, passkey?: WrapperCredential) {
  if (passkey) {
    if (proof.length !== 32) throw new Error('Invalid passkey output');
    const material = await crypto.subtle.importKey('raw', proof, 'HKDF', false, ['deriveKey']);
    const parameters = { name: 'HKDF', salt, info: utf8('bleib extension identity PRF v4'), hash: 'SHA-256' };
    return crypto.subtle.deriveKey(parameters, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  if (!deriveKey) throw new UserError('unavailable');
  const key = await deriveKey(proof, salt);
  try {
    return await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } finally {
    key.fill(0);
  }
}

export function phraseBytes(passphrase: string) {
  const bytes = utf8(passphrase);
  if (passphrase.length < 12) throw new UserError('passphrase_length');
  if (bytes.length > 1024) throw new UserError('passphrase_too_long');
  return bytes;
}

function isRpId(rpId: unknown) {
  const hostnameLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
  return typeof rpId === 'string' && rpId.length <= 253 && rpId.split('.').every(label => hostnameLabel.test(label));
}

function binding(vaultId: string, recipient: string, passkey?: WrapperCredential) {
  if (passkey && !isRpId(passkey.rpId)) throw new UserError('wallet_format');
  const credential = passkey && [passkey.rpId, passkey.id, passkey.evaluation, passkey.algorithm, passkey.publicKey];
  return utf8(canonical(['bleib extension identity', envelopeVersion, vaultId, recipient, credential ?? 'passphrase']));
}

export async function wrap(identity: string, recipient: string, vaultId: string, proof: Uint8Array<ArrayBuffer>, passkey?: WrapperCredential): Promise<Envelope> {
  const bytes = utf8(identity);
  try {
    if (!isHybridIdentity(identity) || !isHybridRecipient(recipient)) throw new UserError('wallet_format');
    const additionalData = binding(vaultId, recipient, passkey);
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = await wrappingKey(proof, salt, passkey);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, bytes);
    return { version: envelopeVersion, salt, iv, ciphertext: new Uint8Array(ciphertext) };
  } finally {
    proof.fill(0);
    bytes.fill(0);
  }
}

export async function unwrap(recipient: string, vaultId: string, envelope: Envelope, proof: Uint8Array<ArrayBuffer>, passkey?: WrapperCredential) {
  try {
    if (!isHybridEnvelope(envelope) || !isHybridRecipient(recipient)) throw new UserError('wallet_format');
    const { salt, iv, ciphertext } = envelope;
    const additionalData = binding(vaultId, recipient, passkey);
    const key = await wrappingKey(proof, salt, passkey);
    const bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, ciphertext));
    try {
      const identity = new TextDecoder().decode(bytes);
      if (!isHybridIdentity(identity)) throw new UserError('wallet_format');
      if (await identityToRecipient(identity) !== recipient) throw new Error('Recovery key mismatch');
      return identity;
    } finally {
      bytes.fill(0);
    }
  } catch (error) {
    if (error instanceof UserError && error.message === 'wallet_format') throw error;
    throw new UserError('proof_failed');
  } finally {
    proof.fill(0);
  }
}
