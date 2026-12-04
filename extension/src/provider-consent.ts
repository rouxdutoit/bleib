import { erasePending } from './erase-state';
import { destination, providers, sites, type Site } from './providers';
import { policyArea, readMirrored } from './policy-mirror';

export const consentKey = 'providerTextConsentV1';
const scriptId = 'bleib-providers';
const revisionKey = 'providerPermissionsChanged';
let syncing = Promise.resolve();

export function sitePattern(site: Site) {
  return FIXTURE_ORIGIN ? `${new URL(FIXTURE_ORIGIN).protocol}//${new URL(FIXTURE_ORIGIN).hostname}/*` : providers[site].origin + '/*';
}

// Call directly from the button handler before waiting on any other API.
export async function requestSite(site: Site) {
  try { return await chrome.permissions.request({ origins: [sitePattern(site)] }); }
  catch { return false; }
}

export async function providerTextAccess(site?: Site) {
  if (await erasePending()) return 'consent_required';
  // The extension's own copy decides (policy-mirror.ts); storage.local only mirrors it for open AI tabs.
  if (await readMirrored(consentKey) !== true) return 'consent_required';
  if (site && !await chrome.permissions?.contains({ origins: [sitePattern(site)] })) return 'consent_required';
  return site && await readMirrored(`muted:${site}`) ? 'quiet' : 'allowed';
}

export function onConsentWithdrawn(stop: () => void, site?: Site) {
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area !== 'local') return;
    if (changes[consentKey] && changes[consentKey].newValue !== true) stop();
    else if (site && changes[revisionKey]) {
      // Content scripts cannot access chrome.permissions. The worker checks the sender.
      chrome.runtime.sendMessage({ action: 'chat-access-status' }, answer => {
        if (chrome.runtime.lastError || answer?.state !== 'allowed') stop();
      });
    }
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
  if (choice !== undefined) {
    await policyArea.set({ [consentKey]: choice ? true : undefined });
  }
  const allowed = await providerTextAccess() === 'allowed';
  const origins = allowed ? (await chrome.permissions.getAll()).origins ?? [] : [];
  const matches = [...new Set(sites.map(sitePattern))].filter(pattern => origins.includes(pattern));
  const filter = { ids: [scriptId] };
  const [current] = await chrome.scripting.getRegisteredContentScripts(filter);
  if (current && !matches.length) await chrome.scripting.unregisterContentScripts(filter);
  else if (matches.length && (!current || current.runAt !== 'document_start' || current.matches?.sort().join() !== matches.sort().join())) {
    const script = { id: scriptId, matches, js: ['content.js'], runAt: 'document_start' as const, persistAcrossSessions: true };
    if (current) await chrome.scripting.updateContentScripts([script]);
    else await chrome.scripting.registerContentScripts([script]);
  }
  if (choice === false) {
    const keys = Object.keys(await chrome.storage.session.get()).filter(key => key.startsWith('fill:'));
    if (keys.length) await chrome.storage.session.remove(keys);
  }
  return allowed;
}

// Registration covers future navigations. Existing tabs need one isolated-world injection; a second one of the same
// version does nothing (content-instance.ts). A discarded tab loads the registered script when it comes back.
async function injectOpenTabs(site: Site) {
  for (const tab of await chrome.tabs.query({ url: sitePattern(site) })) {
    if (tab.id !== undefined && !tab.incognito && !tab.discarded && tab.url && destination(tab.url)?.site === site) {
      try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }); }
      catch { /* Restricted or navigated tabs get the registered script on their next load. */ }
    }
  }
}

export async function grantSite(site: Site) {
  if (!await chrome.permissions.contains({ origins: [sitePattern(site)] })) return false;
  await policyArea.remove(`muted:${site}`);
  await syncProviderScripts(true);
  await injectOpenTabs(site);
  return true;
}

// An update leaves open AI tabs with the old version's script, cut off from bleib, so the new
// version goes into every open tab of an AI the person allowed (or paused, which the tab then shows). A tab that
// can't take it shows "bleib was updated" with Reload from the old script.
export async function injectAfterUpdate() {
  if (await providerTextAccess() !== 'allowed') return;
  for (const site of sites) if (await providerTextAccess(site) !== 'consent_required') await injectOpenTabs(site);
}

export async function providerPermissionsChanged() {
  try { await syncProviderScripts(); }
  finally { await chrome.storage.local.set({ [revisionKey]: crypto.randomUUID() }); }
}

export function permissionExplanation(site: Site, language: 'en' | 'de') {
  const name = providers[site].name;
  return language === 'de' ? `Erlaube bleib, deine Entwürfe in ${name} auf diesem Gerät zu prüfen.` :
    `Let bleib check your ${name} drafts on this device.`;
}
