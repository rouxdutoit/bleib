import type { Kind, Receipt } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { actions, button, element } from './elements';
import { memoryGuide } from './memory-guide';
import { alert, description, dialog, doneAction, field, kindLabel, kindPill, paginate, password, section, select, type OwnerView } from './owner-controls';
import { deleteEverything } from './owner-memories';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { kindLabels } from './owner-copy';
import { sites } from './providers';

type FileAction = 'export-all' | 'export-receipts' | 'backup';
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
        const result = ownerMessage({ action: 'owner-file', file, language: view.language, passphrase: proof.value });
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
  const summary = result.value as Summary;
  stage.append(section(copy.facts(summary.facts, summary.agents),
    element('p', summary.hostedHealth ? copy.healthShared : summary.healthKnown ? copy.healthStayed : copy.healthReview, 'secondary')));
  stage.append(actions(exportButton(view, 'export-receipts', copy.exportReceipts, copy.exported),
    doneAction(view, copy.verify, copy.verified, () => ownerCall({ action: 'verify-receipts' }))));
  await receiptList(view);
  const history = element('details');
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

async function receiptList(view: OwnerView) {
  const { stage, copy } = view;
  const list = element('div', '', 'stack');
  const more = element('div');
  const sources = await ownerCall({ action: 'receipt-sources' });
  if (!view.report(sources)) return;
  const ai = select([['', copy.anyAI], ...(sources.value as [string, string][])], '');
  const kinds = Object.keys(kindLabels).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];
  const category = select([['', copy.anyKind], ...kinds.map(kind => [kind, kindLabel(view, kind)] as [string, string])], '');
  const filter = async () => {
    const kind = category.value ? category.value as Kind : undefined;
    const agent = ai.value || undefined;
    list.replaceChildren();
    more.replaceChildren();
    await paginate<Receipt>(view, more, offset => ({ action: 'receipts', offset, kind, agent }), items => {
      if (!items.length) list.append(element('p', copy.receiptEmpty, 'card'));
      for (const item of items) list.append(receiptCard(view, item));
    });
  };
  const filters = actions(field(copy.who, ai), field(copy.kind, category), button(copy.filter, filter));
  filters.classList.add('receipt-filters');
  stage.append(filters, list, more);
  await filter();
}

function receiptCard(view: OwnerView, entry: Receipt) {
  const { copy } = view;
  const exact = element('pre', entry.content || copy.nothingShared);
  exact.dir = 'auto';
  const stayed = !entry.not_shared_kinds ? element('p', copy.withheldUnavailable, 'secondary')
    : entry.not_shared_kinds.length ? actions(...entry.not_shared_kinds.map(kind => kindPill(view, kind)))
      : element('p', copy.nothingElse, 'secondary');
  const where = entry.destination === 'local' ? copy.onDevice
    : [entry.provider ?? entry.destination, entry.model, entry.destination_host, entry.destination_basis === 'observed' ? copy.observed : copy.declared].filter(Boolean).join(' · ');
  return section(entry.agent, description([
    [copy.who, entry.agent], [copy.where, where],
    [copy.when, new Date(entry.time).toLocaleString(view.language)], [copy.why, entry.purpose],
  ]), element('h3', copy.shared), exact, element('h3', copy.stayed), stayed,
  ...(entry.skipped?.length ? [element('p', copy.omitted)] : []), description([[copy.fingerprint, entry.hash]]));
}

export async function settings(view: OwnerView, languagePicker: HTMLElement) {
  const { stage, copy } = view;
  stage.append(section(copy.language, languagePicker),
    section(copy.data, element('p', copy.exportExplain), actions(exportButton(view, 'export-all', copy.exportAll, copy.exported)),
      actions(button(copy.deleteButton, () => deleteEverything(view)))),
    section(copy.backupLabel, element('p', copy.backupExplain), actions(exportButton(view, 'backup', copy.backup, copy.backupDone),
      ...(desktop ? [doneAction(view, copy.recovery, copy.reviewed, () => ownerMessage({ action: 'show-kit' }))] : [])),
      element('h3', copy.restore), element('p', copy.restoreExplain)),
  );
  const controls = await consent(view);
  stage.append(section(copy.consent, element('p', copy.consentExplain), controls),
    section(copy.memory, ...sites.map(site => memoryGuide(site, 'unknown', false, view.language, desktop
      ? async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); } : undefined))));
}

async function consent(view: OwnerView) {
  if (desktop) return actions(button(view.copy.disconnectBrowsers, () => {
    dialog(view, view.copy.disconnectBrowsers, () => [
      element('p', view.copy.disconnectBrowsersExplain),
      actions(doneAction(view, view.copy.disconnectBrowsers, view.copy.browsersDisconnected,
        () => ownerCall({ action: 'disconnect-browsers' }))),
    ]);
  }));
  const output = alert();
  const status = await ownerMessage({ action: 'consent-status' });
  const allowed = status.state === 'consent_granted';
  const withdraw = view.language === 'de' ? 'Zugriff entziehen' : 'Withdraw access';
  const update = button(withdraw, async () => {
    const result = await ownerMessage({ action: 'consent-withdraw' });
    if (result.state === 'consent_required') await view.reload();
    else view.report(result, output);
  });
  return actions(button(view.copy.browserSettings, async () => {
    const result = await ownerMessage({ action: 'provider-settings' });
    if (result.state !== 'opened') view.report(result, output);
  }), ...(allowed ? [update] : []), output);
}
