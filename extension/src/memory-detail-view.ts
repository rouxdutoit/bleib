import type { Entry } from '../../wallet/src/domain';
import { memoryCategory, type MemoryCategory, type SharingChoice } from '../../wallet/src/memory-assistance';
import { actions, button, element } from './ui/elements';
import { alert, field, input, switchField, symbolPill } from './ui/forms';
import { cardPills, pillRemove } from './ui/bleib-card';
import { formGroup, lockedValue, ownerIcon, placeholderGroup, textPair } from './ui/layout';
import { confirmEditedMemory } from './ui/dialog';
import { menuButton } from './ui/menu';
import { dialog, kindLabel, kindPill, kindSymbol, type OwnerView } from './owner-controls';
import { kindLabels } from './owner-copy';
import { desktop, ownerCall } from './owner-transport';
import { formatDate, storedCategory, words, type MemoryDetail } from './memory-library-copy';
import { editWorkingRule, workingRuleDetails } from './working-rule-view';

type Updated = (id?: string) => Promise<void>;
type EditValues = { title: string; body: string; category: MemoryCategory; sensitive: boolean; ownerOnly?: boolean };

export function categoryMenu(view: OwnerView, current: MemoryCategory, change: (category: MemoryCategory) => void | Promise<void>) {
  const menu = menuButton(kindLabel(view, current), (Object.keys(kindLabels) as MemoryCategory[]).filter(category => category !== 'working-rules').map(category => ({
    label: kindLabel(view, category), checked: category === current, run: () => change(category),
  })), view.copy.kind + ', ' + kindLabel(view, current));
  menu.trigger.classList.add('category-pill');
  menu.trigger.replaceChildren(kindPill(view, current));
  return menu.root;
}

function editMemory(entry: MemoryDetail, values: EditValues) {
  const { kind, category } = storedCategory(values.category);
  return ownerCall({ action: 'edit', id: entry.id, version: entry.version, title: values.title, body: values.body,
    sensitive: values.sensitive, ownerOnly: values.ownerOnly, kind, category: category ?? null });
}

const valuesOf = (entry: MemoryDetail): EditValues => ({
  title: entry.title, body: entry.body, category: memoryCategory(entry), sensitive: entry.sensitive, ownerOnly: entry.ownerOnly,
});

export function changeMemory(view: OwnerView, entry: MemoryDetail, patch: Partial<EditValues>, update: Updated, output?: HTMLElement) {
  return editMemory(entry, { ...valuesOf(entry), ...patch }).then(async result => {
    if (view.report(result, output)) await update(entry.id);
  });
}

export function removeMemory(view: OwnerView, entry: Entry, update: Updated) {
  if (entry.workingRule?.pack) return;
  const { copy, language } = view;
  const shell = dialog(view, words(language, 'Delete this memory?', 'Diese Erinnerung löschen?'), dialog => {
    const output = alert();
    const erase = button(copy.delete, async () => {
      const reply = await ownerCall({ action: 'delete', id: entry.id, version: entry.version });
      if (!view.report(reply, output)) return;
      dialog.close();
      await update();
      const { token } = reply.value as { token: string };
      const memory = symbolPill(entry.title, kindSymbol(memoryCategory(entry)));
      const undo = pillRemove(memory, copy.undo + ': ' + entry.title, async () => {
        if (!view.report(await ownerCall({ action: 'undo-delete', token }))) return;
        await update(entry.id);
        view.banner(copy.restored);
      });
      view.banner(words(language, 'Gone from your bleib.', 'Aus deinem bleib gelöscht.'), cardPills(memory));
      undo.focus();
    });
    erase.classList.add('destructive');
    const cancel = button(copy.cancel, () => dialog.close());
    cancel.autofocus = true;
    return { body: [element('p', entry.title), output], primary: erase, cancel,
      subtitle: words(language, 'You can undo this from Your bleib.', 'Du kannst das in deinem bleib rückgängig machen.') };
  }, copy.cancel);
  shell.classList.add('memory-delete', 'alert-panel', 'decision-complete');
  shell.setAttribute('role', 'alertdialog');
}

export function changeSharing(view: OwnerView, entry: MemoryDetail, agent: string, choice: SharingChoice | null, update: Updated) {
  return ownerCall({ action: 'memory-sharing', id: entry.id, version: entry.version, agent, choice }).then(async result => {
    if (view.report(result)) await update(entry.id);
  });
}

function sharingPanel(view: OwnerView, entry: MemoryDetail, update: Updated) {
  const { language } = view;
  const title = words(language, 'Shared with', 'Geteilt mit');
  if (!entry.choices.length) return placeholderGroup(title, words(language, 'No AIs connected.', 'Du hast noch keine KI verbunden.'));
  const label = (choice: SharingChoice) => choice === 'always' ? words(language, 'Always Add', 'Immer hinzufügen') :
    words(language, 'Ask Each Time', 'Jedes Mal fragen');
  return formGroup(title, entry.choices.map(ai => {
    if (!FIXTURE_ORIGIN && !desktop) return [textPair(ai.name), element('span', label('ask'), 'secondary')];
    const options = (['always', 'ask'] as const).map(choice => ({
      label: label(choice), checked: ai.choice === choice, disabled: choice === 'always' && !ai.allowed,
      run: () => changeSharing(view, entry, ai.id, choice, update),
    }));
    const picker = menuButton(label(ai.choice), options, ai.name + ', ' + label(ai.choice), 'popup');
    return [textPair(ai.name), picker.root];
  }));
}

function historyPanel(view: OwnerView, entry: MemoryDetail, receipts: () => Promise<void>) {
  const { language } = view;
  const labels: Record<string, string> = {
    user: words(language, 'Added by you', 'Von dir hinzugefügt'),
    chat: words(language, 'Saved from a chat', 'Aus einem Chat gespeichert'),
    import: words(language, 'Imported', 'Importiert'),
  };
  const values: [string, string][] = [];
  const date = formatDate(entry.created, language);
  if (date) values.push([words(language, 'Added', 'Hinzugefügt'), date]);
  if (entry.origin && labels[entry.origin]) {
    values.push([words(language, 'Source', 'Herkunft'), [labels[entry.origin], entry.source].filter(Boolean).join(' · ')]);
  }
  const rows: [HTMLElement, HTMLElement][] = values.map(([label, value]) => [textPair(label), element('span', value, 'secondary')]);
  for (const receipt of entry.history) rows.push([textPair(receipt.agent), element('span', formatDate(receipt.time, language), 'secondary')]);
  if (entry.history.length) rows.push([textPair(view.copy.receipts), button(words(language, 'View', 'Ansehen'), receipts)]);
  if (!rows.length) return placeholderGroup(words(language, 'History', 'Verlauf'), words(language, 'No activity yet.', 'Noch keine Aktivität.'));
  return formGroup(words(language, 'History', 'Verlauf'), rows);
}

export function memoryDetailView(view: OwnerView, entry: MemoryDetail, update: Updated, back: () => void | Promise<void>, receipts: () => Promise<void>) {
  const { copy, language } = view;
  const root = element('div', '', 'memory-detail-content');
  const title = element('h2', entry.body.trim(), 'memory-detail-title');
  title.dir = 'auto';
  title.tabIndex = -1;
  const output = alert();
  const backButton = button(words(language, 'Back to Memories', 'Zurück zu Erinnerungen'), back);
  backButton.classList.add('split-back', 'plain');
  const privacy = input('', 'checkbox');
  privacy.checked = entry.privateEntry;
  privacy.disabled = entry.fixedPrivacy;
  privacy.addEventListener('change', event => {
    if (event.isTrusted) void changeMemory(view, entry, { sensitive: privacy.checked, ownerOnly: privacy.checked && entry.ownerOnly }, update, output);
  });
  const editButton = button(copy.edit, () => edit());
  const tools = actions(backButton, editButton);
  tools.classList.add('memory-column-toolbar', 'memory-detail-toolbar');
  const discard = button(copy.delete, () => removeMemory(view, entry, update));
  discard.classList.add('destructive');
  const titleRow = element('div', '', 'memory-detail-heading');
  titleRow.append(ownerIcon(kindSymbol(memoryCategory(entry))), title);
  // A kind that is always private shows a lock and its value, not a switch that cannot move (blueprint 02).
  const privacyControl = () => entry.fixedPrivacy ? lockedValue(words(language, 'Always private', 'Immer privat'))
    : switchField(copy.private, privacy, false);
  const info = formGroup(words(language, 'Details', 'Details'), [
    [textPair(copy.kind), categoryMenu(view, memoryCategory(entry), category => changeMemory(view, entry, { category }, update, output))],
    [textPair(copy.private), privacyControl()],
  ]);
  let beforeLeave: (() => Promise<boolean>) | undefined;
  let confirmation: Promise<boolean> | undefined;
  const read = () => {
    beforeLeave = undefined;
    tools.replaceChildren(backButton, ...(!entry.workingRule?.pack ? [editButton] : []));
    if (entry.workingRule) {
      root.replaceChildren(titleRow, ...workingRuleDetails(view, entry, update), historyPanel(view, entry, receipts));
      return;
    }
    root.replaceChildren(titleRow, info, sharingPanel(view, entry, update), historyPanel(view, entry, receipts), output);
  };
  const edit = () => {
    if (entry.workingRule) {
      if (!entry.workingRule.pack) editWorkingRule(view, entry, update, () => removeMemory(view, entry, update));
      return;
    }
    if (beforeLeave) return;
    const values = valuesOf(entry);
    const body = element('textarea', entry.body);
    body.rows = 6;
    const sensitive = input('', 'checkbox');
    sensitive.checked = entry.privateEntry;
    sensitive.disabled = entry.fixedPrivacy;
    const category = element('div');
    const renderCategory = () => category.replaceChildren(categoryMenu(view, values.category, value => {
      values.category = value;
      renderCategory();
      category.querySelector('button')?.focus();
    }));
    renderCategory();
    let writing = false;
    const submit = async (feedback: HTMLElement) => {
      if (writing) return false;
      const sentence = body.value.trim();
      if (!sentence) { feedback.textContent = words(language, 'Write a memory first.', 'Schreib zuerst eine Erinnerung.'); return false; }
      writing = true;
      try {
        const result = await editMemory(entry, { ...values, title: sentence.split(/\r?\n/u)[0]!.slice(0, 120), body: sentence,
          sensitive: sensitive.checked, ownerOnly: sensitive.checked && entry.ownerOnly });
        if (!view.report(result, feedback)) return false;
        beforeLeave = undefined;
        await update(entry.id);
        view.banner(words(language, 'Saved to bleib', 'In bleib gespeichert'), cardPills(symbolPill(sentence, kindSymbol(values.category))));
        return true;
      } finally { writing = false; }
    };
    beforeLeave = async () => {
      if (writing) return false;
      if (body.value === entry.body && values.category === memoryCategory(entry) && sensitive.checked === entry.privateEntry) return true;
      confirmation ??= confirmEditedMemory(view.stage, {
        title: words(language, 'Save your changes?', 'Deine Änderungen speichern?'),
        detail: words(language, 'You changed this memory.', 'Du hast diese Erinnerung geändert.'),
        keep: words(language, 'Keep Editing', 'Weiter bearbeiten'),
        discard: words(language, 'Discard Changes', 'Änderungen verwerfen'),
        save: copy.save,
      }, submit).finally(() => { confirmation = undefined; });
      return confirmation;
    };
    const exit = async () => {
      if (await canLeave() && root.isConnected) { read(); editButton.focus(); }
    };
    const cancel = button(copy.cancel, exit);
    cancel.classList.add('plain');
    const save = button(words(language, 'Done', 'Fertig'), async () => { await submit(output); }, true);
    tools.replaceChildren(cancel, save);
    const form = element('div', '', 'memory-detail-section memory-inline-editor');
    form.append(field(copy.entry, body), formGroup(words(language, 'Details', 'Details'), [
      [textPair(copy.kind), category], [textPair(copy.private), entry.fixedPrivacy
        ? lockedValue(words(language, 'Always private', 'Immer privat')) : switchField(copy.private, sensitive, false)],
    ]), output, actions(discard));
    form.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); void exit(); }
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void submit(output); }
    });
    root.replaceChildren(form);
    body.focus();
  };
  const canLeave = () => beforeLeave?.() ?? Promise.resolve(true);
  read();
  return { root, tools, edit, canLeave, isEditing: () => Boolean(beforeLeave), focus: () => title.focus() };
}
