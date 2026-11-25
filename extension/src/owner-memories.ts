import { reviewAssistance } from './memory-review';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import type { VaultStatus } from './vault-onboarding';
import { kinds, type Kind, type Proposal } from '../../wallet/src/domain';
import { actions, button, element } from './ui/elements';
import { dialog, doneAction, kindLabel, kindPill, paginate, type OwnerView } from './owner-controls';
import { alert, field, input, select } from './ui/forms';
import { providerIcon } from './ui/layout';
import { exportImportButton, pendingImportReviews } from './owner-import';
import { endSession, ownerCall } from './owner-transport';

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
  const assistance = element('div', '', 'stack');
  stage.append(element('p', copy.reviewIntro), actions(exportImportButton(view), paste, keep), assistance, list, more);
  void reviewAssistance(view, assistance);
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
