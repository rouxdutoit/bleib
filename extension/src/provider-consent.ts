const consentKey = 'providerTextConsentV1';
const scriptId = 'bleib-providers';
let registering: Promise<void> | undefined;

export async function hasProviderConsent() {
  return (await chrome.storage.local.get(consentKey))[consentKey] === true;
}

export function enableProviderScripts() {
  registering ??= register().finally(() => { registering = undefined; });
  return registering;
}

async function register() {
  const current = await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId] });
  if (!current.length) await chrome.scripting.registerContentScripts([{
    id: scriptId, matches: chrome.runtime.getManifest().host_permissions, js: ['content.js'],
    runAt: 'document_idle', persistAcrossSessions: true,
  }]);
}

export async function acceptProviderConsent() {
  await chrome.storage.local.set({ [consentKey]: true });
  await enableProviderScripts();
}
