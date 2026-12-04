import { sitePattern } from './provider-consent';
import { autoReadReply, sites, type Site } from './providers';
import { clipboardImportAccess } from './import-clipboard';

// Start the browser request in the Continue gesture. Clipboard access serves only a chosen copy-only AI in Chrome.
export function askAccess(chosen: readonly Site[], allowed: ReadonlySet<Site>) {
  const missing = chosen.filter(site => !allowed.has(site));
  const clipboard = !FIREFOX && chosen.some(site => !autoReadReply[site]);
  if (!missing.length && !clipboard) return Promise.resolve(true);
  return chrome.permissions.request({
    ...(missing.length && { origins: [...new Set(missing.map(sitePattern))] }),
    ...(clipboard && clipboardImportAccess),
  }).catch(() => false);
}

// The AIs this browser already lets bleib into, read when a sheet paints so Continue knows before the tap.
export async function allowedSites(allowed: Set<Site>) {
  for (const site of sites) {
    if (await chrome.permissions.contains({ origins: [sitePattern(site)] }).catch(() => false)) allowed.add(site);
    else allowed.delete(site);
  }
}
