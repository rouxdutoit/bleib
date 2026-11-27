import type { AskPreferenceChange } from './ask-preferences';
import { send, type Reply } from './messages';
import { kindLabels } from './owner-copy';
import { kindSymbol, type OwnerView } from './owner-controls';
import { words } from './memory-library-copy';
import { providers, type Site } from './providers';
import { button, element } from './ui/elements';
import { commandKey, type KeyEquivalent } from './lock-keys';
import { alert, input, switchField } from './ui/forms';
import { formGroup, listRows, ownerIcon, placeholderGroup, providerIcon, rowList, textPair } from './ui/layout';
import { removableRow } from './ui/settings-rows';

// L4, Settings → Suggestions: the Tab key's switch and the exceptions the ask's "…" menu added, each removable as in
// Passwords' Never Saved list. Removing an exception is its undo.
type Exclusion = { type: 'site' | 'kind'; id: string; site?: Site; at: number; undo: AskPreferenceChange };
type Preferences = { exclusions: Exclusion[]; tabAdds: boolean };
type Kind = keyof typeof kindLabels;

const isKind = (kind: string): kind is Kind => Object.hasOwn(kindLabels, kind);

function exclusionName(view: OwnerView, item: Exclusion) {
  // A site row names the exact host it applies to, never an alias.
  if (item.type === 'site') return item.id;
  return isKind(item.id) ? kindLabels[item.id][view.language === 'de' ? 1 : 0] : item.id;
}

function exclusionIcon(item: Exclusion) {
  if (item.type === 'site') return item.site ? providerIcon(providers[item.site].name) : ownerIcon('forum');
  return ownerIcon(isKind(item.id) ? kindSymbol(item.id) : 'tune');
}

type Keys = { lock?: KeyEquivalent; add?: KeyEquivalent };

// The browser's own shortcuts page is where a command's key changes; Firefox opens its Add-ons shortcut list.
function changeShortcuts(view: OwnerView) {
  const open = FIREFOX ? (chrome.commands as { openShortcutSettings?: () => Promise<void> }).openShortcutSettings?.bind(chrome.commands)
    : () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  return open ? button(words(view.language, 'Change Shortcuts…', 'Kurzbefehle ändern …'), async () => { await open(); }) : undefined;
}

// Each browser command with the key it has today, as System Settings → Keyboard Shortcuts lists them.
function shortcutRows(view: OwnerView, keys: Keys): [HTMLElement, HTMLElement][] {
  const t = (en: string, de: string) => words(view.language, en, de);
  const key = (equivalent?: KeyEquivalent) => element('span', equivalent?.label ?? t('None', 'Keiner'), 'secondary');
  const change = changeShortcuts(view);
  return [[textPair(t('Lock bleib', 'bleib sperren')), key(keys.lock)],
    [textPair(t('Add Suggested Details', 'Vorgeschlagene Angaben hinzufügen')), key(keys.add)],
    ...change ? [[textPair(t('Keyboard Shortcuts', 'Tastaturkurzbefehle'), t('Your browser keeps them for all your extensions.',
      'Dein Browser verwaltet sie für alle Erweiterungen.')), change] as [HTMLElement, HTMLElement]] : []];
}

function tabGroup(view: OwnerView, enabled: boolean, output: HTMLElement, keys: Keys) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const label = t('Tab Adds Suggestions', 'Tab fügt Vorschläge hinzu');
  const toggle = input('', 'checkbox');
  toggle.checked = enabled;
  toggle.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    toggle.disabled = true;
    const result = await send({ action: 'ask-preference-change', change: { type: 'tab-adds', enabled: toggle.checked } });
    if (result.state !== 'ready') {
      toggle.checked = !toggle.checked;
      view.report(result, output);
    }
    toggle.disabled = false;
  });
  const group = formGroup(t('Keyboard', 'Tastatur'), [[textPair(label, t('While a suggestion shows, Tab adds it to your message.',
    'Solange ein Vorschlag angezeigt wird, fügt Tab ihn deiner Nachricht hinzu.')), switchField(label, toggle, false)],
  ...shortcutRows(view, keys)]);
  group.dataset.keyboard = '';
  return group;
}

function exceptionsGroup(view: OwnerView, exclusions: readonly Exclusion[], output: HTMLElement, changed: (reply: Reply) => void) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const title = t('Exceptions', 'Ausnahmen');
  if (!exclusions.length) return placeholderGroup(title, t('bleib suggests on every AI and for every kind.', 'bleib macht auf jeder KI und für jede Art Vorschläge.'));
  const rows = listRows();
  for (const item of exclusions) {
    const name = exclusionName(view, item);
    rows.append(removableRow(exclusionIcon(item), name, t('Not suggested', 'Wird nicht vorgeschlagen'),
      t(`Remove ${name}`, `${name} entfernen`), async () => {
        const result = await send({ action: 'ask-preference-change', change: item.undo });
        if (result.state === 'ready') changed(result);
        else view.report(result, output);
      }));
  }
  const group = rowList(title, rows);
  group.dataset.exceptions = '';
  return group;
}

export async function suggestionPreferences(view: OwnerView): Promise<HTMLElement[]> {
  const t = (en: string, de: string) => words(view.language, en, de);
  const output = alert();
  const root: HTMLElement[] = [];
  const reply = await send({ action: 'ask-preferences' });
  if (reply.state !== 'ready') {
    const retry = button(t('Try Again', 'Erneut versuchen'), () => view.reload());
    return [formGroup(t('Exceptions', 'Ausnahmen'), [[textPair(t('This setting didn’t load. Try again.',
      'Diese Einstellung wurde nicht geladen. Versuch es noch einmal.')), retry]])];
  }
  const preferences = reply.value as Preferences;
  // After a removal the list redraws in place, and focus moves to the next row's − or, with none left, the heading.
  const show = (next: Reply, position = 0) => {
    const current = root[1]!;
    const replacement = exceptionsGroup(view, (next.value as Preferences).exclusions, output, result => show(result, positionOf(current)));
    current.replaceWith(replacement);
    root[1] = replacement;
    const removes = replacement.querySelectorAll<HTMLElement>('.row-remove');
    const focus = removes[Math.min(position, removes.length - 1)] ?? replacement.querySelector<HTMLElement>('.group-heading');
    if (focus && !focus.matches('button')) focus.tabIndex = -1;
    focus?.focus();
  };
  const positionOf = (group: HTMLElement) =>
    Math.max(0, [...group.querySelectorAll('.row-remove')].indexOf(document.activeElement as Element));
  const [lock, add] = await Promise.all([commandKey('lock'), commandKey('add-details')]);
  root.push(tabGroup(view, preferences.tabAdds, output, { lock, add }));
  root.push(exceptionsGroup(view, preferences.exclusions, output, result => show(result, positionOf(root[1]!))));
  root.push(output);
  return root;
}
