// One key-value store in one of the extension's own IndexedDB databases: read a key, write it, or delete it with null.
// Each call opens, commits durably and closes, so no connection outlives the worker or page that made it.
export function idbRecord(database: string, storeName: string) {
  return async function record<T>(key: string, value?: T | null) {
    const write = value !== undefined;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(storeName, write ? 'readwrite' : 'readonly', { durability: 'strict' });
        const store = tx.objectStore(storeName);
        const request = !write ? store.get(key) : value === null ? store.delete(key) : store.put(value, key);
        tx.oncomplete = () => resolve(write ? undefined : request.result as T | undefined);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  };
}
