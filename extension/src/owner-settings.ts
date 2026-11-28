import { resetTips } from './ui/tips';
import { automaticBackupControl } from './folder-backup-view';
import { protectWallet } from './owner-protection';
import { protectionTitle } from './tip-catalog';
import { sharingDefaults } from './memory-review';
import { words } from './memory-library-copy';
import { unlockMethods } from './owner-unlock-settings';
import { lockGroup } from './lock-settings-view';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { exportButton } from './owner-files-view';
import { backupReminder, type VaultStatus } from './vault-onboarding';
import { ownerSymbol } from './ui/owner-symbols';
import { vaultCopy } from './vault-copy';
import { saveKit } from './vault-files';
import { button, element, link } from './ui/elements';
import { memorySettingsUrl, memorySteps } from './memory-guide';
import { dialog, doneAction, kindLabel, type OwnerView } from './owner-controls';
import { alert, input, switchField } from './ui/forms';
import { chevron, formGroup, groupFooter, listRows, navigationRow, placeholderGroup, providerIcon, rowContent, rowList, textPair } from './ui/layout';
import { formatDateTime } from './memory-library-copy';
import { deleteEverything } from './owner-memories';
import { ais } from './owner-sharing';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { providers, sites } from './providers';
import { siteAccessView } from './site-access-view';
import { setSmarterSuggestions, smarterSuggestions } from './model-host';
import { settingsPanes, type SettingsPane } from './bleib-places';
import { suggestionPreferences } from './owner-suggestions';
import { readSetupCheck, setupCheckPane, setupCheckValue } from './owner-setup-check';
import { whatsNewPane } from './owner-whats-new';
import { readableExportRow } from './owner-readable-export';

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
  };
}

export function settingsTitle(view: OwnerView, pane?: SettingsPane) {
  return pane ? labels(view)[pane] : view.copy.settings;
}

function detailRow(title: string, pane: SettingsPane, open: Navigation['open'], value?: string) {
  const row = navigationRow(textPair(title), ownerSymbol(pane), () => open(pane), value);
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
      const action = doneAction(view, t('Save…', 'Sichern …'), copy.kitSaved, async () => {
        const result = await proof.run({ action: 'vault-recovery-kit', language: view.language });
        return result.state === 'owner_ok' ? saveKit(result.value as { kit: string; ticket: string }) : result;
      }, output, () => { shell.addEventListener('close', () => void view.reload(), { once: true }); });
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
  const manual = exportButton(view, 'backup', { trigger: label, title: copy.backup, save: t('Save…', 'Sichern …'), done: copy.backupDone,
    why: t('Confirm it’s you, then choose where to save the encrypted copy.', 'Bestätige, dass du es bist, und wähle dann einen Ort für die verschlüsselte Kopie.') }, vault);
  if (desktop || !vault) return manual;
  void ownerMessage({ action: 'vault-folder-status' }).then(answer => {
    const folder = answer.state === 'owner_ok' ? answer.value as { active?: boolean; issue?: string } | undefined : undefined;
    if (!folder?.active || folder.issue || !manual.isConnected) return;
    const direct = doneAction(view, label, t('Backed Up', 'Gesichert'), () => ownerMessage({ action: 'vault-folder-backup-now' }), undefined, reply => {
      const last = (reply.value as { last?: number } | undefined)?.last;
      if (!last) return;
      const line = row.querySelector('.secondary') ?? row.appendChild(element('span', '', 'secondary'));
      line.textContent = t('Last verified ' + formatDateTime(last, language), 'Zuletzt geprüft ' + formatDateTime(last, language));
    });
    // A row's command is a regular control; the window's one primary belongs to a footer.
    direct.classList.remove('primary');
    manual.replaceWith(direct);
  });
  return manual;
}

function backupForm(view: OwnerView, vault?: VaultStatus) {
  const { copy, language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const kit = t('Save Recovery Kit…', 'Sichern …');
  const restore = t('Restore from Backup…', 'Aus Sicherung wiederherstellen …');
  const restoreHint = desktop ? copy.restoreExplain : t(
    'Open bleib in a new browser profile, choose Other Options, then Restore Your bleib. Have your encrypted backup and recovery kit ready.',
    'Öffne bleib in einem neuen Browserprofil, wähle „Weitere Optionen“ und dann „Dein bleib wiederherstellen“. Halte deine verschlüsselte Sicherung und dein Wiederherstellungspaket bereit.');
  const restoreControl = button(restore, () => {
    dialog(view, copy.restore, () => [element('p', restoreHint)], words(language, 'Done', 'Fertig'));
  });
  const automatic = vault ? automaticBackupControl(view, vault) : [];
  const last = vault?.backupAt ? formatDateTime(vault.backupAt, language) : undefined;
  const encrypted = textPair(t('Encrypted backup', 'Verschlüsselte Sicherung'), last ? t('Last verified ' + last, 'Zuletzt geprüft ' + last) : undefined);
  const files = formGroup(t('Backup files', 'Sicherungsdateien'), [
    [encrypted, backUpNow(view, vault, encrypted)],
    // One export route, under the backup (Passwords' File → Export): the desktop owner exports its Markdown file here.
    desktop ? [textPair(t('Readable copy', 'Lesbare Kopie'), copy.exportExplain), exportButton(view, 'export-all',
      { trigger: copy.exportAll, title: copy.exportAll, save: copy.exportAll, why: copy.exportExplain, done: copy.exported }, vault)] as const
      : readableExportRow(view, vault),
    [textPair(t('Recovery kit', 'Wiederherstellungspaket')), desktop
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
      [textPair(t('Restore in another profile', 'In einem anderen Profil wiederherstellen')), restoreControl],
    ]),
  ];
}

// One row per provider; its steps open in place under that row instead of doubling the rows.
function providerMemory(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const rows = listRows();
  for (const site of sites) {
    const { name } = providers[site];
    const label = t(`Check in ${name}`, `In ${name} prüfen`);
    const open = desktop ? button(label, async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); })
      : link(label, memorySettingsUrl(site), true);
    const steps = element('ol', '', 'memory-steps');
    steps.id = 'memory-steps-' + site;
    steps.dataset.providerSteps = site;
    steps.hidden = true;
    for (const step of memorySteps(site, view.language)) steps.append(element('li', step));
    const toggle = button('', () => {
      steps.hidden = !steps.hidden;
      toggle.setAttribute('aria-expanded', String(!steps.hidden));
    });
    toggle.classList.add('plain', 'disclosure-toggle');
    toggle.setAttribute('aria-label', t('Steps for ' + name, 'Schritte für ' + name));
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', steps.id);
    toggle.append(chevron());
    const accessory = element('span', '', 'row-accessory');
    accessory.append(open, toggle);
    const item = element('li');
    item.append(rowContent(element('div'), providerIcon(name), textPair(name), accessory), steps);
    rows.append(item);
  }
  return [rowList(t('Memory in your AIs', 'Memory in deinen KIs'), rows)];
}

async function chatAccess(view: OwnerView) {
  const { copy, language } = view;
  const output = alert();
  if (desktop) return [formGroup('', [[textPair(copy.disconnectBrowsersExplain),
    doneAction(view, copy.disconnectBrowsers, copy.browsersDisconnected,
      () => ownerCall({ action: 'disconnect-browsers' }), output)]]), output];
  const status = await ownerMessage({ action: 'consent-status' });
  const allowed = status.state === 'consent_granted';
  const pair = textPair(copy.chatAccess, allowed ? copy.consentExplain : copy.accessOff);
  const stop = doneAction(view, copy.disableChatAccess, copy.accessDisabled, async () => {
    const result = await ownerMessage({ action: 'consent-withdraw' });
    return result.state === 'consent_required' ? { state: 'owner_ok' } : result;
  }, output, () => { const hint = pair.querySelector('.secondary'); if (hint) hint.textContent = copy.accessOff; });
  // A row's command is a regular control; the window's one primary belongs to a footer.
  stop.classList.remove('primary');
  // Each AI's access is the list below, in this pane; nothing here opens another window (journey C P0-3).
  return [formGroup('', [[pair, element('span')]]), siteAccessView(language),
    ...(allowed ? [formGroup(words(language, 'Switch off access', 'Zugriff ausschalten'), [[textPair(copy.chatAccess), stop]])] : []), output];
}

type Defaults = Awaited<ReturnType<typeof sharingDefaults>>;

function defaultsForm(view: OwnerView, defaults: Defaults, title: string) {
  const active = defaults.filter(item => item.active);
  if (!active.length) return placeholderGroup(title, words(view.language, 'No sharing defaults yet.', 'Du hast noch keine Voreinstellungen zum Teilen.'));
  return formGroup(title, active.map(item => {
    const clear = doneAction(view, words(view.language, 'Remove default', 'Standard entfernen'), view.copy.saved,
      () => ownerCall({ action: 'sharing-default', agent: item.id, kind: item.kind, choice: null }));
    const choice = item.active === 'always' ? words(view.language, 'Always Add', 'Immer hinzufügen') : words(view.language, 'Ask Each Time', 'Jedes Mal fragen');
    return [textPair(`${item.name} · ${kindLabel(view, item.kind)}`, choice), clear];
  }));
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

// A What's New entry names an owner route; a Settings pane opens in place, with Back to Settings.
function openRoute(navigation: Navigation, route: string) {
  const pane = route.startsWith('settings/') ? settingsPane(route.slice('settings/'.length)) : undefined;
  if (pane) void navigation.open(pane);
  else location.hash = '#' + route;
}

async function contents(view: OwnerView, pane: SettingsPane, navigation: Navigation, vault?: VaultStatus): Promise<HTMLElement[]> {
  const { copy, language } = view;
  switch (pane) {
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
      // System Settings never repeats the pane's title as a group heading (journey C P2-8).
      const learning = formGroup('', [[textPair(copy.learningExplain), reset],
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
    case 'defaults': return [defaultsForm(view, await sharingDefaults(view), labels(view).defaults)];
    case 'setupCheck': return setupCheckPane(view, vault, navigation.open);
    case 'whatsNew': return whatsNewPane(view, route => openRoute(navigation, route));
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
  // The row says how your bleib opens today, as Touch ID & Password shows what is set up.
  const method = vault?.passkey ? 'Passkey' : vault?.passphrase ? copy.passphrase : undefined;
  const general = element('div', '', 'group-rows');
  general.append(rowContent(element('div', '', 'setting-choice'), ownerSymbol('language'), textPair(copy.language), languagePicker),
    row('suggestions'), row('ais'), ...(desktop ? [] : [row('setupCheck', setupCheckValue(language, checks))]));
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
