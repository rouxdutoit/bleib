import { words } from './memory-library-copy';
import { send } from './messages';
import type { OwnerView } from './owner-controls';
import { element } from './ui/elements';
import { listRows, navigationRow, placeholderGroup, rowContent, rowList } from './ui/layout';
import type { WhatsNewEntry } from './whats-new';

// Newest first, one group per version under its own heading, as Apple's release notes read: each change in plain text,
// the version said once. An entry that names a setting opens it.
export async function whatsNewPane(view: OwnerView, open: (route: string) => void) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const reply = await send({ action: 'whats-new-list' });
  const entries = reply.state === 'ready' ? reply.value as WhatsNewEntry[] : [];
  // The pane is titled What's New, so its one group needs no heading of its own.
  if (!entries.length) return [placeholderGroup('', t('Changes to what bleib does by itself will appear here.',
    'Änderungen daran, was bleib von selbst tut, erscheinen hier.'))];
  const groups = new Map<string, HTMLElement>();
  for (const entry of entries) {
    let rows = groups.get(entry.version);
    if (!rows) {
      rows = listRows();
      rows.classList.add('text-rows');
      groups.set(entry.version, rows);
    }
    const label = element('span', '', 'cell-copy');
    const text = element('span', entry.text[view.language], 'whats-new-line');
    text.dir = 'auto';
    label.append(text);
    const route = entry.settings;
    const item = element('li');
    item.append(route ? navigationRow(label, null, () => open(route)) : rowContent(element('div'), null, label));
    rows.append(item);
  }
  return [...groups].map(([version, rows]) => rowList(`Version ${version}`, rows));
}
