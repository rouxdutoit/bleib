import { sites, type Site } from './providers';

type Credentials = Partial<Record<Site, string>>;
const database = 'bleib-extension-connection';

// Content scripts use the provider page's IndexedDB origin, never this extension origin.
export async function credentials(value?: Credentials): Promise<Credentials> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('providers');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    const result: unknown = await new Promise((resolve, reject) => {
      const transaction = db.transaction('providers', value ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('providers');
      const request = value ? store.put(value, 'current') : store.get('current');
      transaction.oncomplete = () => resolve(value ?? request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    if (!result || typeof result !== 'object') return {};
    return Object.fromEntries(sites.flatMap(site => {
      const token = (result as Record<string, unknown>)[site];
      return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token) ? [[site, token]] : [];
    }));
  } finally { db.close(); }
}
