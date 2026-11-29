import { actions, button, element, iconButton, submitButton } from './ui/elements';
import { categoryPill, field, input, section, symbolPill } from './ui/forms';
import { choice, customChoice, questionPlan, questions, type Answer, type AnswerGroup } from './onboarding-answers';
import { dialog, type OwnerView, type Page } from './owner-controls';
import { ownerCall } from './owner-transport';
import { closeGlyph, materialSymbol } from './ui/icons';
import { listRows, rowContent, rowList, textPair } from './ui/layout';
import { showGuidedReview } from './guided-import-view';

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
  dialog(view, t('Make Answers Feel More Like You', 'Mach die Antworten persönlicher'), shell => {
    const stage = element('div', '', 'stack');
    const footer = actions();
    if (!plan.pages.length) return [element('p', t('Your bleib already has these preferences.', 'Diese Vorlieben sind schon in deinem bleib.'))];
    const selected = new Map<string, Answer>();
    if (plan.initial) selected.set(plan.initial.id + ':' + plan.initial.group, plan.initial);
    let index = 0;
    let editing: { group: AnswerGroup; answer?: Answer } | undefined;
    const key = (answer: Answer) => answer.id + ':' + answer.group;
    const set = (group: AnswerGroup, answer: Answer) => {
      if (!group.multiple) for (const row of selected.values()) if (row.group === group.id) selected.delete(key(row));
      selected.set(key(answer), answer);
    };
    const selectedFor = (group: AnswerGroup) => [...selected.values()].filter(answer => answer.group === group.id);
    const move = (to: number) => {
      editing = undefined;
      index = to;
      render();
      stage.querySelector<HTMLElement>('h3')?.focus();
    };
    const heading = (label: string) => {
      const node = element('h3', label);
      node.tabIndex = -1;
      return node;
    };

    function editor(group: AnswerGroup, previous?: Answer, returnTo?: string) {
      const edit = element('form', '', 'stack');
      const value = input(previous?.label ?? '', 'text', 500);
      const save = submitButton(t('Done', 'Fertig'));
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
        const answer = customChoice(group, value.value, previous?.id);
        if (!answer) return;
        if (previous) selected.delete(key(previous));
        set(group, answer);
        cancel();
      });
      queueMicrotask(() => value.focus());
      return edit;
    }

    function editActions(group: AnswerGroup, answer: Answer) {
      const edit = iconButton(t(`Edit ${answer.label}`, `${answer.label} bearbeiten`), materialSymbol('edit'),
        () => { editing = { group, answer }; render(); });
      const remove = iconButton(t(`Remove ${answer.label}`, `${answer.label} entfernen`), closeGlyph(),
        () => { selected.delete(key(answer)); editing = undefined; move(index); });
      edit.classList.add('plain');
      remove.classList.add('plain');
      return [edit, remove];
    }

    function groupView(group: AnswerGroup) {
      const pills = element('div', '', 'actions');
      const choices = [...group.options.map(option => {
        const answer = choice(group, option.id, language)!;
        return selected.get(key(answer)) ?? answer;
      }),
        ...selectedFor(group).filter(answer => !group.options.some(option => option.id === answer.id))];
      for (const answer of choices) {
        const control = categoryPill(answer.label, undefined, selected.has(key(answer)), () => {
          if (selected.has(key(answer))) selected.delete(key(answer));
          else set(group, answer);
          render();
          [...stage.querySelectorAll<HTMLButtonElement>('.category-pill')].find(node => node.textContent === answer.label)?.focus();
        });
        pills.append(control);
      }
      const custom = t('Something else…', 'Etwas anderes …');
      pills.append(categoryPill(custom, undefined, editing?.group === group && !editing.answer, () => {
        editing = { group }; render();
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
        ...selectedFor(group).map(answer => actions(symbolPill(answer.label), ...editActions(group, answer))),
        ...(editing?.group === group ? [editor(group, editing.answer, custom)] : []));
    }

    function render() {
      const page = plan.pages[index];
      const back = button(t('Back', 'Zurück'), () => move(index - 1));
      back.disabled = index === 0;
      back.classList.add('plain');
      if (page) {
        const progress = questions.findIndex(question => question.id === page.id) + 1;
        const skip = button(t('Skip', 'Überspringen'), () => {
          for (const group of page.groups) for (const answer of selectedFor(group)) selected.delete(key(answer));
          move(index + 1);
        });
        skip.classList.add('plain');
        stage.replaceChildren(heading(page.title[language]), element('p', t(`${progress} of 5`, `${progress} von 5`), 'secondary'),
          ...page.groups.map(groupView));
        footer.replaceChildren(back, skip, button(t('Continue', 'Weiter'), () => move(index + 1), true));
        return;
      }
      const summary = heading(t('Your answers', 'Deine Antworten'));
      const parts = questions.flatMap(question => {
        const rows = listRows();
        rows.classList.add('text-rows');
        for (const group of question.groups) for (const answer of selectedFor(group)) {
          const row = element('li');
          const commands = element('span', '', 'row-accessory');
          commands.append(...editActions(group, answer));
          row.append(rowContent(element('div'), null, textPair(answer.content), commands));
          if (editing?.answer === answer) row.append(editor(group, answer));
          rows.append(row);
        }
        return rows.childElementCount ? [rowList(question.title[language], rows)] : [];
      });
      const review = element('div', '', 'stack');
      const chosen = [...selected.values()];
      const imported = plan.preselected.length ? [section(t('Already in your bleib', 'Schon in deinem bleib'),
        actions(...plan.preselected.map(answer => symbolPill(answer.label))))] : [];
      const done = button(t('Done', 'Fertig'), () => { shell.close(); }, true);
      stage.replaceChildren(summary, ...parts, ...imported, review);
      footer.replaceChildren(back, ...(!chosen.length ? [done] : []));
      if (!chosen.length || editing) return;
      void showGuidedReview(view, review, 'bleib', chosen.map(answer => answer.content), {
        compact: true,
        primary: control => footer.replaceChildren(back, control),
        saved() {
          stage.replaceChildren(summary, review);
          footer.replaceChildren(done);
          done.focus();
        },
      });
    }
    render();
    return { body: [stage], footer };
  }, view.copy.close);
}
