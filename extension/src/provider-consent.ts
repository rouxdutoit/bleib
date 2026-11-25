import type { Site } from './providers';

const consentKey = 'providerTextConsentV1';
const scriptId = 'bleib-providers';
let syncing = Promise.resolve();

export async function providerTextAccess(site?: Site) {
  const mute = site && `muted:${site}`;
  const prefs = await chrome.storage.local.get(mute ? [consentKey, mute] : consentKey);
  if (prefs[consentKey] !== true) return 'consent_required';
  return mute && prefs[mute] ? 'quiet' : 'allowed';
}

export function onConsentWithdrawn(stop: () => void) {
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'local' && changes[consentKey] && changes[consentKey].newValue !== true) stop();
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export function syncProviderScripts(choice?: boolean) {
  const update = syncing.then(() => applyConsent(choice));
  syncing = update.then(() => {}, () => {});
  return update;
}

async function applyConsent(choice?: boolean) {
  if (choice === false) await chrome.storage.local.remove(consentKey);
  const allowed = choice ?? (await providerTextAccess() === 'allowed');
  const filter = { ids: [scriptId] };
  const registered = (await chrome.scripting.getRegisteredContentScripts(filter)).length > 0;
  if (allowed && !registered) await chrome.scripting.registerContentScripts([{
    id: scriptId, matches: chrome.runtime.getManifest().host_permissions, js: ['content.js'],
    runAt: 'document_idle', persistAcrossSessions: true,
  }]);
  if (!allowed && registered) await chrome.scripting.unregisterContentScripts(filter);
  if (choice === false) {
    const keys = Object.keys(await chrome.storage.session.get()).filter(key => key.startsWith('fill:'));
    if (keys.length) await chrome.storage.session.remove(keys);
  }
  if (choice === true) await chrome.storage.local.set({ [consentKey]: true });
  return allowed;
}
