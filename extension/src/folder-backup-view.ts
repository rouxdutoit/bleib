import { folderChoice } from './folder-backup-db';
import type { Directory } from './folder-backup-files';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { ownerMessage } from './owner-transport';
import { button, element, setLines } from './ui/elements';
import { alert, input, switchField } from './ui/forms';
import { formGroup, textPair } from './ui/layout';
import { formatDateTime, words } from './memory-library-copy';
import type { VaultStatus } from './vault-onboarding';

const picker = (window as Window & { showDirectoryPicker?: (options: { mode: 'readwrite'; id: string }) => Promise<Directory> }).showDirectoryPicker;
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
  if (FIREFOX || !picker) return [];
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

  // Resolves true once a folder was chosen (its confirmation sheet is then open).
  async function choose() {
    if (pending) return false;
    pending = true;
    output.textContent = '';
    try {
      // The original gesture opens the picker, and only the worker writes to the resulting handle.
      const directory = await picker!.call(window, { mode: 'readwrite', id: 'bleib-backup' });
      if (!group.isConnected) return false;
      const token = crypto.randomUUID();
      await folderChoice({ directory, token, expires: Date.now() + 10 * 60_000 });
      if (group.isConnected) confirmFolder(token, directory.name);
      return true;
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'AbortError') output.textContent = t('Couldn’t open that folder.', 'Der Ordner ließ sich nicht öffnen.');
      return false;
    } finally { pending = false; }
  }

  function confirmFolder(token: string, name?: string) {
    const title = t('Back Up Automatically', 'Automatisch sichern');
    const confirm = (shell: HTMLDialogElement) => {
      const proof = ownerVerification(view, vault, vault?.viaRecovery ? 'recovery' : undefined, dialogSignal(shell));
      const notice = alert();
      const primary = doneAction(view, title, t('Backed up', 'Gesichert'),
        () => proof.run({ action: 'vault-folder-configure', token }), notice, render);
      proof.watch(primary);
      return { body: [...(name ? [element('p', name, 'secondary')] : []), element('p', keepCopies(view)), ...proof.controls, notice], primary };
    };
    dialog(view, title, confirm, view.copy.cancel);
  }

  toggle.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    toggle.checked = current?.active === true;
    // On with no folder opens the folder choice; with none chosen, the switch says what it needs (LOOPFIX 8), as Time
    // Machine asks for a disk first. It never just stays off.
    if (!current?.active) {
      if (await choose() || !group.isConnected) return;
      if (output.textContent) return;
      setLines(output, t('Choose a folder for your backups first.', 'Wähle zuerst einen Ordner für deine Sicherungen.'));
      output.append(' ', button(t('Choose Folder…', 'Ordner auswählen …'), async () => { await choose(); }));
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

const keepCopies = (view: OwnerView) => words(view.language, 'bleib keeps your five latest backups here, encrypted and checked.',
  'bleib bewahrt hier deine fünf neuesten Sicherungen auf, verschlüsselt und geprüft.');

type ProtectStep = { sheet: HTMLDialogElement; primary(control: HTMLButtonElement): void; describe(text: string): void;
  ticket(): string | undefined; done(): void | Promise<void> };

// Protect your bleib's folder step, as Time Machine's Choose Disk: the chosen folder is the Folder row's value,
// Choose Again… is its accessory, and one Back Up Automatically commits it. No switch: the action is the choice.
export function protectFolderStep(view: OwnerView, vault: VaultStatus | undefined, step: ProtectStep) {
  if (FIREFOX || !picker) return [];
  const t = (en: string, de: string) => words(view.language, en, de);
  const output = alert();
  const value = element('span', t('No folder chosen', 'Kein Ordner ausgewählt'), 'secondary');
  value.dir = 'auto';
  const pick = button(t('Choose…', 'Auswählen …'), async () => { await choose(); });
  const accessory = element('span', '', 'row-accessory');
  accessory.append(value, pick);
  const proofArea = element('div', '', 'stack');
  // The kit's proof returns a one-time ticket, so this step usually needs no second verification.
  let ticket = step.ticket();
  let proof: ReturnType<typeof ownerVerification> | undefined;
  // The primary stays dimmed while the proof is empty, from the first paint and after an expired ticket.
  const askProof = () => {
    proof = ownerVerification(view, vault, vault?.viaRecovery ? 'recovery' : undefined, dialogSignal(step.sheet), output);
    proofArea.replaceChildren(...proof.controls);
    proof.watch(primary);
  };
  let chosen: { token: string } | undefined;

  async function choose() {
    output.textContent = '';
    try {
      // The original gesture opens the picker, and only the worker writes to the resulting handle.
      const directory = await picker!.call(window, { mode: 'readwrite', id: 'bleib-backup' });
      const token = crypto.randomUUID();
      await folderChoice({ directory, token, expires: Date.now() + 10 * 60_000 });
      chosen = { token };
      value.textContent = directory.name;
      pick.textContent = t('Choose Again…', 'Erneut auswählen …');
      return true;
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'AbortError') output.textContent = t('Couldn’t open that folder.', 'Der Ordner ließ sich nicht öffnen.');
      return false;
    }
  }

  const primary = doneAction(view, t('Back Up Automatically', 'Automatisch sichern'), t('Backed up', 'Gesichert'), async () => {
    if (proof && !proof.valid()) return { state: 'cancelled' };
    if (!chosen && !await choose()) return { state: 'cancelled' };
    const { token } = chosen!;
    if (ticket) {
      const protectTicket = ticket;
      ticket = undefined;
      const result = await ownerMessage({ action: 'vault-folder-configure', token, protectTicket });
      // An expired ticket falls back to the ordinary proof on the next press.
      if (result.state !== 'owner_ok') askProof();
      return result.state === 'owner_ok' ? result : { state: 'cancelled' };
    }
    return proof!.run({ action: 'vault-folder-configure', token });
  }, output, step.done);
  if (!ticket) askProof();
  step.describe(t('bleib keeps five verified, encrypted copies of your memories in the folder you choose.',
    'bleib bewahrt fünf geprüfte, verschlüsselte Kopien deiner Erinnerungen in dem Ordner auf, den du wählst.'));
  step.primary(primary);
  return [formGroup('', [[textPair(t('Folder', 'Ordner')), accessory]]), proofArea, output];
}
