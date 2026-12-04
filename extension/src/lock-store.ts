import { isHybridIdentity } from '../../wallet/src/age';
import { canonical, UserError } from '../../wallet/src/domain';
import { identityCiphertextLength } from './vault-crypto';
import { idbRecord } from './idb-record';
import { lockSettings, type LockSettings } from './lock-settings';

// The lock choice and the Never key live in the extension's own IndexedDB. Content scripts on an AI's page share
// chrome.storage.local, but never this database, so no page can switch bleib to "Never".
const keptVersion = 2;
type Kept = { version: typeof keptVersion; id: string; viaRecovery: boolean; key: CryptoKey; iv: Uint8Array<ArrayBuffer>; sealed: ArrayBuffer };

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
const keptBinding = (id: string, recipient: string, viaRecovery: boolean) =>
  text.encode(canonical(['bleib remembered identity', keptVersion, id, recipient, viaRecovery]));

// Never keeps bleib open across a browser restart. The identity is sealed with a fresh AES-GCM key the browser will
// not export, bound to this vault's id and recipient. The key itself is still in this profile, so this stops scripts and storage
// dumps from reading the identity, not someone who copies the profile folder (docs/fin-security.md says so).
export async function keepIdentity(id: string, recipient: string, identity: string, viaRecovery: boolean) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = text.encode(identity);
  try {
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: keptBinding(id, recipient, viaRecovery) }, key, bytes);
    await record<Kept>('kept', { version: keptVersion, id, viaRecovery, key, iv, sealed });
  } finally { bytes.fill(0); }
}

export async function keptIdentity(root?: { id: string; recipient: string }) {
  const kept = await record<Kept>('kept');
  if (!kept) return;
  if (root?.id !== kept.id) {
    await forgetIdentity();
    return;
  }
  if (kept.version !== keptVersion || typeof kept.viaRecovery !== 'boolean' || !(kept.iv instanceof Uint8Array) || kept.iv.length !== 12 ||
      !(kept.sealed instanceof ArrayBuffer) || kept.sealed.byteLength !== identityCiphertextLength) {
    await forgetIdentity();
    throw new UserError('wallet_format');
  }
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: kept.iv, additionalData: keptBinding(root.id, root.recipient, kept.viaRecovery) },
    kept.key, kept.sealed).catch(() => undefined);
  if (!bytes) {
    await forgetIdentity();
    return;
  }
  const identity = new TextDecoder().decode(new Uint8Array(bytes));
  new Uint8Array(bytes).fill(0);
  if (isHybridIdentity(identity)) return { viaRecovery: kept.viaRecovery, identity };
  await forgetIdentity();
  throw new UserError('wallet_format');
}

export async function forgetIdentity() {
  await record('kept', null);
}
