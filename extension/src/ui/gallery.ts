import { importHintDisclosure } from './import-metadata';
import { emptyTipState, resetTips, showTip, useTipStore, type TipRule } from './tips';
import { copyPill } from './copy-pill';
import { cardPills, exactPill, pillRemove } from './bleib-card';
import { selectionList, splitView } from './split-view';
import { actions, button, element, iconButton, link, quietButton } from './elements';
import { complete, completeButton } from './button-state';
import { confirmEditedMemory, requestDialogClose, restageSheet, showAlert, showChatSheet, showDialog } from './dialog';
import { importGroupLabel, keepMemoryOn, revealCaption, revealCount, revealLine, revealSentences, revealTitle, switchOffMemory } from '../import-reveal-copy';
import { compactPills } from './compact-pills';
import { askButton, chatAsk, composerUse } from './chat-ask';
import { chatComposer } from './chat-composer';
import { filePicker } from './file-picker';
import { capsLockHint, editablePill, field, fieldError, inlineProgress, input, password, progress, radioGroup, searchField, categoryPill, select, switchField, symbolPill } from './forms';
import { ownerSymbol } from './owner-symbols';
import { closeGlyph, mark, materialSymbol, plusGlyph } from './icons';
import { makeToolbar } from '../ask-toolbar';
import { brandLockup } from './brand';
import { chatPanel, detailHeading, disclosure, emptyState, formGroup, groupFooter, listRows, lockedValue, navigationRow, nudgeRow, ownerIcon, ownerToolbar, panel, placeholderRow, rowContent, rowList,
  notification, providerIcon, status, successMoment, successTell, textPair, windowLayout } from './layout';
import { popoverButton } from './popover';
import { focusQuietly } from './focus';
import { comparison } from './comparison';
import { guideOutline, placeGuideOutline } from './position';
import { contextMenu, menuButton } from './menu';
import { composerSearch } from './composer-search';
import { sidebarKeys, sidebarRow, sidebarSection, type SidebarItem } from './sidebar';
import { setupActions, setupPanel, setupStep } from './setup';
import { checkRow, removableRow } from './settings-rows';
import { chatTells } from './chat-tells';
import { automaticAddNotice } from './automatic-add-notice';
import { privateNotice } from '../private-ask-view';
import { pill } from '../cards';
import { useLanguage } from '../copy';
import { heightScale, measure, palette, radiusScale, refreshMeasures, spaceScale, spec, typeScale, useAppearance, watchMeasures,
  type Appearance } from './gallery-sheet';

const german = new URLSearchParams(location.search).get('language') === 'de';
const text = (en: string, de: string) => german ? de : en;
document.documentElement.lang = german ? 'de' : 'en';
useLanguage(document.documentElement.lang);
const app = document.querySelector<HTMLElement>('#app')!;
const toolbar = element('header', '', 'app-header');
const brand = element('div', '', 'owner-logo');
brand.append(brandLockup());
// Appearance: the system's, or light or dark from design.css's own token blocks.
const params = new URLSearchParams(location.search);
const appearance = radioGroup(text('Appearance', 'Erscheinungsbild'), 'appearance',
  [['system', text('System', 'System')], ['light', text('Light', 'Hell')], ['dark', text('Dark', 'Dunkel')]], true);
appearance.classList.add('gallery-appearance');
const chosen = (params.get('appearance') ?? 'system') as Appearance;
for (const option of appearance.querySelectorAll('input')) option.checked = option.value === chosen;
appearance.addEventListener('change', event => {
  const value = (event.target as HTMLInputElement).value as Appearance;
  useAppearance(document.documentElement, value);
  params.set('appearance', value);
  history.replaceState(null, '', '?' + params);
});
useAppearance(document.documentElement, chosen);
const language = link(german ? 'English' : 'Deutsch', '?' + new URLSearchParams({ ...Object.fromEntries(params), language: german ? 'en' : 'de' }));
const headerControls = actions(appearance, language);
toolbar.append(brand, headerControls);
const content = element('div', '', 'workspace gallery-grid');
const nav = element('nav', '', 'owner-nav');
nav.setAttribute('aria-label', text('Component groups', 'Komponenten'));
const title = element('h1', text('Components', 'Komponenten'));
title.classList.add('gallery-title');
content.append(title);

function group(id: string, name: string, ...children: HTMLElement[]) {
  const headings = element('h2', name);
  const section = panel(headings, ...children);
  section.id = id;
  content.append(section);
  nav.append(link(name, '#' + id));
  return section;
}

const height = text('Height', 'Höhe');
const width = text('Width', 'Breite');
const heading = (name: string) => element('h3', name, 'gallery-subhead');

// Tokens: the type scale and hierarchy, spacing, control heights, corners and colours, light and dark side by side.
function tokenSheet() {
  const types: [string, string][] = [['large-title', text('Large Title', 'Großer Titel')], ['title', text('Title', 'Titel')],
    ['hero-number', '47'],
    ['title-2', text('Title 2', 'Titel 2')], ['title-3', text('Title 3', 'Titel 3')], ['instructions', text('Instructions', 'Anleitung')], ['headline', text('Headline', 'Überschrift')],
    ['body', text('Body', 'Fließtext')], ['control', text('Control', 'Bedienelement')], ['button', text('Large Button', 'Große Taste')],
    ['footnote', text('Footnote', 'Fußnote')], ['section-label', text('Section Label', 'Abschnitt')], ['code', 'npx @bleib/wallet'],
    ['site-body', text('Site Body', 'Website-Text')], ['site-foot', text('Site Footnote', 'Website-Fußnote')]];
  const colours = ['--page', '--tray', '--card', '--cell', '--owner-sidebar', '--owner-group', '--ink', '--muted', '--label', '--label-2',
    '--label-3', '--hairline', '--fill', '--fill-hover', '--btn', '--btn-ink', '--btn2', '--focus', '--selection-fill', '--sidebar-glyph',
    '--accent-emphasis', '--context-fill', '--context-ink', '--health-fill', '--health-ink', '--ok', '--danger'];
  const notice = ['--tell-fill', '--notice-ink', '--notice-title', '--notice-symbol', '--notice-pill', '--notice-control',
    '--notice-x-fill', '--notice-hairline'];
  const card = () => chatPanel(text('Saved. It’s yours now.', 'Gespeichert. Jetzt gehört es dir.'), cardPills(symbolPill(text('Aisle seat', 'Gangplatz'), 'flight')));
  const sideBySide = (...columns: HTMLElement[]) => {
    const row = element('div', '', 'gallery-swatch-grid');
    row.append(...columns);
    return row;
  };
  return [
    heading(text('Type', 'Schrift')), typeScale(types),
    heading(text('Spacing', 'Abstände')), spaceScale(['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-8', '--space-10', '--space-12', '--space-16']),
    heading(text('Import reveal and scroll edge', 'Import-Moment und Scrollkante')), spaceScale(['--reveal-mark', '--reveal-figure-gap', '--reveal-statement-gap',
      '--reveal-list-gap', '--scroll-edge']),
    heading(text('Private pill width', 'Breite privater Angaben')), spaceScale(['--private-pill-width']),
    heading(text('Control heights', 'Höhen der Bedienelemente')), heightScale(['--target-accessory', '--control-height', '--target-capsule', '--row-height-single',
      '--chat-ask-height', '--target-large', '--row-height', '--toolbar-height']),
    heading(text('Corner radii', 'Eckenradien')), radiusScale(['--radius-segment', '--radius-menu-item', '--radius-control', '--radius-group',
      '--radius-chat-card', '--radius-sheet-body', '--radius-panel', '--radius-window', '--capsule']),
    heading(text('Colours', 'Farben')), sideBySide(palette(text('Light', 'Hell'), 'light', colours), palette(text('Dark', 'Dunkel'), 'dark', colours)),
    heading(text('Notification card', 'Mitteilungskarte')),
    sideBySide(palette(text('Light', 'Hell'), 'light', notice, card()), palette(text('Dark', 'Dunkel'), 'dark', notice, card())),
  ];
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
  // bleib.dev's own buttons, compared with the site by button-reference.mjs; the in-page ask draws Always Add quieter.
  const reference = actions(
    button(text('Add', 'Hinzufügen'), () => {}, true),
    button(text('Always Add', 'Immer hinzufügen'), () => {}, true),
    button(text('Undo', 'Rückgängig'), () => {}),
  );
  reference.id = 'button-reference';
  const destructive = button(text('Delete', 'Löschen'), () => {});
  destructive.classList.add('destructive');
  const large = actions(button(text('Not Now', 'Nicht jetzt'), () => {}), button(text('Back Up', 'Sichern'), () => {}, true));
  large.classList.add('footer-actions');
  const icon = iconButton(text('Add', 'Hinzufügen'), plusGlyph(), () => {});
  return [actions(bordered, prominent), actions(plain, disabled, loading), actions(save, done, quietButton(text('Undo', 'Rückgängig'), () => {}), destructive), reference,
    spec(actions(button(text('Regular', 'Normal'), () => {}), icon), measure(() => bordered, '--control-height', 'height', height),
      measure(() => bordered, '--control-inline-inset', 'inset', text('Inset', 'Innenabstand'))),
    spec(large, measure(() => large.lastElementChild, '--button-height', 'height', height),
      measure(() => large.lastElementChild, '--button-inline-inset', 'inset', text('Inset', 'Innenabstand')))];
}

function formStates() {
  const toggle = input('', 'checkbox');
  toggle.checked = true;
  const primary = input('', 'checkbox');
  primary.checked = true;
  const disabledToggle = input('', 'checkbox');
  disabledToggle.checked = disabledToggle.disabled = true;
  const selectField = select([['system', text('System Language', 'Systemsprache')], ['en', 'English'], ['de', 'Deutsch']], 'system');
  const invalid = input(text('Example', 'Beispiel'));
  // A field's error: the warning glyph and one sentence under it, tied to the field, with its action trailing.
  const message = fieldError(invalid);
  message.show(text('Enter a longer name.', 'Gib einen längeren Namen ein.'), button(text('Try Again', 'Erneut versuchen'), () => {}));
  const name = input();
  const search = searchField(text('Search memories', 'Erinnerungen suchen'));
  const regular = switchField(text('Automatic Backups', 'Automatische Sicherungen'), primary, true, 'regular');
  const mini = field(text('Automatic', 'Automatisch'), toggle);
  const segmented = radioGroup(text('When', 'Zeitraum'), 'when', [['week', text('This Week', 'Diese Woche')], ['all', text('All Time', 'Gesamt')]], true);
  // A passphrase field with Caps Lock on draws its symbol in the trailing edge, as the macOS login window does.
  const capsField = password();
  const caps = capsLockHint(field(text('Passphrase with Caps Lock on', 'Passphrase mit Feststelltaste'), capsField), capsField,
    text('Caps Lock is on', 'Feststelltaste ist aktiviert'));
  caps.classList.add('caps-lock-on');
  return [
    caps,
    spec(field(text('Name', 'Name'), name), measure(() => name, '--target', 'height', height)), field(text('Passphrase', 'Passphrase'), password()),
    spec(search.root, measure(() => search.control, '--memory-search-height', 'height', height)),
    spec(regular, measure(() => regular.querySelector('.switch-track'), '--switch-regular-width', 'width', width)),
    spec(mini, measure(() => mini.querySelector('.switch-track'), '--switch-mini-width', 'width', width)),
    spec(field(text('Language', 'Sprache'), selectField), measure(() => selectField, '--form-popup-height', 'height', height),
      measure(() => selectField.querySelector('.pop-up-chevrons'), '--button-icon-size', 'width', text('Chevrons', 'Winkel'))),
    field(text('Private', 'Privat'), input('', 'checkbox')),
    field(text('Always private', 'Immer privat'), disabledToggle),
    field(text('Show receipts', 'Belege anzeigen'), input('', 'checkbox'), 'checkbox'),
    radioGroup(text('Show', 'Anzeigen'), 'show', [['all', text('All', 'Alle')], ['private', text('Private', 'Privat')]]),
    spec(segmented, measure(() => segmented, '--form-popup-height', 'height', height)),
    field(text('Long name', 'Langer Name'), invalid), message.root,
  ];
}

function menuStates() {
  const output = status();
  const options = menuButton(text('Other Options', 'Weitere Optionen'), [
    { label: text('Selected Group', 'Ausgewählte Gruppe'), checked: true, run: () => { output.textContent = text('Selected.', 'Ausgewählt.'); } },
    { label: text('Travel', 'Reisen'), checked: false, run: () => { output.textContent = text('Travel selected.', 'Reisen ausgewählt.'); } },
    'separator',
    { label: text('Lock', 'Sperren'), shortcut: { label: 'Alt+Shift+L', keys: 'Alt+Shift+L' }, run: () => { output.textContent = text('Locked.', 'Gesperrt.'); } },
    { label: text('Unavailable', 'Nicht verfügbar'), disabled: true, run: () => {} },
    { label: text('Delete…', 'Löschen …'), destructive: true, run: () => { output.textContent = text('Delete selected.', 'Löschen gewählt.'); } },
  ]);
  contextMenu(options.trigger, source => options.open(false, source));
  const hint = element('p', text('Right-click Other Options to open its context menu.', 'Öffne das Kontextmenü mit einem Rechtsklick auf Weitere Optionen.'));
  const popover = popoverButton(text('About Receipts', 'Über Belege'), [
    element('p', text('A receipt shows what an AI received.', 'Im Beleg steht, was eine KI erhalten hat.')),
  ]);
  return [spec(options.root, measure(() => options.trigger, '--control-height', 'height', height),
    measure(() => [...document.querySelectorAll('.menu-items .menu-item')].find(item => item.checkVisibility()), '--menu-item-height', 'height',
      text('Open menu item', 'Menüeintrag geöffnet'))), hint, output, popover];
}

function sheetStates() {
  const cancel = text('Cancel', 'Abbrechen');
  const outcome = status();
  outcome.classList.add('sheet-outcome');
  // A task sheet: a field, Cancel and the default primary. Return in the field presses Export; Escape cancels.
  const sheet = button(text('Open Sheet', 'Dialog öffnen'), () => {
    const shell = showDialog(content, text('Export your bleib', 'Dein bleib exportieren'), dialog => {
      const secret = password();
      const chooser = filePicker(text('Choose Recovery Kit…', 'Wiederherstellungspaket auswählen …'), '.txt');
      return {
        subtitle: text('Confirm it’s you to download a copy of your memories.', 'Bestätige, dass du es bist, um eine Kopie deiner Erinnerungen zu laden.'),
        body: [field(text('Passphrase', 'Passphrase'), secret), chooser.root],
        primary: button(text('Export', 'Exportieren'), () => { outcome.textContent = text('Exported.', 'Exportiert.'); dialog.close(); }, true),
      };
    }, cancel);
    shell.addEventListener('cancel', () => { outcome.textContent = text('Cancelled.', 'Abgebrochen.'); });
  });
  // A sheet's next step (restageSheet), as an import ends in its reveal: the mark and title, the count
  // with its quiet Undo Import, the list, the closing line and the footer change in place, the primary takes focus, and
  // Undo steps back exactly.
  const nextStep = button(text('Show Next Step', 'Nächsten Schritt zeigen'), () => {
    const words = german ? 'de' : 'en';
    showDialog(content, text('From ChatGPT', 'Von ChatGPT'), dialog => {
      const save = button(text('Save to bleib', 'In bleib speichern'), () => {
        const rows = listRows();
        rows.classList.add('text-rows');
        for (const [line, pill, symbol] of [[text('I am vegetarian.', 'Ich esse vegetarisch.'), text('Food', 'Essen'), 'restaurant'],
          [text('I prefer window seats.', 'Ich sitze am liebsten am Fenster.'), text('Travel', 'Reisen'), 'flight']] as const) {
          const item = element('li');
          item.append(rowContent(element('div', '', 'import-review-row import-reveal-row'), null, element('span', line, 'cell-copy'), actions(symbolPill(pill, symbol))));
          rows.append(item);
        }
        const notNow = button(keepMemoryOn(words, 'ChatGPT'), () => dialog.close());
        notNow.classList.add('plain');
        const primary = button(switchOffMemory(words, 'ChatGPT'), () => { outcome.textContent = text('Opened Memory settings.', 'Gedächtnis-Einstellungen geöffnet.'); dialog.close(); }, true);
        let back = () => {};
        const undo = quietButton(text('Undo Import', 'Import widerrufen'), () => { dialog.classList.remove('import-reveal'); back(); save.focus(); });
        const glyph = providerIcon('chatgpt');
        glyph.classList.add('reveal-glyph');
        const figure = element('p', '2', 'reveal-figure');
        figure.setAttribute('aria-hidden', 'true');
        back = restageSheet(dialog, { title: revealTitle(words, 'ChatGPT'), description: revealCaption(words, 2, 0),
          descriptionLabel: revealCount(words, 2, 0), accessory: undo, lead: glyph, figure,
          body: [rowList(importGroupLabel(words, 'memories'), rows)], note: revealSentences(revealLine(words)), footer: [notNow, primary] });
        dialog.classList.add('import-reveal');
        primary.focus();
      }, true);
      return { subtitle: text('Keep what’s right.', 'Behalte, was stimmt.'),
        body: [element('p', text('2 found · 2 kept', '2 gefunden · 2 behalten'), 'secondary')], primary: save };
    }, cancel);
  });
  // NSAlert for a destructive decision: the mark, the question, the object and its consequence; Cancel holds focus.
  const destructive = button(text('Show Alert', 'Warnung anzeigen'), () => {
    const shell = showAlert(content, text('Delete this memory?', 'Diese Erinnerung löschen?'), dialog => {
      const remove = button(text('Delete', 'Löschen'), () => { outcome.textContent = text('Deleted.', 'Gelöscht.'); dialog.close(); });
      remove.classList.add('destructive');
      return { object: text('I prefer aisle seats.', 'Ich sitze am liebsten am Gang.'),
        cancel: button(cancel, () => requestDialogClose(dialog)), actions: [remove] };
    });
    shell.addEventListener('cancel', () => { outcome.textContent = text('Cancelled.', 'Abgebrochen.'); });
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
  // The same alert with an accessory: the passphrase at full width under the centred text, the destructive action on
  // Cancel's bezel in destructive ink, enabled only once the field holds text (LOOPFIX 8: no typed words).
  const eraseAll = button(text('Delete Everything…', 'Alles löschen …'), () => {
    const shell = showAlert(content, text('Delete everything in your bleib?', 'Alles in deinem bleib löschen?'), dialog => {
      const typed = input();
      typed.type = 'password';
      const erase = button(text('Delete Everything', 'Alles löschen'), () => { outcome.textContent = text('Deleted.', 'Gelöscht.'); dialog.close(); });
      erase.classList.add('destructive');
      erase.disabled = true;
      typed.addEventListener('input', () => { erase.disabled = !typed.value; });
      return { message: text('This removes your memories, receipts, rules and connections from this device.',
        'Das entfernt deine Erinnerungen, Belege, Regeln und Verbindungen von diesem Gerät.'),
      body: [field('Passphrase', typed)], cancel: button(cancel, () => requestDialogClose(dialog)),
      actions: [erase], wide: true };
    });
    shell.addEventListener('cancel', () => { outcome.textContent = text('Cancelled.', 'Abgebrochen.'); });
  });
  // Focus bleib moves on load answers Return without a ring until the keyboard is used.
  const quiet = button(text('Default Button', 'Standardtaste'), () => {});
  const focusQuiet = button(text('Focus Quietly', 'Leise fokussieren'), () => focusQuietly(quiet));
  const open = (selector: string) => () => document.querySelector(selector);
  // Never lowers protection, so it asks first: the consequence only, Keep Locked the default, Keep Unlocked destructive.
  const keepUnlocked = button(text('Keep Unlocked…', 'Entsperrt lassen …'), () => {
    const shell = showAlert(content, text('Keep bleib unlocked?', 'bleib entsperrt lassen?'), dialog => {
      const keep = button(text('Keep Unlocked', 'Entsperrt lassen'), () => { outcome.textContent = text('Always unlocked.', 'Immer entsperrt.'); dialog.close(); });
      keep.classList.add('destructive');
      return { message: text('Anyone who uses this browser could read your memories, the same way an AI company can read the memories it keeps for you. Locked, they’re yours alone.',
        'Jeder, der diesen Browser nutzt, könnte deine Erinnerungen lesen – so wie ein KI-Unternehmen die Erinnerungen lesen kann, die es für dich speichert. Gesperrt gehören sie nur dir.'),
      cancel: button(text('Keep Locked', 'Gesperrt lassen'), () => requestDialogClose(dialog), true), actions: [keep] };
    });
    const footer = shell.querySelector('.sheet-actions');
    const keepLocked = footer?.querySelector('.primary');
    if (footer && keepLocked) { footer.append(keepLocked); footer.classList.add('alert-stacked'); }
    shell.addEventListener('cancel', () => { outcome.textContent = text('Cancelled.', 'Abgebrochen.'); });
  });
  // The one success primitive is the window's tell: the founder's line in the bleib card (decisions 4 and 6).
  const success = notification(...successTell(text('That’s it. Your bleib is yours, and only yours.', 'Das war’s. Dein bleib gehört dir, nur dir.')));
  success.classList.add('gallery-success');
  const cues = importHintDisclosure(german ? ['abendessen', 'rezept'] : ['dinner', 'recipe'], german ? 'de' : 'en', () => {});
  return [actions(sheet, destructive, keepUnlocked, chat, dirty, eraseAll, nextStep), outcome, cues,
    spec(element('p', text('Open a sheet or alert to measure it.', 'Öffne einen Dialog, um ihn zu messen.'), 'secondary'),
      measure(open('.owner dialog[open]:not(.alert-panel, .chat-sheet)'), '--sheet-width', 'width', text('Sheet', 'Dialog')),
      measure(open('.owner dialog.alert-panel[open]'), '--alert-compact-width', 'width', text('Alert', 'Warnung')),
      measure(open('.owner dialog.chat-sheet[open]'), '--chat-window-width', 'width', text('Composer', 'Eingabe')),
      measure(open('.owner dialog.import-reveal[open] .reveal-glyph'), '--reveal-mark', 'width', text('AI mark', 'Zeichen der KI'))),
    success, successMoment(text('Backed up.', 'Gesichert.'),
    text('Lose the laptop, keep the memories.', 'Laptop weg, Erinnerungen noch da.')), actions(focusQuiet, quiet)];
}

function displayStates() {
  const rows = element('div', '', 'group-rows');
  // A setting's row goes where it changes in one click (System Settings), never to a line saying where that is.
  const opened = status();
  const row = navigationRow(textPair(text('Passkey & Passphrase', 'Passkey & Passphrase')), ownerSymbol('unlockMethods'),
    () => { opened.textContent = text('Opens Settings, Passkey & Passphrase.', 'Öffnet Einstellungen, Passkey & Passphrase.'); }, 'Passphrase');
  rows.append(rowContent(element('div'), ownerSymbol('language'), textPair(text('Language', 'Sprache'))),
    rowContent(element('div'), ownerIcon('favorite'), textPair(text('Private', 'Privat'),
      text('bleib asks before any AI sees it.', 'bleib fragt, bevor eine KI es sieht.')), lockedValue(text('Always private', 'Immer privat'))));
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
  // The site's notification header sits above the offered pills; the last pill's × dismisses it, as Escape does.
  const ask = chatAsk(text('Add to your message?', 'Zum Entwurf hinzufügen?'), undefined, () => { ask.row.hidden = true; }, true, undefined,
    text('Needs your OK', 'Braucht dein OK'));
  ask.row.classList.add('chat-card-sample');
  ask.row.setAttribute('aria-description', text('Remove to dismiss.', 'Zum Schließen entfernen.'));
  const example = pill(text('I prefer aisle seats.', 'Ich bevorzuge Gangplätze.'), 'preferences',
    { text: text('Aisle seat', 'Gangplatz'), symbol: 'flight' });
  pillRemove(example, text('Leave out Aisle seat', 'Gangplatz weglassen'), () => { ask.row.hidden = true; });
  const details = cardPills(example, symbolPill(text('10k run · spring', '10-km-Lauf · Frühling'), 'directions_run'),
    symbolPill(text('Vegetarian', 'Vegetarisch'), 'eco'), symbolPill(text('Metric units', 'Metrische Einheiten'), 'tune'));
  compactPills(details, count => text(`${count} more details`, `${count} weitere Angaben`));
  ask.info.append(details);
  // L4: the ask's … menu, text-led: this site, then each category among its details.
  ask.addAction(menuButton('', [{ label: text('Always Add', 'Immer hinzufügen'), run() {} }, { label: text('Not on This Site', 'Nicht auf dieser Website'), run() {} },
    { label: text('Don’t Suggest Travel', 'Reisen nicht vorschlagen'), run() {} }], text('More Options', 'Weitere Optionen'), 'more').root);
  ask.addAction(askButton(text('Add', 'Hinzufügen'), () => { ask.row.hidden = true; }, true));
  makeToolbar(ask.row);
  const backDemo = detailHeading(text('Backup and Recovery', 'Sicherung und Wiederherstellung'), {
      label: text('Back to Settings', 'Zurück zu den Einstellungen'), run() {},
    });
  const exampleTitle = backDemo.querySelector('h1');
  if (exampleTitle) exampleTitle.setAttribute('role', 'presentation');
  const toolbar = ownerToolbar(text('Settings', 'Einstellungen'), element('div'));
  toolbar.querySelector('h1')?.setAttribute('role', 'presentation');
  // Lock ends the window toolbar, with the browser key in its tooltip (founder decision 14).
  const lock = iconButton(text('Lock', 'Sperren'), materialSymbol('lock'), () => {});
  lock.classList.add('plain', 'toolbar-lock');
  lock.title = text('Lock bleib  Alt+Shift+L', 'bleib sperren  Alt+Shift+L');
  toolbar.append(lock);
  const pair = comparison([
    { label: text('Earlier', 'Früher'), text: text('I am vegetarian.', 'Ich esse vegetarisch.') },
    { label: text('Most recent', 'Zuletzt'), text: text('I eat fish now.', 'Ich esse jetzt Fisch.') },
  ]);
  const appCommand = copyPill('npx @bleib/wallet connect claude-desktop --browser chrome --extension-id nnipflgljfkimiemoooapbdcldpidiep', {
    copy: text('Copy', 'Kopieren'), copied: text('Copied', 'Kopiert'),
    failed: text('Couldn’t copy the command.', 'Befehl konnte nicht kopiert werden.'),
  });
  const placeholder = listRows();
  const emptyRow = element('li');
  emptyRow.append(placeholderRow(text('Connected AIs will appear here.', 'Verbundene KIs erscheinen hier.')));
  placeholder.append(emptyRow);
  const emptyGroup = rowList(text('AIs', 'KIs'), placeholder);
  emptyGroup.append(groupFooter(text('bleib asks before any AI sees something private.', 'bleib fragt, bevor eine KI etwas Privates sieht.')));
  const nudge = nudgeRow(text('Duplicate memories', 'Doppelte Erinnerungen'), button(text('Review', 'Prüfen'), () => {}));
  const learned = chatPanel(text('Make it a working rule?', 'Als Arbeitsregel merken?'),
    cardPills(editablePill(text('Use plain words.', 'Schreib verständlich.'), text('Suggested rule', 'Vorgeschlagene Regel'), 180)));
  const use = composerUse(text('Use from bleib', 'Aus bleib einfügen'), 'Alt+Shift+U', () => {});
  // L3: paused on this site, the same key turns grey and opens a menu that resumes.
  const paused = menuButton('', [{ label: text('Resume on This Site', 'Auf dieser Website fortsetzen'), run() {} },
    { label: text('Use from bleib', 'Aus bleib einfügen'), run() {} }, 'separator', { label: text('Open bleib', 'bleib öffnen'), run() {} }],
  text('bleib is paused on this site', 'bleib ist auf dieser Website pausiert'), 'plain');
  paused.trigger.classList.remove('plain');
  paused.trigger.classList.add('composer-use', 'composer-status');
  paused.trigger.replaceChildren(mark());
  // Search Your bleib at the key: a compact sheet with a search field and the matches as rows.
  const searchRoot = element('div', '', 'menu-anchor');
  const searchKey = button(text('Search Your bleib…', 'In deinem bleib suchen …'), () => searchSheet.open(searchKey));
  const memories = [{ id: 'a', label: text('Aisle seats', 'Gangplätze'), detail: text('travel', 'Reisen') },
    { id: 'b', label: text('Vegetarian', 'Vegetarisch'), detail: text('food', 'Essen') },
    { id: 'c', label: text('health · Private', 'Gesundheit · Privat') }];
  const searchSheet = composerSearch({ search: text('Search Your bleib', 'In deinem bleib suchen'), clear: text('Clear Search', 'Suche leeren'),
    results: text('Memories', 'Erinnerungen'), looking: text('Looking…', 'Wird gesucht …'),
    nothing: text('Nothing in your bleib to add here yet.', 'In deinem bleib gibt es hier noch nichts zum Einfügen.'),
    none: query => text(`No memories match “${query}”.`, `Keine Erinnerung passt zu „${query}“.`),
    count: count => text(`${count} memories`, `${count} Erinnerungen`) }, {
    find: async query => {
      const rows = memories.filter(item => item.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
      // "knee" matches a Private memory that isn't offered here, so the sheet says so.
      return { rows, ...(/^kn/iu.test(query) && { note: text('Private details don’t show here.', 'Private Angaben erscheinen hier nicht.') }) };
    },
    choose() {},
  });
  searchRoot.append(searchKey, searchSheet.panel);
  // The before-you-send row: a warning symbol, Replace and ×, with the rarer answers in the 24 px … menu.
  const guard = chatAsk(text('Possible API key', 'Möglicher API-Schlüssel'), text('Not Now', 'Nicht jetzt'),
    () => { guard.row.hidden = true; }, true, materialSymbol('warning'));
  guard.addAction(menuButton('', [{ label: text('Not a Secret', 'Nicht geheim'), run() {} },
    { label: text('Keep as Written', 'So lassen'), run() {} }], text('More options', 'Weitere Optionen'), 'more').root);
  guard.addAction(askButton(text('Replace', 'Ersetzen'), () => {}, true));
  const settingsRows = rowList(text('Settings', 'Einstellungen'), rows);
  const empty = emptyState(text('No matching memories.', 'Keine passenden Erinnerungen.'));
  return [spec(toolbar, measure(() => toolbar, '--toolbar-height', 'height', height)), backDemo, appCommand,
    spec(settingsRows, measure(() => settingsRows.querySelector('.owner-cell'), '--row-height', 'height', text('Row', 'Zeile')),
      measure(() => settingsRows.querySelector('.group-rows'), '--radius-group', 'radius', text('Corner', 'Ecke'))), opened,
    rowList(text('Your answers', 'Deine Antworten'), summary), emptyGroup, nudge,
    disclosure(text('What stays private', 'Was privat bleibt'), element('p', text('Only the selected details are shared.', 'Nur die ausgewählten Angaben werden geteilt.'))),
    spec(banner, measure(() => banner, '--bleib-card-radius', 'radius', text('Corner', 'Ecke')),
      measure(() => banner.querySelector('.bleib-card-mark'), '--bleib-card-tile', 'width', text('Tile', 'Kachel'))), learned,
    spec(ask.row, measure(() => ask.row, '--radius-chat-card', 'radius', text('Corner', 'Ecke')),
      measure(() => ask.row.querySelector('.bleib-card-mark'), '--notice-header-tile', 'width', text('Tile', 'Kachel')),
      measure(() => ask.row.querySelector('.chat-ask-button'), '--chat-ask-button-height', 'height', text('Button', 'Taste')),
      measure(() => ask.row.querySelector('.notice-x'), '--notice-x', 'width', '×')),
    spec(guard.row, measure(() => guard.row, '--chat-ask-height', 'height', height)),
    spec(use, measure(() => use, '--composer-send-size', 'width', width)), paused.root,
    spec(searchRoot, measure(() => searchSheet.panel, '--composer-search-width', 'width', width)), pair,
    spec(empty, measure(() => empty, '--space-4', 'gap', text('Gap', 'Abstand'))),
    inlineProgress(text('Importing…', 'Wird importiert …')), progress(text('Battery', 'Batterie'), 0.65),
  ];
}

// Your bleib's list toolbar: macOS 27 search, View and New, then the counted category shelf that scrolls.
function libraryToolbar(direction: 'ltr' | 'rtl' = 'ltr', initial = 'all') {
  const search = searchField(text('Search memories', 'Erinnerungen suchen'), 120, text('Clear Search', 'Suche leeren'));
  const view = menuButton(text('View', 'Ansicht'), [
    { heading: text('Sort by', 'Sortieren nach') },
    { label: text('Recently Added', 'Zuletzt hinzugefügt'), checked: true, run() {} },
    { label: text('Name', 'Name'), checked: false, run() {} },
  ], text('Sort and view', 'Sortierung und Ansicht'), 'form');
  const add = iconButton(text('New memory', 'Neue Erinnerung'), plusGlyph(), () => {});
  add.classList.add('memory-add');
  const tools = actions(search.root, view.root, add);
  tools.classList.add('memory-column-toolbar');
  // Below 45em, where there is no sidebar, the categories are one pop-up button at the head of the list.
  let selected = initial;
  const picker = element('div', '', 'category-popup');
  const render = () => {
    const label = galleryCategories().find(item => item.key === selected)?.label ?? text('All', 'Alle');
    const menu = menuButton(label, galleryCategories().map(item => ({ label: item.label, name: true, checked: item.key === selected,
      run: () => { selected = item.key; render(); picker.querySelector('button')?.focus(); } })), text('Kind', 'Art') + ', ' + label, 'popup');
    picker.replaceChildren(menu.root);
  };
  render();
  const header = element('div', '', 'memory-list-header');
  header.append(tools, picker);
  const column = element('div', '', 'gallery-column');
  column.dir = direction;
  column.dataset.sample = direction === 'rtl' ? 'library-toolbar-rtl' : 'library-toolbar';
  column.append(header);
  if (direction === 'rtl') return column;
  return spec(column, measure(() => tools, '--toolbar-height', 'height', text('Toolbar', 'Symbolleiste')),
    measure(() => search.control, '--memory-search-height', 'height', text('Search', 'Suche')),
    measure(() => add, '--memory-toolbar-icon-target', 'width', text('New', 'Neu')),
    measure(() => picker.querySelector('.menu-trigger'), '--form-popup-height', 'height', text('Categories', 'Kategorien')));
}

function galleryCategories(): SidebarItem[] {
  return [
    { key: 'all', label: text('All', 'Alle'), count: 24, symbol: 'collections_bookmark' },
    { key: 'activities', label: text('Activities', 'Aktivitäten'), count: 2, symbol: 'directions_run' },
    { key: 'food', label: text('Food', 'Essen'), count: 5, symbol: 'restaurant' },
    { key: 'health', label: text('Health', 'Gesundheit'), count: 1, symbol: 'favorite' },
    { key: 'preferences', label: text('Preferences', 'Vorlieben'), count: 7, symbol: 'tune' },
    { key: 'private', label: text('Private', 'Privat'), count: 3, symbol: 'lock' },
    { key: 'travel', label: text('Travel', 'Reisen'), count: 4, symbol: 'flight' },
    { key: 'work', label: text('Work', 'Arbeit'), count: 2, symbol: 'work' },
    { key: 'working-rules', label: text('Working Rules', 'Arbeitsregeln'), count: 3, symbol: 'checklist' },
  ];
}

function splitStates() {
  const split = splitView(text('Example list', 'Beispielliste'), text('Example detail', 'Beispieldetails'));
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
  split.list.append(list);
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
  // The composer key's tip opens upward, so it never covers the composer below the key.
  const above = button(text('Show Tip Above', 'Tipp darüber zeigen'), async () => {
    await resetTips();
    await showTip(rules, 'activity', content, { anchor: above, above: true });
  });
  void showTip(rules, 'library', content, { mount: node => inline.replaceChildren(node) });
  return [spec(inline, measure(() => inline.querySelector('.guidance-tip'), '--tip-inset', 'inset', text('Inset', 'Innenabstand'))), actions(anchor, above)];
}

function pillStates() {
  const plain = symbolPill(text('Aisle seat', 'Gangplatz'), 'flight');
  const counted = categoryPill(text('Food', 'Essen'), 5, false, () => {}, 'restaurant');
  const selected = categoryPill(text('All', 'Alle'), 24, true, () => {});
  const removable = symbolPill(text('Window seat', 'Fensterplatz'), 'flight');
  pillRemove(removable, text('Undo', 'Rückgängig'), () => {});
  const card = chatPanel(text('Added to your message', 'Zu deiner Nachricht hinzugefügt'), cardPills(removable));
  const diet = exactPill(symbolPill(text('Mostly vegetarian', 'Meist vegetarisch'), 'eco'),
    text('I eat fish once a week, otherwise vegetarian.', 'Ich esse einmal pro Woche Fisch, sonst vegetarisch.'));
  const detail = chatPanel(text('A short label keeps the whole meaning', 'Kurze Angabe, ganze Bedeutung'), cardPills(diet));
  const automaticPill = exactPill(symbolPill(text('Aisle seat', 'Gangplatz'), 'flight'),
    text('I prefer aisle seats.', 'Ich bevorzuge einen Gangplatz.'));
  const automaticPills = cardPills(automaticPill);
  compactPills(automaticPills, count => text(`${count} more details`, `${count} weitere Angaben`));
  const automaticName = text('Added details', 'Hinzugefügte Angaben');
  const automaticCard = chatPanel(automaticName, automaticPills);
  automaticCard.dataset.automaticContext = '';
  const more = menuButton('', [{ label: text('Not on This Site', 'Nicht auf dieser Website'), run() {} },
    { label: text('Ask Before Adding', 'Vor dem Hinzufügen fragen'), checked: false, run() {} }],
    text('More Options', 'Weitere Optionen'), 'more');
  more.root.classList.add('share-more');
  automaticCard.append(more.root);
  const automatic = automaticAddNotice(automaticCard, automaticName);
  pillRemove(automaticPill, text('Leave out Aisle seat', 'Gangplatz weglassen'), () => {
    automaticPill.closest('li')?.remove();
    automatic.collapse();
  });
  const row = actions(selected, counted, plain);
  return [spec(row, measure(() => plain, '--memory-pill-gap', 'gap', text('Gap', 'Abstand')),
    measure(() => counted, '--target', 'height', text('Target', 'Ziel'))),
  spec(card, measure(() => removable.querySelector('.notice-x'), '--notice-x', 'width', '×')), detail,
  automatic.root];
}

// macOS 27 sidebar: regular rows, the selected row at the heavier weight, symbols in the accent, and
// Your bleib folding out into its counted categories (Passwords' All, Passkeys and Codes).
function sidebarSample(label: string, your: string, categories: SidebarItem[], group: string, labels: { show: string; hide: string },
  routes: (readonly ['review' | 'receipts' | 'settings', string])[]) {
  const holder = element('div', '', 'gallery-sidebar');
  const sidebar = element('nav', '', 'owner-nav');
  sidebar.setAttribute('aria-label', label);
  let current = 'all';
  const parent = sidebarRow(your, ownerSymbol('your'), () => choose('all'));
  parent.dataset.ownerRoute = 'your';
  const section = sidebarSection(parent, group, labels, true, () => {});
  const choose = (key: string) => {
    current = key;
    for (const other of sidebar.querySelectorAll(':scope > .nav-item')) other.removeAttribute('aria-current');
    section.show(categories, current, choose);
  };
  sidebar.append(section.root);
  for (const [route, name] of routes) {
    const item = sidebarRow(name, ownerSymbol(route), () => {
      for (const other of sidebar.querySelectorAll(':scope > .nav-item')) other.removeAttribute('aria-current');
      section.select(undefined);
      item.setAttribute('aria-current', 'page');
    });
    item.dataset.ownerRoute = route;
    sidebar.append(item);
  }
  section.show(categories, current, choose);
  holder.append(sidebar);
  sidebarKeys(sidebar);
  return holder;
}

function sidebarState() {
  const holder = sidebarSample(text('Example sidebar', 'Beispiel-Seitenleiste'), text('Your bleib', 'Dein bleib'), galleryCategories(),
    text('Categories', 'Kategorien'), { show: text('Show Categories', 'Kategorien einblenden'), hide: text('Hide Categories', 'Kategorien ausblenden') },
    [['review', text('Review', 'Prüfen')], ['receipts', text('Activity', 'Aktivität')], ['settings', text('Settings', 'Einstellungen')]]);
  const sidebar = holder.querySelector<HTMLElement>('.owner-nav')!;
  return spec(holder, measure(() => sidebar, '--nav-width', 'width', width),
    measure(() => sidebar.querySelector('.nav-item'), '--row-height-single', 'height', text('Row', 'Zeile')));
}

// A tell, held here so it stays available in the component gallery.
function tellState() {
  const tells = chatTells(text('bleib tells', 'bleib-Hinweise'), new AbortController().signal, () => {}, () => {});
  tells.region.classList.add('gallery-static');
  const detail = pill(text('I prefer short answers.', 'Ich mag kurze Antworten.'), 'preferences');
  pillRemove(detail, text('Undo', 'Rückgängig'), () => {});
  const health = pill(text('I have a dentist visit on Friday.', 'Am Freitag habe ich einen Zahnarzttermin.'), 'health');
  pillRemove(health, text('Undo dentist visit', 'Zahnarzttermin rückgängig machen'), () => {});
  const card = chatPanel(text('Added to your message', 'Zu deiner Nachricht hinzugefügt'), cardPills(detail, health));
  card.classList.add('chat-card-sample');
  tells.show(card);
  tells.hold();
  return spec(tells.region, measure(() => card, '--bleib-card-radius', 'radius', text('Corner', 'Ecke')));
}

function privateAskState(save?: true) {
  const health = { index: 0, kind: 'health', category: 'health', private: true as const,
    text: text('My dentist visit moved to Friday.', 'Mein Zahnarzttermin wurde verschoben.') };
  const privateDetail = { index: 1, kind: 'private', private: true as const,
    text: text('My appointment starts at nine.', 'Mein Termin beginnt um neun.') };
  const food = { index: 2, kind: 'preferences', text: text('I like spicy food.', 'Ich esse gern scharf.') };
  const { root, removes, share } = privateNotice({ state: 'ask', provider: 'Claude', save,
    pills: save ? [health] : [health, privateDetail, food] });
  root.classList.add('chat-card-sample');
  for (const [index, remove] of removes) remove.addEventListener('click', () => {
    remove.closest('li')?.remove();
    removes.delete(index);
    root.hidden = !removes.size;
  });
  share.addEventListener('click', () => { root.hidden = true; });
  return spec(root);
}

// Setup Assistant's first and only step as the product shows it: create with a passkey, Other Options leading
// (vault-onboarding.ts). Protect is a sheet now, never a step here.
function setupState() {
  const setup = setupPanel();
  const other = menuButton(text('Other Options', 'Weitere Optionen'), [{ label: text('Use a Passphrase Instead', 'Passphrase verwenden'), run() {} }]);
  setupStep(setup, text('Create your bleib', 'Erstelle dein bleib'), [
    element('p', text('Create a passkey, for example with your device PIN.', 'Erstelle einen Passkey, zum Beispiel mit deiner Geräte‑PIN.')),
  ], setupActions(button(text('Continue with Passkey', 'Mit Passkey fortfahren'), () => {}, true), other.root));
  return spec(setup, measure(() => setup, '--proof-width', 'width', width), measure(() => setup, '--setup-height', 'height', height));
}

// Every control in each state, drawn at rest with [data-state], which design.css maps to the real state's values.
function stateGrid() {
  const states = [['default', text('Default', 'Standard')], ['hover', text('Hover', 'Zeiger darüber')], ['pressed', text('Pressed', 'Gedrückt')],
    ['focus', text('Focus', 'Fokus')], ['disabled', text('Disabled', 'Deaktiviert')]] as const;
  const kinds: [string, () => [HTMLElement, HTMLButtonElement | HTMLInputElement | HTMLSelectElement]][] = [
    [text('Secondary', 'Sekundär'), () => { const control = button(text('Options', 'Optionen'), () => {}); return [control, control]; }],
    [text('Primary', 'Primär'), () => { const control = button(text('Continue', 'Fortfahren'), () => {}, true); return [control, control]; }],
    [text('Plain', 'Schlicht'), () => { const control = button(text('Cancel', 'Abbrechen'), () => {}); control.classList.add('plain'); return [control, control]; }],
    [text('Pop-up', 'Aufklappmenü'), () => {
      const menu = menuButton(text('Name', 'Name'), [{ label: text('Name', 'Name'), checked: true, run() {} }], text('Sort by', 'Sortieren nach'), 'popup');
      return [menu.root, menu.trigger];
    }],
    [text('Pop-up (select)', 'Aufklappmenü (Auswahl)'), () => {
      const control = select([['en', 'English'], ['de', 'Deutsch']], 'en');
      control.setAttribute('aria-label', text('Language', 'Sprache'));
      return [control, control];
    }],
    [text('Pull-down', 'Ausklappmenü'), () => {
      const menu = menuButton(text('View', 'Ansicht'), [{ label: text('Name', 'Name'), checked: true, run() {} }], text('Sort and view', 'Sortierung und Ansicht'), 'form');
      return [menu.root, menu.trigger];
    }],
    [text('Pill', 'Pill'), () => { const control = categoryPill(text('Food', 'Essen'), 5, false, () => {}, 'restaurant'); return [control, control]; }],
    [text('Selected pill', 'Ausgewählte Pill'), () => { const control = categoryPill(text('All', 'Alle'), 24, true, () => {}); return [control, control]; }],
    [text('Search', 'Suche'), () => { const field = searchField(text('Search', 'Suchen')); return [field.root, field.control]; }],
    [text('Switch', 'Schalter'), () => {
      const control = input('', 'checkbox');
      control.checked = true;
      return [switchField(text('Automatic', 'Automatisch'), control, false), control];
    }],
  ];
  const grid = element('div', '', 'gallery-states');
  grid.append(element('span'), ...states.map(([, label]) => element('p', label, 'gallery-measure')));
  for (const [label, make] of kinds) {
    grid.append(element('p', label, 'gallery-state-label'));
    for (const [state] of states) {
      const [node, control] = make();
      if (state === 'disabled') control.disabled = true;
      else if (state !== 'default') control.dataset.state = state;
      const cell = element('div', '', 'gallery-state');
      cell.append(node);
      grid.append(cell);
    }
  }
  return grid;
}

// Right to left, and German at its longest: the same components keep their geometry.
function variantStates() {
  const rtl = element('div', '', 'gallery-variant');
  rtl.dir = 'rtl';
  const rtlRows = listRows();
  for (const [symbol, name, detail] of [['flight', text('I prefer aisle seats.', 'Ich mag Gangplätze.'), text('Travel', 'Reisen')],
    ['restaurant', text('I like dark chocolate.', 'Ich mag dunkle Schokolade.'), text('Food', 'Essen')]] as const) {
    const item = element('li');
    item.append(rowContent(element('div'), ownerIcon(symbol), textPair(name, detail)));
    rtlRows.append(item);
  }
  const ask = chatAsk(text('Add to your message?', 'Zu deiner Nachricht hinzufügen?'), undefined, () => {}, true, undefined,
    text('Needs your OK', 'Braucht dein OK'));
  ask.info.append(cardPills(symbolPill(text('Aisle seat', 'Gangplatz'), 'flight')));
  ask.addAction(askButton(text('Add', 'Hinzufügen'), () => {}, true));
  const rtlSelect = select([['system', text('System Language', 'Systemsprache')], ['en', 'English'], ['de', 'Deutsch']], 'system');
  rtlSelect.setAttribute('aria-label', text('Language', 'Sprache'));
  rtl.append(heading(text('Right to left', 'Rechts nach links')), actions(button(text('Cancel', 'Abbrechen'), () => {}), button(text('Continue', 'Fortfahren'), () => {}, true)),
    searchField(text('Search memories', 'Erinnerungen suchen')).root, rowList(text('Memories', 'Erinnerungen'), rtlRows), ask.row,
    radioGroup(text('Show', 'Anzeigen'), 'rtl-show', [['all', text('All', 'Alle')], ['private', text('Private', 'Privat')]], true),
    actions(rtlSelect, menuButton(text('Name', 'Name'), [{ label: text('Name', 'Name'), checked: true, run() {} }], text('Sort by', 'Sortieren nach'), 'popup').root));

  const long = element('div', '', 'gallery-variant');
  long.lang = 'de';
  const longToggle = input('', 'checkbox');
  longToggle.checked = true;
  const longSidebar = sidebarSample('Seitenleiste mit langen Namen', 'Dein bleib', [
    { key: 'all', label: 'Alle', count: 31, symbol: 'collections_bookmark' },
    { key: 'health', label: 'Gesundheitsinformationen', count: 4, symbol: 'favorite' },
    { key: 'working-rules', label: 'Arbeitsregeln', count: 3, symbol: 'checklist' }], 'Kategorien',
    { show: 'Kategorien einblenden', hide: 'Kategorien ausblenden' }, []);
  const germanAsk = chatAsk('Zu deiner Nachricht hinzufügen?', undefined, () => {}, true, undefined,
    'Nur diese Angaben kommen in deinen Entwurf bei ChatGPT.');
  const germanPill = symbolPill('Gangplatz bei Langstreckenflügen', 'flight');
  exactPill(germanPill, 'Ich bevorzuge bei Langstreckenflügen einen Gangplatz, damit ich zwischendurch aufstehen kann.');
  pillRemove(germanPill, 'Gangplatz bei Langstreckenflügen weglassen', () => {});
  germanAsk.info.append(cardPills(germanPill));
  germanAsk.addAction(askButton('Hinzufügen', () => {}, true));
  const footer = actions(button('Wiederherstellungspaket auswählen …', () => {}), button('Automatische Sicherung einschalten', () => {}, true));
  footer.classList.add('footer-actions');
  const germanSelect = select([['local', 'Nur auf diesem Gerät'], ['provider', 'Bei einem Anbieter gehostet']], 'provider');
  germanSelect.setAttribute('aria-label', 'Wo bleib arbeitet');
  long.append(heading('Lange deutsche Bezeichnungen'), footer, longSidebar, germanSelect,
    switchField('Automatische Sicherung auf allen Geräten', longToggle), germanAsk.row,
    emptyState('Keine passenden Erinnerungen gefunden.'));
  return [rtl, long];
}

// Passwords' Never Saved list (a trailing − per row) and Security Recommendations (a tick or warning, Fix… on the rows
// that need it), as Settings → Suggestions and Setup Check use them.
function settingsListStates() {
  const removable = listRows();
  const site = removableRow(ownerIcon('forum'), 'claude.ai', text('Not suggested', 'Wird nicht vorgeschlagen'),
    text('Remove claude.ai', 'claude.ai entfernen'), () => { site.remove(); });
  const kind = removableRow(ownerIcon('restaurant'), text('Food', 'Essen'), text('Not suggested', 'Wird nicht vorgeschlagen'),
    text('Remove Food', 'Essen entfernen'), () => { kind.remove(); });
  removable.append(site, kind);
  const checks = listRows();
  // As Setup Check names its rows: the item, with its state underneath.
  checks.append(checkRow(true, text('Done', 'Erledigt'), 'ChatGPT', text('Allowed', 'Erlaubt')),
    checkRow(false, text('Needs attention', 'Braucht Aufmerksamkeit'), text('Recovery kit', 'Wiederherstellungspaket'),
      text('Not saved yet', 'Noch nicht gesichert'), button(text('Fix…', 'Beheben …'), () => {})),
    // A new bleib's first backup is a calm suggestion until Protect is offered.
    checkRow('suggest', text('Suggested', 'Empfohlen'), text('Backup', 'Sicherung'),
      text('No backup yet', 'Noch keine Sicherung'), button(text('Set Up…', 'Einrichten …'), () => {})));
  // Passkey & Passphrase → Lock: the checked "Lock after" pop-up, the device switch and, while Never is on, the footer.
  let after = text('Never', 'Nie');
  const lockAfter = element('div');
  const choices = [text('After 10 Minutes', 'Nach 10 Minuten'), text('When the Browser Quits', 'Beim Beenden des Browsers'), text('Never', 'Nie')];
  const renderLockAfter = () => lockAfter.replaceChildren(menuButton(after, choices.map(label => ({ label, checked: label === after,
    run: () => { after = label; renderLockAfter(); lockAfter.querySelector('button')?.focus(); } })),
  text('Lock automatically', 'Automatisch sperren') + ', ' + after, 'popup').root);
  renderLockAfter();
  const device = text('Lock when your computer locks', 'Sperren, wenn dein Computer gesperrt wird');
  const deviceToggle = input('', 'checkbox');
  deviceToggle.checked = true;
  const lockSettings = formGroup(text('Lock', 'Sperren'), [[textPair(text('Lock automatically', 'Automatisch sperren')), lockAfter],
    [textPair(device), switchField(device, deviceToggle, false)]]);
  const neverNote = groupFooter(text('Always unlocked. Anyone using this browser can read your bleib.', 'Immer entsperrt. Jeder, der diesen Browser nutzt, kann dein bleib lesen.'));
  const neverBack = element('a', text('Lock automatically', 'Automatisch sperren'), 'footer-link');
  neverBack.href = '#';
  neverBack.addEventListener('click', event => event.preventDefault());
  neverNote.append(' ', neverBack);
  lockSettings.append(neverNote);
  const lists = element('div', '', 'grouped-form');
  const receipt = formGroup(text('Receipts', 'Belege'), [
    [textPair(text('Where', 'Wo')), element('span', text('Chat in Fixture AI', 'Chat in Fixture AI'), 'secondary')],
    [textPair(text('Why', 'Warum')), element('span', text('Plan a visit', 'Einen Besuch planen'), 'secondary')],
  ], 'stacked');
  lists.append(receipt);
  lists.append(rowList(text('Exceptions', 'Ausnahmen'), removable), rowList(text('Backup and recovery', 'Sicherung und Wiederherstellung'), checks),
    lockSettings);
  return [lists];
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

group('tokens', text('Tokens', 'Tokens'), ...tokenSheet()).classList.add('gallery-wide');
group('toolbar', text('Your bleib toolbar', 'Symbolleiste in Dein bleib'), libraryToolbar(), libraryToolbar('rtl', 'travel'));
group('buttons', text('Buttons', 'Tasten'), ...buttonStates());
group('fields', text('Fields and selection', 'Felder und Auswahl'), ...formStates());
group('menus', text('Menus and popovers', 'Menüs und Einblendungen'), ...menuStates());
group('dialogs', text('Sheets, alerts and files', 'Dialoge, Warnungen und Dateien'), ...sheetStates());
group('display', text('Lists and status', 'Listen und Status'), ...displayStates(), ...guidanceStates());
group('settings-lists', text('Exceptions, checks and lock', 'Ausnahmen, Prüfungen und Sperren'), ...settingsListStates());
group('tips', text('Tips', 'Tipps'), ...tipStates());
group('pills', text('Pills', 'Pills'), ...pillStates());
group('sidebar', text('Sidebar', 'Seitenleiste'), sidebarState());
group('tells', text('Tells', 'Hinweise'), tellState(), privateAskState(), privateAskState(true));
group('setup', text('Setup assistant', 'Einrichtungsassistent'), setupState());
group('split-example', text('Split view', 'Geteilte Ansicht'), splitStates());
group('states', text('States', 'Zustände'), stateGrid()).classList.add('gallery-wide');
group('variants', text('Right to left and long German', 'Rechts nach links und lange Bezeichnungen'), ...variantStates()).classList.add('gallery-wide');
windowLayout(app, toolbar, nav, content);
watchMeasures();
refreshMeasures();
