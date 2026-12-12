import { bech32 } from '@scure/base';
import { Decrypter } from 'age-encryption';
import { identityToRecipient, isHybridIdentity, isHybridRecipient, requireHybridAgeHeader, seal } from '../age.js';
import { equal, macHex, sha256, utf8 } from '../primitives.js';
import { as64, check, decodeBytes, encode, from64, limits, SyncError } from './codec.js';
import type { AgeIdentity, AgeRecipient, Base64url, Hex } from './types.js';

// Every protocol hash, MAC, signature and KDF input starts with this purpose label.
export const prefix = (purpose: string) => 'bleib-sync/1 ' + purpose + '\n';
export const structured = (purpose: string, value: unknown) => prefix(purpose) + encode(value);
export const hash = (purpose: string, value: unknown): Hex => sha256(structured(purpose, value));
export function bytesHash(purpose: string, bytes: Uint8Array): Hex {
  const label = utf8(prefix(purpose));
  const input = new Uint8Array(label.length + bytes.length);
  input.set(label);
  input.set(bytes, label.length);
  return sha256(input);
}
export const mac = (purpose: string, key: Uint8Array, value: unknown): Hex => macHex(key, structured(purpose, value));
export const same = (left: unknown, right: unknown) => encode(left) === encode(right);

export function without<T extends object, K extends keyof T>(record: T, key: K): Omit<T, K> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key)) as Omit<T, K>;
}

export function checkMac(purpose: string, key: Uint8Array, value: { mac: Hex }) {
  check(equal(value.mac, mac(purpose, key, without(value, 'mac'))), 'MAC');
}

// Web Crypto takes ArrayBuffer-backed views.
const buffer = (bytes: Uint8Array) => new Uint8Array(bytes);

// The 16 raw UUID bytes in textual digit order.
export function uuidBytes(id: string) {
  return Uint8Array.from(id.replaceAll('-', '').match(/../gu) ?? [], byte => parseInt(byte, 16));
}

export function identitySeed(identity: AgeIdentity) {
  check(isHybridIdentity(identity), 'IDENTITY');
  return bech32.fromWords(bech32.decode(identity, 77).words);
}

export async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: string) {
  const key = await crypto.subtle.importKey('raw', buffer(ikm), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: 'HKDF', hash: 'SHA-256', salt: buffer(salt), info: utf8(info),
  }, key, 256));
}

export function deriveMac(identity: AgeIdentity, vault: string, epoch: number) {
  return hkdf(identitySeed(identity), uuidBytes(vault), structured('epoch-mac-key', { epoch }));
}

// Install signing keys stay CryptoKeys so the extension can keep them non-extractable.
export function generateSigningKey(extractable = false) {
  return crypto.subtle.generateKey('Ed25519', extractable, ['sign', 'verify']);
}

export async function publicKeyOf(key: CryptoKey): Promise<Base64url> {
  return as64(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
}

export async function sign(purpose: string, key: CryptoKey, value: unknown): Promise<Base64url> {
  return as64(new Uint8Array(await crypto.subtle.sign('Ed25519', key, utf8(structured(purpose, value)))));
}

export async function verifySignature(purpose: string, publicKey: string | undefined, sig: string, value: unknown) {
  check(typeof publicKey === 'string', 'MEMBER');
  let good = false;
  try {
    const key = await crypto.subtle.importKey('raw', from64(publicKey), 'Ed25519', false, ['verify']);
    good = await crypto.subtle.verify('Ed25519', key, from64(sig), utf8(structured(purpose, value)));
  } catch {
    // All cryptographic signature failures share a code.
  }
  check(good, 'SIGNATURE');
}

export async function attach<T extends object>(purpose: string, key: CryptoKey, value: T): Promise<T & { sig: Base64url }> {
  return { ...value, sig: await sign(purpose, key, value) };
}

export async function authenticate(purpose: string, key: string | undefined, value: { sig: Base64url }) {
  await verifySignature(purpose, key, value.sig, without(value, 'sig'));
}

export function requireRecipient(recipient: unknown): asserts recipient is AgeRecipient {
  check(typeof recipient === 'string' && isHybridRecipient(recipient), 'RECIPIENT');
}

export function hybrid(body: Uint8Array) {
  try {
    requireHybridAgeHeader(body);
  } catch {
    throw new SyncError('HYBRID');
  }
}

const cipherCap = {
  payload: limits.commit, wrapper: limits.wrapper, snapshot: limits.snapshot,
  'link-grant': limits.link, 'recovery-kit': limits.kit,
} as const;
export type Ingress = keyof typeof cipherCap;

export async function sealAt(purpose: Ingress, recipient: AgeRecipient, clear: unknown) {
  requireRecipient(recipient);
  const text = encode(clear);
  check(utf8(text).length <= cipherCap[purpose], 'PAYLOAD_LIMIT');
  const body = await seal(recipient, text);
  check(body.length <= cipherCap[purpose], 'PAYLOAD_LIMIT');
  return body;
}

export async function openAt(purpose: Ingress, identity: AgeIdentity, body: Uint8Array) {
  check(body.length <= cipherCap[purpose], 'PAYLOAD_LIMIT');
  hybrid(body);
  check(isHybridIdentity(identity), 'IDENTITY');
  try {
    // Read binary plaintext so a fatal UTF-8 decoder runs before parsing.
    const decrypter = new Decrypter();
    decrypter.addIdentity(identity);
    return decodeBytes(await decrypter.decrypt(body));
  } catch (error) {
    if (error instanceof SyncError) throw error;
    throw new SyncError('DECRYPT');
  }
}

export async function checkIdentity(identity: AgeIdentity, recipient: unknown) {
  requireRecipient(recipient);
  identitySeed(identity);
  check(await identityToRecipient(identity) === recipient, 'RECIPIENT_MISMATCH');
}

export { identityToRecipient };

// AES-256-GCM with a 128-bit tag, used for the link request's device name box.
async function gcmKey(key: Uint8Array) {
  return crypto.subtle.importKey('raw', buffer(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// Each seal draws a fresh random 96-bit nonce, so no caller can reuse one under the same key.
export async function gcmSeal(key: Uint8Array, aad: Uint8Array, plaintext: Uint8Array) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buffer(nonce), additionalData: buffer(aad) },
    await gcmKey(key), buffer(plaintext));
  return { nonce, box: new Uint8Array(sealed) };
}

export async function gcmOpen(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, sealed: Uint8Array) {
  const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(nonce), additionalData: buffer(aad) },
    await gcmKey(key), buffer(sealed));
  return new Uint8Array(opened);
}
