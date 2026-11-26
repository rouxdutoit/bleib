import { base64url, sha256, utf8 } from '../../wallet/src/primitives';
import { canonical, UserError } from '../../wallet/src/domain';
import type { PasskeyAlgorithm, RegisteredPasskey } from './vault-crypto';
import { passkeyOrigin, passkeyRp } from './passkey-rp';

export const passkeyChallengeLifetime = 120_000;

export type Assertion = {
  id: string;
  clientData: number[];
  authenticatorData: number[];
  signature: number[];
  prf: number[];
};

export function passkeyBytes(value: unknown, min: number, max = min) {
  if (!Array.isArray(value) || value.length < min || value.length > max ||
      value.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) throw new UserError('passkey_failed');
  return Uint8Array.from(value);
}

export function credentialId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,1366}$/u.test(value);
}

export function checkClientData(bytes: BufferSource, challenge: Uint8Array, type: 'get' | 'create') {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.type !== `webauthn.${type}` || data.crossOrigin === true ||
      data.challenge !== base64url(challenge) || data.origin !== passkeyOrigin()) throw new UserError('passkey_failed');
}

export async function checkAuthenticatorData(data: Uint8Array, key: RegisteredPasskey) {
  const rp = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(passkeyRp(key))));
  if (data.length < 37 || !rp.every((byte, index) => byte === data[index]) || (data[32]! & 5) !== 5) {
    throw new UserError('passkey_failed');
  }
}

// WebAuthn emits DER ECDSA signatures. Web Crypto accepts the two 32-byte scalars.
function signatureScalars(der: Uint8Array) {
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw new UserError('passkey_failed');
  const raw = new Uint8Array(64);
  let index = 2;
  for (const offset of [0, 32]) {
    const length = der[index + 1] ?? 0;
    if (der[index] !== 2 || length < 1 || length > 33 || index + 2 + length > der.length) throw new UserError('passkey_failed');
    const scalar = der.subarray(index + 2, index + 2 + length);
    if ((scalar[0]! & 0x80) || (length === 33 && scalar[0] !== 0) ||
        (length > 1 && scalar[0] === 0 && !(scalar[1]! & 0x80))) throw new UserError('passkey_failed');
    const value = length === 33 ? scalar.subarray(1) : scalar;
    raw.set(value, offset + 32 - value.length);
    index += 2 + length;
  }
  if (index !== der.length) throw new UserError('passkey_failed');
  return raw;
}

export function passkeyAlgorithm(value: unknown): value is PasskeyAlgorithm {
  return value === -7 || value === -257;
}

export function passkeyPublicKey(value: unknown, algorithm: PasskeyAlgorithm) {
  return algorithm === -7 ? passkeyBytes(value, 91) : passkeyBytes(value, 128, 640);
}

async function verifySignature(key: RegisteredPasskey, signature: unknown, signed: Uint8Array<ArrayBuffer>) {
  if (!passkeyAlgorithm(key.algorithm)) return false;
  const ec = key.algorithm === -7;
  const params = ec ? { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
    : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const publicKey = await crypto.subtle.importKey('spki', passkeyPublicKey(key.publicKey, key.algorithm), params, false, ['verify']);
  const bytes = ec ? signatureScalars(passkeyBytes(signature, 8, 72)) : passkeyBytes(signature, 128, 512);
  return crypto.subtle.verify(params, publicKey, bytes, signed);
}

export async function verifyAssertion(key: RegisteredPasskey, challenge: Uint8Array, input: unknown) {
  const value = input as Partial<Assertion> | undefined;
  if (value?.id !== key.id) throw new UserError('passkey_failed');
  try {
    const client = passkeyBytes(value.clientData, 1, 4096);
    const data = passkeyBytes(value.authenticatorData, 37, 4096);
    checkClientData(client, challenge, 'get');
    await checkAuthenticatorData(data, key);
    const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', client));
    const signed = new Uint8Array(data.length + clientHash.length);
    signed.set(data);
    signed.set(clientHash, data.length);
    if (!await verifySignature(key, value.signature, signed)) throw new UserError('passkey_failed');
    return passkeyBytes(value.prf, 32);
  } catch {
    throw new UserError('passkey_failed');
  }
}

export const actionDigest = (action: Record<string, unknown>) => sha256(canonical(action));
