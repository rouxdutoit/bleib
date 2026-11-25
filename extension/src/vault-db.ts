import { UserError } from '../../wallet/src/domain';
import type { Envelope, Passkey, Wrappers } from './vault-crypto';

type Contents = {
  id: string;
  revision: number;
  recipient: string;
  checkpoint: Uint8Array;
};
export type VaultRoot = Contents & { version: 2; wrappers: Wrappers };
type StoredRoot = VaultRoot | (Contents & { version?: undefined; envelope: Envelope; passkey?: Passkey });

function currentRoot(root?: StoredRoot): VaultRoot | undefined {
  if (!root) return;
  if (root.version === 2) {
    if (root.wrappers?.passphrase || root.wrappers?.passkey) return root;
  } else if (root.version === undefined && root.envelope) {
    const { envelope, passkey, ...contents } = root;
    return { ...contents, version: 2, wrappers: { passphrase: envelope, ...(passkey && { passkey }) } };
  }
  throw new UserError('storage_lost');
}

export type EncryptedFiles = ReadonlyMap<string, Uint8Array>;
export type VaultHistory = { root?: VaultRoot; segments: Uint8Array[]; files: string[] };
const database = 'bleib-vault';
const stores = ['vault', 'journal', 'entries'];

export async function vaultPersistence(): Promise<'persistent' | 'best_effort' | 'unknown'> {
  try {
    // Chromium reports the bucket mode separately from the extension's eviction exemption.
    if (await navigator.storage?.persisted() || await chrome.permissions.contains({ permissions: ['unlimitedStorage'] })) {
      return 'persistent';
    }
    return navigator.storage ? 'best_effort' : 'unknown';
  } catch { return 'unknown'; }
}

export async function requestVaultPersistence() {
  try {
    if (await vaultPersistence() !== 'persistent') await navigator.storage?.persist();
  } catch { /* The recovery files remain necessary when persistence is unavailable. */ }
}

function storageError(error: DOMException | null) {
  if (error?.name === 'QuotaExceededError') return new UserError('storage_full');
  if (error?.name === 'NotReadableError' || error?.name === 'UnknownError') return new UserError('storage_lost');
  return error ?? new Error('Vault transaction aborted');
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => { for (const name of stores) request.result.createObjectStore(name); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(storageError(request.error));
    request.onblocked = () => reject(new Error('Vault is blocked'));
  });
}

export async function primeVault() {
  const db = await open();
  db.close();
}

async function transaction<T>(names: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => () => T) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(names, mode, { durability: 'strict' });
      tx.onabort = () => reject(storageError(tx.error));
      const finish = work(tx);
      tx.oncomplete = () => {
        try { resolve(finish()); } catch (error) { reject(error); }
      };
    });
  } finally {
    db.close();
  }
}

function capture<T>(request: IDBRequest<T>) {
  let value: T;
  // Copy request results while the request callback still owns the browser's backing data.
  request.onsuccess = () => { value = request.result; };
  return () => value;
}

function read<T>(store: string, key: IDBValidKey) {
  return transaction([store], 'readonly', tx => capture<T | undefined>(tx.objectStore(store).get(key)));
}

export const readRoot = async () => currentRoot(await read<StoredRoot>('vault', 'root'));
export const readFile = (key: string) => read<Uint8Array>('entries', key);

export function readHistory() {
  return transaction(stores, 'readonly', tx => {
    const root = capture<StoredRoot | undefined>(tx.objectStore('vault').get('root'));
    const segments = capture<Uint8Array[]>(tx.objectStore('journal').getAll());
    const files = capture(tx.objectStore('entries').getAllKeys());
    return () => ({ root: currentRoot(root()), segments: segments(), files: files() as string[] });
  });
}

export function equalsRoot(left?: VaultRoot, right?: VaultRoot) {
  if (!left || !right) return left === right;
  return left.id === right.id && left.revision === right.revision &&
    left.checkpoint?.length === right.checkpoint.length &&
    left.checkpoint.every((byte, index) => byte === right.checkpoint[index]);
}

type Mutation = { clear?: boolean; replaceWrappers?: boolean; trim?: string[]; sequence?: number; segment?: Uint8Array; files?: EncryptedFiles };

export function upgradeEnvelope(before: VaultRoot, envelope: Envelope) {
  return transaction(['vault'], 'readwrite', tx => {
    const vault = tx.objectStore('vault');
    const current = vault.get('root');
    current.onsuccess = () => {
      let root: VaultRoot | undefined;
      try { root = currentRoot(current.result); } catch { return tx.abort(); }
      if (!root?.wrappers.passphrase || !equalsRoot(root, before) || root.wrappers.passphrase.version !== undefined) return tx.abort();
      vault.put({ ...root, wrappers: { ...root.wrappers, passphrase: envelope } }, 'root');
    };
    return () => undefined;
  });
}

export function writeVault(before: VaultRoot | undefined, after: VaultRoot, change: Mutation = {}) {
  return transaction(stores, 'readwrite', tx => {
    const vault = tx.objectStore('vault');
    const current = vault.get('root');
    current.onsuccess = () => {
      let root: VaultRoot | undefined;
      try { root = currentRoot(current.result); } catch { return tx.abort(); }
      if (!equalsRoot(root, before)) return tx.abort();
      const journal = tx.objectStore('journal');
      const entries = tx.objectStore('entries');
      if (change.clear || change.trim) journal.clear();
      if (change.clear) entries.clear();
      for (const file of change.trim ?? []) entries.delete(file);
      for (const [file, bytes] of change.files ?? []) entries.add(bytes, file);
      if (change.segment) journal.add(change.segment, change.sequence);
      // A passphrase upgrade may have committed since this journal snapshot was loaded.
      const wrappers = root && !change.replaceWrappers ? root.wrappers : after.wrappers;
      vault.put({ ...after, wrappers }, 'root');
    };
    // A successful put can still roll back if another write in the transaction fails.
    return () => undefined;
  });
}
