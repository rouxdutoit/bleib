import { automaticBackupControl } from './folder-backup-view';
import { sharingDefaults } from './memory-review';
import { words } from './memory-library-copy';
import { unlockMethods } from './owner-unlock-settings';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { backupReminder, type VaultStatus } from './vault-onboarding';
import { ownerSymbol } from './ui/owner-symbols';
import { vaultCopy } from './vault-copy';
import { downloadFile, saveKit, type FileAction } from './vault-files';
import type { Kind, Receipt } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { actions, button, element } from './ui/elements';
import { factLabel } from './fact-labels';
import { memoryGuide } from './memory-guide';
import { dialog, doneAction, kindLabel, kindPill, paginate, type OwnerView } from './owner-controls';
import { radioGroup, alert, description, symbolPill } from './ui/forms';
import { chevron, disclosureRow, ownerIcon, providerIcon, rowContent, rowList, textPair } from './ui/layout';
import { deleteEverything } from './owner-memories';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { kindLabels } from './owner-copy';
import { providers, sites } from './providers';

type Summary = Awaited<ReturnType<Wallet['summary']>>;
type Change = Awaited<ReturnType<Wallet['memoryChanges']>>[number];

function exportButton(view: OwnerView, file: FileAction, title: string, done: string, vault?: VaultStatus) {
  if (desktop) return doneAction(view, title, done, () => ownerMessage({ action: 'owner-file', file, language: view.language }));
  return button(title, () => {
    dialog(view, title, shell => {
      const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
      const output = alert();
      const save = doneAction(view, title, done, () => downloadFile(file, view.language, proof.run), output);
      return [...proof.controls, actions(save), output];
    });
  }, true);
}

export async function receipts(view: OwnerView, vault?: VaultStatus, memory?: string) {
  const { stage, copy } = view;
  const result = await ownerCall({ action: 'summary' });
  if (!view.report(result)) return;
  const toolbar = actions(exportButton(view, 'export-receipts', copy.exportReceipts, copy.exported, vault),
    doneAction(view, copy.verify, copy.verified, () => ownerCall({ action: 'verify-receipts' })));
  toolbar.classList.add('receipt-tools');
  stage.append(weeklyWidget(view, result.value as Summary), toolbar);
  await receiptList(view, memory);
  await changeHistory(view);
}

function weeklyWidget({ copy }: OwnerView, summary: Summary) {
  const card = element('section', '', 'card weekly-widget');
  const heading = element('h2', copy.weekly, 'widget-heading');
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

async function receiptList(view: OwnerView, memory?: string) {
  const { stage, copy } = view;
  const sources = await ownerCall({ action: 'receipt-sources' });
  if (!view.report(sources)) return;
  const ai = radioGroup(copy.who, 'receipt-ai', [['', copy.anyAI], ...(sources.value as [string, string][])], true);
  const kinds = (Object.keys(kindLabels) as (keyof typeof kindLabels)[]).filter(kind => kind !== 'travel' && kind !== 'food');
  const category = radioGroup(copy.kind, 'receipt-kind', [['', copy.anyKind], ...kinds.map(kind => [kind, kindLabel(view, kind)] as [string, string])]);
  const details = element('details', '', 'filter-categories');
  const summary = element('summary', copy.anyKind);
  details.append(summary, category);
  const filters = element('div', '', 'receipt-filters');
  const output = element('div');
  if (memory) {
    const entry = await ownerCall({ action: 'memory-detail', id: memory });
    const title = (entry.value as { title?: string } | undefined)?.title;
    if (title) {
      const remove = button(view.language === 'de' ? 'Alle Erinnerungen' : 'All memories', async () => {
        memory = undefined;
        if (!desktop) history.replaceState(null, '', '#receipts');
        constraint.remove();
        await filter();
      });
      const constraint = actions(symbolPill(title), remove);
      stage.append(constraint);
    }
  }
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
    await paginate<Receipt>(view, more, offset => ({ action: 'receipts', offset, kind, agent, memory }), items => {
      if (!items.length) list.append(element('p', kind || agent || memory ? copy.noMatchingReceipts : copy.receiptEmpty, 'card'));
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
  head.append(providerIcon(entry.agent, entry.provider), name);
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

function settingsRow(label: string, role: Parameters<typeof ownerSymbol>[0], ...content: HTMLElement[]) {
  const row = disclosureRow(textPair(label), ownerSymbol(role));
  const body = element('div', '', 'stack disclosure-body');
  body.append(...content);
  row.append(body);
  return row;
}

function recoveryControl(view: OwnerView, vault?: VaultStatus) {
  const copy = vaultCopy(view.language);
  return button(copy.kit, () => { dialog(view, copy.kit, shell => {
    const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
    const output = alert();
    const action = doneAction(view, copy.kit, copy.kitSaved, async () => {
      const result = await proof.run({ action: 'vault-recovery-kit' });
      return result.state === 'owner_ok' ? saveKit((result.value as { kit: string }).kit) : result;
    }, output);
    return [...proof.controls, actions(action), output];
  }); });
}

export async function settings(view: OwnerView, languagePicker: HTMLElement, vault?: VaultStatus) {
  const { stage, copy } = view;
  const form = element('div', '', 'grouped-form');
  const rows = element('div', '', 'group-rows');
  const language = rowContent(element('div', '', 'setting-choice'), ownerSymbol('language'), textPair(copy.language), languagePicker);
  const backup = settingsRow(copy.backupLabel, 'backup', element('p', copy.backupExplain, 'secondary recovery-explanation'),
    actions(exportButton(view, 'backup', copy.backup, copy.backupDone, vault),
      ...(desktop ? [doneAction(view, copy.recovery, copy.reviewed, () => ownerMessage({ action: 'show-kit' }))] : [recoveryControl(view, vault)])),
    ...(vault ? [backupReminder(view, vault.backupAt), ...automaticBackupControl(view, vault)] : []),
    element('h3', copy.restore), element('p', desktop ? copy.restoreExplain : vaultCopy(view.language).restoreHelp, 'secondary recovery-explanation'));
  const file = settingsRow(copy.exportLabel, 'export', element('p', copy.exportExplain, 'secondary'),
    actions(exportButton(view, 'export-all', copy.exportAll, copy.exported, vault)));
  const guides = settingsRow(copy.memory, 'providerMemory', ...sites.map(site =>
    memoryGuide(site, 'unknown', false, view.language, desktop
      ? async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); } : undefined)));
  const learning = settingsDetailRow(copy.learning, 'suggestions', () => {
    dialog(view, copy.learning, () => ({
      body: [element('p', copy.learningExplain)],
      primary: doneAction(view, copy.resetLearning, copy.learningReset, () => ownerCall({ action: 'reset-picker' })),
    }), copy.close).classList.add('settings-sheet');
  });
  const defaults = await sharingDefaults(view);
  if (!stage.isConnected) return;
  const defaultsTitle = words(view.language, 'Sharing defaults', 'Standards fürs Teilen');
  rows.append(language, learning, backup, file, guides);
  if (defaults.some(item => item.active)) {
    rows.append(settingsDetailRow(defaultsTitle, 'defaults', () => {
      dialog(view, defaultsTitle, () => defaults.filter(item => item.active).map(item => {
        const label = `${item.name} · ${kindLabel(view, item.kind)}`;
        const clear = doneAction(view, words(view.language, 'Remove default', 'Standard entfernen'), copy.saved,
          () => ownerCall({ action: 'sharing-default', agent: item.id, kind: item.kind, choice: null }));
        return actions(element('p', label), clear);
      }), copy.close);
    }));
  }
  if (!desktop && vault) {
    const method = unlockMethods(view, vault);
    rows.append(method);
    if (vault.viaRecovery) method.open = true;
  }
  const privacy = element('div', '', 'group-rows');
  const erase = rowContent(button('', () => deleteEverything(view, vault)), ownerSymbol('delete'), textPair(copy.deleteButton));
  erase.classList.add('destructive');
  erase.setAttribute('aria-haspopup', 'dialog');
  privacy.append(settingsDetailRow(copy.chatAccess, 'chatAccess', () => showChatAccess(view)), erase);
  form.append(rowList(copy.data, rows), rowList(copy.privacySettings, privacy));
  stage.append(form);
}

function settingsDetailRow(title: string, role: Parameters<typeof ownerSymbol>[0], open: () => void | Promise<void>) {
  const row = rowContent(button('', open), ownerSymbol(role), textPair(title), chevron());
  row.setAttribute('aria-haspopup', 'dialog');
  return row;
}

async function showChatAccess(view: OwnerView) {
  const { copy } = view;
  const output = alert();
  if (desktop) {
    dialog(view, copy.chatAccess, () => ({
      body: [element('p', copy.disconnectBrowsersExplain), output],
      primary: doneAction(view, copy.disconnectBrowsers, copy.browsersDisconnected,
        () => ownerCall({ action: 'disconnect-browsers' }), output),
    }), copy.close).classList.add('settings-sheet');
    return;
  }
  const status = await ownerMessage({ action: 'consent-status' });
  if (!view.stage.isConnected) return;
  const allowed = status.state === 'consent_granted';
  const description = element('p', allowed ? copy.consentExplain : copy.accessOff);
  const primary = allowed
    ? doneAction(view, copy.disableChatAccess, copy.accessDisabled, async () => {
      const result = await ownerMessage({ action: 'consent-withdraw' });
      return result.state === 'consent_required' ? { state: 'owner_ok' } : result;
    }, output, () => { description.textContent = copy.accessOff; })
    : button(copy.browserSettings, async () => {
      const result = await ownerMessage({ action: 'provider-settings' });
      if (result.state !== 'opened') view.report(result, output);
    }, true);
  dialog(view, copy.chatAccess, () => ({ body: [description, output], primary }), copy.close).classList.add('settings-sheet');
}
