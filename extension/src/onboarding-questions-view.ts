import { actions, button, element, submitButton } from './ui/elements';
import { alert, categoryPill, field, input, section, symbolPill } from './ui/forms';
import { choice, customChoice, questionPlan, type Answer, type AnswerGroup } from './onboarding-answers';
import { dialog, type OwnerView, type Page } from './owner-controls';
import { ownerCall } from './owner-transport';
import { libraryChanged, type ReviewRow } from './guided-import-view';

async function priorAnswers() {
  const contents: string[] = [];
  let next: number | null = 0;
  do {
    const response = await ownerCall({ action: 'memory-index', offset: next });
    if (response.state !== 'owner_ok') return;
    const page = response.value as Page<{ title: string }>;
    contents.push(...page.items.map(row => row.title));
    next = page.next;
  } while (next !== null && contents.length < 1000);
  return contents;
}

export async function askQuestions(view: OwnerView, onlyGaps = false) {
  const { language } = view;
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const contents = await priorAnswers();
  if (!contents || !view.stage.isConnected) return;
  const plan = questionPlan(contents, language, navigator.language);
  if (onlyGaps && !plan.pages.length) return;
  dialog(view, t('Make answers feel more like you', 'Mach die Antworten persönlicher'), shell => {
    const stage = element('div', '', 'stack');
    const output = alert();
    type Picked = { answer: Answer; id: string; replaced?: Picked };
    const selected = new Map<string, Picked>();
    let editing: AnswerGroup | undefined;
    let pending = Promise.resolve();
    let saving = false;
    let dirty = false;
    const key = (answer: Answer) => answer.group + ':' + answer.id;
    shell.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    shell.addEventListener('close', () => { if (dirty) void view.reload(); }, { once: true });

    function choose(group: AnswerGroup, answer: Answer) {
      // Keep successive taps in order even when the previous wallet write is still in flight.
      pending = pending.then(() => saveAnswer(group, answer), () => saveAnswer(group, answer));
      return pending;
    }

    async function saveAnswer(group: AnswerGroup, answer: Answer) {
      saving = true;
      output.textContent = '';
      try {
        const previous = selected.get(key(answer)) ?? (!group.multiple
          ? [...selected.values()].find(item => item.answer.group === group.id) : undefined);
        if (previous && previous.answer.id === answer.id) {
          if (!view.report(await ownerCall({ action: 'undo-import', id: previous.id }), output)) return;
          selected.delete(key(previous.answer));
          if (previous.replaced) selected.set(key(previous.replaced.answer), previous.replaced);
        } else {
          const facts = [answer.content];
          const preview = await ownerCall({ action: 'guided-import-preview', facts });
          if (!view.report(preview, output)) return;
          const { revision, rows } = preview.value as { revision: string; rows: ReviewRow[] };
          const row = rows[0];
          if (!row || row.secret || row.steering || row.conflicts.some(text => text !== previous?.answer.content)) {
            output.textContent = t('Choose a different answer.', 'Wähle eine andere Antwort.');
            return;
          }
          // Replace only the preference picked in this sheet, never an intervening change from another window.
          if (previous && !row.conflicts.length) {
            output.textContent = t('Remove your previous choice first.', 'Entferne zuerst deine vorherige Auswahl.');
            return;
          }
          const result = await ownerCall({ action: 'guided-import-save', provider: 'bleib', facts, revision,
            selection: [{ index: 0, replace: Boolean(previous) }] });
          if (!view.report(result, output)) return;
          if (previous) selected.delete(key(previous.answer));
          selected.set(key(answer), { answer, id: (result.value as { id: string }).id, replaced: previous });
        }
        dirty = true;
        libraryChanged();
        editing = undefined;
        render();
        [...stage.querySelectorAll<HTMLButtonElement>('.category-pill')].find(node => node.textContent === answer.label)?.focus();
      } finally { saving = false; }
    }
    const heading = (label: string) => {
      const node = element('h3', label);
      node.tabIndex = -1;
      return node;
    };

    function editor(group: AnswerGroup, returnTo: string) {
      const edit = element('form', '', 'stack');
      const value = input('', 'text', 500);
      const save = submitButton(t('Add', 'Hinzufügen'));
      const cancel = () => {
        editing = undefined;
        render();
        if (returnTo) [...stage.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === returnTo)?.focus();
      };
      edit.append(field(t('Your answer', 'Deine Antwort'), value), actions(button(view.copy.cancel, cancel), save));
      const validate = () => { save.disabled = !customChoice(group, value.value, 'validate'); };
      validate();
      value.addEventListener('input', validate);
      value.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); cancel(); }
      });
      edit.addEventListener('submit', event => {
        event.preventDefault();
        if (!event.isTrusted) return;
        const answer = customChoice(group, value.value);
        if (answer) void choose(group, answer);
      });
      queueMicrotask(() => value.focus());
      return edit;
    }

    function groupView(group: AnswerGroup) {
      const pills = element('div', '', 'actions');
      const choices = group.options.map(option => choice(group, option.id, language)!);
      if (plan.initial?.group === group.id && !choices.some(item => item.id === plan.initial?.id)) choices.push(plan.initial);
      for (const { answer } of selected.values()) {
        if (answer.group === group.id && !choices.some(item => item.id === answer.id)) choices.push(answer);
      }
      for (const answer of choices) pills.append(categoryPill(answer.label, undefined, selected.has(key(answer)),
        () => { void choose(group, answer); }));
      const custom = t('Something else…', 'Etwas anderes …');
      pills.append(categoryPill(custom, undefined, editing === group, () => {
        editing = group; render();
      }));
      pills.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const controls = [...pills.querySelectorAll('button')];
        const at = controls.indexOf(event.target as HTMLButtonElement);
        if (at < 0) return;
        event.preventDefault();
        const offset = event.key === 'ArrowRight' ? at + 1 : at - 1;
        controls[event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : (offset + controls.length) % controls.length]?.focus();
      });
      return section(group.title[language], pills,
        ...(editing === group ? [editor(group, custom)] : []));
    }

    function render() {
      stage.replaceChildren(...plan.pages.flatMap(page => [heading(page.title[language]), ...page.groups.map(groupView)]));
      if (plan.preselected.length) stage.append(section(t('Already in your bleib', 'Schon in deinem bleib'),
        actions(...plan.preselected.map(answer => symbolPill(answer.label)))));
      if (!stage.childElementCount) stage.append(element('p', t('Your bleib already has these preferences.', 'Diese Vorlieben sind schon in deinem bleib.')));
    }
    render();
    return { body: [output, stage], initialFocus: 'title' };
  }, view.copy.close);
}
