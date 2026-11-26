import { folderChoice } from './folder-backup-db';
import type { Directory } from './folder-backup-files';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { ownerMessage } from './owner-transport';
import { actions, button, element } from './ui/elements';
import { alert } from './ui/forms';
import type { VaultStatus } from './vault-onboarding';

const picker = (window as Window & { showDirectoryPicker?: (options: { mode: 'readwrite'; id: string }) => Promise<Directory> }).showDirectoryPicker;
type BackupState = { active: boolean; issue?: 'permission' | 'space' | 'write'; last?: number };

export function automaticBackupControl(view: OwnerView, vault?: VaultStatus) {
  if (FIREFOX || !picker) return [];
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const area = element('div', '', 'stack');
  const output = alert();
  const label = t('Back up automatically', 'Automatisch sichern');

  async function choose() {
    try {
      // Pick in the original button gesture. IndexedDB transfers the handle to the worker.
      const directory = await picker!.call(window, { mode: 'readwrite', id: 'bleib-backup' });
      if (!area.isConnected) return;
      const token = crypto.randomUUID();
      await folderChoice({ directory, token, expires: Date.now() + 10 * 60_000 });
      dialog(view, label, shell => {
        const proof = ownerVerification(view, vault, vault?.viaRecovery ? 'recovery' : undefined, dialogSignal(shell));
        const notice = alert();
        const primary = doneAction(view, label, t('Backed up', 'Gesichert'),
          () => proof.run({ action: 'vault-folder-configure', token }), notice, () => { void render(); });
        return { body: [element('p', t('Keep five verified, encrypted copies in this folder.',
          'In diesem Ordner bleiben fünf geprüfte, verschlüsselte Sicherungen.')), ...proof.controls, notice], primary };
      }, view.copy.cancel);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'AbortError') {
        output.textContent = t('Couldn’t open that folder.', 'Der Ordner ließ sich nicht öffnen.');
      }
    }
  }

  async function render() {
    const answer = await ownerMessage({ action: 'vault-folder-status' });
    const state = answer.value as BackupState | undefined;
    const status = state?.issue === 'permission' ? t('Backup paused. Choose the folder again.', 'Sicherung pausiert. Wähle den Ordner erneut.') :
      state?.issue === 'space' ? t('Backup paused. Free some space in the folder.', 'Sicherung pausiert. Schaffe Platz im Ordner.') :
      state?.issue ? t('The last backup could not be verified.', 'Die letzte Sicherung ließ sich nicht prüfen.') :
      state?.active ? t('Automatic backups are on.', 'Automatische Sicherungen sind aktiv.') : '';
    const stop = button(t('Turn off automatic backup', 'Automatische Sicherung ausschalten'), async () => {
      if (view.report(await ownerMessage({ action: 'vault-folder-stop' }), output)) await render();
    });
    area.replaceChildren(...(status ? [element('p', status, 'secondary')] : []), actions(button(
      state?.active ? t('Choose folder', 'Ordner wählen') : label, choose), ...(state?.active ? [stop] : [])), output);
  }
  void render();
  return [area];
}
