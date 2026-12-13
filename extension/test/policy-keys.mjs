// Chat Access consent, each AI's pause and the ask's exclusions are decided by the extension's own copy in its
// IndexedDB (src/policy-mirror.ts); storage.local only mirrors them for open AI tabs, and the worker puts back any
// mirror that disagrees. A check that sets them directly writes both, from an extension page, as the worker does.
// `undefined` removes a setting.
export function setPolicyKeys(page, values) {
  return page.evaluate(async entries => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-lock', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('lock');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('lock', 'readwrite');
      for (const [key, value] of entries) tx.objectStore('lock').put({ value: value ?? null }, `policy:mirror:${key}`);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    const set = Object.fromEntries(entries.filter(([, value]) => value !== undefined && value !== null));
    const remove = entries.filter(([, value]) => value === undefined || value === null).map(([key]) => key);
    if (Object.keys(set).length) await chrome.storage.local.set(set);
    if (remove.length) await chrome.storage.local.remove(remove);
    await chrome.runtime.sendMessage({ action: 'setup-status' });
  }, Object.entries(values).map(([key, value]) => [key, value ?? null]));
}

// Assert the production registration without manufacturing a preference or granting a host.
export const giveChatAccess = page => page.waitForFunction(async () =>
  (await chrome.scripting.getRegisteredContentScripts()).some(script => script.id === 'bleib-providers'));
