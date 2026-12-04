import { protectFolderStep } from './folder-backup-view';
import { words } from './memory-library-copy';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { describeDialog, requestDialogClose } from './ui/dialog';
import { button, element } from './ui/elements';
import { alert } from './ui/forms';
import { drawTick } from './ui/icons';
import { founderLine, successMoment } from './ui/layout';
import { protectionTitle } from './tip-catalog';
import { vaultCopy } from './vault-copy';
import { downloadFile, saveKit } from './vault-files';
import { ownerMessage } from './owner-transport';
import type { VaultStatus } from './vault-onboarding';

export function protectWallet(view: OwnerView, initial: VaultStatus) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const copy = vaultCopy(view.language);
  dialog(view, protectionTitle(view.language), sheet => {
    const signal = dialogSignal(sheet);
    const steps = element('div', '', 'stack');
    const close = button(t('Not Now', 'Später'), async () => {
      await ownerMessage({ action: 'protection-defer' });
      requestDialogClose(sheet);
    });
    const footer = element('div');
    const actions = (primary?: HTMLButtonElement) => footer.replaceChildren(close, ...(primary ? [primary] : []));
    const proofMethod = initial.viaRecovery ? 'recovery' : undefined;
    let { kitSaved, backupAt } = initial;
    // The kit's proof returns a one-time ticket, so the backup step needs no second verification.
    let protectTicket: string | undefined;
    const takeTicket = () => { const ticket = protectTicket; protectTicket = undefined; return ticket; };
    const completed = (title: string) => {
      const line = element('p', '', 'setup-success done');
      line.append(drawTick(), element('span', title));
      return line;
    };
    function refresh() {
      steps.replaceChildren();
      actions();
      if (kitSaved) steps.append(completed(copy.kitSaved));
      if (backupAt) steps.append(completed(view.copy.backupDone));
      if (kitSaved && backupAt) {
        // Finished: one success moment and one Done, nothing to cancel and nothing left to describe.
        describeDialog(sheet, '');
        steps.replaceChildren(successMoment(...founderLine(view.copy.backedUp)));
        const done = button(t('Done', 'Fertig'), () => sheet.close(), true);
        footer.replaceChildren(done);
        done.focus();
        return;
      }
      if (kitSaved) {
        const folder = protectFolderStep(view, initial, { sheet, primary: actions, ticket: takeTicket, describe: text => describeDialog(sheet, text),
          done: () => { backupAt = Date.now(); refresh(); } });
        if (folder.length) { steps.append(...folder); return; }
      }
      const output = alert();
      const proof = ownerVerification(view, initial, proofMethod, signal, output);
      const ticket = kitSaved ? takeTicket() : undefined;
      const label = kitSaved ? view.copy.backup : copy.saveRecovery;
      const done = kitSaved ? view.copy.backupDone : copy.kitSaved;
      const action = doneAction(view, label, done, async () => {
        if (kitSaved) return downloadFile('backup', view.language, ticket ? message => ownerMessage({ ...message, protectTicket: ticket }) : proof.run);
        const result = await proof.run({ action: 'vault-recovery-kit', protect: true, language: view.language });
        if (result.state !== 'owner_ok') return result;
        protectTicket = (result.value as { protectTicket?: string }).protectTicket;
        return saveKit(result.value as { kit: string; ticket: string });
      }, output, () => {
        if (!sheet.open) return;
        if (kitSaved) backupAt = Date.now();
        else kitSaved = true;
        refresh();
        (steps.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled)') ?? close).focus();
      });
      if (!ticket) proof.watch(action);
      steps.append(...(ticket ? [] : proof.controls), output);
      actions(action);
    }
    refresh();
    sheet.addEventListener('close', () => {
      if (kitSaved !== initial.kitSaved || backupAt !== initial.backupAt) void view.reload();
    }, { once: true });
    return { body: [steps], subtitle: t('Save your recovery kit file and an encrypted copy of your memories.',
      'Speichere die Datei mit deinem Wiederherstellungspaket und eine verschlüsselte Kopie deiner Erinnerungen.'), footer, initialFocus: 'title' };
  }, view.copy.close);
}
