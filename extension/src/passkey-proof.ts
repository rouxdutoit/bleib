import { base64url, sha256, utf8 } from '../../wallet/src/primitives';
import { canonical, UserError } from '../../wallet/src/domain';
import type { PasskeyAlgorithm, RegisteredPasskey } from './vault-crypto';
import { ceremonyOrigin, passkeyOrigin } from './passkey-rp';

export const passkeyChallengeLifetime = 120_000;

export type Assertion = {
  id: string;
  clientData: number[];
  authenticatorData: number[];
  signature: number[];
  prf: number[];
};

// The registration response itself, sent when the authenticator already evaluated PRF during create.
export type Creation = {
  id: string;
  clientData: number[];
  authenticatorData: number[];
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

export function checkClientData(bytes: BufferSource, challenge: Uint8Array, type: 'get' | 'create', expectedOrigin?: string) {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  // The requester knows which route ran. The worker independently limits
  // signed proofs to the hosted page or this extension's offline origin.
  const allowed = expectedOrigin ? data.origin === expectedOrigin :
    data.origin === ceremonyOrigin || data.origin === passkeyOrigin();
  if (data.type !== `webauthn.${type}` || data.crossOrigin === true ||
      data.challenge !== base64url(challenge) || !allowed) throw new UserError('passkey_failed');
}

export async function checkAuthenticatorData(data: Uint8Array, key: RegisteredPasskey) {
  const rp = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(key.rpId)));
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

// The few CBOR items a COSE public key uses: integers, byte and text strings, and one map.
function cborItem(bytes: Uint8Array, start: number): [unknown, number] {
  const head = bytes[start];
  if (head === undefined) throw new UserError('passkey_failed');
  const major = head >> 5;
  const info = head & 31;
  let index = start + 1;
  let argument: number;
  if (info < 24) argument = info;
  else if (info === 24 || info === 25) {
    const size = info === 24 ? 1 : 2;
    if (index + size > bytes.length) throw new UserError('passkey_failed');
    argument = size === 1 ? bytes[index]! : bytes[index]! << 8 | bytes[index + 1]!;
    index += size;
  } else throw new UserError('passkey_failed');
  if (major === 0) return [argument, index];
  if (major === 1) return [-1 - argument, index];
  if (major === 2 || major === 3) {
    if (index + argument > bytes.length) throw new UserError('passkey_failed');
    return [bytes.subarray(index, index + argument), index + argument];
  }
  if (major === 5 && start === 0) {
    const map = new Map<unknown, unknown>();
    for (let entry = 0; entry < argument; entry++) {
      const [key, next] = cborItem(bytes, index);
      const [value, after] = cborItem(bytes, next);
      if (typeof key !== 'number' || map.has(key)) throw new UserError('passkey_failed');
      map.set(key, value);
      index = after;
    }
    return [map, index];
  }
  throw new UserError('passkey_failed');
}

// An RSA modulus or exponent, as JWK writes it: its big-endian bytes without leading zeros.
const unsigned = (value: unknown) => {
  if (!(value instanceof Uint8Array)) throw new UserError('passkey_failed');
  let start = 0;
  while (start < value.length - 1 && value[start] === 0) start++;
  return base64url(value.subarray(start));
};

// A P-256 coordinate keeps all 32 bytes, leading zeros included, in COSE (RFC 9053) and in JWK (RFC 7518), so about
// one key in 128, whose x or y begins with a zero byte, still matches.
const coordinate = (value: unknown) => {
  if (!(value instanceof Uint8Array) || value.length !== 32) throw new UserError('passkey_failed');
  return base64url(value);
};

// The public key bleib pins must be the one the authenticator attested in this response.
async function attestedKeyMatches(key: RegisteredPasskey, cose: Uint8Array) {
  if (!passkeyAlgorithm(key.algorithm)) return false;
  const ec = key.algorithm === -7;
  const params = ec ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const pinned = await crypto.subtle.exportKey('jwk',
    await crypto.subtle.importKey('spki', passkeyPublicKey(key.publicKey, key.algorithm), params, true, ['verify']));
  const [map] = cborItem(cose, 0);
  if (!(map instanceof Map) || map.get(3) !== key.algorithm) return false;
  if (ec) return map.get(1) === 2 && map.get(-1) === 1 && coordinate(map.get(-2)) === pinned.x && coordinate(map.get(-3)) === pinned.y;
  return map.get(1) === 3 && unsigned(map.get(-1)) === pinned.n && unsigned(map.get(-2)) === pinned.e;
}

// A registration with attestation "none" carries no signature, so this checks that the response is one coherent
// create ceremony for bleib: its challenge and origin, bleib's RP, user presence and verification, and the credential
// ID and public key that later unlocks verify against. Possession of the private key is proven at every unlock, where
// the worker issues the challenge.
export async function verifyCreation(key: RegisteredPasskey, challenge: Uint8Array, input: unknown) {
  const value = input as Partial<Creation> | undefined;
  if (value?.id !== key.id) throw new UserError('passkey_failed');
  try {
    const client = passkeyBytes(value.clientData, 1, 4096);
    const data = passkeyBytes(value.authenticatorData, 55, 4096);
    checkClientData(client, challenge, 'create');
    await checkAuthenticatorData(data, key);
    if (!(data[32]! & 0x40)) throw new UserError('passkey_failed');
    const length = data[53]! << 8 | data[54]!;
    if (length < 1 || 55 + length >= data.length || base64url(data.subarray(55, 55 + length)) !== key.id) {
      throw new UserError('passkey_failed');
    }
    if (!await attestedKeyMatches(key, data.subarray(55 + length))) throw new UserError('passkey_failed');
    return passkeyBytes(value.prf, 32);
  } catch {
    throw new UserError('passkey_failed');
  }
}

export const actionDigest = (action: Record<string, unknown>) => sha256(canonical(action));
