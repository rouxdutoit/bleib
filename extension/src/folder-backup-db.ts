import type { Directory, Folder } from './folder-backup-files';

export type FolderChoice = { token: string; expires: number; directory: Directory };

async function record<T>(key: string, value?: T | null) {
  const write = value !== undefined;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('bleib-backup-folder', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('folder');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction('folder', write ? 'readwrite' : 'readonly', { durability: 'strict' });
      const store = tx.objectStore('folder');
      const request = !write ? store.get(key) : value === null ? store.delete(key) : store.put(value, key);
      tx.oncomplete = () => resolve(write ? undefined : request.result as T | undefined);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export const folderRecord = (value?: Folder | null) => record<Folder>('active', value);
export const folderChoice = (value?: FolderChoice | null) => record<FolderChoice>('choice', value);
