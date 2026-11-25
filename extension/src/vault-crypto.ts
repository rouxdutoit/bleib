import { identityToRecipient } from '../../wallet/src/age';
import { UserError } from '../../wallet/src/domain';
import { randomBytes, utf8 } from '../../wallet/src/primitives';

export type Envelope = { salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; ciphertext: Uint8Array<ArrayBuffer> };
export type Passkey = { id: string; evaluation: number[]; envelope: Envelope };

async function wrappingKey(proof: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, method: 'phrase' | 'passkey') {
  const name = method === 'phrase' ? 'PBKDF2' : 'HKDF';
  try {
    const material = await crypto.subtle.importKey('raw', proof, name, false, ['deriveKey']);
    const parameters = method === 'phrase'
      ? { name, salt, iterations: 600_000, hash: 'SHA-256' }
      : { name, salt, info: utf8('bleib extension identity PRF v1'), hash: 'SHA-256' };
    return await crypto.subtle.deriveKey(parameters, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } finally {
    proof.fill(0);
  }
}

export function phraseBytes(passphrase: string) {
  const bytes = utf8(passphrase);
  if (passphrase.length < 12 || bytes.length > 1024) throw new UserError('passphrase_length');
  return bytes;
}

const binding = (recipient: string, credential: string) =>
  utf8(['bleib extension identity v1', recipient, credential ? 'passkey' : 'phrase', credential].join('\0'));

export async function wrap(identity: string, recipient: string, proof: Uint8Array<ArrayBuffer>, credential = ''): Promise<Envelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await wrappingKey(proof, salt, credential ? 'passkey' : 'phrase');
  const bytes = utf8(identity);
  try {
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: binding(recipient, credential) }, key, bytes);
    return { salt, iv, ciphertext: new Uint8Array(ciphertext) };
  } finally {
    bytes.fill(0);
  }
}

export async function unwrap(recipient: string, envelope: Envelope, proof: Uint8Array<ArrayBuffer>, credential = '') {
  try {
    const { salt, iv, ciphertext } = envelope;
    if (salt?.length !== 16 || iv?.length !== 12 || ciphertext?.length !== 90) throw new Error('Invalid envelope');
    const key = await wrappingKey(proof, salt, credential ? 'passkey' : 'phrase');
    const bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: binding(recipient, credential) }, key, ciphertext));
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
