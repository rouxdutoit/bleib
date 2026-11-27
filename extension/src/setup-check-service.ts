import { folderStatus } from './folder-backup';
import { reply, type Reply } from './messages';
import { providerTextAccess } from './provider-consent';
import { sites, type Site } from './providers';
import { setupRows } from './setup-check';
import { recognitionKey, type Recognition } from './tab-status';
import { idleLife, type BrowserVault } from './vault-session';

// L7, worker side: gathers what the setup check needs from the vault, permissions and the last page reports.
export async function setupCheck(vault: BrowserVault): Promise<Reply> {
  const [status, folder, stored, ...access] = await Promise.all([vault.status(), folderStatus().catch(() => undefined),
    chrome.storage.local.get(recognitionKey), ...sites.map(site => providerTextAccess(site))]);
  if (status.phase !== 'ready') return reply('setup_required');
  return { state: 'ready', value: setupRows({
    access: Object.fromEntries(sites.map((site, index) => [site, access[index]!])) as Record<Site, string>,
    recognition: (stored[recognitionKey] ?? {}) as Recognition,
    kitSaved: status.kitSaved === true, backupAt: status.backupAt, folder,
    idleMinutes: idleLife / 60_000, lockWithDevice: Boolean(chrome.idle?.onStateChanged), now: Date.now(),
  }) };
}
