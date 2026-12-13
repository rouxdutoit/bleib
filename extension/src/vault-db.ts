import { isHybridRecipient, requireHybridAgeHeader } from '../../wallet/src/age';
import { UserError } from '../../wallet/src/domain';
import { passkeyDomain } from './passkey-rp';
import { credentialId, passkeyAlgorithm, passkeyBytes, passkeyPublicKey } from './passkey-proof';
import { isHybridEnvelope, type Wrappers } from './vault-crypto';

type Contents = {
  id: string;
  revision: number;
  recipient: string;
  checkpoint: Uint8Array;
};
export const rootVersion = 3;
export type VaultRoot = Contents & { version: typeof rootVersion; wrappers: Wrappers };

function currentRoot(root?: VaultRoot): VaultRoot | undefined {
  if (root === undefined) return;
  if (root?.version !== rootVersion || typeof root.recipient !== 'string' || !isHybridRecipient(root.recipient) ||
      typeof root.id !== 'string' || !root.id || !Number.isSafeInteger(root.revision) || root.revision < 1 ||
      !(root.checkpoint instanceof Uint8Array) || !root.checkpoint.length) throw new UserError('wallet_format');
  try { requireHybridAgeHeader(root.checkpoint); }
  catch { throw new UserError('wallet_format'); }
  const { passphrase, passkey } = root.wrappers ?? {};
  if ((!passphrase && !passkey) || (passphrase !== undefined && !isHybridEnvelope(passphrase))) {
    throw new UserError('wallet_format');
  }
  if (passkey !== undefined) {
    if (!isHybridEnvelope(passkey?.envelope) || passkey.rpId !== passkeyDomain ||
        !credentialId(passkey.id) || !passkeyAlgorithm(passkey.algorithm)) throw new UserError('wallet_format');
    try {
      passkeyBytes(passkey.evaluation, 32);
      passkeyPublicKey(passkey.publicKey, passkey.algorithm);
    } catch { throw new UserError('wallet_format'); }
  }
  return root;
}

type EncryptedFiles = ReadonlyMap<string, Uint8Array>;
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
  if (error?.name === 'VersionError') return new UserError('wallet_format');
  if (error?.name === 'QuotaExceededError') return new UserError('storage_full');
  if (error?.name === 'NotReadableError' || error?.name === 'UnknownError') return new UserError('storage_lost');
  return error ?? new Error('Vault transaction aborted');
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) for (const name of stores) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(storageError(request.error));
    request.onblocked = () => reject(new Error('Vault is blocked'));
  });
}

export async function primeVault() {
  const db = await open();
  db.close();
}

async function transaction<T>(names: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction, abort: (error: unknown) => void) => () => T) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(names, mode, { durability: 'strict' });
      tx.onabort = () => reject(storageError(tx.error));
      const finish = work(tx, error => {
        reject(error);
        tx.abort();
      });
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

export const readRoot = async () => currentRoot(await read<VaultRoot>('vault', 'root'));
export const readFile = (key: string) => read<Uint8Array>('entries', key);

// Numeric keys in the vault store are ordered pending chat saves. The only other key is the string "root".
// Keep the recipient check and append in one transaction so an erase cannot leave a save for the old vault.
const captureKeys = () => IDBKeyRange.bound(1, Number.MAX_SAFE_INTEGER);

// A locked bleib keeps at most this many sealed chat saves; past it a save is dropped, so a page that keeps sending
// can't fill the disk before the next unlock (0.10.2 review S4). Answers whether the save was kept.
export const captureLimit = 200;
export function appendCapture(root: Pick<VaultRoot, 'id' | 'recipient'>, bytes: Uint8Array) {
  return transaction(['vault'], 'readwrite', tx => {
    const vault = tx.objectStore('vault');
    const current = vault.get('root');
    let kept = false;
    current.onsuccess = () => {
      if (current.result?.id !== root.id || current.result.recipient !== root.recipient) return tx.abort();
      const count = vault.count(captureKeys());
      count.onsuccess = () => {
        if (count.result >= captureLimit) return;
        const last = vault.openKeyCursor(captureKeys(), 'prev');
        last.onsuccess = () => {
          vault.add(bytes, Number(last.result?.key ?? 0) + 1);
          kept = true;
        };
      };
    };
    return () => kept;
  });
}

export function nextCapture() {
  return transaction(['vault'], 'readonly', tx => {
    const request = tx.objectStore('vault').openCursor(captureKeys());
    let item: { key: number; bytes: Uint8Array } | undefined;
    request.onsuccess = () => {
      if (typeof request.result?.key === 'number') item = { key: request.result.key, bytes: request.result.value };
    };
    return () => item;
  });
}

export function removeCapture(key: number | 'all') {
  return transaction(['vault'], 'readwrite', tx => {
    tx.objectStore('vault').delete(key === 'all' ? captureKeys() : key);
    return () => undefined;
  });
}

export function readHistory() {
  return transaction(stores, 'readonly', (tx, abort) => {
    const request = tx.objectStore('vault').get('root');
    let history: () => VaultHistory = () => ({ segments: [], files: [] });
    request.onsuccess = () => {
      let root: VaultRoot | undefined;
      try { root = currentRoot(request.result); } catch (error) { return abort(error); }
      if (!root) return;
      const segments = capture<Uint8Array[]>(tx.objectStore('journal').getAll());
      const files = capture(tx.objectStore('entries').getAllKeys());
      history = () => ({ root, segments: segments(), files: files() as string[] });
    };
    return () => history();
  });
}

export function equalsRoot(left?: VaultRoot, right?: VaultRoot) {
  if (!left || !right) return left === right;
  return left.id === right.id && left.recipient === right.recipient && left.revision === right.revision &&
    left.checkpoint.length === right.checkpoint.length &&
    left.checkpoint.every((byte, index) => byte === right.checkpoint[index]);
}

type Mutation = { clear?: boolean; trim?: string[]; sequence?: number; segment?: Uint8Array; files?: EncryptedFiles };

export function writeVault(before: VaultRoot | undefined, after: VaultRoot, change: Mutation) {
  currentRoot(after);
  return transaction(stores, 'readwrite', (tx, abort) => {
    const vault = tx.objectStore('vault');
    const current = vault.get('root');
    current.onsuccess = () => {
      let root: VaultRoot | undefined;
      try { root = currentRoot(current.result); } catch (error) { return abort(error); }
      if (!equalsRoot(root, before)) return tx.abort();
      const journal = tx.objectStore('journal');
      const entries = tx.objectStore('entries');
      if (change.clear || change.trim) journal.clear();
      if (change.clear) { entries.clear(); vault.delete(captureKeys()); }
      for (const file of change.trim ?? []) entries.delete(file);
      for (const [file, bytes] of change.files ?? []) entries.add(bytes, file);
      if (change.segment) journal.add(change.segment, change.sequence);
      vault.put(after, 'root');
    };
    // A successful put can still roll back if another write in the transaction fails.
    return () => undefined;
  });
}
