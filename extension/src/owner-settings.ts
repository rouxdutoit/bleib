import { automaticBackupControl } from './folder-backup-view';
import { sharingDefaults } from './memory-review';
import { words } from './memory-library-copy';
import { unlockMethods } from './owner-unlock-settings';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { exportButton } from './owner-files-view';
import { backupReminder, type VaultStatus } from './vault-onboarding';
import { ownerSymbol } from './ui/owner-symbols';
import { vaultCopy } from './vault-copy';
import { saveKit } from './vault-files';
import { button, element, link } from './ui/elements';
import { memorySettingsUrl, memorySteps } from './memory-guide';
import { dialog, doneAction, kindLabel, type OwnerView } from './owner-controls';
import { alert } from './ui/forms';
import { chevron, detailHeading, formGroup, providerIcon, rowContent, rowList, textPair } from './ui/layout';
import { deleteEverything } from './owner-memories';
import { ais } from './owner-sharing';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { providers, sites } from './providers';

const panes = ['suggestions', 'backup', 'export', 'providerMemory', 'unlockMethods', 'chatAccess', 'defaults', 'ais'] as const;
export type SettingsPane = typeof panes[number];
type Navigation = { pane?: SettingsPane; open(pane: SettingsPane): void | Promise<void>; back(): void | Promise<void> };

export function settingsPane(value: string | undefined): SettingsPane | undefined {
  return panes.find(pane => pane === value);
}

function labels(view: OwnerView) {
  const { copy, language } = view;
  return {
    suggestions: copy.learning, backup: copy.backupLabel, export: copy.exportLabel,
    providerMemory: copy.memory, unlockMethods: vaultCopy(language).unlockMethods,
    chatAccess: copy.chatAccess, defaults: words(language, 'Sharing defaults', 'Standards fürs Teilen'),
    ais: copy.ais,
  };
}

function detailRow(title: string, pane: SettingsPane, open: Navigation['open']) {
  const row = rowContent(button('', () => open(pane)), ownerSymbol(pane), textPair(title), chevron());
  row.dataset.settingsLink = pane;
  return row;
}

function recoveryControl(view: OwnerView, label: string, vault?: VaultStatus) {
  const copy = vaultCopy(view.language);
  return button(label, () => {
    dialog(view, copy.kit, shell => {
      const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
      const output = alert();
      const action = doneAction(view, copy.kit, copy.kitSaved, async () => {
        const result = await proof.run({ action: 'vault-recovery-kit' });
        return result.state === 'owner_ok' ? saveKit((result.value as { kit: string }).kit) : result;
      }, output);
      return [...proof.controls, action, output];
    });
  });
}

function backupForm(view: OwnerView, vault?: VaultStatus) {
  const { copy, language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const backUp = t('Back Up Now', 'Jetzt sichern');
  const kit = t('Save Recovery Kit…', 'Wiederherstellungspaket sichern …');
  const restore = t('Restore from Backup…', 'Aus Sicherung wiederherstellen …');
  const restoreHint = desktop ? copy.restoreExplain : t(
    'Open bleib in a fresh browser profile and choose Restore a backup. Have your encrypted backup and recovery kit ready.',
    'Öffne bleib in einem neuen Browserprofil und wähle „Sicherung wiederherstellen“. Halte deine verschlüsselte Sicherung und das Wiederherstellungspaket bereit.');
  const restoreControl = button(restore, () => {
    dialog(view, copy.restore, () => [element('p', restoreHint)]);
  });
  const automatic = vault ? automaticBackupControl(view, vault) : [];
  return [
    ...automatic,
    formGroup(t('Backup files', 'Sicherungsdateien'), [
      [textPair(t('Encrypted backup', 'Verschlüsselte Sicherung')), exportButton(view, 'backup', copy.backup, copy.backupDone, vault, backUp)],
      [textPair(t('Recovery kit', 'Wiederherstellungspaket')), desktop
        ? doneAction(view, kit, copy.reviewed, () => ownerMessage({ action: 'show-kit' }))
        : recoveryControl(view, kit, vault)],
    ]),
    ...(vault && !automatic.length ? [backupReminder(view, vault.backupAt)] : []),
    formGroup(t('Restore', 'Wiederherstellen'), [
      [textPair(t('Restore on another profile', 'In einem anderen Profil wiederherstellen')), restoreControl],
    ]),
  ];
}

function providerMemory(view: OwnerView) {
  const t = (en: string, de: string) => words(view.language, en, de);
  const rows = element('div', '', 'group-rows');
  for (const site of sites) {
    const { name } = providers[site];
    const label = t(`Check in ${name}`, `In ${name} prüfen`);
    const open = desktop ? button(label, async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); })
      : link(label, memorySettingsUrl(site), true);
    rows.append(rowContent(element('div'), providerIcon(name), textPair(name, memorySteps(site, view.language).join(' ')), open));
  }
  return [rowList(t('Providers', 'KI-Dienste'), rows)];
}

async function chatAccess(view: OwnerView) {
  const { copy, language } = view;
  const output = alert();
  if (desktop) return [formGroup(copy.privacySettings, [[textPair(copy.disconnectBrowsersExplain),
    doneAction(view, copy.disconnectBrowsers, copy.browsersDisconnected,
      () => ownerCall({ action: 'disconnect-browsers' }), output)]]), output];
  const status = await ownerMessage({ action: 'consent-status' });
  const allowed = status.state === 'consent_granted';
  const pair = textPair(words(language, 'Browser access', 'Browserzugriff'), allowed ? copy.consentExplain : copy.accessOff);
  const manage = button(copy.browserSettings, async () => {
    const result = await ownerMessage({ action: 'provider-settings' });
    if (result.state !== 'opened') view.report(result, output);
  });
  const stop = doneAction(view, copy.disableChatAccess, copy.accessDisabled, async () => {
    const result = await ownerMessage({ action: 'consent-withdraw' });
    return result.state === 'consent_required' ? { state: 'owner_ok' } : result;
  }, output, () => { const hint = pair.querySelector('.secondary'); if (hint) hint.textContent = copy.accessOff; });
  return [formGroup(copy.privacySettings, [[pair, allowed ? stop : manage]]), output];
}

type Defaults = Awaited<ReturnType<typeof sharingDefaults>>;

function defaultsForm(view: OwnerView, defaults: Defaults, title: string) {
  return formGroup(title, defaults.filter(item => item.active).map(item => {
    const clear = doneAction(view, words(view.language, 'Remove default', 'Standard entfernen'), view.copy.saved,
      () => ownerCall({ action: 'sharing-default', agent: item.id, kind: item.kind, choice: null }));
    return [textPair(`${item.name} · ${kindLabel(view, item.kind)}`), clear];
  }));
}

async function contents(view: OwnerView, pane: SettingsPane, vault?: VaultStatus): Promise<HTMLElement[]> {
  const { copy, language } = view;
  switch (pane) {
    case 'suggestions':
      return [formGroup(copy.learning, [[textPair(copy.learningExplain),
        doneAction(view, copy.resetLearning, copy.learningReset, () => ownerCall({ action: 'reset-picker' }))]])];
    case 'backup': return backupForm(view, vault);
    case 'export': return [formGroup(copy.exportLabel, [[textPair(copy.exportExplain),
      exportButton(view, 'export-all', copy.exportAll, copy.exported, vault, copy.exportAll)]])];
    case 'providerMemory': return providerMemory(view);
    case 'unlockMethods': return vault ? [unlockMethods(view, vault)] : [];
    case 'chatAccess': return chatAccess(view);
    case 'defaults': return [defaultsForm(view, await sharingDefaults(view), labels(view).defaults)];
    default: return [];
  }
}

export async function settings(view: OwnerView, languagePicker: HTMLElement, navigation: Navigation, vault?: VaultStatus) {
  const { copy, language, stage } = view;
  const names = labels(view);
  const pane = navigation.pane === 'unlockMethods' && !vault ? undefined : navigation.pane;
  const header = detailHeading(pane ? names[pane] : copy.settings, pane ? {
    label: words(language, 'Back to Settings', 'Zurück zu den Einstellungen'), run: navigation.back,
  } : undefined);
  const form = element('div', '', 'grouped-form settings-form');
  form.dataset.settingsPane = pane ?? 'overview';
  stage.append(header, form);
  if (pane) {
    header.querySelector('h1')?.focus({ preventScroll: true });
    if (pane === 'ais') await ais({ ...view, stage: form });
    else {
      const controls = await contents(view, pane, vault);
      if (form.isConnected) form.append(...controls);
    }
    return;
  }
  const defaults = await sharingDefaults(view);
  if (!form.isConnected) return;
  const row = (key: SettingsPane) => detailRow(names[key], key, navigation.open);
  const general = element('div', '', 'group-rows');
  general.append(rowContent(element('div', '', 'setting-choice'), ownerSymbol('language'), textPair(copy.language), languagePicker),
    row('suggestions'), row('ais'));
  const files = element('div', '', 'group-rows');
  files.append(row('backup'), row('export'), ...(!desktop && vault ? [row('unlockMethods')] : []));
  const privacy = element('div', '', 'group-rows');
  const erase = rowContent(button('', () => deleteEverything(view, vault)), ownerSymbol('delete'), textPair(copy.deleteButton));
  erase.classList.add('destructive');
  erase.setAttribute('aria-haspopup', 'dialog');
  privacy.append(row('chatAccess'), row('providerMemory'), ...(defaults.some(item => item.active) ? [row('defaults')] : []), erase);
  form.append(rowList(words(language, 'General', 'Allgemein'), general), rowList(copy.data, files), rowList(copy.privacySettings, privacy));
}
