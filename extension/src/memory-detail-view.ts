import type { Entry } from '../../wallet/src/domain';
import { sensitiveKind } from '../../wallet/src/domain';
import { memoryCategory, memoryKind, type MemoryCategory, type SharingChoice } from '../../wallet/src/memory-assistance';
import { clientDisplayName } from '../../wallet/src/client-names';
import { actions, button, element } from './ui/elements';
import { alert, field, input, switchField, symbolPill } from './ui/forms';
import { cardPills, pillRemove } from './ui/bleib-card';
import { formGroup, lockedValue, navigationRow, ownerIcon, placeholderGroup, textPair } from './ui/layout';
import { confirmEditedMemory } from './ui/dialog';
import { menuButton } from './ui/menu';
import { dialog, kindChoiceLabel, kindLabel, kindSymbol, type OwnerView } from './owner-controls';
import { kindLabels } from './owner-copy';
import { ownerCall } from './owner-transport';
import { formatDate, receiptStateLabel, sharingLabel, storedCategory, words, type MemoryDetail } from './memory-library-copy';
import { editWorkingRule, removePack, workingRuleDetails } from './working-rule-view';

type Updated = (id?: string) => Promise<void>;
type EditValues = { title: string; body: string; category: MemoryCategory; sensitive: boolean; ownerOnly?: boolean };
type Choices = Record<string, SharingChoice>;

// In Edit, a value is the macOS pop-up button: its title is the current value, with the up/down chevrons. Private is
// the switch beside it, never a category, and Working Rules are made in their own form.
function categoryMenu(view: OwnerView, current: MemoryCategory, change: (category: MemoryCategory) => void | Promise<void>) {
  // In the order of their names, as a pop-up of peers is.
  const offered = (Object.keys(kindLabels) as MemoryCategory[]).filter(category => category !== 'working-rules' && category !== 'private')
    .sort((a, b) => kindLabel(view, a).localeCompare(kindLabel(view, b), view.language));
  const menu = menuButton(kindChoiceLabel(view, current), offered.map(category => ({
    label: kindChoiceLabel(view, category), name: true, checked: category === current, run: () => change(category),
  })), view.copy.kind + ', ' + kindChoiceLabel(view, current), 'popup');
  return menu.root;
}

// In the read view a value is plain secondary text, as Passwords shows a record until Edit.
function value(text: string) {
  const output = element('span', text, 'secondary');
  output.dir = 'auto';
  return output;
}

function editMemory(entry: MemoryDetail, values: EditValues) {
  const { kind, category } = storedCategory(values.category);
  return ownerCall({ action: 'edit', id: entry.id, version: entry.version, title: values.title, body: values.body,
    sensitive: values.sensitive, ownerOnly: values.ownerOnly, kind, category: category ?? null });
}

const valuesOf = (entry: MemoryDetail): EditValues => ({
  title: entry.title, body: entry.body, category: memoryCategory(entry), sensitive: entry.sensitive, ownerOnly: entry.ownerOnly,
});

// Why a memory cannot be shared without asking, in the person's words: its category, a category they keep private, or
// what the sentence is about. Undefined when the Private switch is theirs to move.
function privacyReason(view: OwnerView, entry: MemoryDetail, category: MemoryCategory, sentence: string) {
  const { kind } = storedCategory(category);
  const about = memoryKind(sentence);
  const unchanged = category === memoryCategory(entry);
  if (sensitiveKind(kind) || unchanged && entry.fixedPrivacy && !sensitiveKind(about)) {
    return words(view.language, `Always private, because ${kindLabel(view, category)} is private`,
      `Immer privat, weil ${kindLabel(view, category)} privat ist`);
  }
  if (sensitiveKind(about)) {
    return words(view.language, `Always private, because it is about ${kindLabel(view, about)}`,
      `Immer privat, weil es um ${kindLabel(view, about)} geht`);
  }
  return undefined;
}

export function changeMemory(view: OwnerView, entry: MemoryDetail, patch: Partial<EditValues>, update: Updated, output?: HTMLElement) {
  return editMemory(entry, { ...valuesOf(entry), ...patch }).then(async result => {
    if (view.report(result, output)) await update(entry.id);
  });
}

// Delete takes the memory out at once and the tell carries Undo, so no alert asks first (journey loop 4 P2-12; Mail and
// Photos delete with Undo too). The Delete key and the context menu come here as well.
export async function removeMemory(view: OwnerView, entry: Entry, update: Updated) {
  // A pack's rule goes with its pack (Delete key, context menu): one alert removes every rule the pack brought.
  if (entry.workingRule?.pack) return removePack(view, entry, update);
  const { copy } = view;
  const reply = await ownerCall({ action: 'delete', id: entry.id, version: entry.version });
  if (!view.report(reply)) return;
  await update();
  const { token } = reply.value as { token: string };
  const memory = symbolPill(entry.title, kindSymbol(memoryCategory(entry)));
  pillRemove(memory, copy.undo + ': ' + entry.title, async () => {
    if (!view.report(await ownerCall({ action: 'undo-delete', token }))) return;
    await update(entry.id);
    view.banner(copy.restored);
  });
  // The undo stays one Command-Z away; moving focus into the tell would hold it on screen.
  view.banner(copy.gone, cardPills(memory));
}

export function changeSharing(view: OwnerView, entry: MemoryDetail, agent: string, choice: SharingChoice | null, update: Updated) {
  return ownerCall({ action: 'memory-sharing', id: entry.id, version: entry.version, agent, choice }).then(async result => {
    if (view.report(result)) await update(entry.id);
  });
}

// Read: who gets this memory, as text. Edit (`choices` given): a pop-up per AI, applied with Done.
function sharingPanel(view: OwnerView, entry: MemoryDetail, choices?: Choices) {
  const { language } = view;
  const title = words(language, 'Sharing', 'Teilen');
  // Each AI's row shows the latest receipt. Draft insertions are visible here as soon as the page could read them.
  const shared = new Map<string, MemoryDetail['history'][number]>();
  for (const receipt of entry.history) if (!shared.has(receipt.agent)) shared.set(receipt.agent, receipt);
  const sharedDetail = (name: string) => {
    const receipt = shared.get(name);
    if (!receipt) return undefined;
    const date = formatDate(receipt.time, language);
    const state = receipt.insertion === 'sent' ? undefined : receiptStateLabel(language, receipt.insertion);
    return state ? [state, date].filter(Boolean).join(' · ') : words(language, 'Shared ', 'Geteilt am ') + date;
  };
  const elsewhere = [...shared.keys()].filter(name => !entry.choices.some(ai => ai.name === name));
  // Nothing shared yet is one grouped row like every other section of the record, never bare text between groups.
  if (!entry.choices.length && !elsewhere.length) return placeholderGroup(title, words(language, 'Not shared yet', 'Noch nicht geteilt'));
  const others: [HTMLElement, HTMLElement][] = elsewhere.map(name => [textPair(name, sharedDetail(name)), element('span')]);
  return formGroup(title, [...entry.choices.map((ai): [HTMLElement, HTMLElement] => {
    // The value is what bleib really does for this AI account, in every build.
    const label = (choice: SharingChoice) => sharingLabel(language, choice, entry.privateEntry);
    if (!choices) return [textPair(ai.name, sharedDetail(ai.name)), value(label(ai.choice))];
    const holder = element('div');
    const render = () => {
      const options = (['always', 'ask'] as const).map(choice => ({
        label: label(choice), checked: choices[ai.id] === choice, disabled: choice === 'always' && !ai.allowed,
        run: () => { choices[ai.id] = choice; render(); holder.querySelector('button')?.focus(); },
      }));
      holder.replaceChildren(menuButton(label(choices[ai.id]!), options, ai.name + ', ' + label(choices[ai.id]!), 'popup').root);
    };
    render();
    return [textPair(ai.name, sharedDetail(ai.name)), holder];
  }), ...others]);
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
    const source = entry.origin === 'import' && entry.source ? clientDisplayName(entry.source) : entry.source;
    values.push([words(language, 'Source', 'Herkunft'), [labels[entry.origin], source].filter(Boolean).join(' · ')]);
  }
  const rows: [HTMLElement, HTMLElement][] = values.map(([label, value]) => [textPair(label), element('span', value, 'secondary')]);
  // Who saw it is in Shared with; History keeps the way to the receipts.
  if (entry.history.length) rows.push([textPair(view.copy.receipts), button(words(language, 'View', 'Ansehen'), receipts)]);
  if (!rows.length) return placeholderGroup(words(language, 'History', 'Verlauf'), words(language, 'No activity yet.', 'Noch keine Aktivität.'));
  return formGroup(words(language, 'History', 'Verlauf'), rows);
}

// Category and Private change right in the record, as Reminders' info pane does, so marking a memory Private is two
// clicks, not Edit, the switch and Done. The Edit sheet keeps both for a fuller change.
function detailCategory(view: OwnerView, entry: MemoryDetail, update: Updated, output: HTMLElement) {
  return categoryMenu(view, memoryCategory(entry), category => {
    if (category === memoryCategory(entry)) return;
    const forced = Boolean(privacyReason(view, entry, category, entry.body));
    return changeMemory(view, entry, { category, sensitive: forced || entry.privateEntry, ownerOnly: entry.ownerOnly }, update, output);
  });
}

function detailPrivacy(view: OwnerView, entry: MemoryDetail, update: Updated, output: HTMLElement) {
  const toggle = input('', 'checkbox');
  toggle.checked = entry.privateEntry;
  toggle.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    toggle.disabled = true;
    await changeMemory(view, entry, { sensitive: toggle.checked, ownerOnly: toggle.checked && entry.ownerOnly }, update, output);
    if (toggle.isConnected) { toggle.checked = entry.privateEntry; toggle.disabled = false; }
  });
  return switchField(view.copy.private, toggle, false);
}

// `removeImport` takes out everything the import this memory came from brought; `leaving` runs once it has.
export function memoryDetailView(view: OwnerView, entry: MemoryDetail, update: Updated, back: () => void | Promise<void>, receipts: () => Promise<void>,
  removeImport?: (source: string, leaving: () => void) => Promise<void>) {
  const { copy, language } = view;
  const root = element('div', '', 'memory-detail-content');
  const title = element('h2', entry.body.trim(), 'memory-detail-title');
  title.dir = 'auto';
  title.tabIndex = -1;
  const output = alert();
  const backButton = button(words(language, 'Back to Memories', 'Zurück zu Erinnerungen'), back);
  // On the toolbar capsule beside Edit, as every toolbar item.
  backButton.classList.add('split-back');
  const editButton = button(copy.edit, () => edit());
  const tools = actions(backButton, editButton);
  tools.classList.add('memory-column-toolbar', 'memory-detail-toolbar');
  const titleRow = element('div', '', 'memory-detail-heading');
  titleRow.append(ownerIcon(kindSymbol(memoryCategory(entry))), title);
  // A kind that is always private shows a lock and its value, never a switch that cannot move (blueprint 02).
  const alwaysPrivate = () => lockedValue(words(language, 'Always private', 'Immer privat'));
  const info = formGroup(words(language, 'Details', 'Details'), [
    [textPair(copy.kind), detailCategory(view, entry, update, output)],
    [textPair(copy.private), entry.fixedPrivacy || privacyReason(view, entry, memoryCategory(entry), entry.body) ? alwaysPrivate()
      : detailPrivacy(view, entry, update, output)],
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
    root.replaceChildren(titleRow, info, sharingPanel(view, entry), historyPanel(view, entry, receipts), output);
  };
  // Edit is a sheet over the window (Passwords' Edit, macOS 27 sheets): the sentence, Details, who gets it and Delete at
  // the foot of the form; Cancel and Done trail the footer. Leaving a changed sheet asks first.
  const edit = () => {
    if (entry.workingRule) {
      if (!entry.workingRule.pack) editWorkingRule(view, entry, update, () => removeMemory(view, entry, update));
      return;
    }
    if (beforeLeave) return;
    const values = valuesOf(entry);
    const sharing: Choices = Object.fromEntries(entry.choices.map(ai => [ai.id, ai.choice]));
    const body = element('textarea', entry.body);
    body.rows = 4;
    const sensitive = input('', 'checkbox');
    sensitive.checked = entry.privateEntry;
    // The switch is always there. When the category or the sentence makes the memory private, it is on and held, and
    // the row under it says why and opens the rule in AIs and Tools (rule 9), after the usual unsaved-changes ask.
    const reason = element('li', '', 'privacy-reason');
    const renderPrivacy = () => {
      const why = privacyReason(view, entry, values.category, body.value);
      if (why) sensitive.checked = true;
      sensitive.disabled = Boolean(why);
      reason.hidden = !why;
      reason.replaceChildren(...(why ? [navigationRow(textPair(why), null, async () => {
        if (!await canLeave()) return;
        if (sheet.open) sheet.close();
        location.hash = '#settings/ais';
      })] : []));
    };
    const category = element('div');
    const renderCategory = () => category.replaceChildren(categoryMenu(view, values.category, value => {
      values.category = value;
      renderCategory();
      renderPrivacy();
      category.querySelector('button')?.focus();
    }));
    renderCategory();
    body.addEventListener('input', renderPrivacy);
    let writing = false;
    let saved: string | undefined;
    const changed = () => body.value !== entry.body || values.category !== memoryCategory(entry) || sensitive.checked !== entry.privateEntry ||
      entry.choices.some(ai => sharing[ai.id] !== ai.choice);
    const submit = async (feedback: HTMLElement) => {
      if (writing) return false;
      const sentence = body.value.trim();
      if (!sentence) { feedback.textContent = words(language, 'Write a memory first.', 'Schreib zuerst eine Erinnerung.'); return false; }
      writing = true;
      try {
        // Sharing choices keep the record's version, so they go first and the edit follows on the same version.
        for (const ai of entry.choices.filter(item => sharing[item.id] !== item.choice)) {
          const shared = await ownerCall({ action: 'memory-sharing', id: entry.id, version: entry.version, agent: ai.id, choice: sharing[ai.id]! });
          if (!view.report(shared, feedback)) return false;
        }
        // An edit starts the memory's sharing afresh, so a change of sharing alone never saves the record over it.
        const recordChanged = sentence !== entry.body.trim() || values.category !== memoryCategory(entry) || sensitive.checked !== entry.privateEntry;
        const result = !recordChanged ? undefined : await editMemory(entry, { ...values, title: sentence.split(/\r?\n/u)[0]!.slice(0, 120), body: sentence,
          sensitive: sensitive.checked, ownerOnly: sensitive.checked && entry.ownerOnly });
        if (result && !view.report(result, feedback)) return false;
        saved = sentence;
        beforeLeave = undefined;
        return true;
      } finally { writing = false; }
    };
    const ask = () => {
      confirmation ??= confirmEditedMemory(sheet, {
        title: words(language, 'Save your changes?', 'Deine Änderungen speichern?'),
        detail: words(language, 'You changed this memory.', 'Du hast diese Erinnerung geändert.'),
        keep: words(language, 'Keep Editing', 'Weiter bearbeiten'),
        discard: words(language, 'Discard Changes', 'Änderungen verwerfen'),
        save: copy.save,
      }, submit).then(leave => {
        if (leave) { beforeLeave = undefined; sheet.close(); }
        return leave;
      }).finally(() => { confirmation = undefined; });
      return confirmation;
    };
    beforeLeave = async () => !writing && (!changed() || ask());
    const discard = button(copy.delete, () => removeMemory(view, entry, id => {
      beforeLeave = undefined;
      if (sheet.open) sheet.close();
      return update(id);
    }));
    discard.classList.add('destructive');
    // Delete's place (decision 3) also holds the whole import this memory came from, so one Delete takes it all.
    const source = entry.origin === 'import' ? entry.source : undefined;
    const displaySource = source && clientDisplayName(source);
    const discardImport = source && removeImport ? button(words(language, `Remove Everything from ${displaySource}’s Import…`,
      `Alles aus dem Import von ${displaySource} entfernen …`), () => removeImport(source, () => {
      beforeLeave = undefined;
      if (sheet.open) sheet.close();
    })) : undefined;
    discardImport?.classList.add('destructive');
    const sheet = dialog(view, words(language, 'Edit Memory', 'Erinnerung bearbeiten'), shell => {
      const output = alert();
      const done = button(words(language, 'Done', 'Fertig'), async () => { if (await submit(output)) shell.close(); }, true);
      const form = element('div', '', 'stack memory-editor');
      const details = formGroup(words(language, 'Details', 'Details'), [
        [textPair(copy.kind), category], [textPair(copy.private), switchField(copy.private, sensitive, false)],
      ]);
      details.querySelector('.group-rows')?.append(reason);
      renderPrivacy();
      form.append(field(copy.entry, body), details, ...(entry.choices.length ? [sharingPanel(view, entry, sharing)] : []), output, actions(discard, ...(discardImport ? [discardImport] : [])));
      shell.addEventListener('cancel', event => {
        if (writing || changed()) event.preventDefault();
        if (!writing && changed()) void ask();
      });
      shell.addEventListener('close', () => {
        beforeLeave = undefined;
        if (saved === undefined) return;
        const sentence = saved;
        void update(entry.id).then(() => view.banner(words(language, 'Saved to bleib', 'In bleib gespeichert'),
          cardPills(symbolPill(sentence, kindSymbol(values.category)))));
      }, { once: true });
      return { body: [form], primary: done };
    });
    sheet.classList.add('memory-edit-sheet');
    body.focus();
    body.setSelectionRange(body.value.length, body.value.length);
  };
  const canLeave = () => beforeLeave?.() ?? Promise.resolve(true);
  read();
  return { root, tools, edit, canLeave, isEditing: () => Boolean(beforeLeave), focus: () => title.focus() };
}
