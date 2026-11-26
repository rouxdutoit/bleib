import { dialogSignal, ownerVerification } from './owner-proof-view';
import { type VaultStatus } from './vault-onboarding';
import { downloadFile, type FileAction } from './vault-files';
import type { Kind, Receipt } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { actions, button, element } from './ui/elements';
import { factLabel } from './fact-labels';
import { dialog, doneAction, kindLabel, kindPill, paginate, type OwnerView, type Page } from './owner-controls';
import { radioGroup, alert, description, symbolPill } from './ui/forms';
import { ownerIcon, providerIcon } from './ui/layout';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { kindLabels } from './owner-copy';
import { providers } from './providers';

type Summary = Awaited<ReturnType<Wallet['summary']>>;
type Change = Awaited<ReturnType<Wallet['memoryChanges']>>[number];

export function exportButton(view: OwnerView, file: FileAction, title: string, done: string, vault?: VaultStatus, trigger?: string) {
  if (desktop) return doneAction(view, trigger ?? title, done, () => ownerMessage({ action: 'owner-file', file, language: view.language }));
  return button(trigger ?? title, () => {
    dialog(view, title, shell => {
      const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
      const output = alert();
      const save = doneAction(view, title, done, () => downloadFile(file, view.language, proof.run), output);
      return [...proof.controls, actions(save), output];
    });
  }, !trigger);
}

export async function receipts(view: OwnerView, vault?: VaultStatus, memory?: string, id?: string, back?: () => Promise<void>) {
  const { stage, copy } = view;
  if (id) {
    const result = await ownerCall({ action: 'receipts', id, offset: 0 });
    if (!stage.isConnected || !view.report(result)) return;
    const receipt = (result.value as Page<Receipt>).items[0];
    if (back) stage.append(actions(button(view.language === 'de' ? 'Alle Aktivitäten' : 'All activity', back)));
    if (receipt) stage.append(receiptCard(view, receipt));
    return;
  }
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
