import { makeDemo } from './wallet.mjs';

const state = window.parent.bleibPreviewState ?? { phase: 'ready', theme: 'light', locale: 'en-US' };
const wallet = state.wallet ??= makeDemo(state, url => { location.href = url; });
const generic = { addListener() {}, removeListener() {} };
const box = state.storage ??= {};
const media = matchMedia.bind(window);
Object.defineProperty(navigator, 'language', { get: () => state.locale });
window.matchMedia = query => query.includes('prefers-color-scheme') ? {
  ...generic, media: query, matches: query.includes(state.theme), addEventListener() {}, removeEventListener() {},
} : media(query);
if (state.theme === 'dark') {
  document.documentElement.style.colorScheme = 'dark';
  const add = CSSStyleSheet.prototype.replaceSync;
  CSSStyleSheet.prototype.replaceSync = function(styles) {
    add.call(this, styles.replace(/prefers-color-scheme:\s*dark/g, 'min-width: 0px'));
  };
  document.addEventListener('DOMContentLoaded', () => {
    const css = [...document.styleSheets].find(sheet => sheet.href?.endsWith('/design.css'));
    if (css) forceTheme(css);
  }, { once: true });
}
function forceTheme(sheet) {
  for (const rule of sheet.cssRules) if (rule.conditionText?.includes('prefers-color-scheme: dark')) rule.conditionText = '(min-width: 0px)';
}
Object.assign(window.chrome ??= {}, {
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
    onChanged: generic,
    local: {
      async get(keys) {
        if (typeof keys === 'string') return { [keys]: box[keys] ?? (keys === 'providerTextConsentV1' && state.phase !== 'consent') };
        return { ...box, providerTextConsentV1: state.phase !== 'consent' };
      },
      async set(values) { Object.assign(box, values); },
      async remove(key) { delete box[key]; },
    },
  },
  action: { getUserSettings: async () => ({ isOnToolbar: true }) },
  downloads: { download: async () => 1, search: async () => [{ state: 'complete', exists: true }],
    erase: async () => [], onChanged: generic, onErased: generic },
});
window.bleibPreviewEnter = () => {
  if (!/^\/(chatgpt|claude|gemini)\//u.test(location.pathname)) return;
  if (['suggestion', 'save', 'private'].includes(state.mode)) {
    setTimeout(() => window.bleibPreviewComposer?.(state.mode), 80);
  }
};
