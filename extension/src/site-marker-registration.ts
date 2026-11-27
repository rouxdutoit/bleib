import { passkeyOriginPermission } from './passkey-rp';

const id = 'bleib-installation-marker';

export async function syncSiteMarker() {
  // Firefox lets a person withdraw the bleib.dev host grant, so the marker
  // follows that grant instead of shipping as a static content script.
  const filter = { ids: [id] };
  const [current] = await chrome.scripting.getRegisteredContentScripts(filter);
  const allowed = await chrome.permissions.contains({ origins: [passkeyOriginPermission] });
  if (allowed && !current) await chrome.scripting.registerContentScripts([{
    id, matches: [passkeyOriginPermission], js: ['site-installation-marker.js'], runAt: 'document_start',
    allFrames: false, persistAcrossSessions: true,
  }]);
  if (!allowed && current) await chrome.scripting.unregisterContentScripts(filter);
}
