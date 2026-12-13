import { chooseBackupFolder, folderBackupAvailable } from './folder-backup-view';
import { words } from './memory-library-copy';
import { dialog, type OwnerView } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { describeDialog } from './ui/dialog';
import { actions, button, element } from './ui/elements';
import { alert } from './ui/forms';
import { successTell } from './ui/layout';
import { protectionTitle } from './tip-catalog';
import { vaultCopy } from './vault-copy';
import { downloadFile, saveKit } from './vault-files';
import type { Reply } from './messages';
import type { VaultStatus } from './vault-onboarding';

export function needsProtection(vault: VaultStatus) {
  return !vault.kitSaved || (vault.syncEnabled !== true && !vault.backupAt);
}

export function protectWallet(view: OwnerView, initial: VaultStatus) {
  if (!needsProtection(initial)) return;
  const t = (en: string, de: string) => words(view.language, en, de);
  const copy = vaultCopy(view.language);
  const folder = folderBackupAvailable();
  const backupHelp = t('Keep your backup and recovery kit where you can reach them from another device.',
    'Bewahre deine Sicherung und dein Wiederherstellungspaket so auf, dass du von einem anderen Gerät darauf zugreifen kannst.');
  dialog(view, protectionTitle(view.language), sheet => {
    const output = alert();
    const step = element('div', '', 'stack');
    const cancel = button(view.copy.cancel, () => sheet.close());
    cancel.classList.add('plain');
    const footer = element('div');
    let pending = false;
    let changed = false;
    let notice: string | undefined;
    const complete = (message: string) => {
      changed = true;
      notice = message;
      sheet.close();
    };
    const run = async (action: () => Promise<Reply>, onSaved: () => void) => {
      if (pending) return;
      pending = true;
      const controls = [...step.querySelectorAll('button'), ...footer.querySelectorAll('button')];
      const disabled = controls.map(control => control.disabled);
      controls.forEach(control => { control.disabled = true; });
      output.textContent = '';
      try {
        if (view.report(await action(), output) && sheet.open) onSaved();
      } finally {
        pending = false;
        controls.forEach((control, index) => { control.disabled = disabled[index]!; });
      }
    };
    function backupStep() {
      const file = button(t('Back Up to File', 'In Datei sichern'),
        () => run(() => downloadFile('backup', view.language), () => complete(view.copy.backedUp)), !folder);
      const automatic = folder ? button(t('Back Up Automatically', 'Automatisch sichern'),
        () => run(chooseBackupFolder, () => complete(view.copy.backedUp)), true) : undefined;
      footer.replaceChildren(cancel, automatic ?? file);
      step.replaceChildren(element('p', copy.kitSaved, 'secondary'), ...(automatic ? [actions(file)] : []), output);
      describeDialog(sheet, backupHelp);
      if (sheet.open) (automatic ?? file).focus();
    }
    function kitStep() {
      const proof = ownerVerification(view, initial, initial.viaRecovery ? 'recovery' : undefined, dialogSignal(sheet), output);
      const save = button(copy.saveRecovery, () => run(async () => {
        const result = await proof.run({ action: 'vault-recovery-kit', language: view.language });
        return result.state === 'owner_ok' ? saveKit(result.value as { kit: string; ticket: string }) : result;
      }, () => {
        changed = true;
        if (initial.syncEnabled === true || initial.backupAt) complete(t('Recovery kit saved.', 'Wiederherstellungspaket gespeichert.'));
        else backupStep();
      }), true);
      proof.watch(save);
      footer.replaceChildren(cancel, save);
      step.replaceChildren(...proof.controls, output);
    }
    if (initial.kitSaved) backupStep();
    else kitStep();
    sheet.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
    sheet.addEventListener('close', () => {
      if (notice) void view.reload(...successTell(notice));
      else if (changed) void view.reload();
    }, { once: true });
    return { body: [step], subtitle: initial.kitSaved ? backupHelp : t('Keep your recovery kit somewhere safe.',
      'Bewahre dein Wiederherstellungspaket sicher auf.'), footer, initialFocus: 'title' };
  });
}
