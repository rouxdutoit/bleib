import { words } from './memory-library-copy';
import { dialog, type OwnerView } from './owner-controls';
import { isBackup, isKit, readKit } from './owner-proof-view';
import { ownerMessage } from './owner-transport';
import { showGuidedReview } from './guided-import-view';
import { button, element, setLines } from './ui/elements';
import { filePicker } from './ui/file-picker';
import { alert } from './ui/forms';
import { textPair } from './ui/layout';
import { vaultCopy } from './vault-copy';
import { fileBase64 } from './vault-files';

// Restore starts here (journey C P1-7, Migration Assistant): choose the encrypted backup and its recovery kit, bleib
// opens and checks them on this device, then the same review as an import shows what the backup adds, with Replace on
// any memory that differs. Nothing here is removed, and the save keeps its Undo.
function restoreSheet(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const copy = vaultCopy(view.language);
  dialog(view, view.copy.restore, shell => {
    const output = alert();
    output.classList.add('file-notice');
    // Each file is read as it's chosen: only a bleib backup and a recovery kit get their tick.
    const changed = () => {
      setLines(output, archive.refused ? copy.notBackup : kit.refused ? copy.notKit : '');
      open.disabled = !archive.file || !kit.file;
    };
    const archive = filePicker(copy.chooseBackup, '.age', changed, undefined, isBackup);
    const kit = filePicker(copy.chooseKit, '.txt', changed, undefined, isKit);
    const files = element('div', '', 'restore-files');
    files.append(archive.root, kit.root);
    const step = element('div', '', 'stack');
    step.append(files, output);
    const open = button(t('Open Backup', 'Sicherung öffnen'), async () => {
      if (!archive.file || !kit.file || archive.file.size > 32 * 1024 ** 2) {
        view.report({ state: 'restore_failed' }, output);
        return;
      }
      open.disabled = true;
      const [backup, text] = await Promise.all([fileBase64(archive.file).catch(() => undefined), readKit(kit.file)]);
      const reply = backup && text ? await ownerMessage({ action: 'vault-backup-read', backup, kit: text }) : { state: 'restore_failed' };
      open.disabled = false;
      if (!shell.open || !view.report(reply, output)) return;
      const { facts, private: kept } = reply.value as { facts: string[]; private: number[] };
      const footer = shell.querySelector('.sheet-actions');
      const cancel = footer?.firstElementChild;
      const done = button(t('Done', 'Fertig'), () => shell.close(), true);
      if (!facts.length) {
        step.replaceChildren(element('p', t('This backup has no memories to add.', 'Diese Sicherung enthält keine Erinnerungen zum Hinzufügen.')));
        footer?.replaceChildren(done);
        return;
      }
      // The sheet's body becomes the review in place: one sheet at a time.
      await showGuidedReview(view, step, 'bleib', facts, {
        private: kept,
        primary: control => footer?.replaceChildren(...(cancel ? [cancel] : []), control),
        saved() {
          footer?.replaceChildren(done);
          shell.addEventListener('close', () => void view.reload(), { once: true });
        },
      });
    }, true);
    open.disabled = true;
    return { subtitle: t('Choose an encrypted backup and its recovery kit. bleib checks them on this device and adds what isn’t here yet.',
      'Wähle eine verschlüsselte Sicherung und ihr Wiederherstellungspaket. bleib prüft beides auf diesem Gerät und fügt hinzu, was noch fehlt.'),
    body: [step], primary: open };
  });
}

// Backup and Recovery's last row says what it does and starts it.
export function restoreRow(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const start = button(t('Restore from Backup…', 'Aus Sicherung wiederherstellen …'), () => restoreSheet(view));
  start.setAttribute('aria-haspopup', 'dialog');
  return [textPair(t('Restore memories from a backup', 'Erinnerungen aus einer Sicherung wiederherstellen'),
    t('Adds what isn’t in your bleib yet.', 'Fügt hinzu, was noch nicht in deinem bleib ist.')), start] as const;
}
