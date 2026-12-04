import { words } from './memory-library-copy';
import { dialog, type OwnerView } from './owner-controls';
import { isBackup, isKit, readKit } from './owner-proof-view';
import { ownerCall, ownerMessage } from './owner-transport';
import { button, element, setLines } from './ui/elements';
import { filePicker } from './ui/file-picker';
import { alert } from './ui/forms';
import { textPair } from './ui/layout';
import { vaultCopy } from './vault-copy';
import { fileBase64 } from './vault-files';

function restoreSheet(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const copy = vaultCopy(view.language);
  dialog(view, view.copy.restore, shell => {
    const output = alert();
    output.classList.add('file-notice');
    // Each file is read as it's chosen: only a bleib backup and a recovery kit get their tick.
    const changed = () => {
      setLines(output, archive.refused ? copy.backup_format : kit.refused ? copy.recovery_kit_format : '');
      open.disabled = !archive.file || !kit.file;
    };
    const archive = filePicker(copy.chooseBackup, '.age', changed, undefined, isBackup);
    const kit = filePicker(copy.chooseKit, '.txt', changed, undefined, isKit);
    const files = element('div', '', 'restore-files');
    files.append(archive.root, kit.root);
    const step = element('div', '', 'stack');
    step.append(files, output);
    const open = button(t('Open Backup', 'Sicherung öffnen'), async () => {
      if (!archive.file || !kit.file) {
        view.report({ state: 'restore_failed' }, output);
        return;
      }
      open.disabled = true;
      const [backup, text] = await Promise.all([fileBase64(archive.file).catch(() => undefined), readKit(kit.file)]);
      const reply = backup && text ? await ownerMessage({ action: 'vault-backup-read', backup, kit: text }) : { state: text ? 'backup_format' : 'recovery_kit_format' };
      open.disabled = false;
      if (!shell.open || !view.report(reply, output)) return;
      const { titles, omitted, revision } = reply.value as { titles: string[]; omitted: number; revision: string };
      const footer = shell.querySelector('.sheet-actions');
      const cancel = footer?.firstElementChild;
      const done = button(t('Done', 'Fertig'), () => shell.close(), true);
      const skipped = omitted ? element('p', t(`${omitted} backup entries will be skipped.`,
        `${omitted} Einträge aus der Sicherung werden übersprungen.`)) : undefined;
      if (!titles.length) {
        step.replaceChildren(element('p', t('This backup has no memories to add.', 'Diese Sicherung enthält keine Erinnerungen zum Hinzufügen.')),
          ...(skipped ? [skipped] : []));
        footer?.replaceChildren(done);
        return;
      }
      const list = element('ul', '');
      for (const title of titles) list.append(element('li', title));
      const save = button(t('Add Memories', 'Erinnerungen hinzufügen'), async () => {
        save.disabled = true;
        const result = await ownerMessage({ action: 'vault-backup-merge', backup, kit: text, revision });
        save.disabled = false;
        if (!shell.open || !view.report(result, output)) return;
        const { id, count } = result.value as { id: string; count: number };
        const undo = button(t('Undo', 'Rückgängig'), async () => {
          if (view.report(await ownerCall({ action: 'undo-import', id }), output)) shell.close();
        });
        step.replaceChildren(element('p', t(`Added ${count} memories.`, `${count} Erinnerungen hinzugefügt.`)), output);
        footer?.replaceChildren(undo, done);
        shell.addEventListener('close', () => void view.reload(), { once: true });
      }, true);
      step.replaceChildren(list, ...(skipped ? [skipped] : []), output);
      footer?.replaceChildren(...(cancel ? [cancel] : []), save);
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
