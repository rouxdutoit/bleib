// The extension's own IndexedDB, as lock-store.ts uses it: one object store, get, put and delete.
export function memoryIndexedDB() {
  const records = new Map();
  return { open() {
    const request = {};
    const db = { createObjectStore() {}, close() {}, transaction() {
      const tx = { objectStore: () => ({
        get: key => ({ result: records.get(key) }),
        put: (value, key) => { records.set(key, value); return {}; },
        delete: key => { records.delete(key); return {}; },
      }) };
      setTimeout(() => tx.oncomplete?.());
      return tx;
    } };
    setTimeout(() => { request.result = db; request.onupgradeneeded?.(); request.onsuccess?.(); });
    return request;
  }, records };
}
