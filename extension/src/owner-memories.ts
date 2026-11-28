import { reviewAssistance } from './memory-review';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import type { VaultStatus } from './vault-onboarding';
import { kinds, type Approval, type Kind, type Proposal } from '../../wallet/src/domain';
import { actions, button, element } from './ui/elements';
import { dialog, doneAction, kindLabel, kindPill, type OwnerView, type Page } from './owner-controls';
import { alert, field, input, select } from './ui/forms';
import { ownerIcon, providerIcon } from './ui/layout';
import type { SymbolName } from './ui/icons';
import { requestDialogClose, showAlert } from './ui/dialog';
import { importDialog, pendingImportReviews } from './owner-import';
import { askQuestions } from './onboarding-questions-view';
import { importPicker } from './owner-import-tour';
import { clearChecklist } from './import-checklist';
import { approvalCard } from './owner-sharing';
import { menuButton } from './ui/menu';
import { recordTipEvent, showTip } from './ui/tips';
import { tipContents, tipRules } from './tip-catalog';
import { reviewQueue, type QueueItem } from './ui/review-queue';
import { endSession, ownerCall } from './owner-transport';
import { importRuleTitle, importWorkingRulesView, ruleImportSource, type WorkingImportReview } from './working-rule-view';

export function deleteEverything(view: OwnerView, vault?: VaultStatus) {
  const { copy } = view;
  showAlert(view.stage, copy.deleteAll, shell => {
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
        update();
        return;
      }
      endSession();
      // Nothing imported remains, so the import checklist starts over.
      clearChecklist(localStorage);
      shell.close();
      await view.locked(copy.deleted);
    }, true);
    erase.classList.add('destructive-fill');
    const update = () => { erase.disabled = typed.value !== copy.deleteWords || !proof.ready(); };
    update();
    shell.addEventListener('input', update);
    shell.addEventListener('change', update);
    shell.addEventListener('close', () => { typed.value = ''; }, { once: true });
    const cancel = button(copy.cancel, () => requestDialogClose(shell));
    return { message: copy.deleteExplain, body: [field(copy.deleteType, typed), ...proof.controls, output], cancel, actions: [erase], wide: true };
  });
}

export async function review(view: OwnerView, vault?: VaultStatus) {
  const { stage, copy, language } = view;
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const queue = reviewQueue(copy.review, t('Decision details', 'Details zur Entscheidung'), t('Review', 'Überprüfen'), copy.reviewEmpty);
  const controls = menuButton(t('Import', 'Import'), [
    { label: t('Bring from an AI…', 'Von einer KI mitnehmen …'), run: () => { importPicker(view); } },
    { label: t('Add Your Preferences', 'Vorlieben hinzufügen'), run: () => askQuestions(view) },
    { label: copy.importExport, run: () => importDialog(view) },
    { label: copy.pasteMemory, run: () => pasteMemory(view) },
    { label: importRuleTitle(view), run: () => importWorkingRulesView(view) },
  ], 'Import', 'form');
  const toolbar = stage.querySelector('.owner-toolbar');
  toolbar?.append(controls.root);
  const pending = element('div');
  const assistance = element('div');
  pending.hidden = assistance.hidden = true;
  stage.classList.add('split-workspace');
  stage.append(queue.root, pending, assistance);
  const result = await ownerCall({ action: 'review-seen' });
  if (!stage.isConnected || !view.report(result)) return;
  // The tip teaches the Review list itself, so it leads that list inline instead of covering the detail.
  void recordTipEvent('visit-review').then(() => showTip(tipRules, 'review', tipContents(language), { mount: node => queue.tip.replaceChildren(node) }));
  const [approvals, proposals, ruleImports] = await Promise.all([
    ownerCall({ action: 'approvals', offset: 0 }), ownerCall({ action: 'proposals', offset: 0 }),
    ownerCall({ action: 'working-rules-pending' }),
    pendingImportReviews(view, pending),
  ]);
  if (!stage.isConnected || !view.report(approvals) || !view.report(proposals)) return;
  const describe = (group: string, card: HTMLElement): QueueItem => ({
    group, title: card.dataset.reviewTitle ?? card.querySelector('h2')?.textContent ?? group,
    detail: card.dataset.reviewDetail ?? card.querySelector('.secondary')?.textContent ?? undefined, view: card,
    ...(card.dataset.reviewSymbol && { icon: () => ownerIcon(card.dataset.reviewSymbol as SymbolName) }),
  });
  const requested = (approvals.value as Page<Approval>).items.map(item =>
    describe(copy.approvals, approvalCard(view, item, vault)));
  const imported = [...pending.children].map(card => describe(t('Private imports', 'Private Importe'), card as HTMLElement));
  const workingImports = (ruleImports.state === 'owner_ok' ? ruleImports.value as WorkingImportReview[] : []).map(plan => {
    const title = t('Working rules', 'Arbeitsregeln');
    const card = element('div', '', 'stack');
    card.append(element('h2', title), element('p', ruleImportSource(view, plan), 'secondary'),
      actions(button(t('Review Rules', 'Regeln prüfen'), () => importWorkingRulesView(view, plan), true)));
    return describe(title, card);
  });
  const proposalRow = (item: Proposal): QueueItem => ({
    group: t('Other suggestions', 'Weitere Vorschläge'), title: item.content, detail: item.agent, view: proposalCard(view, item),
    icon: () => providerIcon(item.agent),
  });
  const suggested = (proposals.value as Page<Proposal>).items.map(proposalRow);
  let nextApproval = (approvals.value as Page<Approval>).next;
  let nextProposal = (proposals.value as Page<Proposal>).next;
  const more = button(copy.more, async () => {
    if (nextApproval !== null) {
      const result = await ownerCall({ action: 'approvals', offset: nextApproval });
      if (!stage.isConnected || !view.report(result)) return;
      const page = result.value as Page<Approval>;
      nextApproval = page.next;
      requested.push(...page.items.map(item => describe(copy.approvals, approvalCard(view, item, vault))));
    }
    if (nextProposal !== null) {
      const result = await ownerCall({ action: 'proposals', offset: nextProposal });
      if (!stage.isConnected || !view.report(result)) return;
      const page = result.value as Page<Proposal>;
      nextProposal = page.next;
      suggested.push(...page.items.map(proposalRow));
    }
    append();
  });
  const append = () => {
    const extras = Object.fromEntries(['conflict', 'duplicate', 'stale', 'other'].map(kind => [
      kind, [...assistance.querySelectorAll<HTMLElement>(`[data-review-group="${kind}"]`)],
    ]));
    // Bulk commands such as Merge {n} Duplicates… sit in the toolbar's trailing segment, before Import (Photos).
    for (const command of toolbar?.querySelectorAll('.review-bulk') ?? []) command.remove();
    const bulk = [...assistance.querySelectorAll<HTMLElement>(':scope > .actions > button')];
    for (const command of bulk) command.classList.add('review-bulk');
    controls.root.before(...bulk);
    queue.update([...requested, ...imported, ...workingImports,
      ...extras.conflict!.map(card => describe(t('Contradictions', 'Widersprüche'), card)),
      ...extras.duplicate!.map(card => describe(t('Duplicates', 'Doppelte Erinnerungen'), card)),
      ...extras.stale!.map(card => describe(t('Still current?', 'Noch aktuell?'), card)),
      ...extras.other!.map(card => describe(t('Other suggestions', 'Weitere Vorschläge'), card)), ...suggested],
    { footer: nextApproval === null && nextProposal === null ? undefined : actions(more) });
  };
  assistance.addEventListener('review-updated', append);
  await reviewAssistance(view, assistance);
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
    return { body: [field(copy.title, title), field(copy.entry, body), field(copy.kind, kind), output], primary: save };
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
    return { body: [field(copy.from, provider), field(copy.pasteMemory, body), output], primary: save };
  });
}
