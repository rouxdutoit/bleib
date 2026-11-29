import { folderStatus } from './folder-backup';
import { reply, type Reply } from './messages';
import { providerTextAccess } from './provider-consent';
import { sites, type Site } from './providers';
import { setupRows } from './setup-check';
import { recognitionKey, type Recognition } from './tab-status';
import type { BrowserVault } from './vault-session';

// L7, worker side: gathers what the setup check needs from the vault, permissions and the last page reports.
export async function setupCheck(vault: BrowserVault): Promise<Reply> {
  const [status, folder, stored, lock, disconnected, ...access] = await Promise.all([vault.status(), folderStatus().catch(() => undefined),
    chrome.storage.local.get(recognitionKey), vault.lockSettings(), vault.ready().then(wallet => wallet?.disconnectedSites() ?? []),
    ...sites.map(site => providerTextAccess(site))]);
  if (status.phase !== 'ready') return reply('setup_required');
  return { state: 'ready', value: setupRows({
    access: Object.fromEntries(sites.map((site, index) => [site, access[index]!])) as Record<Site, string>, disconnected,
    recognition: (stored[recognitionKey] ?? {}) as Recognition,
    kitSaved: status.kitSaved === true, protectionOffered: status.protectionOffered === true, backupAt: status.backupAt, folder,
    lock, deviceSignal: Boolean(chrome.idle?.onStateChanged), now: Date.now(),
  }) };
}
