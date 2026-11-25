import { sensitiveKind, type Entry } from '../../wallet/src/domain';
import { memoryCategory, memoryDefaults, type MemoryCategory, type SharingChoice } from '../../wallet/src/memory-assistance';
import { actions, button, element } from './ui/elements';
import { alert, field, input } from './ui/forms';
import { formGroup, ownerIcon, textPair } from './ui/layout';
import { menuButton } from './ui/menu';
import { dialog, doneAction, kindLabel, kindPill, kindSymbol, type OwnerView } from './owner-controls';
import { kindLabels } from './owner-copy';
import { ownerCall } from './owner-transport';
import { formatDate, storedCategory, words, type MemoryDetail } from './memory-library-copy';

type Updated = (id?: string) => Promise<void>;
type EditValues = { title: string; body: string; category: MemoryCategory; sensitive: boolean; ownerOnly?: boolean };

export function categoryMenu(view: OwnerView, current: MemoryCategory, change: (category: MemoryCategory) => void | Promise<void>) {
  const menu = menuButton(kindLabel(view, current), (Object.keys(kindLabels) as MemoryCategory[]).map(category => ({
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
  const { copy, language } = view;
  const shell = dialog(view, words(language, 'Delete this memory?', 'Diese Erinnerung löschen?'), dialog => {
    const output = alert();
    const erase = button(copy.delete, async () => {
      const reply = await ownerCall({ action: 'delete', id: entry.id, version: entry.version });
      if (!view.report(reply, output)) return;
      dialog.close();
      await update();
      const { token } = reply.value as { token: string };
      const undo = doneAction(view, copy.undo, copy.restored, () => ownerCall({ action: 'undo-delete', token }), undefined, () => update(entry.id));
      view.banner(copy.deleted, undo);
      undo.focus();
    });
    erase.classList.add('destructive');
    return { body: [element('p', entry.title), output], primary: erase };
  }, copy.cancel);
  shell.classList.add('memory-delete', 'alert-panel', 'decision-complete');
}

export function changeSharing(view: OwnerView, entry: MemoryDetail, agent: string, choice: SharingChoice | null, update: Updated) {
  return ownerCall({ action: 'memory-sharing', id: entry.id, version: entry.version, agent, choice }).then(async result => {
    if (view.report(result)) await update(entry.id);
  });
}

function sharingPanel(view: OwnerView, entry: MemoryDetail, update: Updated) {
  const { language } = view;
  const title = words(language, 'Shared with', 'Geteilt mit');
  if (!entry.choices.length) return formGroup(title, [[
    textPair(words(language, 'No AIs connected.', 'Du hast noch keine KI verbunden.')), element('span'),
  ]]);
  const label = (choice: SharingChoice) => choice === 'always' ? words(language, 'Always add', 'Immer hinzufügen') :
    words(language, 'Ask each time', 'Jedes Mal fragen');
  return formGroup(title, entry.choices.map(ai => {
    const options = (['always', 'ask'] as const).map(choice => ({
      label: label(choice), checked: ai.choice === choice, disabled: choice === 'always' && !ai.allowed,
      run: () => changeSharing(view, entry, ai.id, choice, update),
    }));
    const picker = menuButton(label(ai.choice), options, ai.name + ', ' + label(ai.choice));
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
  if (!rows.length) rows.push([textPair(words(language, 'No activity yet.', 'Noch keine Aktivität.')), element('span')]);
  return formGroup(words(language, 'History', 'Verlauf'), rows);
}

export function memoryDetailView(view: OwnerView, entry: MemoryDetail, update: Updated, back: () => void, receipts: () => Promise<void>) {
  const { copy, language } = view;
  const root = element('div', '', 'memory-detail-content');
  const title = element('h2', entry.title, 'memory-detail-title');
  title.dir = 'auto';
  title.tabIndex = -1;
  const output = alert();
  const backButton = button(words(language, 'Back to memories', 'Zurück zu Erinnerungen'), back);
  backButton.classList.add('split-back', 'plain');
  const privacy = input('', 'checkbox');
  privacy.checked = entry.privateEntry;
  privacy.disabled = entry.fixedPrivacy;
  privacy.addEventListener('change', event => {
    if (event.isTrusted) void changeMemory(view, entry, { sensitive: privacy.checked, ownerOnly: privacy.checked && entry.ownerOnly }, update, output);
  });
  const tools = actions(backButton, button(copy.edit, () => edit()));
  tools.classList.add('memory-column-toolbar', 'memory-detail-toolbar');
  const discard = button(copy.delete, () => removeMemory(view, entry, update));
  discard.classList.add('destructive');
  const titleRow = element('div', '', 'memory-detail-heading');
  titleRow.append(ownerIcon(kindSymbol(memoryCategory(entry))), title);
  const privacySwitch = field(copy.private, privacy);
  privacySwitch.lastElementChild?.remove();
  privacy.setAttribute('role', 'switch');
  const info = formGroup(words(language, 'Details', 'Details'), [
    [textPair(copy.kind), categoryMenu(view, memoryCategory(entry), category => changeMemory(view, entry, { category }, update, output))],
    [textPair(copy.private, entry.fixedPrivacy ? words(language, 'Always private', 'Immer privat') : undefined), privacySwitch],
  ]);
  const original = element('p', entry.body, 'memory-original');
  original.dir = 'auto';
  const read = () => root.replaceChildren(titleRow, ...(entry.body !== entry.title ? [original] : []), info,
    sharingPanel(view, entry, update), historyPanel(view, entry, receipts), actions(discard), output);
  const edit = () => {
    tools.hidden = true;
    const values = valuesOf(entry);
    const name = input(entry.title, 'text', 120);
    const body = element('textarea', entry.body);
    body.rows = 6;
    const sensitive = input('', 'checkbox');
    sensitive.checked = entry.privateEntry;
    sensitive.disabled = entry.fixedPrivacy;
    const onlyYou = input('', 'checkbox');
    onlyYou.checked = entry.ownerOnly === true;
    const category = element('div');
    const renderCategory = () => category.replaceChildren(categoryMenu(view, values.category, value => {
      values.category = value;
      renderCategory();
      category.querySelector('button')?.focus();
    }));
    renderCategory();
    const cancel = button(copy.cancel, () => { read(); tools.hidden = false; tools.querySelectorAll('button')[1]?.focus(); });
    const save = doneAction(view, words(language, 'Done', 'Fertig'), copy.saved, () =>
      editMemory(entry, { ...values, title: name.value, body: body.value, sensitive: sensitive.checked, ownerOnly: onlyYou.checked }), output,
    () => update(entry.id));
    const form = element('div', '', 'memory-detail-section memory-inline-editor');
    form.append(field(copy.title, name), field(copy.entry, body), category, field(copy.private, sensitive), field(copy.onlyYou, onlyYou), output);
    const editTitle = element('h2', copy.edit, 'memory-detail-title');
    root.replaceChildren(actions(cancel, save), editTitle, form);
    name.focus();
  };
  read();
  return { root, tools, edit, focus: () => title.focus() };
}

export function addMemory(view: OwnerView, added: Updated) {
  const { copy, language } = view;
  const label = words(language, 'New memory', 'Neue Erinnerung');
  const sheet = dialog(view, label, shell => {
    const body = element('textarea');
    body.maxLength = 8000;
    body.rows = 4;
    body.autofocus = true;
    const category = element('div', '', 'memory-prefill');
    const privacy = input('', 'checkbox');
    const info = field(copy.private, privacy);
    const output = alert();
    let chosen: MemoryCategory | undefined;
    let overridePrivacy = false;
    const save = button(copy.save, async () => {
      if (body.value.trim().length < 2) return;
      const reply = await ownerCall({ action: 'new-memory', body: body.value, sensitive: privacy.checked,
        ...(chosen && storedCategory(chosen)) });
      if (!view.report(reply, output)) return;
      shell.close();
      const { id } = reply.value as { id: string };
      await added(id);
      const undo = doneAction(view, copy.undo, copy.restored,
        () => ownerCall({ action: 'delete', id, version: 1 }), undefined, () => added());
      view.banner(copy.saved, undo);
    }, true);
    const refresh = () => {
      const classified = memoryDefaults(body.value);
      const predicted = chosen ?? memoryCategory({ kind: classified.kind, title: body.value });
      privacy.disabled = classified.sensitive || sensitiveKind(storedCategory(predicted).kind);
      privacy.checked = privacy.disabled || overridePrivacy;
      save.disabled = body.value.trim().length < 2;
      category.replaceChildren(categoryMenu(view, predicted, value => {
        chosen = value;
        refresh();
        category.querySelector('button')?.focus();
      }));
    };
    body.addEventListener('input', refresh);
    privacy.addEventListener('change', event => { if (event.isTrusted) overridePrivacy = privacy.checked; });
    refresh();
    return { body: [field(copy.entry, body), category, info, output], primary: save };
  }, copy.cancel);
  sheet.classList.add('new-memory-sheet');
}
