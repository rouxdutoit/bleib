import { words } from './memory-library-copy';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { readableExportNote, requestReadableExport, type ReadableFormat } from './readable-export';
import { button, element } from './ui/elements';
import { dialog, type OwnerView } from './owner-controls';
import { alert, field, select } from './ui/forms';
import { successTell, textPair } from './ui/layout';
import { saveFile } from './vault-files';
import type { VaultStatus } from './vault-onboarding';

// L1, as Passwords' File → Export All Passwords…: the format and fresh proof, then one Save panel per file (Markdown
// first). A task with fields is a sheet, as Back Up Automatically and Save Recovery Kit are; the warning that the file
// is readable by anyone is its caution line.
const formats: Record<string, ReadableFormat[]> = { both: ['markdown', 'json'], markdown: ['markdown'], json: ['json'] };

function exportSheet(view: OwnerView, vault?: VaultStatus) {
  const t = (en: string, de: string) => words(view.language, en, de);
  dialog(view, t('Export a readable copy', 'Lesbare Kopie exportieren'), shell => {
    const format = select([['both', t('Markdown and JSON', 'Markdown und JSON')], ['markdown', 'Markdown (.md)'],
      ['json', 'JSON (.json)']], 'both');
    const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
    const output = alert();
    const save = button(t('Export…', 'Exportieren …'), async () => {
      const result = await requestReadableExport(proof.run, view.language, formats[format.value] ?? formats.both!);
      if (!view.report(result, output) || !result.files) return;
      for (const file of result.files) {
        const saved = await saveFile(file.name, file.blob);
        if (!view.report(saved, output)) return;
      }
      shell.close();
      // Founder voice (decision 4), suggested in lessons-ui-todo L1; the founder confirms the final line.
      view.banner(...successTell(t('Exported. It’s readable, so keep it somewhere safe.',
        'Exportiert. Die Kopie ist lesbar, bewahre sie sicher auf.')));
    }, true);
    proof.watch(save);
    const caution = element('p', readableExportNote[view.language], 'secondary');
    return { body: [caution, field(t('Format', 'Format'), format), ...proof.controls, output], primary: save };
  });
}

// The row under the encrypted backup in Backup and Recovery.
export function readableExportRow(view: OwnerView, vault?: VaultStatus) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const open = button(t('Export Readable Copy…', 'Lesbare Kopie exportieren …'), () => exportSheet(view, vault));
  open.setAttribute('aria-haspopup', 'dialog');
  return [textPair(t('Readable copy', 'Lesbare Kopie'), t('Markdown and JSON you can open anywhere. Not encrypted.',
    'Markdown und JSON, die du überall öffnen kannst. Nicht verschlüsselt.')), open] as const;
}
