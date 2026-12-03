import { chatFeedbackModes, readChatFeedback, saveChatFeedback, type ChatFeedback } from './chat-feedback';
import { words } from './memory-library-copy';
import type { Language } from './owner-controls';
import { element } from './ui/elements';
import { fieldError, radioGroup, select } from './ui/forms';
import { formGroup, textPair } from './ui/layout';

function feedbackCopy(language: Language) {
  const t = (en: string, de: string) => words(language, en, de);
  const names: Record<ChatFeedback, string> = {
    quiet: t('Only when needed', 'Nur wenn nötig'),
    logo: t('Small icon', 'Kleines Symbol'),
    full: t('Show what bleib added', 'Zeigen, was bleib hinzugefügt hat'),
  };
  return {
    label: t('Chat notifications', 'Hinweise im Chat'),
    disclosure: t('bleib adds the everyday details you allow for each AI. It asks before sharing private details and warns about possible passwords or keys.',
      'bleib fügt die Alltagsdetails hinzu, die du pro KI freigibst. Bei privaten Details fragt bleib vorher und warnt bei möglichen Passwörtern oder Schlüsseln.'),
    choices: chatFeedbackModes.map((mode): [ChatFeedback, string] => [mode, names[mode]]),
    saveError: t('Couldn’t save your choice. Try again.', 'Deine Auswahl konnte nicht gespeichert werden. Versuche es erneut.'),
  };
}

function feedbackChoice(control: HTMLElement, paint: (mode: ChatFeedback) => void, saveError: string) {
  const error = fieldError(control);
  let saved: ChatFeedback = 'quiet';
  let revision = 0;
  let pending = readChatFeedback().then(mode => {
    saved = mode;
    if (revision === 0) paint(mode);
  });
  return {
    error: error.root,
    change(mode: ChatFeedback) {
      const request = ++revision;
      error.clear();
      // The selected radio moves immediately. Queue writes so quick arrow presses save in the same order.
      pending = pending.then(async () => {
        try {
          await saveChatFeedback(mode);
          saved = mode;
        } catch {
          if (request !== revision || !control.isConnected) return;
          paint(saved);
          error.show(saveError);
        }
      });
    },
  };
}

export function setupFeedback(language: Language) {
  const { label, disclosure, choices, saveError } = feedbackCopy(language);
  const group = radioGroup(label, 'chatFeedback', choices);
  group.dataset.chatFeedback = '';
  const detail = element('p', disclosure, 'setup-feedback-copy');
  detail.id = 'setup-chat-feedback-copy';
  group.setAttribute('aria-describedby', detail.id);
  const radios = Array.from(group.querySelectorAll('input'));
  const choice = feedbackChoice(group, mode => {
    for (const radio of radios) radio.checked = radio.value === mode;
  }, saveError);
  for (const [index, [mode]] of choices.entries()) {
    radios[index]?.addEventListener('change', () => choice.change(mode));
  }
  const section = element('div', '', 'setup-feedback');
  section.append(group, detail, choice.error);
  return section;
}

export function feedbackSettings(language: Language) {
  const { label, disclosure, choices, saveError } = feedbackCopy(language);
  const picker = select(choices, 'quiet');
  picker.id = 'chat-feedback';
  picker.setAttribute('aria-label', label);
  const description = textPair(label, disclosure);
  const detail = description.querySelector('.secondary')!;
  detail.id = 'chat-feedback-copy';
  picker.setAttribute('aria-describedby', detail.id);
  const choice = feedbackChoice(picker, mode => { picker.value = mode; }, saveError);
  picker.addEventListener('change', () => {
    const mode = chatFeedbackModes.find(mode => mode === picker.value);
    if (mode) choice.change(mode);
  });
  const group = formGroup('', [[description, picker]]);
  group.classList.add('chat-feedback-setting');
  group.append(choice.error);
  return group;
}
