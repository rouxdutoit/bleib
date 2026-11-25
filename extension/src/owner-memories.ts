import { setupExample } from './vault-onboarding';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import type { VaultStatus } from './vault-onboarding';
import { isSlot, slotLabels } from '../../wallet/src/slots';
import type { Entry, Kind, Proposal } from '../../wallet/src/domain';
import { actions, button, element } from './ui/elements';
import { factLabel } from './fact-labels';
import { kindLabels } from './owner-copy';
import { dialog, doneAction, kindLabel, kindPill, kindSymbol, paginate, type OwnerView } from './owner-controls';
import { searchField, alert, field, input, section, select, symbolPill } from './ui/forms';
import { emptyState, panel, chevron, listRows, listRowText, ownerIcon, providerIcon, rowContent, rowList } from './ui/layout';
import { exportImportButton, pendingImportReviews } from './owner-import';
import { endSession, ownerCall } from './owner-transport';

const alwaysPrivate = new Set(['identity', 'contact', 'location', 'health', 'finances', 'relationships', 'credentials', 'private']);
const kinds = Object.keys(kindLabels).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];

function memoryLabel(view: OwnerView, entry: Entry) {
  const fact = factLabel(entry.title, entry.kind, view.language);
  const fallback = factLabel('', entry.kind, view.language);
  const kind: keyof typeof kindLabels = entry.kind !== 'preferences' ? entry.kind
    : ['flight', 'airline_seat'].includes(fact.symbol) || entry.slot === 'seat' || entry.slot?.startsWith('travel.') ? 'travel'
      : ['eco', 'restaurant', 'local_cafe', 'group'].includes(fact.symbol) || (entry.slot === 'tea' || entry.slot?.startsWith('food.')) ? 'food' : entry.kind;
  return { kind, text: fact.text === fallback.text ? entry.title : fact.text,
    symbol: fact.text === fallback.text ? kindSymbol(kind) : fact.symbol };
}

function entryLine(view: OwnerView, entry: Entry, label: ReturnType<typeof memoryLabel>, privateKinds: Set<Kind>,
  remove: (row: HTMLLIElement) => void) {
  const privateEntry = entry.sensitive || entry.ownerOnly || alwaysPrivate.has(entry.kind) || privateKinds.has(entry.kind);
  const row = element('li', '', 'memory-row');
  const open = button('', () => entryDetails(view, entry.id, label.text, () => remove(row)));
  open.setAttribute('aria-haspopup', 'dialog');
  const kind = kindLabel(view, label.kind);
  const metadata = privateEntry ? [kind, view.copy.private] : [kind];
  const text = listRowText(entry.title, metadata);
  rowContent(open, ownerIcon(label.symbol), text.label, chevron());
  row.append(open);
  return { row, kind, showInSection: text.showInSection,
    searchText: [entry.title, label.text, ...metadata].join('\n').toLocaleLowerCase(view.language) };
}

type MemoryRow = ReturnType<typeof entryLine>;

function groupedMemories(entries: Iterable<MemoryRow>) {
  const groups = new Map<string, { group: HTMLElement; rows: HTMLUListElement }>();
  for (const { row, kind, showInSection } of entries) {
    let group = groups.get(kind);
    if (!group) {
      const rows = listRows();
      group = { group: rowList(kind, rows), rows };
      groups.set(kind, group);
    }
    showInSection(kind);
    group.rows.append(row);
  }
  return [...groups.values()].map(({ group }) => group);
}

function matchingMemories(entries: Iterable<MemoryRow>, query: string) {
  const rows = listRows();
  for (const { row, showInSection, searchText } of entries) {
    if (!searchText.includes(query)) continue;
    showInSection();
    rows.append(row);
  }
  return rows;
}

export async function memories(view: OwnerView) {
  const { stage, copy } = view;
  const list = element('div', '', 'memory-groups');
  const more = element('div');
  const empty = panel(emptyState(copy.empty), setupExample(view));
  const reassurance = element('p', '', 'encryption-note secondary');
  reassurance.append(ownerIcon('lock'), document.createTextNode(copy.encrypted));
  const searchLabel = view.language === 'de' ? 'Erinnerungen suchen' : 'Search memories';
  const { root: searchBox, control: search } = searchField(searchLabel);
  searchBox.hidden = true;
  const noMatches = emptyState(view.language === 'de' ? 'Keine passenden Erinnerungen.' : 'No matching memories.');
  noMatches.hidden = true;
  stage.append(searchBox, reassurance, list, noMatches, more);
  const reply = await ownerCall({ action: 'private-kinds' });
  if (!view.report(reply)) return;
  const privateKinds = new Set(reply.value as Kind[]);
  const items = new Map<HTMLLIElement, MemoryRow>();
  const filter = () => {
    const query = search.value.trim().toLocaleLowerCase(view.language);
    searchBox.hidden = items.size === 0;
    noMatches.hidden = true;
    if (!items.size) list.replaceChildren(empty);
    else if (!query) list.replaceChildren(...groupedMemories(items.values()));
    else {
      const matches = matchingMemories(items.values(), query);
      noMatches.hidden = matches.childElementCount > 0;
      list.replaceChildren(...(noMatches.hidden ? [matches] : []));
    }
  };
  search.addEventListener('input', filter);
  await paginate<Entry>(view, more, offset => ({ action: 'entries', offset }), entries => {
    for (const entry of entries) {
      const item = entryLine(view, entry, memoryLabel(view, entry), privateKinds, row => {
        items.delete(row);
        filter();
      });
      items.set(item.row, item);
    }
    filter();
  });
}

async function entryDetails(view: OwnerView, id: string, label: string, remove: () => void) {
  const result = await ownerCall({ action: 'entry', id });
  if (!view.report(result) || !view.stage.isConnected) return;
  const entry = result.value as Entry & { body: string };
  const { copy } = view;
  dialog(view, label, shell => {
    const output = alert();
    const erase = button(copy.delete, async () => {
      const reply = await ownerCall({ action: 'delete', id, version: entry.version });
      if (!view.report(reply, output)) return;
      const { token } = reply.value as { token: string };
      shell.close();
      remove();
      const undo = doneAction(view, copy.undo, copy.restored, () => ownerCall({ action: 'undo-delete', token }),
        undefined, () => view.reload());
      view.banner(copy.deleted, undo);
      undo.focus();
    });
    erase.classList.add('destructive');
    const detail = element('div', '', 'stack');
    const original = element('p', entry.body, 'memory-original');
    original.dir = 'auto';
    const editor = entryEditor(view, entry, shell, output, erase);
    editor.hidden = true;
    const edit = button(copy.edit, () => {
      detail.hidden = true;
      editor.hidden = false;
      editor.querySelector('input')?.focus();
    }, true);
    const slot = entry.slot && isSlot(entry.slot) ? slotLabels[entry.slot][view.language] : copy.unclassified;
    detail.append(element('p', slot, 'secondary'), original, actions(edit, erase));
    return [detail, editor, output];
  }, copy.close);
}

function entryEditor(view: OwnerView, entry: Entry & { body: string }, shell: HTMLDialogElement,
  output: HTMLElement, erase: HTMLButtonElement) {
  const { copy } = view;
  const title = input(entry.title, 'text', 120);
  const body = element('textarea');
  body.value = entry.body;
  body.rows = 6;
  const kind = select(kinds.map(kind => [kind, kindLabel(view, kind)]), entry.kind);
  const sensitive = input('', 'checkbox');
  sensitive.checked = entry.sensitive;
  const ownerOnly = input('', 'checkbox');
  ownerOnly.checked = entry.ownerOnly === true;
  const save = doneAction(view, copy.save, copy.saved, () => ownerCall({ action: 'edit', id: entry.id, version: entry.version,
    title: title.value, body: body.value, kind: kind.value as Kind, sensitive: sensitive.checked, ownerOnly: ownerOnly.checked }), output,
  () => { erase.disabled = true; shell.addEventListener('close', () => void view.reload(), { once: true }); });
  const editor = element('div', '', 'stack');
  editor.append(field(copy.title, title), field(copy.entry, body), field(copy.kind, kind),
    field(copy.private, sensitive), field(copy.onlyYou, ownerOnly), actions(save));
  return editor;
}

export function deleteEverything(view: OwnerView, vault?: VaultStatus) {
  const { copy } = view;
  const modal = dialog(view, copy.deleteAll, shell => {
    const typed = input();
    typed.autocomplete = 'off';
    const proof = ownerVerification(view, vault, undefined, dialogSignal(shell));
    const output = alert();
    const erase = button(copy.deleteButton, async () => {
      if (typed.value !== copy.deleteWords || !proof.valid()) return;
      const confirmation = copy.deleteWords as 'DELETE EVERYTHING' | 'ALLES LÖSCHEN';
      const message = vault?.passphrase === false ? { action: 'vault-delete-all', confirmation }
        : { action: 'owner', command: { action: 'delete-all', confirmation } };
      erase.disabled = true;
      const result = await proof.run(message);
      if (!view.report(result, output)) {
        erase.disabled = typed.value !== copy.deleteWords;
        return;
      }
      endSession();
      shell.close();
      await view.locked(copy.deleted);
    }, true);
    erase.classList.add('destructive-fill');
    erase.disabled = true;
    typed.addEventListener('input', () => { erase.disabled = typed.value !== copy.deleteWords; });
    const cancel = button(copy.cancel, () => shell.close());
    cancel.classList.add('plain');
    cancel.autofocus = true;
    const controls = actions(erase, cancel);
    controls.classList.add('alert-actions');
    const message = element('p', copy.deleteExplain);
    message.id = 'delete-alert-message';
    shell.setAttribute('aria-describedby', message.id);
    return [message, field(copy.deleteType, typed), ...proof.controls, output, controls];
  });
  modal.classList.add('alert-panel');
  modal.setAttribute('role', 'alertdialog');
}

export async function review(view: OwnerView) {
  const { stage, copy } = view;
  const list = element('div', '', 'stack');
  const more = element('div');
  const result = await ownerCall({ action: 'review-seen' });
  if (!view.report(result)) return;
  const paste = button(copy.pasteMemory, () => pasteMemory(view));
  let pendingImports = 0;
  const keep = doneAction(view, copy.keepAll, copy.saved, () => ownerCall({ action: 'keep-all' }), undefined, () => {
    list.replaceChildren(...(pendingImports ? [] : [element('p', copy.reviewEmpty, 'card')]));
    more.replaceChildren();
  });
  stage.append(element('p', copy.reviewIntro), actions(exportImportButton(view), paste, keep), list, more);
  pendingImports = await pendingImportReviews(view);
  await paginate<Proposal>(view, more, offset => ({ action: 'proposals', offset }), proposals => {
    if (!proposals.length) {
      if (!pendingImports) list.append(element('p', copy.reviewEmpty, 'card'));
      keep.hidden = true;
    }
    for (const proposal of proposals) list.append(proposalCard(view, proposal));
  });
}

function proposalCard(view: OwnerView, item: Proposal) {
  const { copy } = view;
  const preview = element('pre', item.content);
  preview.dir = 'auto';
  const output = alert();
  const save = doneAction(view, copy.keep, copy.saved,
    () => ownerCall({ action: 'decide-proposal', id: item.id, choice: 'save' }), output, () => {
      discard.hidden = true;
      edit.hidden = true;
    });
  const discard = doneAction(view, copy.discard, copy.discarded,
    () => ownerCall({ action: 'decide-proposal', id: item.id, choice: 'dismiss' }), output, () => {
      save.hidden = true;
      edit.hidden = true;
    });
  discard.classList.remove('primary');
  const edit = button(copy.edit, () => editProposal(view, item));
  const header = element('div', '', 'card-identity');
  const title = element('h2', item.agent);
  title.dir = 'auto';
  header.append(providerIcon(item.agent), title, kindPill(view, item.kind));
  const card = element('section', '', 'card review-card');
  edit.classList.add('quiet');
  card.append(header, ...(item.exportSource ? [element('p', copy.exportSource(item.exportSource), 'secondary')]
    : item.pastedFrom ? [] : [element('p', item.reason, 'secondary')]),
    preview, actions(save, discard, edit), output);
  return card;
}

function editProposal(view: OwnerView, item: Proposal) {
  const { copy } = view;
  dialog(view, copy.edit, shell => {
    const title = input(item.content.split(/\r?\n/)[0]?.trim().slice(0, 80), 'text', 120);
    const body = element('textarea');
    body.value = item.content;
    body.rows = 6;
    const kind = select(kinds.map(kind => [kind, kindLabel(view, kind)]), item.kind);
    const output = alert();
    const save = doneAction(view, copy.keep, copy.saved, () => ownerCall({
      action: 'decide-proposal', id: item.id, choice: 'save',
      edit: { title: title.value, content: body.value, kind: kind.value as Kind },
    }), output, () => { shell.addEventListener('close', () => void view.reload(), { once: true }); });
    return [field(copy.title, title), field(copy.entry, body), field(copy.kind, kind), actions(save), output];
  });
}

function pasteMemory(view: OwnerView) {
  const { copy } = view;
  dialog(view, copy.pasteMemory, shell => {
    const provider = select(['ChatGPT', 'Claude', 'Gemini'].map(name => [name, name]), 'ChatGPT');
    const body = element('textarea');
    body.rows = 8;
    const output = alert();
    const save = doneAction(view, copy.save, copy.saved, () => ownerCall({
      action: 'paste', provider: provider.value as 'ChatGPT' | 'Claude' | 'Gemini', body: body.value,
    }), output, () => { body.value = ''; shell.addEventListener('close', () => void view.reload(), { once: true }); });
    return [field(copy.from, provider), field(copy.pasteMemory, body), actions(save), output];
  });
}
