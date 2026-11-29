import { isSkillZip } from './owner-skills';
import { pill } from './cards';
import { shortLabel } from './short-label';
import { memoryStatements } from './detect';
import { ownerCall } from './owner-transport';
import type { OwnerView } from './owner-controls';
import { actions, button, element } from './ui/elements';
import { alert, symbolPill } from './ui/forms';
import { chatPanel } from './ui/layout';
import { cardPills, pillRemove } from './ui/bleib-card';
import { chatComposer } from './ui/chat-composer';
import { confirmDiscard, showChatSheet } from './ui/dialog';
import { acceptFileDrop } from './ui/file-picker';
import { importRuleTitle, importWorkingRulesView, workingRuleForm } from './working-rule-view';
import { menuButton } from './ui/menu';
import { isRuleFile } from '../../wallet/src/working-rules';

type Saved = { state: 'saved'; id: string; kind?: string; replaced?: { id: string; text: string } };
type Offer = { state: 'confirm_save'; ticket: string; kind?: string };
type Capture = Saved | Offer | { state: 'duplicate' };
type Turn = { replies: HTMLElement; saved: { outcome: Saved; note: string }[] };

export function memoryComposer(view: OwnerView, updated: (id?: string) => Promise<void>, closed: () => void) {
  const { copy, stage } = view;
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const log = element('div', '', 'chat-transcript');
  log.setAttribute('role', 'log');
  const output = alert();
  const pending = new Set<string>();
  const kept = new Map<string, Saved>();
  let busy = false;
  let changed = false;
  let selected: string | undefined;
  let confirmation: HTMLDialogElement | undefined;
  let leaveRule: (() => void) | undefined;
  // Working rules live behind the composer's + (Messages' apps button), not in a second row under it (P1-12). One
  // sheet at a time (HIG Sheets, journey C P1-18): Add replaces the conversation in place; Import closes Tell bleib first.
  const more = menuButton('', [
    { label: t('Add a Working Rule…', 'Arbeitsregel hinzufügen …'), run: addRule },
    { label: importRuleTitle(view), run: () => importAfter(undefined) },
  ], t('More', 'Mehr'), 'add');
  const composer = chatComposer(t('Tell bleib something about you…', 'Erzähl bleib etwas über dich …'),
    t('Send', 'Senden'), submit, undefined, more.root);

  // Each reply shows the memory itself with its category's symbol, as the site's card does.
  const memoryPill = (note: string, kind?: string) => {
    const memory = pill('', kind, shortLabel(note, kind, view.language));
    if (memory.textContent !== note) memory.title = note;
    return memory;
  };

  async function capture(turn: Turn, note: string, ticket?: string) {
    const result = await ownerCall({ action: 'capture-memory', note, ticket });
    if (!view.report(result, output)) return;
    const outcome = result.value as Capture;
    if (outcome.state === 'saved') {
      changed = true;
      kept.set(outcome.id, outcome);
      turn.saved.push({ outcome, note });
      renderSaved(turn);
    } else if (outcome.state === 'confirm_save') {
      offer(turn, note, outcome);
    } else if (outcome.state === 'duplicate') {
      turn.replies.append(element('p', t('Already in your bleib.', 'Schon in deinem bleib.'), 'secondary'));
    } else {
      output.textContent = t('That memory could not be saved.', 'Diese Erinnerung konnte nicht gespeichert werden.');
    }
  }

  function offer(turn: Turn, note: string, { ticket, kind }: Offer) {
    pending.add(ticket);
    const finish = () => {
      pending.delete(ticket);
      const focused = card.contains(document.activeElement);
      card.remove();
      if (focused) composer.draft.focus();
    };
    const later = button(t('Not Now', 'Nicht jetzt'), finish);
    const keep = button(copy.save, async () => {
      if (busy) return;
      later.disabled = busy = true;
      try { await capture(turn, note, ticket); finish(); }
      finally { later.disabled = busy = false; }
    }, true);
    later.classList.add('plain');
    // With several asks open, each Save and Not Now says which sentence it answers (accessibility P2-10).
    const sentence = note.trim().slice(0, 120);
    keep.setAttribute('aria-description', sentence);
    later.setAttribute('aria-description', sentence);
    const footer = actions(later, keep);
    footer.classList.add('save-footer');
    const card = chatPanel(t('Save to bleib?', 'In bleib speichern?'), cardPills(memoryPill(note, kind)), footer);
    turn.replies.append(card);
  }

  function renderSaved(turn: Turn) {
    const previous = turn.replies.querySelector('.chat-saved');
    if (!turn.saved.length) { previous?.remove(); return; }
    const pills = cardPills(...turn.saved.map(item => {
      const memory = memoryPill(item.note, item.outcome.kind);
      pillRemove(memory, copy.undo + ': ' + item.note, () => undo(turn, item));
      return memory;
    }));
    const replacements = turn.saved.flatMap(({ outcome }) => outcome.replaced
      ? [element('p', t(`Replaced: ${outcome.replaced.text}`, `Ersetzt: ${outcome.replaced.text}`), 'secondary')] : []);
    const saved = chatPanel(copy.savedYours, pills, ...replacements);
    saved.classList.add('chat-saved');
    if (previous) previous.replaceWith(saved);
    else turn.replies.prepend(saved);
  }

  async function undo(turn: Turn, item: Turn['saved'][number]) {
    if (busy) return;
    busy = true;
    try {
      const result = await ownerCall({ action: 'undo-capture-memory', id: item.outcome.id });
      if (!view.report(result, output)) return;
      if ((result.value as { state: string }).state !== 'undone') {
        output.textContent = t('That memory has changed since you saved it.', 'Diese Erinnerung hat sich seit dem Speichern geändert.');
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

  // Importing is its own sheet, so Tell bleib closes first (what it saved stays saved), then the import opens.
  function importAfter(file: File | undefined) {
    if (busy || pending.size || composer.draft.value.trim()) {
      output.textContent = t('Send or clear your draft first.', 'Sende oder leere zuerst deinen Entwurf.');
      return;
    }
    sheet.addEventListener('close', () => importWorkingRulesView(view, file), { once: true });
    sheet.close();
  }

  async function submit(text: string) {
    if (busy) return;
    const notes = memoryStatements(text, view.language);
    if (!notes.length || notes.length > 10 || notes.some(note => note.length < 2 || note.length > 240 || /[\p{Cc}\p{Cf}]/u.test(note))) {
      output.textContent = t('Try up to ten short details, one per line.', 'Schreib bis zu zehn kurze Angaben, eine pro Zeile.');
      return;
    }
    const bubble = element('p', text, 'chat-bubble');
    bubble.dir = 'auto';
    const turn: Turn = { replies: element('div', '', 'chat-replies'), saved: [] };
    log.append(bubble, turn.replies);
    output.textContent = '';
    composer.clear();
    busy = true;
    try {
      for (const note of notes) {
        if (!stage.isConnected) break;
        await capture(turn, note);
      }
    } finally {
      busy = false;
      composer.draft.focus();
      log.scrollTop = log.scrollHeight;
    }
  }

  const sheet = showChatSheet(stage, t('Tell bleib', 'Erzähl bleib'), t('Done', 'Fertig'),
    [log, output, composer.form], async () => {
      closed();
      if (!changed || !stage.isConnected) return;
      const superseded = new Set([...kept.values()].flatMap(value => value.replaced ? [value.replaced.id] : []));
      await updated(selected ?? [...kept.keys()].filter(id => !superseded.has(id)).at(-1));
    });
  sheet.classList.add('memory-composer');
  acceptFileDrop(sheet, file => {
    if (!isRuleFile(file.name) && !isSkillZip(file.name)) {
      output.textContent = t('Choose a supported rules file or skill zip.', 'Wähle eine passende Regeldatei oder Skill-ZIP.');
      return;
    }
    importAfter(file);
  }, () => !busy && !leaveRule);
  sheet.addEventListener('cancel', event => {
    event.preventDefault();
    if (busy || confirmation?.open) return;
    // Escape in the rule form goes Back to the conversation.
    if (leaveRule) { leaveRule(); return; }
    if (!composer.draft.value.trim() && !pending.size) { sheet.close(); return; }
    confirmation = confirmDiscard(sheet, {
      title: t('Discard this draft?', 'Diesen Entwurf verwerfen?'),
      detail: t('Anything still waiting to be saved will be discarded.', 'Alles, was noch nicht gespeichert ist, wird verworfen.'),
      keep: t('Keep Writing', 'Weiterschreiben'),
      discard: t('Discard', 'Verwerfen'),
    }, () => sheet.close());
  });
  return sheet;
}
