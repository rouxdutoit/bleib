import { makeDemo } from './wallet.mjs';

const state = window.parent.bleibPreviewState ?? { phase: 'ready', theme: 'light', locale: 'en-US' };
const wallet = state.wallet ??= makeDemo(state, url => { location.href = url; });
const generic = { addListener() {}, removeListener() {} };
const box = state.storage ??= {};
const storageListeners = state.storageListeners ??= new Set();
const frameListeners = new Set();
function localChange(changes) {
  if (!Object.keys(changes).length) return;
  for (const listener of storageListeners) listener(changes, 'local');
}
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  for (const listener of frameListeners) storageListeners.delete(listener);
});
const media = matchMedia.bind(window);
Object.defineProperty(navigator, 'language', { get: () => state.locale });
window.matchMedia = query => query.includes('prefers-color-scheme') ? {
  ...generic, media: query, matches: query.includes(state.theme), addEventListener() {}, removeEventListener() {},
} : media(query);
document.documentElement.style.colorScheme = state.theme;
const replacementQuery = state.theme === 'dark' ? 'min-width: 0px' : 'max-width: 0px';
const replaceTheme = value => value.replace(/prefers-color-scheme:\s*dark/gu, replacementQuery);
const add = CSSStyleSheet.prototype.replaceSync;
CSSStyleSheet.prototype.replaceSync = function(styles) { add.call(this, replaceTheme(styles)); };
document.addEventListener('DOMContentLoaded', () => {
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) {
    if (rule instanceof CSSMediaRule) rule.media.mediaText = replaceTheme(rule.media.mediaText);
  }
}, { once: true });
// The extension's own policy copy (src/policy-mirror.ts) lives in IndexedDB; in the preview it starts empty on each
// page, so it adopts the shim's storage below and follows the preview's phase.
const lockRecords = new Map();
const openDatabase = indexedDB.open.bind(indexedDB);
indexedDB.open = (name, version) => {
  if (name !== 'bleib-lock') return openDatabase(name, version);
  const request = {};
  const db = { createObjectStore() {}, close() {}, transaction() {
    const tx = { objectStore: () => ({
      get: key => ({ result: lockRecords.get(key) }),
      put: (value, key) => { lockRecords.set(key, value); return {}; },
      delete: key => { lockRecords.delete(key); return {}; },
    }) };
    setTimeout(() => tx.oncomplete?.());
    return tx;
  } };
  setTimeout(() => { request.result = db; request.onupgradeneeded?.(); request.onsuccess?.(); });
  return request;
};
Object.assign(window.chrome ??= {}, {
  permissions: { contains: async () => true, request: async () => true },
  runtime: {
    id: 'bleib-preview', getURL: path => new URL(path, location.origin).href,
    sendMessage(message, callback) {
      const result = Promise.resolve().then(() => wallet.handle(message));
      if (callback) result.then(callback, () => callback({ state: 'unavailable' }));
      else return result;
    },
    openOptionsPage: async () => { location.href = '/options.html'; },
    onMessage: generic,
  },
  storage: {
    onChanged: {
      addListener(listener) { frameListeners.add(listener); storageListeners.add(listener); },
      removeListener(listener) { frameListeners.delete(listener); storageListeners.delete(listener); },
    },
    local: {
      async get(keys) {
        if (typeof keys === 'string') return { [keys]: box[keys] ?? (keys === 'providerTextConsentV1' && state.phase !== 'consent') };
        return { ...box, providerTextConsentV1: state.phase !== 'consent' };
      },
      async set(values) {
        const changes = {};
        for (const [key, newValue] of Object.entries(values)) {
          if (box[key] === newValue) continue;
          changes[key] = { oldValue: box[key], newValue };
          box[key] = newValue;
        }
        localChange(changes);
      },
      async remove(key) {
        if (!Object.hasOwn(box, key)) return;
        const oldValue = box[key];
        delete box[key];
        localChange({ [key]: { oldValue } });
      },
    },
  },
  action: { getUserSettings: async () => ({ isOnToolbar: true }) },
  downloads: { download: async () => 1, search: async () => [{ state: 'complete', exists: true }],
    erase: async () => [], onChanged: generic, onErased: generic },
});
window.bleibPreviewEnter = () => {
  if (location.pathname === '/owner.html' && state.mode) {
    let attempts = 0;
    const enter = () => {
      if (window.bleibPreviewOwner) void window.bleibPreviewOwner(state.mode);
      else if (++attempts < 30) setTimeout(enter, 50);
    };
    enter();
  }
  if (!/^\/(chatgpt|claude|gemini)\//u.test(location.pathname)) return;
  // The before-you-send warning only follows typing: type a key such as ghp_… into the composer.
  if (['suggestion', 'save', 'private', 'focus', 'added', 'locked', 'rule'].includes(state.mode)) {
    setTimeout(() => window.bleibPreviewComposer?.(state.mode), 80);
  }
};
