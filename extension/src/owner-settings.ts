import { resetTips } from './ui/tips';
import { automaticBackupControl, backupSaved, onBackupSaved } from './folder-backup-view';
import { protectWallet } from './owner-protection';
import { protectionTitle } from './tip-catalog';
import { sharingDefaults } from './memory-review';
import { words } from './memory-library-copy';
import { unlockMethods } from './owner-unlock-settings';
import { lockGroup } from './lock-settings-view';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { exportButton } from './owner-files-view';
import { restoreRow } from './owner-restore';
import { backupReminder, type VaultStatus } from './vault-onboarding';
import { ownerSymbol } from './ui/owner-symbols';
import { vaultCopy } from './vault-copy';
import { downloadFile, saveKit } from './vault-files';
import { button, element, link } from './ui/elements';
import { memorySettingsUrl, memorySteps } from './memory-guide';
import { broughtFrom, emptyMemoryKey } from './import-checklist';
import { possessive } from './import-reveal-copy';
import { dialog, doneAction, kindLabel, type OwnerView } from './owner-controls';
import { menuButton } from './ui/menu';
import type { SharingChoice } from '../../wallet/src/memory-assistance';
import { sharingLabel } from './memory-library-copy';
import { alert, fieldError, input, select, switchField } from './ui/forms';
import { accents, accentValue, saveAccent, type Accent } from './ui/appearance';
import { formGroup, groupFooter, listRows, navigationRow, placeholderGroup, providerIcon, rowContent, rowList, textPair } from './ui/layout';
import { formatDateTime } from './memory-library-copy';
import { deleteEverything } from './owner-memories';
import { ais } from './owner-sharing';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import type { Reply } from './messages';
import { providers, sites } from './providers';
import { chatAccessPane } from './site-access-view';
import { setSmarterSuggestions, smarterSuggestions } from './model-host';
import { settingsPanes, type SettingsPane } from './bleib-places';
import { keyboardShortcuts, suggestionPreferences } from './owner-suggestions';
import { readSetupCheck, setupCheckPane, setupCheckValue } from './owner-setup-check';
import { whatsNewPane } from './owner-whats-new';
import { readableExportRow } from './owner-readable-export';
import { desktopBuild } from './desktop-build';
import { feedbackSettings } from './owner-chat-feedback';

export type { SettingsPane };

type Navigation = { pane?: SettingsPane; open(pane: SettingsPane): void | Promise<void> };

export function settingsPane(value: string | undefined): SettingsPane | undefined {
  return settingsPanes.find(pane => pane === value);
}

function labels(view: OwnerView) {
  const { copy, language } = view;
  return {
    suggestions: copy.learning, backup: copy.backupLabel,
    providerMemory: copy.memory, unlockMethods: vaultCopy(language).unlockMethods,
    chatAccess: copy.chatAccess, defaults: words(language, 'Sharing Defaults', 'Voreinstellungen zum Teilen'),
    ais: copy.ais, setupCheck: words(language, 'Setup Check', 'Einrichtungscheck'), whatsNew: words(language, 'What’s New', 'Neuigkeiten'),
    keyboard: words(language, 'Keyboard Shortcuts', 'Tastaturkurzbefehle'),
    appearance: words(language, 'Appearance', 'Erscheinungsbild'),
  };
}

export function settingsTitle(view: OwnerView, pane?: SettingsPane) {
  return pane ? labels(view)[pane] : view.copy.settings;
}

function detailRow(title: string, pane: SettingsPane, open: Navigation['open'], value?: string, symbol = ownerSymbol(pane)) {
  const row = navigationRow(textPair(title), symbol, () => open(pane), value);
  row.dataset.settingsLink = pane;
  return row;
}

function recoveryControl(view: OwnerView, label: string, vault?: VaultStatus) {
  const copy = vaultCopy(view.language);
  const t = (en: string, de: string) => words(view.language, en, de);
  return button(label, () => {
    dialog(view, copy.kit, shell => {
      const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
      const output = alert();
      // Saved, the sheet closes and the row says so, as Save panels end; nothing is left to cancel.
      const action = doneAction(view, t('Save…', 'Sichern …'), copy.kitSaved, async () => {
        const result = await proof.run({ action: 'vault-recovery-kit', language: view.language });
        return result.state === 'owner_ok' ? saveKit(result.value as { kit: string; ticket: string }) : result;
      }, output, () => {
        shell.addEventListener('close', () => void view.reload(), { once: true });
        shell.close();
      });
      proof.watch(action);
      return { body: [...proof.controls, output], primary: action, subtitle: t(
        'The kit opens your backup if you lose your passkey or passphrase. Confirm it’s you to save it.',
        'Das Paket öffnet deine Sicherung, falls du deinen Passkey oder deine Passphrase verlierst. Bestätige, dass du es bist, um es zu speichern.') };
    });
  });
}

// Back Up Now, as Time Machine's: with a folder chosen it writes the next encrypted copy there at once and the row
// shows the new time; without one it asks for proof, then a Save panel.
function backUpNow(view: OwnerView, vault: VaultStatus | undefined, row: HTMLElement) {
  const { copy, language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const label = t('Back Up Now', 'Jetzt sichern');
  let shown = vault?.backupAt ?? 0;
  const showLast = (last: number) => {
    if (last < shown) return;
    shown = last;
    const line = row.querySelector('.secondary') ?? row.appendChild(element('span', '', 'secondary'));
    line.textContent = t('Last verified ' + formatDateTime(last, language), 'Zuletzt geprüft ' + formatDateTime(last, language));
  };
  onBackupSaved(row, showLast);
  const manual = desktop || !vault ? exportButton(view, 'backup', { trigger: label, title: copy.backup, save: t('Save…', 'Sichern …'), done: copy.backupDone,
    why: t('Confirm it’s you, then choose where to save the encrypted copy.', 'Bestätige, dass du es bist, und wähle dann einen Ort für die verschlüsselte Kopie.') }, vault)
    : backUpToFile(view, vault, label, backupSaved);
  if (desktop || !vault) return manual;
  void ownerMessage({ action: 'vault-folder-status' }).then(answer => {
    const folder = answer.state === 'owner_ok' ? answer.value as { active?: boolean; issue?: string } | undefined : undefined;
    // A folder bleib can no longer reach needs Choose…; any other issue is retried here, in the same folder.
    if (!folder?.active || folder.issue === 'permission' || !manual.isConnected) return;
    const direct = doneAction(view, label, t('Backed Up', 'Gesichert'), () => ownerMessage({ action: 'vault-folder-backup-now' }), undefined, async reply => {
      // A retry that worked clears the folder's issue, so the pane shows its state afresh.
      if (folder.issue) return view.reload();
      const last = (reply.value as { last?: number } | undefined)?.last;
      if (last) backupSaved(last);
    });
    // A row's command is a regular control; the window's one primary belongs to a footer.
    direct.classList.remove('primary');
    manual.replaceWith(direct);
  });
  return manual;
}

// Without a folder, Back Up Now is one step, as Time Machine's is: with a passkey it asks for it at
// once and then the Save panel; with a passphrase a sheet asks for it first. Success closes everything, says "Backup
// verified" and shows the time in the row; nothing is left to dismiss.
function backUpToFile(view: OwnerView, vault: VaultStatus, label: string, showLast: (last: number) => void) {
  const { copy, language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const finished = (reply: Reply) => {
    if (reply.state !== 'owner_ok') return false;
    showLast(Date.now());
    view.banner(copy.backupDone);
    return true;
  };
  const control = button(label, async () => {
    const direct = ownerVerification(view, vault);
    if (direct.usesPasskey()) {
      control.disabled = true;
      try {
        const reply = await downloadFile('backup', language, direct.run);
        if (reply.state !== 'cancelled' && !finished(reply)) view.report(reply);
      } finally { control.disabled = false; }
      return;
    }
    dialog(view, copy.backup, shell => {
      const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
      const output = alert();
      const save = button(t('Save…', 'Sichern …'), async () => {
        const reply = await downloadFile('backup', language, proof.run);
        if (finished(reply)) shell.close();
        else if (reply.state !== 'cancelled') view.report(reply, output);
      }, true);
      proof.watch(save);
      return { body: [...proof.controls, output], primary: save,
        subtitle: t('Confirm it’s you, then choose where to save the encrypted copy.', 'Bestätige, dass du es bist, und wähle dann einen Ort für die verschlüsselte Kopie.') };
    });
  });
  return control;
}

function backupForm(view: OwnerView, vault?: VaultStatus) {
  const { copy, language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const kit = t('Save Recovery Kit…', 'Sichern …');
  // The desktop app restores in its own Restore; in the browser the row starts the restore here.
  const restore = desktopBuild && desktop ? [textPair(t('Restore in another profile', 'In einem anderen Profil wiederherstellen')),
    button(t('Restore from Backup…', 'Aus Sicherung wiederherstellen …'), () => {
      dialog(view, copy.restore, () => [element('p', copy.restoreExplain)], words(language, 'Done', 'Fertig'));
    })] as const : restoreRow(view);
  const automatic = vault ? automaticBackupControl(view, vault) : [];
  const last = vault?.backupAt ? formatDateTime(vault.backupAt, language) : undefined;
  const encrypted = textPair(t('Encrypted backup', 'Verschlüsselte Sicherung'), last ? t('Last verified ' + last, 'Zuletzt geprüft ' + last) : undefined);
  const files = formGroup(t('Backup files', 'Sicherungsdateien'), [
    [encrypted, backUpNow(view, vault, encrypted)],
    // One export route, under the backup (Passwords' File → Export): the desktop owner exports its Markdown file here.
    desktop ? [textPair(t('Readable copy', 'Lesbare Kopie'), copy.exportExplain), exportButton(view, 'export-all',
      { trigger: copy.exportAll, title: copy.exportAll, save: copy.exportAll, why: copy.exportExplain, done: copy.exported }, vault)] as const
      : readableExportRow(view, vault),
    [textPair(t('Recovery kit', 'Wiederherstellungspaket'), vault?.kitSaved ? vaultCopy(language).kitSaved : undefined), desktop
      ? doneAction(view, kit, copy.reviewed, () => ownerMessage({ action: 'show-kit' }))
      : recoveryControl(view, kit, vault)],
  ]);
  if (vault && !automatic.length) files.append(groupFooter(backupReminder(view, vault.backupAt)));
  // Read top to bottom like Time Machine: what still needs doing, where backups go, the files, then restore.
  return [
    ...(vault && (!vault.kitSaved || !vault.backupAt)
      ? [formGroup('', [[textPair(protectionTitle(language), t('Save a recovery kit and an encrypted backup.',
        'Speichere ein Wiederherstellungspaket und eine verschlüsselte Sicherung.')),
      button(t('Set Up Protection', 'Schutz einrichten'), () => protectWallet(view, vault))]])] : []),
    ...automatic,
    files,
    formGroup(t('Restore', 'Wiederherstellen'), [
      restore,
    ]),
  ];
}

// One row per provider with one control (rule 3): Check in {AI} opens that AI's Memory setting itself. The row says
// the AI's memory state as bleib last saw it (off, where bleib saw it off or you said Done; on, where you left it on or
// the run found it on; or not seen yet), then the step left while it may still be on.
async function providerMemory(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const found = desktop ? undefined : await ownerMessage({ action: 'tour-memory-choices' });
  const choices = (found?.state === 'owner_ok' ? found.value : {}) as Partial<Record<string, string>>;
  const stored: Record<string, unknown> = desktop ? {} : await chrome.storage.local.get(emptyMemoryKey).catch(() => ({}));
  const seen = (stored[emptyMemoryKey] ?? {}) as Partial<Record<string, string>>;
  const rows = listRows();
  for (const site of sites) {
    const { name } = providers[site];
    const label = t(`Check in ${name}`, `In ${name} prüfen`);
    const open = desktop ? button(label, async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); })
      : link(label, memorySettingsUrl(site), true);
    const off = choices[site] === 'off' || choices[site] === 'done' || seen[site] === 'off';
    const on = !off && (choices[site] === 'later' || seen[site] === 'on');
    const state = off ? t(`${name}’s memory is off.`, `Das Gedächtnis von ${name} ist aus.`)
      : on ? t(`${name}’s memory is on.`, `Das Gedächtnis von ${name} ist an.`)
        : t(`bleib hasn’t seen ${possessive(name)} memory setting yet.`, `bleib hat die Gedächtnis-Einstellung von ${name} noch nicht gesehen.`);
    const step = memorySteps(site, view.language, !desktop && broughtFrom(localStorage, sites, site))[1];
    const item = element('li');
    item.dataset.providerMemory = site;
    item.dataset.memoryState = off ? 'off' : on ? 'on' : 'unknown';
    if (off) item.dataset.memoryOff = '';
    item.append(rowContent(element('div'), providerIcon(name), textPair(name, off ? state : `${state} ${step}`), open));
    rows.append(item);
  }
  // System Settings never repeats the pane's title as a group heading.
  return [rowList('', rows)];
}

async function chatAccess(view: OwnerView) {
  const { copy } = view;
  if (!desktop) return [chatAccessPane(view.language)];
  const output = alert();
  return [formGroup('', [[textPair(copy.disconnectBrowsersExplain),
    doneAction(view, copy.disconnectBrowsers, copy.browsersDisconnected,
      () => ownerCall({ action: 'disconnect-browsers' }), output)]]), output];
}

type Defaults = Awaited<ReturnType<typeof sharingDefaults>>;

// One row per AI account and category, each with the macOS pop-up button, as Safari's Websites settings list a pop-up
// per website. A choice applies at once and holds from the next draft; Suggest switches the category off there,
// including each of its memories' own Always Add.
function defaultsForm(view: OwnerView, defaults: Defaults, title: string) {
  const { language } = view;
  const active = defaults.filter(item => item.active);
  if (!active.length) return placeholderGroup(title, words(language, 'No sharing defaults yet.', 'Du hast noch keine Voreinstellungen zum Teilen.'));
  const output = alert();
  const group = formGroup(title, active.map(item => {
    const name = `${item.name} · ${kindLabel(view, item.kind)}`;
    const holder = element('div');
    const render = (current: SharingChoice) => holder.replaceChildren(menuButton(sharingLabel(language, current),
      (['always', 'ask'] as const).map(choice => ({
        label: sharingLabel(language, choice), checked: choice === current, disabled: choice === 'always' && !item.allowed,
        run: async () => {
          if (choice === current || !view.report(await ownerCall({ action: 'sharing-default', agent: item.id, kind: item.kind, choice }), output)) return;
          render(choice);
          holder.querySelector('button')?.focus();
        },
      })), name + ', ' + sharingLabel(language, current), 'popup').root);
    render(item.active!);
    return [textPair(name), holder];
  }));
  group.append(groupFooter(words(language, 'Choose Suggest and bleib stops adding that category by itself in that AI.',
    'Wähle „Vorschlagen“, und bleib fügt diese Kategorie in dieser KI nicht mehr von selbst hinzu.')), output);
  return group;
}

function smarterSuggestionsRow(view: OwnerView) {
  const { language } = view;
  const label = words(language, 'Smarter suggestions', 'Passendere Vorschläge');
  const explanation = words(language,
    'Better suggestions, worked out on this device. Works best on newer computers.',
    'Passendere Vorschläge, direkt auf diesem Gerät berechnet. Am besten auf neueren Computern.');
  const toggle = input('', 'checkbox');
  const description = textPair(label, explanation);
  const detail = description.querySelector('.secondary')!;
  detail.id = 'smarter-suggestions-explanation';
  toggle.setAttribute('aria-describedby', detail.id);
  toggle.checked = smarterSuggestions();
  toggle.addEventListener('change', () => {
    try { setSmarterSuggestions(toggle.checked); }
    catch { toggle.checked = !toggle.checked; view.report({ state: 'unavailable' }); }
  });
  return [description, switchField(label, toggle, false, 'regular')] as const;
}

function appearancePane(view: OwnerView) {
  const { language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const label = t('Accent', 'Akzentfarbe');
  const names: Record<Accent, string> = { neutral: 'Neutral', graphite: t('Graphite', 'Graphit'), slate: t('Slate', 'Schiefer') };
  const savedAccent = () => accentValue(document.documentElement.dataset.accent);
  const picker = select(accents.map(accent => [accent, names[accent]]), savedAccent());
  picker.id = 'appearance-accent';
  picker.setAttribute('aria-label', label);
  const error = fieldError(picker);
  picker.addEventListener('change', async () => {
    error.clear();
    const accent = accentValue(picker.value);
    try { await saveAccent(accent); }
    catch {
      if (picker.value !== accent) return;
      picker.value = savedAccent();
      error.show(t('Couldn’t save the accent. Try again.', 'Die Akzentfarbe konnte nicht gespeichert werden. Versuche es erneut.'));
    }
  });
  const group = formGroup('', [[textPair(label), picker]]);
  group.append(error.root);
  return desktop ? [group] : [group, feedbackSettings(view)];
}

// A What's New entry names an owner route; a Settings pane opens in place, with Back to Settings.
function openRoute(navigation: Navigation, route: string) {
  const pane = route.startsWith('settings/') ? settingsPane(route.slice('settings/'.length)) : undefined;
  if (pane) void navigation.open(pane);
  else location.hash = '#' + route;
}

async function contents(view: OwnerView, pane: SettingsPane, navigation: Navigation, vault?: VaultStatus): Promise<HTMLElement[]> {
  const { copy, language } = view;
  switch (pane) {
    case 'appearance': return appearancePane(view);
    case 'suggestions': {
      const reset = button(copy.resetLearning, () => {
        dialog(view, words(language, 'Reset what bleib learned?', 'Gelernte Vorschläge zurücksetzen?'), sheet => {
          const output = alert();
          const confirm = button(words(language, 'Reset', 'Zurücksetzen'), async () => {
            if (!view.report(await ownerCall({ action: 'reset-picker' }), output)) return;
            sheet.close();
            view.banner(copy.learningReset);
          }, true);
          return { body: [output], subtitle: copy.learningExplain, primary: confirm };
        });
      });
      const tips = button(words(language, 'Reset Tips', 'Tipps zurücksetzen'), async () => {
        await resetTips();
        view.banner(words(language, 'Tips will show again as you use bleib.', 'Tipps erscheinen wieder, während du bleib nutzt.'));
      });
      // System Settings never repeats the pane's title as a group heading.
      const learning = formGroup('', [[textPair(words(language, 'Learned choices', 'Gelernte Entscheidungen'), copy.learningExplain), reset],
        [textPair(words(language, 'Tips', 'Tipps'), words(language, 'Show each tip again at the moment it helps.',
          'Zeigt jeden Tipp wieder, wenn er gerade hilft.')), tips]]);
      const preferences = desktop ? [] : await suggestionPreferences(view);
      return GRANITE_ENABLED
        ? [formGroup('', [smarterSuggestionsRow(view)]), ...preferences, learning]
        : [...preferences, learning];
    }
    case 'backup': return backupForm(view, vault);
    case 'providerMemory': return providerMemory(view);
    case 'unlockMethods': return vault ? [unlockMethods(view, vault), ...desktop ? [] : [await lockGroup(view)]] : [];
    case 'chatAccess': return chatAccess(view);
    // System Settings never repeats the pane's title as a group heading.
    case 'defaults': return [defaultsForm(view, await sharingDefaults(view), '')];
    case 'setupCheck': return setupCheckPane(view, vault, navigation.open);
    case 'whatsNew': return whatsNewPane(view, route => openRoute(navigation, route));
    case 'keyboard': return desktop ? [] : keyboardShortcuts(view);
    default: return [];
  }
}

export async function settings(view: OwnerView, languagePicker: HTMLElement, navigation: Navigation, vault?: VaultStatus) {
  const { copy, language, stage } = view;
  const names = labels(view);
  const pane = navigation.pane === 'unlockMethods' && !vault ? undefined : navigation.pane;
  const form = element('div', '', 'grouped-form settings-form');
  form.dataset.settingsPane = pane ?? 'overview';
  stage.append(form);
  if (pane) {
    if (pane === 'ais') await ais({ ...view, stage: form });
    else {
      const controls = await contents(view, pane, navigation, vault);
      if (form.isConnected) form.append(...controls);
    }
    return;
  }
  const [defaults, checks] = await Promise.all([sharingDefaults(view), desktop ? undefined : readSetupCheck()]);
  if (!form.isConnected) return;
  const row = (key: SettingsPane, value?: string) => detailRow(names[key], key, navigation.open, value);
  // Setup Check's glyph says what its value says: a warning only while something needs the person (System Settings'
  // alert badge). A new bleib's suggestions are never a warning.
  const checkRowSymbol = () => ownerSymbol(checks?.some(item => item.state === 'warn') ? 'setupCheckOpen' : 'setupCheck');
  // The row says how your bleib opens today, as Touch ID & Password shows what is set up.
  const method = vault?.passkey ? 'Passkey' : vault?.passphrase ? copy.passphrase : undefined;
  const general = element('div', '', 'group-rows');
  general.append(rowContent(element('div', '', 'setting-choice'), ownerSymbol('language'), textPair(copy.language), languagePicker),
    row('appearance'), row('suggestions'), row('ais'),
    ...(desktop ? [] : [row('keyboard'), detailRow(names.setupCheck, 'setupCheck', navigation.open, setupCheckValue(language, checks), checkRowSymbol())]));
  const files = element('div', '', 'group-rows');
  files.append(row('backup'), ...(!desktop && vault ? [row('unlockMethods', method)] : []));
  const privacy = element('div', '', 'group-rows');
  const erase = rowContent(button('', () => deleteEverything(view, vault)), ownerSymbol('delete'), textPair(copy.deleteButton));
  erase.classList.add('destructive');
  erase.setAttribute('aria-haspopup', 'dialog');
  privacy.append(row('chatAccess'), row('providerMemory'), ...(defaults.some(item => item.active) ? [row('defaults')] : []));
  const eraseGroup = element('div', '', 'group-rows');
  eraseGroup.append(erase);
  // About, as System Settings → General → About: what changed in each version.
  const about = element('div', '', 'group-rows');
  if (!desktop) about.append(row('whatsNew', 'Version ' + chrome.runtime.getManifest().version));
  // Delete Everything stands alone in its own group, in red, with no heading (System Settings' Erase).
  form.append(rowList(words(language, 'General', 'Allgemein'), general), rowList(copy.data, files), rowList(copy.privacySettings, privacy),
    ...(desktop ? [] : [rowList(words(language, 'About', 'Über'), about)]), rowList('', eraseGroup));
}
