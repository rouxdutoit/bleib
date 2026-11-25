import { canUsePasskey, usePasskey } from './passkey';
import { backupReminder, type VaultStatus } from './vault-onboarding';
import { vaultCopy } from './vault-copy';
import { downloadFile, saveKit, type FileAction } from './vault-files';
import type { Kind, Receipt } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { mark } from './card-icons';
import { actions, button, element } from './elements';
import { factLabel } from './fact-labels';
import { memoryGuide } from './memory-guide';
import { alert, description, dialog, doneAction, field, kindLabel, kindPill, paginate, password, symbolPill, type OwnerView } from './owner-controls';
import { disclosureRow, iconTile, ownerIcon, providerTile, rowList, textPair } from './owner-layout';
import { deleteEverything } from './owner-memories';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { kindLabels } from './owner-copy';
import { providers, sites } from './providers';

type Summary = Awaited<ReturnType<Wallet['summary']>>;
type Change = Awaited<ReturnType<Wallet['memoryChanges']>>[number];

function exportButton(view: OwnerView, file: FileAction, title: string, done: string) {
  if (desktop) return doneAction(view, title, done, () => ownerMessage({ action: 'owner-file', file, language: view.language }));
  return button(title, () => {
    dialog(view, title, () => {
      const proof = password();
      const output = alert();
      const save = doneAction(view, title, done, () => {
        if (!proof.reportValidity()) return Promise.resolve({ state: 'cancelled' });
        const result = downloadFile(file, view.language, proof.value);
        proof.value = '';
        return result;
      }, output);
      return [field(view.copy.passphrase, proof), actions(save), output];
    });
  }, true);
}

export async function receipts(view: OwnerView) {
  const { stage, copy } = view;
  const result = await ownerCall({ action: 'summary' });
  if (!view.report(result)) return;
  const toolbar = actions(exportButton(view, 'export-receipts', copy.exportReceipts, copy.exported),
    doneAction(view, copy.verify, copy.verified, () => ownerCall({ action: 'verify-receipts' })));
  toolbar.classList.add('receipt-tools');
  for (const control of toolbar.children) control.classList.add('quiet');
  stage.append(weeklyWidget(view, result.value as Summary), toolbar);
  await receiptList(view);
  await changeHistory(view);
}

function weeklyWidget({ copy }: OwnerView, summary: Summary) {
  const card = element('section', '', 'card weekly-widget');
  const heading = element('h2', '', 'widget-heading');
  const logo = element('span', '', 'brand-mark');
  logo.append(mark());
  heading.append(logo, document.createTextNode(copy.weekly));
  const total = element('p', '', 'weekly-total');
  total.append(element('strong', String(summary.facts)), document.createTextNode(' ' + copy.facts(summary.facts, summary.agents)));
  const privacy = element('p', '', 'widget-privacy secondary');
  privacy.append(ownerIcon(summary.hostedHealth ? 'favorite' : 'lock'), document.createTextNode(
    summary.hostedHealth ? copy.healthShared : summary.healthKnown ? copy.healthStayed : copy.healthReview));
  card.append(heading, total, privacy);
  return card;
}

async function changeHistory(view: OwnerView) {
  const { stage, copy } = view;
  const history = element('details', '', 'card history-disclosure');
  const changes = element('div', '', 'stack');
  const next = element('div');
  history.append(element('summary', copy.changes), changes, next);
  stage.append(history);
  await paginate<Change>(view, next, offset => ({ action: 'memory-changes', offset }), items => {
    for (const item of items) changes.append(element('p', [
      item.action === 'saved' ? copy.changeSaved : item.action === 'superseded' ? copy.changeSuperseded : copy.changeUndo,
      new Date(item.time).toLocaleString(view.language),
    ].join(' · ')));
  });
}

function filterPills(label: string, name: string, choices: [string, string][]) {
  const group = element('fieldset', '', 'filter-pills');
  group.append(element('legend', label));
  for (const [index, [value, text]] of choices.entries()) {
    const option = element('label', '', 'filter-pill');
    const radio = element('input');
    radio.type = 'radio';
    radio.name = name;
    radio.value = value;
    radio.checked = index === 0;
    option.append(radio, element('span', text));
    group.append(option);
  }
  return group;
}

async function receiptList(view: OwnerView) {
  const { stage, copy } = view;
  const sources = await ownerCall({ action: 'receipt-sources' });
  if (!view.report(sources)) return;
  const ai = filterPills(copy.who, 'receipt-ai', [['', copy.anyAI], ...(sources.value as [string, string][])]);
  ai.classList.add('segmented');
  const kinds = (Object.keys(kindLabels) as (keyof typeof kindLabels)[]).filter(kind => kind !== 'travel' && kind !== 'food');
  const category = filterPills(copy.kind, 'receipt-kind', [['', copy.anyKind], ...kinds.map(kind => [kind, kindLabel(view, kind)] as [string, string])]);
  const details = element('details', '', 'filter-categories');
  const summary = element('summary', copy.anyKind);
  details.append(summary, category);
  const filters = element('div', '', 'receipt-filters');
  const output = element('div');
  filters.append(ai, details);
  stage.append(filters, output);
  const filter = async () => {
    const picked = category.querySelector<HTMLInputElement>(':checked');
    const kind = (picked?.value || undefined) as Kind | undefined;
    const agent = ai.querySelector<HTMLInputElement>(':checked')?.value || undefined;
    summary.textContent = kind ? kindLabel(view, kind) : copy.anyKind;
    const list = element('div', '', 'stack receipt-list');
    const more = element('div');
    output.replaceChildren(list, more);
    await paginate<Receipt>(view, more, offset => ({ action: 'receipts', offset, kind, agent }), items => {
      if (!items.length) list.append(element('p', kind || agent ? copy.noMatchingReceipts : copy.receiptEmpty, 'card'));
      for (const item of items) list.append(receiptCard(view, item));
    });
  };
  filters.addEventListener('change', () => { void filter(); });
  await filter();
}

const aboutMe = /^(?:About me|Über mich): /u;

function sharedDetails({ copy, language }: OwnerView, entry: Receipt) {
  if (!entry.content) return [element('p', copy.nothingShared, 'secondary')];
  const exact = element('pre', entry.content);
  exact.dir = 'auto';
  const prefix = aboutMe.exec(entry.content);
  const facts = prefix ? entry.content.slice(prefix[0].length).split(' · ') : entry.content.split('\n');
  const list = element('ul', '', 'shared-values');
  list.setAttribute('role', 'list');
  entry.kinds.forEach((kind, index) => {
    const label = factLabel(facts.length === entry.kinds.length ? facts[index]! : '', kind, language);
    const item = element('li');
    item.append(symbolPill(label.text, label.symbol));
    list.append(item);
  });
  const disclosure = element('details', '', 'receipt-disclosure');
  disclosure.append(element('summary', copy.exactText), exact);
  return [list, disclosure];
}

function receiptDestination({ copy }: OwnerView, entry: Receipt) {
  if (entry.destination === 'local') return copy.onDevice;
  if (entry.browser_site && Object.hasOwn(providers, entry.browser_site)) return copy.chatDestination(providers[entry.browser_site].name);
  const evidence = entry.destination_basis === 'observed' ? copy.observed : copy.toolDestination(entry.agent);
  return [entry.provider ?? entry.destination, entry.model, entry.destination_host, evidence].filter(Boolean).join(' · ');
}

function receiptCard(view: OwnerView, entry: Receipt) {
  const { copy, language } = view;
  const card = element('section', '', 'card receipt-card');
  const head = element('div', '', 'card-identity');
  const name = element('h2', entry.agent);
  name.dir = 'auto';
  head.append(providerTile(entry.agent, entry.provider), name);
  const where = receiptDestination(view, entry);
  const date = new Date(entry.time).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' });
  const stayed = !entry.not_shared_kinds ? element('p', copy.withheldUnavailable, 'secondary')
    : entry.not_shared_kinds.length ? actions(...entry.not_shared_kinds.map(kind => kindPill(view, kind)))
      : element('p', copy.nothingElse, 'secondary');
  const fingerprint = element('details', '', 'receipt-disclosure');
  fingerprint.append(element('summary', copy.fingerprint), element('code', entry.hash));
  const withheld = element('div', '', 'receipt-withheld');
  const label = element('h3', '');
  label.append(ownerIcon('lock'), document.createTextNode(copy.stayed));
  withheld.append(label, stayed);
  card.append(head, description([[copy.where, where], [copy.when, date], [copy.why, entry.purpose]]),
    ...(entry.content ? [element('h3', copy.shared)] : []), ...sharedDetails(view, entry), withheld,
    ...(entry.skipped?.length ? [element('p', copy.omitted, 'secondary')] : []), fingerprint);
  return card;
}

function settingsRow(label: string, icon: Parameters<typeof iconTile>[0], ...content: HTMLElement[]) {
  const row = disclosureRow(textPair(label), iconTile(icon));
  const body = element('div', '', 'stack disclosure-body');
  body.append(...content);
  row.append(body);
  return row;
}

function recoveryControl(view: OwnerView, enroll = false) {
  const localized = vaultCopy(view.language);
  const title = enroll ? localized.enroll : localized.kit;
  return button(title, () => { dialog(view, title, () => {
    const proof = password();
    const output = alert();
    const action = doneAction(view, title, enroll ? localized.enrolled : localized.kitSaved, async () => {
      if (!proof.reportValidity()) return { state: 'cancelled' };
      const passphrase = proof.value;
      proof.value = '';
      if (enroll) return usePasskey(undefined, passphrase);
      const response = await ownerMessage({ action: 'vault-recovery-kit', passphrase });
      if (response.state === 'owner_ok') saveKit((response.value as { kit: string }).kit);
      return response;
    }, output);
    return [field(view.copy.passphrase, proof), actions(action), output];
  }); });
}

export async function settings(view: OwnerView, languagePicker: HTMLElement, vault?: VaultStatus) {
  const { stage, copy } = view;
  const rows = element('div', '', 'group-rows');
  const language = element('div', '', 'owner-cell setting-choice');
  language.append(iconTile('tune'), textPair(copy.language), languagePicker);
  const backup = settingsRow(copy.backupLabel, 'lock', element('p', copy.backupExplain, 'secondary recovery-explanation'),
    actions(exportButton(view, 'backup', copy.backup, copy.backupDone),
      ...(desktop ? [doneAction(view, copy.recovery, copy.reviewed, () => ownerMessage({ action: 'show-kit' }))] : [recoveryControl(view)])),
    ...(vault ? [backupReminder(view, vault.backupAt)] : []),
    element('h3', copy.restore), element('p', desktop ? copy.restoreExplain : vaultCopy(view.language).restoreHelp, 'secondary recovery-explanation'));
  const file = settingsRow(copy.exportLabel, 'badge', element('p', copy.exportExplain, 'secondary'),
    actions(exportButton(view, 'export-all', copy.exportAll, copy.exported)));
  const guides = settingsRow(copy.memory, 'person', ...sites.map(site =>
    memoryGuide(site, 'unknown', false, view.language, desktop
      ? async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); } : undefined)));
  const learning = settingsRow(copy.learning, 'tune', element('p', copy.learningExplain, 'secondary'),
    actions(doneAction(view, copy.resetLearning, copy.learningReset, () => ownerCall({ action: 'reset-picker' }))));
  rows.append(language, learning, backup, file, guides);
  if (!desktop && canUsePasskey) rows.append(settingsRow(vaultCopy(view.language).withPasskey, 'lock', actions(recoveryControl(view, true))));
  stage.append(rowList(copy.data, rows));
  const access = await consent(view);
  const privacy = element('div', '', 'group-rows');
  const erase = button('', () => deleteEverything(view));
  erase.classList.add('owner-cell', 'destructive');
  erase.setAttribute('aria-haspopup', 'dialog');
  erase.append(iconTile('lock'), textPair(copy.deleteButton));
  privacy.append(access, erase);
  stage.append(rowList(copy.privacySettings, privacy));
}

async function consent(view: OwnerView) {
  const { copy } = view;
  if (desktop) return settingsRow(copy.stopReading, 'person', element('p', copy.desktopConsentExplain, 'secondary'),
    actions(button(copy.disconnectBrowsers, () => {
      dialog(view, copy.disconnectBrowsers, () => [
        element('p', copy.disconnectBrowsersExplain),
        actions(doneAction(view, copy.disconnectBrowsers, copy.browsersDisconnected,
          () => ownerCall({ action: 'disconnect-browsers' }))),
      ]);
    })));
  const output = alert();
  const status = await ownerMessage({ action: 'consent-status' });
  const allowed = status.state === 'consent_granted';
  const update = button(copy.stopReading, async () => {
    const result = await ownerMessage({ action: 'consent-withdraw' });
    if (result.state === 'consent_required') await view.reload();
    else view.report(result, output);
  });
  const manage = button(copy.browserSettings, async () => {
    const result = await ownerMessage({ action: 'provider-settings' });
    if (result.state !== 'opened') view.report(result, output);
  });
  return settingsRow(copy.stopReading, 'person', element('p', allowed ? copy.consentExplain : copy.accessOff, 'secondary'),
    actions(manage, ...(allowed ? [update] : [])), output);
}
