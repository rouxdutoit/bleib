import { folderChoice } from './folder-backup-db';
import type { Directory } from './folder-backup-files';
import type { OwnerView } from './owner-controls';
import { ownerMessage } from './owner-transport';
import { reply, type Reply } from './messages';
import { button, element, setLines } from './ui/elements';
import { alert, input, switchField } from './ui/forms';
import { formGroup, textPair } from './ui/layout';
import { formatDateTime, words } from './memory-library-copy';
import type { VaultStatus } from './vault-onboarding';

const picker = (window as Window & { showDirectoryPicker?: (options: { mode: 'readwrite'; id: string }) => Promise<Directory> }).showDirectoryPicker;
export const folderBackupAvailable = () => !FIREFOX && Boolean(picker);

export async function chooseBackupFolder(): Promise<Reply> {
  if (!folderBackupAvailable()) return reply('folder_backup_failed');
  try {
    // The click opens the picker. The worker writes and verifies the copy before it enables future backups.
    const directory = await picker!.call(window, { mode: 'readwrite', id: 'bleib-backup' });
    const token = crypto.randomUUID();
    await folderChoice({ directory, token, expires: Date.now() + 10 * 60_000 });
    return await ownerMessage({ action: 'vault-folder-configure', token });
  } catch (error) {
    return reply(error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'folder_backup_failed');
  }
}

type BackupState = { active: boolean; issue?: 'permission' | 'space' | 'write'; last?: number; name?: string };

// Both of Backup and Recovery's rows say when bleib last backed up, so a backup made from either row tells the other at
// once: one date, never "No backup yet" beside "Last verified".
const backupEvent = 'bleib-backup-saved';
export function backupSaved(at: number) {
  document.dispatchEvent(new CustomEvent<number>(backupEvent, { detail: at }));
}
export function onBackupSaved(node: Element, show: (at: number) => void) {
  const listen = (event: Event) => {
    if (!node.isConnected) { document.removeEventListener(backupEvent, listen); return; }
    show((event as CustomEvent<number>).detail);
  };
  document.addEventListener(backupEvent, listen);
}

function statusText(language: OwnerView['language'], state?: BackupState, backupAt?: number) {
  const t = (en: string, de: string) => words(language, en, de);
  if (state?.issue === 'permission') return t('Backup paused. Choose the folder again.', 'Sicherung pausiert. Wähle den Ordner erneut.');
  if (state?.issue === 'space') return t('Backup paused. Free some space in the folder.', 'Sicherung pausiert. Gib im Ordner Speicherplatz frei.');
  // Nothing unverified reaches the folder; Back Up Now writes the next copy there and checks it again.
  if (state?.issue) return t('The last backup couldn’t be verified. Choose Back Up Now to try again.',
    'Die letzte Sicherung ließ sich nicht prüfen. Wähle „Jetzt sichern“, um es noch einmal zu versuchen.');
  // The switch already says On or Off; the line says when bleib last backed up, on or off, so flipping the switch never
  // adds or removes a line (System Settings' Time Machine keeps its Latest backup line).
  const last = Math.max(state?.active && state.last ? state.last : 0, backupAt ?? 0) || undefined;
  if (!last) return t('No backup yet', 'Noch keine Sicherung');
  const saved = new Date(last);
  const today = saved.toDateString() === new Date().toDateString();
  const time = new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(saved);
  if (today) return t(`Last backup today at ${time}`, `Letzte Sicherung heute um ${time}`);
  return t(`Last backup ${formatDateTime(saved.getTime(), language)}`, `Letzte Sicherung ${formatDateTime(saved.getTime(), language)}`);
}

export function automaticBackupControl(view: OwnerView, vault?: VaultStatus) {
  if (!folderBackupAvailable()) return [];
  const t = (en: string, de: string) => words(view.language, en, de);
  const label = t('Automatic backups', 'Automatische Sicherungen');
  const output = alert();
  // Filled before the folder's state arrives, so the row keeps its height from the first paint.
  const status = element('span', statusText(view.language, undefined, vault?.backupAt), 'secondary');
  status.setAttribute('role', 'status');
  const folder = textPair(t('Folder', 'Ordner'), t('No folder chosen', 'Kein Ordner ausgewählt'));
  const toggle = input('', 'checkbox');
  toggle.disabled = true;
  const control = switchField(label, toggle, false, 'regular');
  const pick = button(t('Choose…', 'Auswählen …'), async () => { await choose(); });
  const stateLabel = textPair(label);
  stateLabel.append(status);
  // The switch names it, so the group needs no heading of the same words.
  const group = formGroup('', [
    [stateLabel, control],
    [folder, pick],
  ]);
  group.append(output);
  let current: BackupState | undefined;
  let pending = false;
  let backupAt = vault?.backupAt;
  onBackupSaved(group, at => {
    backupAt = Math.max(at, backupAt ?? 0);
    setLines(status, statusText(view.language, current, backupAt));
  });

  async function render() {
    const answer = await ownerMessage({ action: 'vault-folder-status' });
    if (!view.report(answer, output)) return;
    current = answer.value as BackupState | undefined;
    toggle.checked = current?.active === true;
    toggle.disabled = false;
    setLines(status, statusText(view.language, current, backupAt));
    if (current?.active && current.last) backupSaved(current.last);
    const name = folder.querySelector('.secondary');
    if (name) name.textContent = current?.name ?? t('No folder chosen', 'Kein Ordner ausgewählt');
    pick.textContent = current?.issue === 'permission' ? t('Choose Again…', 'Erneut auswählen …') : t('Choose…', 'Auswählen …');
  }

  async function choose() {
    if (pending) return;
    pending = true;
    pick.disabled = toggle.disabled = true;
    output.textContent = '';
    try {
      const result = await chooseBackupFolder();
      if (group.isConnected && view.report(result, output)) await view.reload();
    } finally {
      pending = false;
      pick.disabled = toggle.disabled = false;
    }
  }

  toggle.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    toggle.checked = current?.active === true;
    if (!current?.active) {
      await choose();
      return;
    }
    toggle.disabled = true;
    const result = await ownerMessage({ action: 'vault-folder-stop' });
    if (view.report(result, output)) await render();
    else toggle.disabled = false;
  });
  void render();
  return [group];
}
