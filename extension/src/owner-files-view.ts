import { showRecentSaves } from './recent-saves-view';
import { recordTipEvent, showTip } from './ui/tips';
import { tipContents, tipRules } from './tip-catalog';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { type VaultStatus } from './vault-onboarding';
import { downloadFile, type FileAction } from './vault-files';
import type { ActivityReceipt, Kind, Receipt } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { actions, button, element } from './ui/elements';
import { shortLabel } from './short-label';
import { dialog, doneAction, kindChoiceLabel, kindLabel, kindPill, paginate, type OwnerView, type Page } from './owner-controls';
import { radioGroup, alert, searchField, symbolPill } from './ui/forms';
import { chevron, formGroup, listRows, ownerIcon, placeholderRow, providerIcon, rowContent, textPair } from './ui/layout';
import { formatDate, formatDateTime } from './memory-library-copy';
import { menuButton } from './ui/menu';
import { reviewQueue } from './ui/review-queue';
import { cardPills, pillRemove } from './ui/bleib-card';
import { purposeTasks } from './receipt-purpose';
import { relevance } from '../../wallet/src/local-memory';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { kindLabels } from './owner-copy';
import { providers } from './providers';
import { aboutFacts } from '../../wallet/src/about-line';

type Summary = Awaited<ReturnType<Wallet['summary']>>;
type Change = Awaited<ReturnType<Wallet['memoryChanges']>>[number];

// The row's button opens a proof sheet whose title names the task, a line says why it asks, and the primary is the
// short verb for the Save panel that follows, so the sheet never repeats its own title.
export type ExportLabels = { trigger: string; title: string; why: string; save: string; done: string };

export function exportButton(view: OwnerView, file: FileAction, labels: ExportLabels, vault?: VaultStatus) {
  if (desktop) return doneAction(view, labels.trigger, labels.done, () => ownerMessage({ action: 'owner-file', file, language: view.language }));
  return button(labels.trigger, () => {
    dialog(view, labels.title, shell => {
      const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
      const output = alert();
      const save = doneAction(view, labels.save, labels.done, () => downloadFile(file, view.language, proof.run), output);
      proof.watch(save);
      return { body: [...proof.controls, output], subtitle: labels.why, primary: save };
    });
  });
}

export async function receipts(view: OwnerView, vault?: VaultStatus, memory?: string, id?: string, back?: () => Promise<void>) {
  const { stage, copy } = view;
  if (!id && !desktop) {
    const recent = element('div');
    stage.append(recent);
    void showRecentSaves(recent, view.language, 'window');
  }
  if (id) {
    const result = await ownerCall({ action: 'receipts', id, offset: 0 });
    if (!stage.isConnected || !view.report(result)) return;
    const receipt = (result.value as Page<ActivityReceipt>).items[0];
    if (back) stage.append(actions(button(view.language === 'de' ? 'Alles' : 'All Activity', back)));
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
    { label: copy.changes + '…', run: () => changeHistory(view) },
  ], view.language === 'de' ? 'Mehr' : 'More', 'form');
  stage.querySelector('.owner-toolbar')?.append(more.root);
  stage.classList.add('split-workspace');
  // The summary heads the receipts, as in Screen Time, and only when there is something true to sum up.
  const summary = result.value as Summary;
  const hasActivity = summary.facts > 0 || summary.browserInsertions > 0 || summary.unconfirmedInsertions > 0;
  await receiptList(view, memory, hasActivity ? weeklyWidget(view, summary) : undefined);
}

async function openReceiptExport(view: OwnerView, vault?: VaultStatus) {
  const { copy } = view;
  if (desktop) {
    if (view.report(await ownerMessage({ action: 'owner-file', file: 'export-receipts', language: view.language }))) view.banner(copy.exported);
    return;
  }
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  dialog(view, copy.exportReceipts, shell => {
    const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
    const feedback = alert();
    const save = doneAction(view, t('Export…', 'Exportieren …'), copy.exported, () => downloadFile('export-receipts', view.language, proof.run), feedback);
    proof.watch(save);
    return { body: [...proof.controls, feedback], primary: save,
      subtitle: t('Receipts show what each AI got. Confirm it’s you to save them as one JSON file.',
        'Belege zeigen, was jede KI bekommen hat. Bestätige, dass du es bist, um sie als JSON-Datei zu speichern.') };
  });
}

function weeklyWidget({ copy }: OwnerView, summary: Summary) {
  const card = element('section', '', 'card weekly-widget');
  const heading = element('h2', copy.weekly, 'widget-heading');
  const total = element('p', '', 'weekly-total');
  const { facts, agents, hostedHealth, healthKnown, browserInsertions, unconfirmedInsertions } = summary;
  card.append(heading);
  if (facts) {
    total.append(element('strong', String(facts)), document.createTextNode(' ' + copy.facts(facts, agents)));
    card.append(total);
  }
  if (browserInsertions) card.append(element('p', copy.browserInsertions(browserInsertions), 'secondary'));
  if (unconfirmedInsertions) card.append(element('p', copy.unconfirmedInsertions(unconfirmedInsertions), 'secondary'));
  if (hostedHealth || !healthKnown) {
    const privacy = element('p', '', 'widget-privacy secondary');
    privacy.append(ownerIcon(hostedHealth ? 'favorite' : 'receipt_long'),
      document.createTextNode(hostedHealth ? copy.healthShared : copy.healthReview));
    card.append(privacy);
  }
  return card;
}

// A secondary record, so it opens from More rather than sitting under every receipt list.
function changeHistory(view: OwnerView) {
  const { copy, language } = view;
  dialog(view, copy.changes, () => {
    const rows = listRows();
    rows.classList.add('text-rows');
    const next = element('div');
    void paginate<Change>(view, next, offset => ({ action: 'memory-changes', offset }), items => {
      if (!items.length && !rows.childElementCount) rows.append(placeholderRow(language === 'de' ? 'Noch keine Änderungen.' : 'No changes yet.'));
      for (const item of items) {
        const row = element('li');
        row.append(rowContent(element('div'), null, textPair(item.action === 'saved' ? copy.changeSaved :
          item.action === 'superseded' ? copy.changeSuperseded : copy.changeUndo), element('span', formatDateTime(item.time, language), 'secondary')));
        rows.append(row);
      }
    });
    const group = element('section', '', 'grouped-list');
    group.append(rows);
    return [group, next];
  }, language === 'de' ? 'Fertig' : 'Done');
}

type MemorySource = { id: string; title?: string; kind: Kind };

async function receiptList(view: OwnerView, initialMemory?: string, summary?: HTMLElement) {
  const { stage, copy, language } = view;
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const sources = await ownerCall({ action: 'receipt-sources' });
  if (!stage.isConnected || !view.report(sources)) return;
  const scope = radioGroup(t('Show activity', 'Aktivität anzeigen'), 'activity-scope', [
    ['ai', t('By AI', 'Nach KI')], ['memory', t('By Memory', 'Nach Erinnerung')],
  ], true);
  if (initialMemory) scope.querySelector<HTMLInputElement>('input[value=memory]')!.checked = true;
  const filters = element('div', '', 'receipt-filters');
  const queue = reviewQueue(t('Receipts', 'Belege'), t('Receipt details', 'Details zum Beleg'), t('Back to receipts', 'Zurück zu den Belegen'), copy.receiptEmpty);
  queue.root.classList.add('activity-inspector');
  const search = searchField(t('Search memories', 'Erinnerungen suchen'), 120, t('Clear Search', 'Suche leeren'), t('Search', 'Suchen'));
  const more = button(copy.more, () => refresh(true));
  const switchers = element('div', '', 'activity-switchers');
  filters.append(scope, switchers);
  // Nothing to filter before the first receipt (decision 11: one empty state, no controls without data).
  filters.hidden = !(sources.value as unknown[]).length;
  stage.append(filters, queue.root);
  // The tip teaches the receipts list, so it leads that list inline and covers nothing (TipKit's inline TipView).
  void recordTipEvent('visit-activity').then(() => showTip(tipRules, 'activity', tipContents(language), { mount: node => queue.tip.replaceChildren(node) }));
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
      if (selected) pillRemove(selected, t('Clear Memory Filter', 'Erinnerungsfilter löschen'), async () => {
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
    ], copy.who + ' · ' + (selected ?? copy.anyAI), 'popup');
    const byKind = menuButton(kind ? kindChoiceLabel(view, kind) : copy.anyKind, [
      { label: copy.anyKind, checked: !kind, run: () => { kind = undefined; return refresh(); } },
      ...kinds.map(value => ({ label: kindChoiceLabel(view, value), checked: kind === value,
        run: () => { kind = value; return refresh(); } })),
    ], copy.kind + ' · ' + (kind ? kindChoiceLabel(view, kind) : copy.anyKind), 'popup');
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
      const query = search.control.value.trim().toLocaleLowerCase(language);
      const items = (memorySources ?? []).filter(item => !query || (item.title ?? kindLabel(view, item.kind)).toLocaleLowerCase(language).includes(query) ||
        relevance(query, item.title ?? '', item.kind));
      queue.update(items.map(item => {
        const title = item.title ?? kindLabel(view, item.kind);
        const activate = async () => { memory = item.id; await refresh(); };
        const open = button(t('Show Receipts', 'Belege anzeigen'), activate);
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
    // Drafts never sent fold into one Not Sent group under the receipts that reached an AI, so the list leads with what
    // was shared.
    const shown = [...receipts.filter(receipt => !unsent(receipt)), ...receipts.filter(unsent)];
    queue.update(shown.map(receipt => ({
      group: unsent(receipt) ? t('Not Sent', 'Nicht gesendet') : formatDate(receipt.time, language),
      title: receipt.agent, detail: receiptSubtitle(view, receipt),
      view: receiptCard(view, receipt), icon: () => providerIcon(receipt.agent, receipt.provider),
    })), { header: summary, footer: next === null ? undefined : actions(more), empty: filteredEmpty() });
    if (!receipts.length && (agent || kind || memory)) {
      queue.root.querySelector('.split-list .empty-state')?.append(button(t('Clear Filters', 'Filter zurücksetzen'), async () => {
        agent = kind = memory = undefined;
        await refresh();
      }));
    }
  }
  // A filtered list with nothing in it names its filter ("No receipts for Money."), never the first-run line.
  function filteredEmpty() {
    if (onMemory() && memory) return t('No receipts for this memory.', 'Keine Belege für diese Erinnerung.');
    const ai = agent ? (sources.value as [string, string][]).find(([id]) => id === agent)?.[1] : undefined;
    const category = kind ? kindLabel(view, kind) : undefined;
    if (ai && category) return t(`No receipts for ${category} in ${ai}.`, `Keine Belege für ${category} in ${ai}.`);
    const named = category ?? ai;
    return named ? t(`No receipts for ${named}.`, `Keine Belege für ${named}.`) : undefined;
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

// The short labels of what a receipt shared ("Aisle seat", "Vegetarian", "Train"), as the ask and the chat receipt
// name them; a message sent without some of the added details names only those it held.
function sharedLabels(language: OwnerView['language'], entry: ActivityReceipt) {
  if (!entry.content) return [];
  const facts = aboutFacts(entry.content, entry.kinds.length) ?? entry.content.split('\n');
  return entry.kinds.flatMap((kind, index) => entry.sent_entries && !entry.sent_entries.includes(index) ? []
    : [shortLabel(facts.length === entry.kinds.length ? facts[index]! : '', kind, language)]);
}

// A list row reads as a person would say it: the task, then what went ("Trip planning · Aisle seat, Vegetarian, Train").
function receiptSubtitle(view: OwnerView, entry: ActivityReceipt) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  // A receipt where nothing went says so, so it never reads like a share.
  // A draft never sent sits under its Not Sent heading, which says so once.
  const shared = entry.content ? sharedLabels(view.language, entry).map(label => label.text).join(', ') : t('Nothing shared', 'Nichts geteilt');
  return [purposeTasks(entry.purpose).join(', '), shared].filter(Boolean).join(' · ');
}

const unsent = (entry: ActivityReceipt) => Boolean(entry.content) && (entry.insertion === 'unsent' || entry.insertion === 'unconfirmed');

function sharedDetails({ copy, language }: OwnerView, entry: ActivityReceipt) {
  if (!entry.content) return [element('p', copy.nothingShared, 'secondary')];
  // Plain secondary text, as the chat receipt shows it: a box would read as a field to type in.
  const exact = element('p', entry.content, 'secondary receipt-exact');
  exact.dir = 'auto';
  return [pillList(sharedLabels(language, entry).map(label => symbolPill(label.text, label.symbol))), disclosure(copy.exactText, exact)];
}

function pillList(pills: HTMLElement[]) {
  const list = element('ul', '', 'shared-values');
  list.setAttribute('role', 'list');
  for (const pill of pills) {
    const item = element('li');
    item.append(pill);
    list.append(item);
  }
  return list;
}

// The Mac disclosure: a chevron that turns down as the section opens (Finder's Get Info), never the HTML triangle.
function disclosure(title: string, contents: HTMLElement) {
  const root = element('details', '', 'receipt-disclosure');
  const summary = element('summary');
  summary.append(chevron(), document.createTextNode(title));
  root.append(summary, contents);
  return root;
}

function receiptDestination({ copy }: OwnerView, entry: Receipt) {
  if (entry.destination === 'local') return copy.onDevice;
  if (entry.browser_site && Object.hasOwn(providers, entry.browser_site)) return copy.chatDestination(providers[entry.browser_site].name);
  const evidence = entry.destination_basis === 'observed' ? copy.observed : copy.toolDestination(entry.agent);
  return [entry.provider ?? entry.destination, entry.model, entry.destination_host, evidence].filter(Boolean).join(' · ');
}

// A draft add counts as shared only once its message is sent; until then the receipt says so.
function receiptState({ language }: OwnerView, entry: ActivityReceipt) {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  if (entry.insertion === 'unconfirmed') return t('Insertion not confirmed', 'Einfügen nicht bestätigt');
  if (entry.insertion === 'unsent') return t('Added to a draft · not sent', 'Zu einem Entwurf hinzugefügt · nicht gesendet');
  if (entry.insertion === 'sent') return entry.browser_share_mode === 'automatic' ? t('Added automatically · sent', 'Automatisch hinzugefügt · gesendet')
    : t('Sent with your message', 'Mit deiner Nachricht gesendet');
}

function receiptCard(view: OwnerView, entry: ActivityReceipt) {
  const { copy, language } = view;
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const card = element('section', '', 'card receipt-card');
  const head = element('div', '', 'card-identity');
  const name = element('h2', entry.agent);
  name.dir = 'auto';
  head.append(providerIcon(entry.agent, entry.provider), name);
  const where = receiptDestination(view, entry);
  const date = formatDateTime(entry.time, language);
  // The details that stayed are pills like the ones sent, in the same leading-aligned row.
  const stayed = !entry.not_shared_kinds ? element('p', copy.withheldUnavailable, 'secondary')
    : entry.not_shared_kinds.length ? pillList(entry.not_shared_kinds.map(kind => kindPill(view, kind)))
      : element('p', copy.nothingElse, 'secondary');
  const automatic = entry.browser_share_mode === 'automatic' && entry.browser_account_hint;
  // Codes a person rarely needs wait under More details: the receipt's ID and, for an automatic add, which account of
  // the AI it was for.
  const technical = element('div', '', 'receipt-technical');
  technical.append(...(automatic ? [element('p', `${copy.aiAccount}: ${automatic.slice(0, 8)}`, 'secondary')] : []),
    element('p', copy.receiptId + ': ', 'secondary'));
  technical.lastElementChild!.append(element('code', entry.hash));
  const fingerprint = disclosure(copy.fingerprint, technical);
  const withheld = element('div', '', 'receipt-withheld');
  const label = element('h3', '');
  label.append(ownerIcon('lock'), document.createTextNode(copy.stayed));
  withheld.append(label, stayed);
  const working: [string, string][] = entry.working_rules ? [[language === 'de' ? 'Arbeitsregeln' : 'Working rules', String(entry.working_rules.count)],
    ...(entry.working_rules.project ? [[language === 'de' ? 'Projekt' : 'Project', entry.working_rules.project] as [string, string]] : [])] : [];
  const fields = formGroup(copy.receipts, ([[copy.where, where], [copy.when, date], [copy.why, purposeTasks(entry.purpose).join(', ')], ...working] as const)
    .map(([label, value]) => [textPair(label), element('span', value, 'secondary')]));
  const disclosed = receiptState(view, entry) ?? (automatic ? t('Added automatically', 'Automatisch hinzugefügt')
    : entry.browser_site ? t('Added to your draft', 'In deinen Entwurf eingefügt') : copy.shared);
  card.append(head, fields,
    ...(entry.content ? [element('h3', disclosed)] : []), ...sharedDetails(view, entry), withheld,
    ...(entry.skipped?.length ? [element('p', copy.omitted, 'secondary')] : []), fingerprint);
  return card;
}
