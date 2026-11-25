import type { Entry, Kind, Proposal } from '../../wallet/src/domain';
import { actions, button, element } from './elements';
import { kindLabels } from './owner-copy';
import { alert, dialog, doneAction, field, input, kindLabel, kindPill, paginate, password, section, select, symbolPill, type OwnerView } from './owner-controls';
import { endSession, ownerCall } from './owner-transport';

const alwaysPrivate = new Set(['identity', 'contact', 'location', 'health', 'finances', 'relationships', 'credentials', 'private']);
const kinds = Object.keys(kindLabels).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];

function category(entry: Entry) {
  if (entry.slot === 'seat') return 'travel';
  if (entry.slot === 'tea' || /vegetari|vegan|(?:\btea\b)|(?:\btee\b)/i.test(entry.title) && entry.kind === 'preferences') return 'food';
  return entry.kind;
}

function entryLine(view: OwnerView, entry: Entry, privateKinds: Set<Kind>) {
  const name = element('div', '', 'actions memory-name');
  name.append(element('strong', entry.title));
  if (entry.sensitive || entry.ownerOnly || alwaysPrivate.has(entry.kind) || privateKinds.has(entry.kind)) {
    name.append(symbolPill(view.copy.private, 'lock'));
  }
  const row = element('div', '', 'memory-row');
  const edit = button(view.copy.edit, () => editEntry(view, entry.id, row));
  edit.setAttribute('aria-label', `${view.copy.edit} · ${entry.title}`);
  row.append(name, edit);
  return row;
}

export async function memories(view: OwnerView) {
  const { stage, copy } = view;
  const list = element('div', '', 'stack');
  const more = element('div');
  stage.append(element('p', copy.encrypted, 'secondary'), list, more);
  const reply = await ownerCall({ action: 'private-kinds' });
  if (!view.report(reply)) return;
  const privateKinds = new Set(reply.value as Kind[]);
  const groups = new Map<keyof typeof kindLabels, HTMLElement>();
  await paginate<Entry>(view, more, offset => ({ action: 'entries', offset }), entries => {
    if (!groups.size && !entries.length) list.append(element('p', copy.empty, 'card'));
    for (const entry of entries) {
      const kind = category(entry);
      let rows = groups.get(kind);
      if (!rows) {
        rows = element('div', '', 'memory-group');
        groups.set(kind, rows);
        list.append(section(kindLabel(view, kind), rows));
      }
      rows.append(entryLine(view, entry, privateKinds));
    }
  });
}

async function editEntry(view: OwnerView, id: string, row: HTMLElement) {
  const result = await ownerCall({ action: 'entry', id });
  if (!view.report(result)) return;
  const entry = result.value as Entry & { body: string };
  const { copy } = view;
  dialog(view, copy.edit, shell => {
    const title = input(entry.title, 'text', 120);
    const body = element('textarea');
    body.value = entry.body;
    body.rows = 6;
    const kind = select(kinds.map(kind => [kind, kindLabel(view, kind)]), entry.kind);
    const sensitive = input('', 'checkbox');
    sensitive.checked = entry.sensitive;
    const ownerOnly = input('', 'checkbox');
    ownerOnly.checked = entry.ownerOnly === true;
    const output = alert();
    const save = doneAction(view, copy.save, copy.saved, () => ownerCall({ action: 'edit', id, version: entry.version,
      title: title.value, body: body.value, kind: kind.value as Kind, sensitive: sensitive.checked, ownerOnly: ownerOnly.checked }), output,
    () => { erase.disabled = true; shell.addEventListener('close', () => void view.reload(), { once: true }); });
    const erase = button(copy.delete, async () => {
      const reply = await ownerCall({ action: 'delete', id, version: entry.version });
      if (!view.report(reply, output)) return;
      const { token } = reply.value as { token: string };
      shell.close();
      const group = row.parentElement;
      row.remove();
      if (!group?.childElementCount) group?.closest('section')?.remove();
      view.banner(copy.deleted, doneAction(view, copy.undo, copy.restored, () => ownerCall({ action: 'undo-delete', token }),
        undefined, () => view.reload()));
    });
    return [field(copy.title, title), field(copy.entry, body), field(copy.kind, kind),
      field(copy.private, sensitive), field(copy.onlyYou, ownerOnly), actions(save, erase), output];
  });
}

export function deleteEverything(view: OwnerView) {
  const { copy } = view;
  dialog(view, copy.deleteAll, shell => {
    const typed = input();
    typed.autocomplete = 'off';
    const passphrase = password();
    const output = alert();
    const erase = button(copy.deleteButton, async () => {
      if (typed.value !== copy.deleteWords || !passphrase.reportValidity()) return;
      const code = copy.deleteWords as 'DELETE EVERYTHING' | 'ALLES LÖSCHEN';
      const pending = ownerCall({ action: 'delete-all', confirmation: code, passphrase: passphrase.value });
      passphrase.value = '';
      if (!view.report(await pending, output)) return;
      endSession();
      shell.close();
      await view.locked(copy.deleted);
    }, true);
    erase.disabled = true;
    typed.addEventListener('input', () => { erase.disabled = typed.value !== copy.deleteWords; });
    return [element('p', copy.deleteExplain), field(copy.deleteType, typed), field(copy.passphrase, passphrase), actions(erase), output];
  });
}

export async function review(view: OwnerView) {
  const { stage, copy } = view;
  const list = element('div', '', 'stack');
  const more = element('div');
  const result = await ownerCall({ action: 'review-seen' });
  if (!view.report(result)) return;
  const paste = button(copy.pasteMemory, () => pasteMemory(view));
  const keep = doneAction(view, copy.keepAll, copy.saved, () => ownerCall({ action: 'keep-all' }), undefined, () => {
    list.replaceChildren(element('p', copy.reviewEmpty, 'card'));
    more.replaceChildren();
  });
  stage.append(element('p', copy.reviewIntro), actions(paste, keep), list, more);
  await paginate<Proposal>(view, more, offset => ({ action: 'proposals', offset }), proposals => {
    if (!proposals.length) {
      list.append(element('p', copy.reviewEmpty, 'card'));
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
  const edit = button(copy.edit, () => editProposal(view, item));
  return section(item.agent, actions(kindPill(view, item.kind)),
    ...(!item.pastedFrom ? [element('p', item.reason, 'secondary')] : []), preview, actions(save, discard, edit), output);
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
