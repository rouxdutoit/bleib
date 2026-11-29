import { folderChoice, folderRecord } from './folder-backup-db';
import { rotateFolder, verifiedFolderWrite, type Folder } from './folder-backup-files';
import { readRoot } from './vault-db';
import type { BrowserVault } from './vault-session';

const alarm = 'bleib-folder-backup';
const interval = 3 * 60_000;
const day = 24 * 60 * 60_000;
const keep = async (folder: Folder) => { await folderRecord(folder); };

export async function startBackupAlarm() {
  if (FIREFOX || !chrome.alarms) return;
  const folder = await folderRecord();
  if (folder && !await chrome.alarms.get(alarm)) await chrome.alarms.create(alarm, { periodInMinutes: interval / 60000 });
}

export const isBackupAlarm = (name: string) => name === alarm;

export async function folderStatus() {
  if (FIREFOX) return;
  const folder = await folderRecord();
  if (!folder) return;
  const root = await readRoot();
  if (root?.id !== folder.vault) return;
  let issue = folder.issue;
  try { if (await folder.directory.queryPermission({ mode: 'readwrite' }) !== 'granted') issue = 'permission'; }
  catch { issue = 'permission'; }
  return { active: true, issue, last: folder.written?.time, name: folder.directory.name };
}

export async function stopFolderBackup() {
  if (FIREFOX) return;
  await folderRecord(null);
  await chrome.storage.local.remove('backupPausedV1').catch(() => {});
  await folderChoice(null);
  await chrome.alarms.clear(alarm);
}

export async function configureFolder(vault: BrowserVault, token: unknown) {
  if (FIREFOX || typeof token !== 'string') return false;
  const [choice, root] = await Promise.all([folderChoice(), readRoot()]);
  if (!choice || choice.token !== token || choice.expires <= Date.now() || !root) return false;
  await folderChoice(null);
  // The worker's dispatch queue owns all writers, including configuration and alarms.
  const current = await folderRecord();
  const reuse = current?.vault === root.id && await choice.directory.isSameEntry(current.directory);
  const folder: Folder = reuse ? current! : { directory: choice.directory, files: [], vault: root.id };
  if (!await writeBackup(vault, folder, root.revision, reuse)) return false;
  await startBackupAlarm();
  return true;
}

async function writeBackup(vault: BrowserVault, folder: Folder, revision: number, configured: boolean) {
  const wallet = await vault.ready();
  const generation = vault.backupGeneration();
  if (!wallet || !generation) return false;
  const active = () => vault.activeNow() && vault.backupGeneration() === generation;
  const persist = configured ? keep : async () => {};
  try {
    if (configured && folder.files.length > 5) await rotateFolder(folder, keep);
    let written = false;
    await wallet.backup(active, async bytes => {
      written = await verifiedFolderWrite(folder, bytes as Uint8Array<ArrayBuffer>, revision, Date.now(), persist, active);
    });
    if (!written) return false;
    await keep(folder);
    await vault.confirmBackup(generation);
    await rotateFolder(folder, keep);
    await chrome.storage.local.remove('backupPausedV1').catch(() => {});
    return true;
  } catch (error) {
    if (configured && active()) {
      const kind = error instanceof DOMException ? error.name : '';
      folder.issue = kind === 'NotAllowedError' || kind === 'NotFoundError' ? 'permission' : kind === 'QuotaExceededError' ? 'space' : 'write';
      await keep(folder);
      await chrome.storage.local.set({ backupPausedV1: true }).catch(() => {});
    }
    return false;
  }
}

// Back Up Now with a folder chosen writes the next copy there at once, as Time Machine does. It needs no proof, like
// the automatic copies: the folder only ever receives this bleib's encrypted, verified backups.
export async function backupNow(vault: BrowserVault) {
  if (FIREFOX) return false;
  const [folder, root] = await Promise.all([folderRecord(), readRoot()]);
  if (!folder || !root || root.id !== folder.vault) return false;
  return writeBackup(vault, folder, root.revision, true);
}

export async function scheduledBackup(vault: BrowserVault) {
  if (FIREFOX) return;
  const folder = await folderRecord();
  if (!folder) return;
  const root = await readRoot();
  if (!root || root.id !== folder.vault) return;
  const now = Date.now();
  if (folder.written && now - folder.written.time < interval - 1000) return;
  if (folder.written?.revision === root.revision && now - folder.written.time < day && !folder.issue) return;
  await writeBackup(vault, folder, root.revision, true);
}
