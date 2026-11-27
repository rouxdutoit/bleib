import { folderChoice } from './folder-backup-db';
import type { Directory } from './folder-backup-files';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { ownerMessage } from './owner-transport';
import { button, element } from './ui/elements';
import { alert, input, switchField } from './ui/forms';
import { formGroup, textPair } from './ui/layout';
import { formatDateTime, words } from './memory-library-copy';
import type { VaultStatus } from './vault-onboarding';

const picker = (window as Window & { showDirectoryPicker?: (options: { mode: 'readwrite'; id: string }) => Promise<Directory> }).showDirectoryPicker;
type BackupState = { active: boolean; issue?: 'permission' | 'space' | 'write'; last?: number; name?: string };

function statusText(language: OwnerView['language'], state?: BackupState) {
  const t = (en: string, de: string) => words(language, en, de);
  if (state?.issue === 'permission') return t('Backup paused. Choose the folder again.', 'Sicherung pausiert. Wähle den Ordner erneut.');
  if (state?.issue === 'space') return t('Backup paused. Free some space in the folder.', 'Sicherung pausiert. Schaffe Platz im Ordner.');
  if (state?.issue) return t('The last backup could not be verified.', 'Die letzte Sicherung ließ sich nicht prüfen.');
  // The switch already says On or Off; the line only adds what the switch can't.
  if (!state?.active || !state.last) return '';
  const saved = new Date(state.last);
  const today = saved.toDateString() === new Date().toDateString();
  const time = new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(saved);
  if (today) return t(`Last backup today at ${time}`, `Letzte Sicherung heute um ${time}`);
  return t(`Last backup ${formatDateTime(saved.getTime(), language)}`, `Letzte Sicherung ${formatDateTime(saved.getTime(), language)}`);
}

export function automaticBackupControl(view: OwnerView, vault?: VaultStatus,
  inline?: { sheet: HTMLDialogElement; primary: (button: HTMLButtonElement) => void; done: () => void | Promise<void>;
    ticket?: () => string | undefined }) {
  if (FIREFOX || !picker) return [];
  const t = (en: string, de: string) => words(view.language, en, de);
  const label = t('Automatic backup', 'Automatische Sicherung');
  const output = alert();
  const status = element('span', '', 'secondary');
  status.setAttribute('role', 'status');
  const folder = textPair(t('Folder', 'Ordner'), t('No folder chosen', 'Kein Ordner ausgewählt'));
  const toggle = input('', 'checkbox');
  toggle.disabled = true;
  const control = switchField(label, toggle, false);
  const pick = button(t('Choose…', 'Auswählen …'), choose);
  const stateLabel = textPair(label);
  stateLabel.append(status);
  const group = formGroup(t('Automatic backups', 'Automatische Sicherungen'), [
    [stateLabel, control],
    [folder, pick],
  ]);
  const confirmation = element('div', '', 'stack');
  group.append(output, confirmation);
  let current: BackupState | undefined;
  let pending = false;

  async function render() {
    const answer = await ownerMessage({ action: 'vault-folder-status' });
    if (!view.report(answer, output)) return;
    current = answer.value as BackupState | undefined;
    toggle.checked = current?.active === true;
    toggle.disabled = false;
    status.textContent = statusText(view.language, current);
    const name = folder.querySelector('.secondary');
    if (name) name.textContent = current?.name ?? t('No folder chosen', 'Kein Ordner ausgewählt');
    pick.textContent = current?.issue === 'permission' ? t('Choose again…', 'Erneut auswählen …') : t('Choose…', 'Auswählen …');
  }

  async function choose() {
    if (pending) return;
    pending = true;
    output.textContent = '';
    try {
      // The original gesture opens the picker, and only the worker writes to the resulting handle.
      const directory = await picker!.call(window, { mode: 'readwrite', id: 'bleib-backup' });
      if (!group.isConnected) return;
      const token = crypto.randomUUID();
      await folderChoice({ directory, token, expires: Date.now() + 10 * 60_000 });
      if (!group.isConnected) return;
      // Inside Protect your bleib the kit's proof already covers this step, so the backup starts at once.
      const ticket = inline?.ticket?.();
      if (ticket) {
        const result = await ownerMessage({ action: 'vault-folder-configure', token, protectTicket: ticket });
        if (result.state === 'owner_ok') { await inline!.done(); return; }
      }
      if (group.isConnected) confirmFolder(token, directory.name);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'AbortError') output.textContent = t('Couldn’t open that folder.', 'Der Ordner ließ sich nicht öffnen.');
    } finally { pending = false; }
  }

  function confirmFolder(token: string, name?: string) {
    const title = t('Back up automatically', 'Automatisch sichern');
    const confirm = (shell: HTMLDialogElement) => {
      const proof = ownerVerification(view, vault, vault?.viaRecovery ? 'recovery' : undefined, dialogSignal(shell));
      const notice = alert();
      const primary = doneAction(view, title, t('Backed up', 'Gesichert'),
        () => proof.run({ action: 'vault-folder-configure', token }), notice, async () => {
          if (inline) await inline.done();
          else await render();
        });
      return { body: [...(name ? [element('p', name, 'secondary')] : []), element('p', t('Keep five verified, encrypted copies in this folder.',
        'In diesem Ordner bleiben fünf geprüfte, verschlüsselte Sicherungen.')), ...proof.controls, notice], primary };
    };
    if (inline) {
      const { body, primary } = confirm(inline.sheet);
      confirmation.replaceChildren(...body);
      inline.primary(primary);
      (confirmation.querySelector<HTMLElement>('input') ?? primary).focus();
    } else dialog(view, title, confirm, view.copy.cancel);
  }

  toggle.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    toggle.checked = current?.active === true;
    if (!current?.active) { await choose(); return; }
    toggle.disabled = true;
    const result = await ownerMessage({ action: 'vault-folder-stop' });
    if (view.report(result, output)) await render();
    else toggle.disabled = false;
  });
  void render();
  return [group];
}
