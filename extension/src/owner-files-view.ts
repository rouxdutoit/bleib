import { recordTipEvent, showTip } from './ui/tips';
import { tipContents, tipRules } from './tip-catalog';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { type VaultStatus } from './vault-onboarding';
import { downloadFile, type FileAction } from './vault-files';
import type { ActivityReceipt, Kind, Receipt } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { actions, button, element } from './ui/elements';
import { factLabel } from './fact-labels';
import { dialog, doneAction, kindLabel, kindPill, paginate, type OwnerView, type Page } from './owner-controls';
import { radioGroup, alert, searchField, symbolPill } from './ui/forms';
import { formGroup, ownerIcon, providerIcon, textPair } from './ui/layout';
import { menuButton } from './ui/menu';
import { reviewQueue } from './ui/review-queue';
import { cardPills, pillRemove } from './ui/bleib-card';
import { relevance } from '../../wallet/src/local-memory';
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
    const receipt = (result.value as Page<ActivityReceipt>).items[0];
    if (back) stage.append(actions(button(view.language === 'de' ? 'Alle Aktivitäten' : 'All activity', back)));
    if (receipt) stage.append(receiptCard(view, receipt));
    return;
  }
  const result = await ownerCall({ action: 'summary' });
  if (!view.report(result)) return;
  const more = menuButton(view.language === 'de' ? 'Mehr' : 'More', [
    { label: copy.exportReceipts, run: () => openReceiptExport(view, vault) },
    { label: copy.verify, run: async () => {
      const result = await ownerCall({ action: 'verify-receipts' });
      if (view.report(result)) view.banner(copy.verified);
    } },
  ], view.language === 'de' ? 'Mehr' : 'More', 'form');
  stage.querySelector('.owner-toolbar')?.append(more.root);
  await receiptList(view, memory);
  stage.append(weeklyWidget(view, result.value as Summary));
  await changeHistory(view);
}

async function openReceiptExport(view: OwnerView, vault?: VaultStatus) {
  const { copy } = view;
  if (desktop) {
    if (view.report(await ownerMessage({ action: 'owner-file', file: 'export-receipts', language: view.language }))) view.banner(copy.exported);
    return;
  }
  dialog(view, copy.exportReceipts, shell => {
    const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
    const feedback = alert();
    const save = doneAction(view, copy.exportReceipts, copy.exported, () => downloadFile('export-receipts', view.language, proof.run), feedback);
    return { body: [...proof.controls, feedback], primary: save };
  });
}

function weeklyWidget({ copy, language }: OwnerView, summary: Summary) {
  const card = element('section', '', 'card weekly-widget');
  const heading = element('h2', copy.weekly, 'widget-heading');
  const total = element('p', '', 'weekly-total');
  const { facts, agents, hasBrowserDrafts } = summary;
  const count = !hasBrowserDrafts ? copy.facts(facts, agents) : language === 'de'
    ? `${facts === 1 ? 'Angabe' : 'Angaben'} in Belegen für ${agents} ${agents === 1 ? 'KI' : 'KIs'}`
    : `${facts === 1 ? 'detail' : 'details'} in receipts for ${agents} ${agents === 1 ? 'AI' : 'AIs'}`;
  total.append(element('strong', String(facts)), document.createTextNode(' ' + count));
  const privacy = element('p', '', 'widget-privacy secondary');
  privacy.append(ownerIcon(summary.hostedHealth ? 'favorite' : 'lock'), document.createTextNode(
    summary.hostedHealth ? (hasBrowserDrafts ? copy.healthReview : copy.healthShared) : summary.healthKnown ? copy.healthStayed : copy.healthReview));
  card.append(heading, total, ...(facts > 0 ? [privacy] : []));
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

type MemorySource = { id: string; title?: string; kind: Kind };

async function receiptList(view: OwnerView, initialMemory?: string) {
  const { stage, copy, language } = view;
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const sources = await ownerCall({ action: 'receipt-sources' });
  if (!stage.isConnected || !view.report(sources)) return;
  const scope = radioGroup(t('Show activity', 'Aktivität anzeigen'), 'activity-scope', [
    ['ai', t('By AI', 'Nach KI')], ['memory', t('By memory', 'Nach Erinnerung')],
  ], true);
  if (initialMemory) scope.querySelector<HTMLInputElement>('input[value=memory]')!.checked = true;
  const filters = element('div', '', 'receipt-filters');
  const queue = reviewQueue(t('Receipts', 'Belege'), t('Receipt details', 'Details zum Beleg'), t('Back to receipts', 'Zurück zu den Belegen'), copy.receiptEmpty);
  queue.root.classList.add('activity-inspector');
  const search = searchField(t('Search memories', 'Erinnerungen suchen'), 120, t('Clear search', 'Suche leeren'));
  const more = button(copy.more, () => refresh(true));
  more.hidden = true;
  const switchers = element('div', '', 'activity-switchers');
  filters.append(scope, switchers);
  stage.append(filters, queue.root, more);
  void recordTipEvent('visit-activity').then(() => showTip(tipRules, 'activity', tipContents(language), { anchor: scope }));
  let agent: string | undefined;
  let kind: Kind | undefined;
  let memory = initialMemory;
  let memorySources: MemorySource[] | undefined;
  let revision = 0;
  let next: number | null = null;
  let receipts: ActivityReceipt[] = [];
  const onMemory = () => scope.querySelector<HTMLInputElement>('input:checked')?.value === 'memory';

  function currentFilters() {
    if (onMemory()) {
      const source = memorySources?.find(item => item.id === memory);
      const selected = source ? symbolPill(source.title ?? kindLabel(view, source.kind)) : undefined;
      if (selected) pillRemove(selected, t('Clear memory filter', 'Erinnerungsfilter löschen'), async () => {
        memory = undefined;
        if (!desktop) history.replaceState(null, '', '#receipts');
        await refresh();
        search.control.focus();
      });
      switchers.replaceChildren(search.root, ...(selected ? [cardPills(selected)] : []));
      return;
    }
    const kinds = Object.keys(kindLabels).filter(value => value !== 'travel' && value !== 'food') as Kind[];
    const selected = (sources.value as [string, string][]).find(([id]) => id === agent)?.[1];
    const byAI = menuButton(selected ?? copy.anyAI, [
      { label: copy.anyAI, checked: !agent, run: () => { agent = undefined; return refresh(); } },
      ...(sources.value as [string, string][]).map(([id, name]) => ({ label: name, checked: id === agent,
        run: () => { agent = id; return refresh(); } })),
    ], copy.who + ' · ' + (selected ?? copy.anyAI), 'form');
    const byKind = menuButton(kind ? kindLabel(view, kind) : copy.anyKind, [
      { label: copy.anyKind, checked: !kind, run: () => { kind = undefined; return refresh(); } },
      ...kinds.map(value => ({ label: kindLabel(view, value), checked: kind === value,
        run: () => { kind = value; return refresh(); } })),
    ], copy.kind + ' · ' + (kind ? kindLabel(view, kind) : copy.anyKind), 'form');
    switchers.replaceChildren(byAI.root, byKind.root);
  }

  async function refresh(continuation = false) {
    const version = ++revision;
    if (onMemory() && !memorySources) {
      const result = await ownerCall({ action: 'receipt-memory-sources' });
      if (version !== revision || !stage.isConnected || !view.report(result)) return;
      memorySources = result.value as MemorySource[];
    }
    if (!continuation) currentFilters();
    if (onMemory() && !memory) {
      more.hidden = true;
      const query = search.control.value.trim().toLocaleLowerCase(language);
      const items = (memorySources ?? []).filter(item => !query || (item.title ?? kindLabel(view, item.kind)).toLocaleLowerCase(language).includes(query) ||
        relevance(query, item.title ?? '', item.kind));
      queue.update(items.map(item => {
        const title = item.title ?? kindLabel(view, item.kind);
        const activate = async () => { memory = item.id; await refresh(); };
        const open = button(t('Show receipts', 'Belege anzeigen'), activate);
        const details = element('section', '', 'card');
        details.append(element('h2', title), actions(open));
        return { group: t('Memories with activity', 'Erinnerungen mit Aktivität'), title, view: details, activate, icon: () => ownerIcon('schedule') };
      }));
      return;
    }
    const result = await ownerCall({ action: 'receipts', offset: continuation ? next ?? 0 : 0,
      ...(onMemory() ? { memory } : { agent, kind }) });
    if (!stage.isConnected || version !== revision || !view.report(result)) return;
    const page = result.value as Page<ActivityReceipt>;
    receipts = continuation ? [...receipts, ...page.items] : page.items;
    next = page.next;
    more.hidden = next === null;
    queue.update(receipts.map(receipt => ({
      group: new Date(receipt.time).toLocaleDateString(language, { dateStyle: 'long' }),
      title: receipt.agent, detail: [receipt.purpose, new Date(receipt.time).toLocaleTimeString(language, { timeStyle: 'short' })].filter(Boolean).join(' · '),
      view: receiptCard(view, receipt), icon: () => providerIcon(receipt.agent, receipt.provider),
    })));
    if (!receipts.length && (agent || kind || memory)) {
      queue.root.querySelector('.split-list')?.append(button(t('Clear filters', 'Filter zurücksetzen'), async () => {
        agent = kind = memory = undefined;
        await refresh();
      }));
    }
  }
  scope.addEventListener('change', () => { void refresh(); });
  search.control.addEventListener('input', () => { memory = undefined; void refresh(); });
  stage.addEventListener('keydown', event => {
    if (onMemory() && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      search.control.focus();
    }
  });
  await refresh();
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

function receiptCard(view: OwnerView, entry: ActivityReceipt) {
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
  const automatic = entry.browser_share_mode === 'automatic' && entry.browser_account_hint;
  const account: [string, string][] = automatic ? [[language === 'de' ? 'Kontohinweis' : 'Account hint', automatic.slice(0, 8)]] : [];
  const working: [string, string][] = entry.working_rules ? [[language === 'de' ? 'Arbeitsregeln' : 'Working rules', String(entry.working_rules.count)],
    ...(entry.working_rules.project ? [[language === 'de' ? 'Projekt' : 'Project', entry.working_rules.project] as [string, string]] : [])] : [];
  const fields = formGroup(copy.receipts, ([[copy.where, where], [copy.when, date], [copy.why, entry.purpose], ...account, ...working] as const)
    .map(([label, value]) => [textPair(label), element('span', value, 'secondary')]));
  const disclosed = entry.insertion === 'unconfirmed' ?
    (language === 'de' ? 'Einfügen nicht bestätigt' : 'Insertion not confirmed') : automatic
      ? language === 'de' ? 'Automatisch hinzugefügt' : 'Added automatically'
      : entry.browser_site ? language === 'de' ? 'In deinen Entwurf eingefügt' : 'Added to your draft' : copy.shared;
  card.append(head, fields,
    ...(entry.content ? [element('h3', disclosed)] : []), ...sharedDetails(view, entry), withheld,
    ...(entry.skipped?.length ? [element('p', copy.omitted, 'secondary')] : []), fingerprint);
  return card;
}
