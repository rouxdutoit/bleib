import { isSkillZip } from './owner-skills';
import { pill } from './cards';
import { shortLabel } from './short-label';
import { tellNotes, toldGroup, toldGroups, toldTitle, type TellOutcome, type Told } from './tell-bleib';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import type { OwnerView } from './owner-controls';
import { button, element, setLines } from './ui/elements';
import { alert, symbolPill } from './ui/forms';
import { chatPanel } from './ui/layout';
import { cardPills, pillRemove } from './ui/bleib-card';
import { chatComposer } from './ui/chat-composer';
import { showChatSheet } from './ui/dialog';
import { acceptFileDrop } from './ui/file-picker';
import { importRuleTitle, importWorkingRulesView, workingRuleForm } from './working-rule-view';
import { menuButton } from './ui/menu';
import { isRuleFile } from '../../wallet/src/working-rules';

type Turn = { replies: HTMLElement; saved: { outcome: Told; note: string }[] };
let desktopDraft = '';
export function clearDesktopDraft() { desktopDraft = ''; }

export function memoryComposer(view: OwnerView, updated: (id?: string) => Promise<void>, closed: () => void) {
  const { copy, stage } = view;
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const log = element('div', '', 'chat-transcript');
  log.setAttribute('role', 'log');
  const output = alert();
  const kept = new Map<string, Told>();
  let busy = false;
  let changed = false;
  let selected: string | undefined;
  let savingDraft: Promise<boolean> | undefined;
  let storedDraft = desktop ? desktopDraft : '';
  let draftLoaded = desktop;
  let leaveRule: (() => void) | undefined;
  // Working rules live behind the composer's + (Messages' apps button), not in a second row under it. One
  // sheet at a time (HIG Sheets, journey C P1-18): Add replaces the conversation in place; Import closes Tell bleib first.
  const more = menuButton('', [
    { label: t('Add a Working Rule…', 'Arbeitsregel hinzufügen …'), run: addRule },
    { label: importRuleTitle(view), run: () => importAfter(undefined) },
  ], t('More', 'Mehr'), 'add');
  const composer = chatComposer(t('Tell bleib something about you…', 'Erzähl bleib etwas über dich …'),
    t('Send', 'Senden'), submit, undefined, more.root);

  function setDraft(text: string) {
    composer.draft.value = text;
    composer.draft.dispatchEvent(new Event('input'));
  }

  function saveDraft(text: string) {
    if (desktop) { desktopDraft = text; return Promise.resolve(true); }
    const previous = savingDraft;
    const saved = (async () => {
      await previous;
      if (text === storedDraft) return true;
      const reply = await ownerMessage({ action: 'owner-composer-draft', text });
      if (!view.report(reply, output)) return false;
      storedDraft = text;
      return true;
    })();
    savingDraft = saved;
    return saved;
  }

  if (desktop) setDraft(storedDraft);
  else {
    composer.draft.readOnly = true;
    void ownerMessage({ action: 'owner-composer-draft' }).then(reply => {
      if (!view.report(reply, output) || !sheet.open) return;
      storedDraft = typeof reply.value === 'string' ? reply.value : '';
      draftLoaded = true;
      composer.draft.readOnly = false;
      setDraft(storedDraft);
    });
    composer.draft.addEventListener('input', event => {
      if (event.isTrusted && draftLoaded) void saveDraft(composer.draft.value);
    });
  }

  // Each reply shows the memory itself with its category's symbol, as the site's card does.
  const memoryPill = (note: string, kind?: string) => {
    const memory = pill('', kind, shortLabel(note, kind, view.language));
    if (memory.textContent !== note) memory.title = note;
    return memory;
  };

  async function capture(turn: Turn, note: string) {
    const result = await ownerCall({ action: 'capture-memory', note });
    if (!view.report(result, output)) return false;
    const outcome = result.value as TellOutcome;
    if (outcome.state === 'saved') {
      changed = true;
      kept.set(outcome.id, outcome);
      turn.saved.push({ outcome, note });
      renderSaved(turn);
    } else if (outcome.state === 'duplicate') {
      turn.replies.append(element('p', t('Already in your bleib.', 'Schon in deinem bleib.'), 'secondary'));
    } else {
      setLines(output, t('That memory could not be saved.', 'Diese Erinnerung konnte nicht gespeichert werden.'));
      return false;
    }
    return true;
  }

  // One card each for what was saved as everyday, as Private and as a rule, each pill's × its Undo.
  function renderSaved(turn: Turn) {
    const cards = toldGroups.flatMap(group => {
      const items = turn.saved.filter(item => toldGroup(item.outcome) === group);
      if (!items.length) return [];
      const pills = cardPills(...items.map(item => {
        const memory = group === 'rule' ? symbolPill(item.note, 'checklist') : memoryPill(item.note, item.outcome.kind);
        pillRemove(memory, copy.undo + ': ' + item.note, () => undo(turn, item));
        return memory;
      }));
      const replacements = items.flatMap(({ outcome }) => outcome.replaced
        ? [element('p', t(`Replaced: ${outcome.replaced.text}`, `Ersetzt: ${outcome.replaced.text}`), 'secondary')] : []);
      const saved = chatPanel(toldTitle(group, view.language), pills, ...replacements);
      saved.classList.add('chat-saved');
      saved.dataset.told = group;
      return [saved];
    });
    turn.replies.querySelectorAll('.chat-saved').forEach(card => card.remove());
    turn.replies.prepend(...cards);
  }

  async function undo(turn: Turn, item: Turn['saved'][number]) {
    if (busy) return;
    busy = true;
    try {
      // A told rule is new and unedited, so taking it out is deleting its first version, as the rule form's Undo does.
      const result = await ownerCall(item.outcome.rule ? { action: 'delete', id: item.outcome.id, version: 1 }
        : { action: 'undo-capture-memory', id: item.outcome.id });
      if (!view.report(result, output)) return;
      if (!item.outcome.rule && (result.value as { state: string }).state !== 'undone') {
        setLines(output, t('That memory has changed since you saved it.', 'Diese Erinnerung hat sich seit dem Speichern geändert.'));
        return;
      }
      kept.delete(item.outcome.id);
      turn.saved.splice(turn.saved.indexOf(item), 1);
      renderSaved(turn);
      if (stage.isConnected) composer.draft.focus();
    } finally { busy = false; }
  }

  // The rule form takes the conversation's place, with Back and Save; the saved rule then answers in the conversation.
  function addRule() {
    if (busy || leaveRule) return;
    const heading = sheet.querySelector('.chat-sheet-header h2');
    const done = sheet.querySelector<HTMLElement>('.chat-sheet-header > button');
    const title = heading?.textContent ?? '';
    const conversation = [log, output, composer.form, ...(done ? [done] : [])];
    const form = workingRuleForm(view);
    const panel = element('div', '', 'chat-rule-form');
    const back = button(t('Back', 'Zurück'), () => leaveRule?.());
    back.classList.add('plain');
    const keep = button(copy.save, async () => {
      keep.disabled = true;
      try {
        const saved = await form.save();
        if (!saved) return;
        changed = true;
        selected = saved.id;
        leaveRule?.();
        ruleSaved(form.text.value.trim(), saved.id);
      } finally { keep.disabled = false; }
    }, true);
    const footer = element('div', '', 'sheet-actions');
    footer.append(back, keep);
    panel.append(...form.fields, form.output, footer);
    for (const node of conversation) node.hidden = true;
    // A sheet's title reads as a sentence, like the menu command's own sheet (Apple HIG Writing).
    if (heading) heading.textContent = t('Add a working rule', 'Arbeitsregel hinzufügen');
    sheet.append(panel);
    form.text.focus();
    leaveRule = () => {
      leaveRule = undefined;
      panel.remove();
      for (const node of conversation) node.hidden = false;
      if (heading) heading.textContent = title;
      composer.draft.focus();
    };
  }

  // "Saved. It's yours now." with the rule's pill; its × takes the new rule out again.
  function ruleSaved(text: string, id: string) {
    const rule = symbolPill(text, 'checklist');
    const replies = element('div', '', 'chat-replies');
    pillRemove(rule, copy.undo + ': ' + text, async () => {
      if (!view.report(await ownerCall({ action: 'delete', id, version: 1 }), output)) return;
      if (selected === id) selected = undefined;
      replies.remove();
      composer.draft.focus();
    });
    const card = chatPanel(copy.savedYours, cardPills(rule));
    card.classList.add('chat-saved');
    replies.append(card);
    log.append(replies);
    log.scrollTop = log.scrollHeight;
  }

  async function importAfter(file: File | undefined) {
    if (busy || !await closeDraft()) return;
    sheet.addEventListener('close', () => importWorkingRulesView(view, file), { once: true });
    sheet.close();
  }

  async function submit(text: string) {
    if (busy) return;
    const notes = tellNotes(text, view.language);
    if (!notes) {
      setLines(output, t('Try up to ten short details, one per line.', 'Schreib bis zu zehn kurze Angaben, eine pro Zeile.'));
      return;
    }
    const bubble = element('p', text, 'chat-bubble');
    bubble.dir = 'auto';
    const turn: Turn = { replies: element('div', '', 'chat-replies'), saved: [] };
    log.append(bubble, turn.replies);
    output.textContent = '';
    const unsaved = [...notes];
    busy = true;
    try {
      if (!await saveDraft(composer.draft.value)) return;
      for (const note of notes) {
        if (!stage.isConnected) break;
        if (await capture(turn, note)) unsaved.splice(unsaved.indexOf(note), 1);
      }
      const remaining = unsaved.join('\n');
      setDraft(remaining);
      await saveDraft(remaining);
    } finally {
      busy = false;
      composer.draft.focus();
      log.scrollTop = log.scrollHeight;
    }
  }

  let closing = false;
  async function closeDraft() {
    if (closing) return false;
    closing = true;
    try { return !draftLoaded || await saveDraft(composer.draft.value); }
    finally { closing = false; }
  }

  const sheet = showChatSheet(stage, t('Tell bleib', 'Erzähl bleib'), copy.close,
    [log, output, composer.form], async () => {
      closed();
      if (!changed || !stage.isConnected) return;
      const superseded = new Set([...kept.values()].flatMap(value => value.replaced ? [value.replaced.id] : []));
      await updated(selected ?? [...kept.keys()].filter(id => !superseded.has(id)).at(-1));
    });
  sheet.classList.add('memory-composer');
  acceptFileDrop(sheet, file => {
    if (!isRuleFile(file.name) && !isSkillZip(file.name)) {
      setLines(output, t('Choose a supported rules file or skill zip.', 'Wähle eine passende Regeldatei oder Skill-ZIP.'));
      return;
    }
    void importAfter(file);
  }, () => !busy && !leaveRule);
  sheet.addEventListener('cancel', async event => {
    event.preventDefault();
    if (busy) return;
    if (leaveRule) { leaveRule(); return; }
    if (await closeDraft()) sheet.close();
  });
  return sheet;
}
