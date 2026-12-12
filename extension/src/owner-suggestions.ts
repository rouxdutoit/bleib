import type { AskPreferenceChange } from './ask-preferences';
import { send } from './messages';
import { kindLabels } from './owner-copy';
import { kindSymbol, type OwnerView } from './owner-controls';
import { words } from './memory-library-copy';
import { providers, type Site } from './providers';
import { button, element } from './ui/elements';
import { commandKey, type KeyEquivalent } from './lock-keys';
import { alert, input, switchField } from './ui/forms';
import { addFromBleib } from './tip-catalog';
import { formGroup, listRows, ownerIcon, providerIcon, rowList, textPair } from './ui/layout';
import { removableRow } from './ui/settings-rows';

// L4, Settings → Suggestions: the Tab key's switch and the exceptions the ask's "…" menu added, each removable as in
// Passwords' Never Saved list. Removing an exception is its undo.
type Exclusion = { type: 'site' | 'kind'; id: string; site?: Site; at: number; undo: AskPreferenceChange };
type LearnedExclusion = { type: 'learned'; entry: string; site: Site; title: string; at: number };
type Preferences = { exclusions: Exclusion[]; tabAdds: boolean; askBeforeAdding: boolean };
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

// The browser's own shortcuts page is where a command's key changes; Firefox opens its Add-ons shortcut list.
function changeShortcuts(view: OwnerView) {
  const open = FIREFOX ? (chrome.commands as { openShortcutSettings?: () => Promise<void> }).openShortcutSettings?.bind(chrome.commands)
    : () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  return open ? button(words(view.language, 'Change Shortcuts…', 'Kurzbefehle ändern …'), async () => { await open(); }) : undefined;
}

// Settings → General → Keyboard Shortcuts: each browser command with the key it has today, as System Settings →
// Keyboard → Keyboard Shortcuts lists them, and the browser's page where they change.
export async function keyboardShortcuts(view: OwnerView): Promise<HTMLElement[]> {
  const t = (en: string, de: string) => words(view.language, en, de);
  const [lock, add] = await Promise.all([commandKey('lock', view.language), commandKey('add-details', view.language)]);
  const key = (equivalent?: KeyEquivalent) => element('span', equivalent?.label ?? t('None', 'Keiner'), 'secondary');
  const change = changeShortcuts(view);
  const group = formGroup('', [[textPair(t('Lock bleib', 'bleib sperren')), key(lock)],
    [textPair(addFromBleib(view.language)), key(add)],
    ...change ? [[textPair(t('Browser shortcuts', 'Kurzbefehle im Browser'), t('Your browser keeps them for all your extensions.',
      'Dein Browser verwaltet sie für alle Erweiterungen.')), change] as [HTMLElement, HTMLElement]] : []]);
  group.dataset.keyboard = '';
  return [group];
}

function suggestionSwitch(view: OwnerView, label: string, help: string | undefined, enabled: boolean, output: HTMLElement,
  type: 'tab-adds' | 'ask-before-adding') {
  const toggle = input('', 'checkbox');
  toggle.checked = enabled;
  toggle.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    toggle.disabled = true;
    const result = await send({ action: 'ask-preference-change', change: { type, enabled: toggle.checked } });
    if (result.state !== 'ready') {
      toggle.checked = !toggle.checked;
      view.report(result, output);
    }
    toggle.disabled = false;
  });
  return [textPair(label, help), switchField(label, toggle, false, type === 'ask-before-adding' ? 'regular' : 'mini')] as const;
}

// With no exceptions there is no group and no sentence in its place (System Settings never shows an empty group).
function exceptionsGroup(view: OwnerView, exclusions: readonly (Exclusion | LearnedExclusion)[],
  remove: (item: Exclusion | LearnedExclusion, control: HTMLElement) => Promise<void>) {
  const t = (en: string, de: string) => words(view.language, en, de);
  if (!exclusions.length) {
    const none = element('div');
    none.hidden = true;
    return none;
  }
  const rows = listRows();
  for (const item of exclusions) {
    const learned = item.type === 'learned';
    const name = learned ? item.title : exclusionName(view, item);
    const icon = learned ? providerIcon(providers[item.site].name) : exclusionIcon(item);
    const detail = learned ? t(`Skipped in ${providers[item.site].name}`, `Wird in ${providers[item.site].name} ausgelassen`)
      : t('Not suggested', 'Wird nicht vorgeschlagen');
    const label = learned ? t(`Allow ${name} in ${providers[item.site].name}`, `${name} in ${providers[item.site].name} wieder zulassen`)
      : t(`Remove ${name}`, `${name} entfernen`);
    const row = removableRow(icon, name, detail, label, async () => { await remove(item, row); });
    rows.append(row);
  }
  const group = rowList(t('Exceptions', 'Ausnahmen'), rows);
  group.dataset.exceptions = '';
  return group;
}

function automaticPauseRow(view: OwnerView, expires: number, output: HTMLElement, focus: HTMLElement) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const control = button(t('Resume', 'Fortsetzen'), async () => {
    control.disabled = true;
    const result = await send({ action: 'automatic-resume' });
    if (result.state !== 'ready') {
      view.report(result, output);
      control.disabled = false;
      return;
    }
    focus.focus();
    update(Number(result.value));
    control.disabled = false;
  });
  const row = formGroup('', [[textPair(t('Automatic adding is paused.', 'Das automatische Hinzufügen ist pausiert.')), control]]);
  let timer: ReturnType<typeof setTimeout>;
  function update(until: number) {
    clearTimeout(timer);
    row.hidden = until <= Date.now();
    if (row.hidden) return;
    timer = setTimeout(async () => {
      if (!row.isConnected) return;
      const result = await send({ action: 'automatic-pause' });
      if (row.isConnected) update(result.state === 'ready' ? Number(result.value) : 0);
    }, until - Date.now());
  }
  update(expires);
  return row;
}

export async function suggestionPreferences(view: OwnerView): Promise<HTMLElement[]> {
  const t = (en: string, de: string) => words(view.language, en, de);
  const output = alert();
  const root: HTMLElement[] = [];
  const [reply, learned, pause] = await Promise.all([
    send({ action: 'ask-preferences' }), send({ action: 'suggestion-exclusions' }), send({ action: 'automatic-pause' }),
  ]);
  if (reply.state !== 'ready') {
    const retry = button(t('Try Again', 'Erneut versuchen'), () => view.reload());
    return [formGroup(t('Exceptions', 'Ausnahmen'), [[textPair(t('This setting didn’t load. Try again.',
      'Diese Einstellung wurde nicht geladen. Versuch es noch einmal.')), retry]])];
  }
  let preferences = reply.value as Preferences;
  let learnedItems = learned.state === 'ready' ? learned.value as Omit<LearnedExclusion, 'type'>[] : [];
  const ask = suggestionSwitch(view, t('Ask before adding everyday details', 'Vor dem Hinzufügen von Alltagsangaben fragen'),
    undefined, preferences.askBeforeAdding, output, 'ask-before-adding');
  const tab = suggestionSwitch(view, t('Tab adds suggestions', 'Tab fügt Vorschläge hinzu'),
    t('While a suggestion shows, Tab adds it to your message.', 'Solange ein Vorschlag angezeigt wird, fügt Tab ihn deiner Nachricht hinzu.'),
    preferences.tabAdds, output, 'tab-adds');
  const group = formGroup('', [[...ask], [...tab]]);
  group.dataset.tabAdds = '';
  async function remove(item: Exclusion | LearnedExclusion, row: HTMLElement) {
    const current = root[1]!;
    const position = [...row.parentElement!.children].indexOf(row);
    const result = await send(item.type === 'learned'
      ? { action: 'restore-suggestion', site: item.site, entry: item.entry }
      : { action: 'ask-preference-change', change: item.undo });
    if (result.state !== 'ready') { view.report(result, output); return; }
    if (item.type === 'learned') learnedItems = result.value as typeof learnedItems;
    else preferences = result.value as Preferences;
    const replacement = exceptions();
    current.replaceWith(replacement);
    root[1] = replacement;
    const removes = replacement.querySelectorAll<HTMLElement>('.row-remove');
    (removes[Math.min(position, removes.length - 1)] ?? tab[1].querySelector<HTMLElement>('[role=switch]'))?.focus();
  }
  function exceptions() {
    const entries = [...preferences.exclusions, ...learnedItems.map(item => ({ ...item, type: 'learned' as const }))];
    return exceptionsGroup(view, entries.sort((a, b) => b.at - a.at), remove);
  }
  root.push(group, exceptions());
  if (pause.state === 'ready' && Number(pause.value) > Date.now()) {
    root.push(automaticPauseRow(view, Number(pause.value), output, ask[1].querySelector<HTMLElement>('[role=switch]')!));
  }
  root.push(output);
  return root;
}
