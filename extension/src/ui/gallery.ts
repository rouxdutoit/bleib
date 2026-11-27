import { emptyTipState, resetTips, showTip, useTipStore, type TipRule } from './tips';
import { copyPill } from './copy-pill';
import { cardPills, pillRemove } from './bleib-card';
import { selectionList, splitView } from './split-view';
import { actions, button, element, iconButton, link, quietButton } from './elements';
import { complete, completeButton } from './button-state';
import { confirmEditedMemory, showChatSheet, showDialog } from './dialog';
import { askButton, chatAsk, composerUse } from './chat-ask';
import { chatComposer } from './chat-composer';
import { filePicker } from './file-picker';
import { alert, editablePill, field, inlineProgress, input, password, progress, radioGroup, searchField, categoryPill, select, switchField, symbolPill } from './forms';
import { ownerSymbol } from './owner-symbols';
import { closeGlyph, materialSymbol, plusGlyph, type SymbolName } from './icons';
import { brandLockup } from './brand';
import { chatPanel, detailHeading, disclosureRow, emptyState, groupFooter, listRows, lockedValue, nudgeRow, ownerIcon, ownerToolbar, panel, placeholderRow, rowContent, rowList,
  showMoment, status, successMoment, textPair, windowLayout } from './layout';
import { popoverButton } from './popover';
import { focusQuietly } from './focus';
import { receiptPopover } from './receipt-popover';
import { comparison } from './comparison';
import { guideOutline, placeGuideOutline } from './position';
import { contextMenu, menuButton } from './menu';
import { pillShelf } from './pill-shelf';

const german = new URLSearchParams(location.search).get('language') === 'de';
const text = (en: string, de: string) => german ? de : en;
document.documentElement.lang = german ? 'de' : 'en';
const app = document.querySelector<HTMLElement>('#app')!;
const toolbar = element('header', '', 'app-header');
const brand = element('div', '', 'owner-logo');
brand.append(brandLockup());
toolbar.append(brand, link(german ? 'English' : 'Deutsch', german ? '?' : '?language=de'));
const content = element('div', '', 'workspace gallery-grid');
const nav = element('nav', '', 'owner-nav');
nav.setAttribute('aria-label', text('Component groups', 'Komponenten'));
const title = element('h1', text('Component gallery', 'Komponentenübersicht'));
title.classList.add('gallery-title');
content.append(title);

function group(id: string, name: string, ...children: HTMLElement[]) {
  const headings = element('h2', name);
  const section = panel(headings, ...children);
  section.id = id;
  content.append(section);
  nav.append(link(name, '#' + id));
}

function buttonStates() {
  const prominent = button(text('Continue', 'Fortfahren'), () => prominent.focus(), true);
  const bordered = button(text('Options', 'Optionen'), () => bordered.focus());
  const plain = button(text('Cancel', 'Abbrechen'), () => plain.focus());
  plain.classList.add('plain');
  const disabled = button(text('Unavailable', 'Nicht verfügbar'), () => {});
  disabled.disabled = true;
  const loading = button(text('Saving…', 'Wird gespeichert …'), () => {});
  loading.setAttribute('aria-busy', 'true');
  const save = completeButton(text('Save', 'Speichern'), text('Saved', 'Gespeichert'), async () => complete(save));
  const done = completeButton(text('Add', 'Einfügen'), text('Added', 'Eingefügt'), async () => {});
  complete(done);
  const reference = actions(
    button(text('Add', 'Hinzufügen'), () => {}, true),
    button(text('Always Add', 'Immer hinzufügen'), () => {}, true),
    button(text('Undo', 'Rückgängig'), () => {}),
  );
  reference.id = 'button-reference';
  return [actions(bordered, prominent), actions(plain, disabled, loading), actions(save, done, quietButton(text('Undo', 'Rückgängig'), () => {})), reference];
}

function formStates() {
  const toggle = input('', 'checkbox');
  toggle.checked = true;
  const primary = input('', 'checkbox');
  primary.checked = true;
  const disabledToggle = input('', 'checkbox');
  disabledToggle.checked = disabledToggle.disabled = true;
  const selectField = select([['system', text('System language', 'Systemsprache')], ['en', 'English'], ['de', 'Deutsch']], 'system');
  const invalid = input(text('Example', 'Beispiel'));
  invalid.setAttribute('aria-invalid', 'true');
  const message = alert();
  message.textContent = text('Enter a longer name.', 'Gib einen längeren Namen ein.');
  return [
    field(text('Name', 'Name'), input()), field(text('Passphrase', 'Passphrase'), password()),
    searchField(text('Search memories', 'Erinnerungen suchen')).root,
    switchField(text('Automatic backup', 'Automatische Sicherung'), primary, true, 'regular'),
    field(text('Automatic', 'Automatisch'), toggle), field(text('Language', 'Sprache'), selectField),
    field(text('Private', 'Privat'), input('', 'checkbox')),
    field(text('Always private', 'Immer privat'), disabledToggle),
    field(text('Show receipts', 'Belege anzeigen'), input('', 'checkbox'), 'checkbox'),
    radioGroup(text('Show', 'Anzeigen'), 'show', [['all', text('All', 'Alle')], ['private', text('Private', 'Privat')]]),
    radioGroup(text('When', 'Zeitraum'), 'when', [['week', text('This week', 'Diese Woche')], ['all', text('All time', 'Gesamt')]], true),
    field(text('Long name', 'Langer Name'), invalid), message,
  ];
}

function menuStates() {
  const output = status();
  const options = menuButton(text('Other Options', 'Weitere Optionen'), [
    { label: text('Selected Group', 'Ausgewählte Gruppe'), checked: true, run: () => { output.textContent = text('Selected.', 'Ausgewählt.'); } },
    { label: text('Travel', 'Reisen'), checked: false, run: () => { output.textContent = text('Travel selected.', 'Reisen ausgewählt.'); } },
    'separator',
    { label: text('Lock', 'Sperren'), shortcut: { label: '⌃⌘L', keys: 'Control+Meta+L' }, run: () => { output.textContent = text('Locked.', 'Gesperrt.'); } },
    { label: text('Unavailable', 'Nicht verfügbar'), disabled: true, run: () => {} },
    { label: text('Delete…', 'Löschen …'), destructive: true, run: () => { output.textContent = text('Delete selected.', 'Löschen gewählt.'); } },
  ]);
  contextMenu(options.trigger, source => options.open(false, source));
  const hint = element('p', text('Right-click Other Options to open its context menu.', 'Öffne das Kontextmenü mit einem Rechtsklick auf Weitere Optionen.'));
  const popover = popoverButton(text('About Receipts', 'Über Belege'), [
    element('p', text('A receipt shows what an AI received.', 'Im Beleg steht, was eine KI erhalten hat.')),
  ]);
  return [options.root, hint, output, popover];
}

function sheetStates() {
  const cancel = text('Cancel', 'Abbrechen');
  const chooser = filePicker(text('Choose Recovery Kit…', 'Wiederherstellungspaket auswählen …'), '.txt');
  const sheet = button(text('Open Sheet', 'Dialog öffnen'), () => {
    showDialog(content, text('Open Your bleib', 'Dein bleib öffnen'), dialog => ({
      body: [element('p', text('Choose your recovery kit.', 'Wähle dein Wiederherstellungspaket.')), chooser.root],
      primary: button(text('Done', 'Fertig'), () => dialog.close(), true),
    }), cancel);
  });
  const destructive = button(text('Show Alert', 'Warnung anzeigen'), () => {
    const dialog = showDialog(content, text('Delete this memory?', 'Diese Erinnerung löschen?'), shell => {
      const remove = button(text('Delete', 'Löschen'), () => shell.close());
      remove.classList.add('destructive');
      return { body: [element('p', text('This removes one memory.', 'Damit löschst du eine Erinnerung.'))], primary: remove };
    }, cancel);
    dialog.classList.add('alert-panel');
  });
  const chat = button(text('Open Composer', 'Eingabe öffnen'), () => {
    const reply = status();
    const more = menuButton('', [{ label: text('Add a Working Rule…', 'Arbeitsregel hinzufügen …'), run() {} }],
      text('More', 'Mehr'), 'add');
    const composer = chatComposer(text('Tell bleib something about you…', 'Erzähl bleib etwas über dich …'),
      text('Send', 'Senden'), async value => { reply.textContent = value; composer.clear(); }, undefined, more.root);
    const dialog = showChatSheet(content, text('Tell bleib', 'Erzähl bleib'), text('Done', 'Fertig'),
      [reply, composer.form], () => {});
    dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.close(); });
  });
  const dirty = button(text('Unsaved Memory', 'Ungespeicherte Erinnerung'), async () => {
    await confirmEditedMemory(content, {
      title: text('Save your changes?', 'Deine Änderungen speichern?'),
      detail: text('You changed this memory.', 'Du hast diese Erinnerung geändert.'),
      keep: text('Keep Editing', 'Weiter bearbeiten'),
      discard: text('Discard Changes', 'Änderungen verwerfen'),
      save: text('Save', 'Speichern'),
    }, async () => true);
  });
  // A founder success moment in a sheet, and the one-time window moment that leaves on the first click or key.
  const moment = button(text('Show Success Moment', 'Erfolgsmoment zeigen'), () => {
    showMoment(document.body, text('That’s it.', 'Das war’s.'), text('Your bleib is yours, and only yours.', 'Dein bleib gehört dir, nur dir.'));
  });
  // Focus bleib moves on load answers Return without a ring until the keyboard is used.
  const quiet = button(text('Default Button', 'Standardtaste'), () => {});
  const focusQuiet = button(text('Focus Quietly', 'Leise fokussieren'), () => focusQuietly(quiet));
  return [actions(sheet, destructive, chat, dirty, moment), successMoment(text('Backed up.', 'Gesichert.'),
    text('Lose the laptop, keep the memories.', 'Laptop weg, Erinnerungen da.')), actions(focusQuiet, quiet)];
}

function displayStates() {
  const rows = element('div', '', 'group-rows');
  const row = disclosureRow(textPair(text('Opening your bleib', 'So öffnest du dein bleib'), 'Passphrase'), ownerSymbol('unlockMethods'));
  rows.append(rowContent(element('div'), ownerSymbol('language'), textPair(text('Language', 'Sprache'))),
    rowContent(element('div'), ownerIcon('favorite'), textPair(text('Private', 'Privat')), lockedValue(text('Always private', 'Immer privat'))));
  row.append(element('p', text('Change in Settings.', 'Ändere das in den Einstellungen.'), 'disclosure-body'));
  rows.append(row);
  const summary = listRows();
  summary.classList.add('text-rows');
  const summaryRow = element('li');
  const commands = element('span', '', 'row-accessory');
  commands.append(iconButton(text('Edit answer', 'Antwort bearbeiten'), materialSymbol('edit'), () => {}),
    iconButton(text('Remove answer', 'Antwort entfernen'), closeGlyph(), () => {}));
  summaryRow.append(rowContent(element('div'), null, textPair(text('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')), commands));
  summary.append(summaryRow);
  const detail = symbolPill(text('Aisle seat', 'Gangplatz'), 'flight');
  pillRemove(detail, text('Undo', 'Rückgängig'), () => { detail.closest('li')?.remove(); });
  const banner = chatPanel(text('Saved to bleib', 'In bleib gespeichert'), cardPills(detail));
  banner.classList.add('notification');
  // The compact add ask (Safari AutoFill): no trailing ×; the last pill's × dismisses it, as Escape does.
  const ask = chatAsk(text('Add to your message?', 'Zum Entwurf hinzufügen?'), undefined, () => { ask.row.hidden = true; });
  ask.row.setAttribute('aria-description', text('Remove to dismiss.', 'Zum Schließen entfernen.'));
  const example = symbolPill(text('Aisle seat', 'Gangplatz'), 'flight');
  pillRemove(example, text('Leave out Aisle seat', 'Gangplatz weglassen'), () => { ask.row.hidden = true; });
  ask.info.append(cardPills(example));
  ask.addAction(askButton(text('Add', 'Hinzufügen'), () => { ask.row.hidden = true; }, true));
  const receipt = receiptPopover({
    button: text('View Receipt', 'Beleg ansehen'), title: text('Added for ChatGPT', 'Für ChatGPT hinzugefügt'),
    loading: text('Opening receipt…', 'Beleg wird geöffnet …'),
    unavailable: text('Open Activity to see this receipt.', 'Öffne deine Aktivitäten, um den Beleg zu sehen.'),
    state: text('Added to your draft', 'In deinen Entwurf eingefügt'),
    exact: text('What Was Added', 'Was hinzugefügt wurde'), activity: text('Open Activity', 'Aktivitäten öffnen'),
  }, async () => ({ destination: 'ChatGPT', date: '09:12', why: text('Trip planning → seat on a plane', 'Reiseplanung → Sitzplatz im Flugzeug'),
    pills: [symbolPill(text('Aisle seat', 'Gangplatz'), 'flight')] }),
  async () => text('About me: aisle seats', 'Über mich: einen Gangplatz'), async () => {});
  const backDemo = detailHeading(text('Backup and Recovery', 'Sicherung und Wiederherstellung'), {
      label: text('Back to Settings', 'Zurück zu den Einstellungen'), run() {},
    });
  const exampleTitle = backDemo.querySelector('h1');
  if (exampleTitle) exampleTitle.setAttribute('role', 'presentation');
  const toolbar = ownerToolbar(text('Settings', 'Einstellungen'), element('div'));
  toolbar.querySelector('h1')?.setAttribute('role', 'presentation');
  const pair = comparison([
    { label: text('Earlier', 'Früher'), text: text('I am vegetarian.', 'Ich esse vegetarisch.') },
    { label: text('Most Recent', 'Zuletzt'), text: text('I eat fish now.', 'Ich esse jetzt Fisch.') },
  ]);
  const appCommand = copyPill('npx @bleib/wallet connect claude-desktop --browser chrome --extension-id nnipflgljfkimiemoooapbdcldpidiep', {
    copy: text('Copy', 'Kopieren'), copied: text('Copied', 'Kopiert'),
    failed: text('Couldn’t copy the command.', 'Befehl konnte nicht kopiert werden.'),
  });
  const placeholder = listRows();
  const emptyRow = element('li');
  emptyRow.append(placeholderRow(text('Connected AIs will appear here.', 'Verbundene KIs erscheinen hier.')));
  placeholder.append(emptyRow);
  const emptyGroup = rowList(text('Connected AIs', 'Verbundene KIs'), placeholder);
  emptyGroup.append(groupFooter(text('bleib asks before any AI sees something private.', 'bleib fragt, bevor eine KI etwas Privates sieht.')));
  const nudge = nudgeRow(text('Duplicate memories', 'Doppelte Erinnerungen'), button(text('Review', 'Prüfen'), () => {}));
  const learned = chatPanel(text('Make it a working rule?', 'Als Arbeitsregel merken?'),
    cardPills(editablePill(text('Use plain words.', 'Schreib verständlich.'), text('Suggested rule', 'Vorgeschlagene Regel'), 180)));
  const use = composerUse(text('Use from bleib', 'Aus bleib einfügen'), 'Alt+Shift+U', () => {});
  // The before-you-send row: a warning symbol, Replace and ×, with the rarer answers in the 24 px … menu.
  const guard = chatAsk(text('Possible API key', 'Möglicher API-Schlüssel'), text('Not Now', 'Jetzt nicht'),
    () => { guard.row.hidden = true; }, true, materialSymbol('warning'));
  guard.addAction(menuButton('', [{ label: text('Not a Secret', 'Nicht geheim'), run() {} },
    { label: text('Send Anyway', 'Trotzdem senden'), run() {} }], text('More options', 'Weitere Optionen'), 'more').root);
  guard.addAction(askButton(text('Replace', 'Ersetzen'), () => {}, true));
  return [toolbar, backDemo, appCommand, rowList(text('Settings', 'Einstellungen'), rows), rowList(text('Your answers', 'Deine Antworten'), summary), emptyGroup, nudge, banner, learned, ask.row, guard.row, use, receipt, pair,
    emptyState(text('No matching memories.', 'Keine passenden Erinnerungen.')),
    inlineProgress(text('Importing…', 'Wird importiert …')), progress(text('Battery', 'Batterie'), 0.65),
  ];
}

// Your bleib's list toolbar: macOS 27 search, View and New, then the counted category shelf that scrolls.
function libraryToolbar(direction: 'ltr' | 'rtl' = 'ltr', initial = 'all') {
  const search = searchField(text('Search memories', 'Erinnerungen suchen'), 120, text('Clear search', 'Suche leeren'));
  const view = menuButton(text('View', 'Ansicht'), [
    { heading: text('Sort by', 'Sortieren nach') },
    { label: text('Recently Added', 'Zuletzt hinzugefügt'), checked: true, run() {} },
    { label: text('Name', 'Name'), checked: false, run() {} },
  ], text('Sort and view', 'Sortierung und Ansicht'), 'form');
  const add = iconButton(text('New memory', 'Neue Erinnerung'), plusGlyph(), () => {});
  add.classList.add('memory-add');
  const tools = actions(search.root, view.root, add);
  tools.classList.add('memory-column-toolbar');
  const shelf = pillShelf({ group: text('Category', 'Kategorie'), previous: text('Previous Categories', 'Vorherige Kategorien'),
    next: text('More Categories', 'Weitere Kategorien') });
  const categories: [string, string, number, SymbolName?][] = [
    ['all', text('All', 'Alle'), 24], ['activities', text('Activities', 'Aktivitäten'), 2, 'directions_run'],
    ['food', text('Food', 'Essen'), 5, 'restaurant'], ['health', text('Health', 'Gesundheit'), 1, 'favorite'],
    ['preferences', text('Preferences', 'Vorlieben'), 7, 'tune'], ['private', text('Private', 'Privat'), 3, 'lock'],
    ['travel', text('Travel', 'Reisen'), 4, 'flight'], ['work', text('Work', 'Arbeit'), 2, 'work'],
    ['working-rules', text('How AIs should work with me', 'Wie KIs mit mir arbeiten sollen'), 3, 'checklist'],
  ];
  let selected = initial;
  const render = () => shelf.show(categories.map(([value, label, count, symbol]) => {
    const pill = categoryPill(label, count, value === selected, () => { selected = value; render(); }, symbol);
    pill.dataset.category = value;
    return pill;
  }), selected);
  render();
  const header = element('div', '', 'memory-list-header');
  header.append(tools, shelf.root);
  const column = element('div', '', 'gallery-column');
  column.dir = direction;
  column.dataset.sample = direction === 'rtl' ? 'library-toolbar-rtl' : 'library-toolbar';
  column.append(header);
  return column;
}

function splitStates() {
  const split = splitView(text('Example list', 'Beispielliste'), text('Example detail', 'Beispieldetails'));
  const pills = pillShelf({ group: text('Category', 'Kategorie'), previous: text('Previous Categories', 'Vorherige Kategorien'),
    next: text('More Categories', 'Weitere Kategorien') });
  pills.show([categoryPill(text('All', 'Alle'), 1, false, () => {}), categoryPill(text('Food', 'Essen'), 1, true, () => {}, 'restaurant')], 'food');
  const name = text('I like tea.', 'Ich mag Tee.');
  const heading = element('h2', name, 'memory-detail-title');
  const select = () => {
    choice.setAttribute('aria-pressed', 'true');
    split.showDetail(true);
    split.detail.replaceChildren(heading);
  };
  const list = selectionList(select, select);
  const choice = button('', select);
  choice.classList.add('memory-choice');
  choice.setAttribute('aria-pressed', 'false');
  const row = element('li', '', 'memory-row');
  row.append(rowContent(choice, ownerIcon('restaurant'), textPair(name)));
  list.append(row);
  split.list.append(pills.root, list);
  split.detail.append(emptyState(text('Select a memory', 'Wähle eine Erinnerung')));
  return split.root;
}

// The gallery keeps tip state in memory so every visit shows both presentations.
function tipStates() {
  let state = emptyTipState();
  useTipStore({ read: async () => structuredClone(state), write: async next => { state = structuredClone(next); } });
  const rules: TipRule[] = [
    { id: 'gallery-inline', surface: 'library', cooldown: 0 },
    { id: 'gallery-popover', surface: 'review', cooldown: 0 },
    { id: 'gallery-above', surface: 'activity', cooldown: 0 },
  ];
  const content = {
    'gallery-inline': { title: text('Try it in a chat', 'Probier es im Chat'), message: text('Ask an AI about something you saved.',
      'Frag eine KI nach etwas, das du gespeichert hast.'), action: { label: text('Choose an AI', 'KI auswählen'), run() {} },
      close: text('Close tip', 'Tipp schließen') },
    'gallery-popover': { title: text('Keep what’s right', 'Behalte, was stimmt'), message: text('Imports wait here for you.',
      'Importe warten hier auf dich.'), close: text('Close tip', 'Tipp schließen') },
    'gallery-above': { title: text('bleib checks before you send', 'bleib prüft vor dem Senden'), message: text(
      'Replace puts a placeholder in your draft.', 'Ersetzen setzt einen Platzhalter in deinen Entwurf.'), close: text('Close tip', 'Tipp schließen') },
  };
  const inline = element('div', '', 'library-tip');
  const anchor = button(text('Show Popover Tip', 'Einblendtipp zeigen'), async () => {
    await resetTips();
    await showTip(rules, 'review', content, { anchor });
  });
  // A chat ask's tip opens upward, so it never covers the composer below the ask.
  const above = button(text('Show Tip Above', 'Tipp darüber zeigen'), async () => {
    await resetTips();
    await showTip(rules, 'activity', content, { anchor: above, above: true });
  });
  void showTip(rules, 'library', content, { mount: node => inline.replaceChildren(node) });
  return [inline, actions(anchor, above)];
}

function guidanceStates() {
  const outline = guideOutline();
  const control = button(text('Show the Guide', 'Hinweis zeigen'), () => {
    placeGuideOutline(outline, control);
  });
  window.addEventListener('resize', () => {
    if (!outline.hidden) placeGuideOutline(outline, control);
  });
  return [actions(control), outline];
}

group('toolbar', text('Your bleib Toolbar', 'Symbolleiste in Dein bleib'), libraryToolbar(), libraryToolbar('rtl', 'travel'));
group('buttons', text('Buttons', 'Tasten'), ...buttonStates());
group('fields', text('Fields and Selection', 'Felder und Auswahl'), ...formStates());
group('menus', text('Menus and Popovers', 'Menüs und Einblendungen'), ...menuStates());
group('dialogs', text('Sheets, Alerts and Files', 'Dialoge, Warnungen und Dateien'), ...sheetStates());
group('display', text('Lists and Status', 'Listen und Status'), ...displayStates(), ...guidanceStates());
group('tips', text('Tips', 'Tipps'), ...tipStates());
group('split-example', text('Split View', 'Geteilte Ansicht'), splitStates());
windowLayout(app, toolbar, nav, content);
