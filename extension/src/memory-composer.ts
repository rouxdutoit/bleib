import { pill } from './cards';
import { memoryStatements } from './detect';
import { ownerCall } from './owner-transport';
import type { OwnerView } from './owner-controls';
import { actions, button, element } from './ui/elements';
import { alert } from './ui/forms';
import { chatPanel } from './ui/layout';

type Capture = { state: string; id?: string; kind?: string; ticket?: string };
type Pending = { note: string; ticket: string; kind?: string };

export function memoryComposer(view: OwnerView, updated: (id?: string) => Promise<void>, close: () => void) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const root = element('section', '', 'memory-composer');
  const draft = element('textarea');
  const prompt = t('Tell bleib about you…', 'Erzähl bleib etwas über dich …');
  draft.setAttribute('aria-label', prompt);
  draft.placeholder = prompt;
  draft.rows = 3;
  draft.maxLength = 2400;
  const output = alert();
  const review = element('div', '', 'stack');
  const saved: { id: string; detail: HTMLElement }[] = [];
  const pending: Pending[] = [];
  const cancel = button(view.copy.cancel, close);
  const done = button(t('Done', 'Fertig'), close);
  let submitting = false;
  const submit = button(view.copy.save, submitDraft, true);
  const editor = element('div', '', 'stack');
  editor.append(draft, actions(submit, cancel));

  async function capture(note: string, ticket?: string): Promise<Capture> {
    const result = await ownerCall({ action: 'capture-memory', note, ticket });
    if (!view.report(result, output)) return { state: result.state };
    const outcome = result.value as Capture;
    if (outcome.state === 'saved' && outcome.id) {
      saved.push({ id: outcome.id, detail: pill(note, outcome.kind) });
      await updated(outcome.id);
    } else if (outcome.state !== 'duplicate' && outcome.state !== 'confirm_save') {
      output.textContent = t('That memory could not be saved.', 'Diese Erinnerung konnte nicht gespeichert werden.');
    }
    return outcome;
  }

  function showResults() {
    const next = pending[0];
    if (next) {
      const finish = () => { pending.shift(); showResults(); };
      review.replaceChildren(chatPanel(t('Save to bleib?', 'In bleib speichern?'),
        pill(next.note, next.kind), actions(button(view.copy.save, async () => {
          await capture(next.note, next.ticket);
          finish();
        }, true), button(t('Not now', 'Nicht jetzt'), finish))));
      review.querySelector('button')?.focus();
    } else if (saved.length) {
      const undo = button(view.copy.undo, async () => {
        const remaining = [];
        for (const item of saved.slice().reverse()) {
          const result = await ownerCall({ action: 'undo-capture-memory', id: item.id });
          if (!view.report(result, output) || (result.value as Capture).state !== 'undone') remaining.unshift(item);
        }
        saved.splice(0, saved.length, ...remaining);
        await updated(saved.at(-1)?.id);
        if (saved.length) showResults();
        else close();
      });
      review.replaceChildren(chatPanel(t('Saved to bleib', 'In bleib gespeichert'), actions(...saved.map(item => item.detail)), actions(undo, done)));
      undo.focus();
    } else close();
  }

  async function submitDraft() {
    if (draft.readOnly) return;
    const notes = memoryStatements(draft.value, view.language);
    if (!notes.length) return;
    if (notes.some(note => note.length < 2 || note.length > 240 || /[\p{Cc}\p{Cf}]/u.test(note)) || notes.length > 10) {
      output.textContent = t('Try up to ten short details, one per line.', 'Schreib bis zu zehn kurze Angaben, eine pro Zeile.');
      return;
    }
    draft.readOnly = true;
    submitting = cancel.disabled = true;
    for (const note of notes) {
      const result = await capture(note);
      if (result.state === 'confirm_save' && result.ticket) pending.push({ note, kind: result.kind, ticket: result.ticket });
    }
    submitting = cancel.disabled = false;
    if (saved.length || pending.length || !output.textContent) {
      editor.hidden = true;
      showResults();
    } else draft.readOnly = false;
  }

  root.addEventListener('keydown', event => {
    if (!event.isTrusted || event.isComposing) return;
    if (event.key === 'Escape' && !submitting) { event.preventDefault(); close(); }
    if (event.target === draft && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitDraft();
    }
  });
  root.append(editor, review, output);
  return { root, focus: () => draft.focus() };
}
