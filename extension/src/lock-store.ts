import { idbRecord } from './idb-record';
import { lockSettings, type LockSettings } from './lock-settings';

// The lock choice and the Never key live in the extension's own IndexedDB. Content scripts on an AI's page share
// chrome.storage.local, but never this database, so no page can switch bleib to "Never".
type Kept = { id: string; viaRecovery: boolean; key: CryptoKey; iv: Uint8Array<ArrayBuffer>; sealed: ArrayBuffer };

const record = idbRecord('bleib-lock', 'lock');

// Other settings that steer what bleib shares or how it judges its own storage live here too, for the same reason:
// the per-AI credential scopes, the vault's own id, and whether the app connection may start.
export const readPolicy = <T>(name: string) => record<T>(`policy:${name}`);
export const writePolicy = <T>(name: string, value: T | null) => record<T>(`policy:${name}`, value);

export async function readLockSettings() {
  return lockSettings(await record('settings'));
}

export async function saveLockSettings(settings: LockSettings) {
  await record('settings', settings);
}

const text = new TextEncoder();

// Never keeps bleib open across a browser restart. The identity is sealed with a fresh AES-GCM key the browser will
// not export, bound to this vault's id. The key itself is still in this profile, so this stops scripts and storage
// dumps from reading the identity, not someone who copies the profile folder (docs/fin-security.md says so).
export async function keepIdentity(id: string, identity: string, viaRecovery: boolean) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(id) }, key, text.encode(identity));
  await record<Kept>('kept', { id, viaRecovery, key, iv, sealed });
}

export async function keptIdentity() {
  const kept = await record<Kept>('kept');
  if (!kept) return;
  try {
    const identity = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: kept.iv, additionalData: text.encode(kept.id) }, kept.key, kept.sealed);
    return { id: kept.id, viaRecovery: kept.viaRecovery, identity: new TextDecoder().decode(identity) };
  } catch {
    await forgetIdentity();
    return undefined;
  }
}

export async function forgetIdentity() {
  await record('kept', null);
}
