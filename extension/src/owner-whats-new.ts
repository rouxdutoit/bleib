import { words } from './memory-library-copy';
import { send } from './messages';
import type { OwnerView } from './owner-controls';
import { actions, button, element } from './ui/elements';
import { listRows, navigationRow, notification, placeholderGroup, rowContent, rowList } from './ui/layout';
import type { WhatsNewEntry } from './whats-new';

// L10: after an update that changes a default or adds something bleib does by itself, the owner window tells it once
// at the top centre (one BleibCard, decision 10), and Settings → About → What's New keeps every entry.
type Language = 'en' | 'de';

// `route` is an owner window route such as settings/suggestions.
export async function showWhatsNew(language: Language, show: (card: HTMLElement) => void, open: (route: string) => void) {
  const reply = await send({ action: 'whats-new' });
  if (reply.state !== 'ready') return;
  const entry = reply.value as WhatsNewEntry;
  const route = entry.settings;
  const line = element('p', entry.text[language]);
  line.dir = 'auto';
  const settings = route ? [actions(button(words(language, 'Settings', 'Einstellungen'), () => open(route), true))] : [];
  show(notification(words(language, 'What’s new in bleib', 'Neu in bleib'), line, ...settings));
  // Retired as soon as it shows, so the popup and other windows never repeat it.
  await send({ action: 'whats-new-dismiss', id: entry.id });
}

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
