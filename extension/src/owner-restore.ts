import { libraryChanged } from './guided-import-view';
import { words } from './memory-library-copy';
import { dialog, type OwnerView } from './owner-controls';
import { isBackup, isKit, readKit } from './owner-proof-view';
import { ownerCall, ownerMessage } from './owner-transport';
import { offerOwnerUndo } from './owner-undo';
import { button, element, setLines } from './ui/elements';
import { filePicker } from './ui/file-picker';
import { alert } from './ui/forms';
import { formGroup, successTell, textPair } from './ui/layout';
import { vaultCopy } from './vault-copy';
import { fileBase64 } from './vault-files';

type RestoreMerge = { id: string; count: number };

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
      const { titles, omitted, revision, count = titles.length } = reply.value as { titles: string[]; omitted: number; revision: string; count?: number };
      const footer = shell.querySelector('.sheet-actions');
      const cancel = footer?.querySelector('button');
      // Entries already in this bleib, and older versions of a memory, aren't added twice.
      const skipped = omitted ? element('p', omitted === 1
        ? t('One entry is already in your bleib.', 'Ein Eintrag ist schon in deinem bleib.')
        : t(`${omitted} entries are already in your bleib.`, `${omitted} Einträge sind schon in deinem bleib.`)) : undefined;
      if (!titles.length) {
        shell.close();
        view.banner(t('This backup has no memories to add.', 'Diese Sicherung enthält keine Erinnerungen zum Hinzufügen.'),
          ...(skipped ? [skipped] : []));
        return;
      }
      const list = element('ul', '');
      for (const title of titles) list.append(element('li', title));
      if (count > titles.length) list.append(element('li', t(`and ${count - titles.length} more`, `und ${count - titles.length} weitere`), 'secondary'));
      let saving = false;
      shell.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
      const save = button(t('Add Memories', 'Erinnerungen hinzufügen'), async () => {
        saving = true;
        if (cancel) cancel.disabled = true;
        try {
          const result = await ownerMessage({ action: 'vault-backup-merge', backup, kit: text, revision });
          if (!shell.open || !view.report(result, output)) return;
          const { id, count } = result.value as RestoreMerge;
          // One Undo: the window's own (⌘Z), for the merge token's ten minutes, like every other change.
          offerOwnerUndo(view, async current => {
            if (!current.report(await ownerCall({ action: 'undo-import', id }))) return false;
            libraryChanged();
            current.banner(...successTell(t('Restore undone.', 'Wiederherstellung rückgängig gemacht.')));
            return true;
          });
          shell.close();
          libraryChanged();
          const message = count === 1 ? t('Added one memory.', 'Eine Erinnerung hinzugefügt.')
            : t(`Added ${count} memories.`, `${count} Erinnerungen hinzugefügt.`);
          view.banner(...successTell(message));
        } finally {
          saving = false;
          if (cancel) cancel.disabled = false;
        }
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

export function restoreGroup(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const start = button(t('Restore from Backup…', 'Aus Sicherung wiederherstellen …'), () => restoreSheet(view));
  start.setAttribute('aria-haspopup', 'dialog');
  return formGroup(t('Restore', 'Wiederherstellen'), [[
    textPair(t('Restore memories from a backup', 'Erinnerungen aus einer Sicherung wiederherstellen'),
      t('Adds what isn’t in your bleib yet.', 'Fügt hinzu, was noch nicht in deinem bleib ist.')), start,
  ]]);
}
