import { hmac } from '@noble/hashes/hmac';
import { sha256 as digest } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

const encoder = new TextEncoder();
export const utf8 = (value: string) => encoder.encode(value);
export const byteLength = (value: string) => utf8(value).length;
export const randomUUID = () => crypto.randomUUID();
export const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));

export function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export const secret = (bytes = 32) => base64url(randomBytes(bytes));
export const sha256 = (bytes: string | Uint8Array) => bytesToHex(digest(bytes));
export const authenticate = (key: string | Uint8Array, text: string) => hmac(digest, key, text);
export const macHex = (key: string | Uint8Array, text: string) => bytesToHex(authenticate(key, text));
export const journalKey = (identity: string) => authenticate(identity, 'bleib journal authentication v1');

export function equal(a: string, b: string) {
  const first = utf8(a);
  const second = utf8(b);
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index++) difference |= first[index]! ^ second[index]!;
  return difference === 0;
}

// Canonical JSON: names sorted by UTF-16 code units, undefined members left out. bleib-sync/1 validates the restricted
// domain before using it (receipt-v1.ts#encode).
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter(key => record[key] !== undefined)
    .map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
}
