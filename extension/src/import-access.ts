import { sitePattern } from './provider-consent';
import { sites, type Site } from './providers';

// One browser prompt covers the AIs being brought in, and only them: the paste box takes ⌘V or Ctrl+V with no
// permission, so bleib never asks for the clipboard (re-test of 0.9.11, N20). AIs this browser already allows ask for
// nothing, so Continue starts the run at once. The request must start before any other await in the click.
export function askAccess(chosen: readonly Site[], allowed: ReadonlySet<Site>) {
  const missing = chosen.filter(site => !allowed.has(site));
  return missing.length ? chrome.permissions.request({ origins: [...new Set(missing.map(sitePattern))] }).catch(() => false) : Promise.resolve(true);
}

// The AIs this browser already lets bleib into, read when a sheet paints so Continue knows before the tap.
export async function allowedSites(allowed: Set<Site>) {
  for (const site of sites) {
    if (await chrome.permissions.contains({ origins: [sitePattern(site)] }).catch(() => false)) allowed.add(site);
    else allowed.delete(site);
  }
}
