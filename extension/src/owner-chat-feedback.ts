import { chatFeedbackModes, readChatFeedback, saveChatFeedback, type ChatFeedback } from './chat-feedback';
import { providerCopy } from './copy';
import { words } from './memory-library-copy';
import { dialog, type Language, type OwnerView } from './owner-controls';
import { automaticAddNotice } from './ui/automatic-add-notice';
import { bleibCard, cardPills, pillRemove } from './ui/bleib-card';
import { requestDialogClose } from './ui/dialog';
import { button, element } from './ui/elements';
import { fieldError, radioGroup, symbolPill } from './ui/forms';
import { menuButton } from './ui/menu';
import { mark, sendArrow } from './ui/icons';
import { disclosure, formGroup, groupFooter, textPair } from './ui/layout';

export function feedbackPreviewLabel(language: Language) {
  return words(language, 'Preview Chat Notifications', 'Hinweise im Chat ansehen');
}

function feedbackCopy(language: Language) {
  const t = (en: string, de: string) => words(language, en, de);
  return {
    title: t('Chat notifications', 'Hinweise im Chat'),
    names: { quiet: t('Quiet', 'Leise'), logo: t('Icon', 'Symbol'), full: 'Details' },
    captions: {
      quiet: t('Allowed details appear quietly in your draft.', 'Freigegebene Details erscheinen leise im Entwurf.'),
      logo: t('A small bleib icon shows when details were added.', 'Ein kleines bleib-Symbol zeigt, dass Details ergänzt wurden.'),
      full: t('A short row by the draft shows what bleib added.', 'Eine kurze Zeile am Entwurf zeigt, was bleib ergänzt hat.'),
    },
    private: t('Sharing permissions, private approvals, and password or key warnings apply in every mode.',
      'Freigaben, Rückfragen zu Privatem und Warnungen bei möglichen Passwörtern oder Schlüsseln gelten in jedem Modus.'),
    example: t('Example', 'Beispiel'),
    fact: t('I usually cook for two.', 'Ich koche meistens für zwei.'),
    pill: t('Cooks for two', 'Kocht für zwei'),
    draft: t('Suggest a quick dinner.', 'Schlag ein schnelles Abendessen vor.'),
    done: t('Done', 'Fertig'),
    preview: t('Preview…', 'Ansehen …'),
    saveError: t('Couldn’t save your choice. Try again.', 'Deine Auswahl konnte nicht gespeichert werden. Versuche es erneut.'),
  };
}

function notificationExample(language: Language, copy: ReturnType<typeof feedbackCopy>) {
  const chat = providerCopy(language);
  const stage = element('div', '', 'feedback-preview-stage');
  stage.dataset.feedbackPreview = '';
  stage.inert = true;
  stage.setAttribute('aria-hidden', 'true');
  const slot = element('div', '', 'feedback-preview-notification');
  const draft = element('div', '', 'feedback-preview-draft');
  draft.dataset.feedbackDraft = '';
  const message = element('div', '', 'feedback-preview-message');
  const prompt = element('p', copy.draft);
  const context = element('div', '', 'feedback-preview-context');
  context.dataset.feedbackContext = '';
  const tile = element('span', '', 'bleib-card-mark');
  tile.append(mark());
  const detail = element('div', '', 'feedback-preview-context-copy');
  detail.append(element('strong', chat.aboutMe), element('span', copy.fact, 'feedback-preview-context-fact'));
  context.append(tile, detail);
  const send = element('span', '', 'feedback-preview-send');
  send.append(sendArrow());
  draft.append(message, send);
  const example = element('span', copy.example, 'feedback-preview-example');
  stage.append(example, slot, draft);

  const pill = symbolPill(copy.pill, 'restaurant');
  pillRemove(pill, chat.leaveOut(copy.pill), () => {});
  const card = bleibCard(chat.addedDetails, cardPills(pill));
  card.dataset.automaticContext = '';
  card.dataset.showDetails = '';
  const notice = automaticAddNotice(card, chat.addedDetails);
  // Keep the example draft in place even when the full notice wraps at a narrow width.
  const reserve = card.cloneNode(true) as HTMLElement;
  reserve.classList.add('feedback-preview-reserve');
  return {
    stage,
    paint(mode: ChatFeedback) {
      stage.dataset.mode = mode;
      // Reinsert the example so a new selection replays the arrival in the same space.
      message.replaceChildren(context.cloneNode(true), prompt);
      if (mode === 'quiet') slot.replaceChildren(reserve);
      else {
        notice.setExpanded(mode === 'full');
        const arrival = element('div', '', 'feedback-preview-arrival');
        arrival.append(notice.root);
        slot.replaceChildren(reserve, arrival);
      }
    },
  };
}

export async function openFeedbackPreview(view: OwnerView, onSave?: (mode: ChatFeedback) => void) {
  const saved = await readChatFeedback();
  if (!view.stage.isConnected || document.querySelector('dialog.chat-feedback-preview[open]')) return;
  const copy = feedbackCopy(view.language);
  dialog(view, copy.title, shell => {
    shell.classList.add('chat-feedback-preview');
    const example = notificationExample(view.language, copy);
    const caption = element('p', '', 'feedback-preview-caption');
    caption.setAttribute('role', 'status');
    const group = radioGroup(copy.title, 'chatFeedback', chatFeedbackModes.map(mode => [mode, copy.names[mode]]), true);
    const error = fieldError(group);
    let mode = saved;
    for (const [index, radio] of Array.from(group.querySelectorAll('input')).entries()) {
      const choice = chatFeedbackModes[index]!;
      radio.checked = choice === mode;
      radio.autofocus = radio.checked;
      radio.addEventListener('change', () => {
        mode = choice;
        error.clear();
        example.paint(mode);
        caption.textContent = copy.captions[mode];
      });
    }
    example.paint(mode);
    caption.textContent = copy.captions[mode];

    let saving = false;
    shell.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    const cancel = button(view.copy.cancel, () => requestDialogClose(shell));
    cancel.classList.add('plain');
    const done = button(copy.done, async () => {
      if (mode === saved) { shell.close(); return; }
      saving = true;
      group.disabled = true;
      try {
        await saveChatFeedback(mode);
      } catch {
        error.show(copy.saveError);
        return;
      } finally {
        saving = false;
        group.disabled = false;
      }
      onSave?.(mode);
      shell.close();
    }, true);
    const note = element('p', copy.private, 'secondary feedback-preview-note');
    return { body: [group, example.stage, caption, note, error.root], primary: done, cancel };
  });
}

export function feedbackSettings(view: OwnerView) {
  const copy = feedbackCopy(view.language);
  const holder = element('div');
  const error = element('p', '', 'secondary');
  error.setAttribute('role', 'status');
  const example = notificationExample(view.language, copy);
  const caption = groupFooter('');
  const preview = element('div', '', 'stack');
  preview.append(example.stage, caption, groupFooter(copy.private));
  const details = disclosure(words(view.language, 'Preview chat notifications', 'Vorschau der Chat-Hinweise'), preview);
  let saving = false;

  function render(mode: ChatFeedback) {
    example.paint(mode);
    caption.textContent = copy.captions[mode];
    const menu = menuButton(copy.names[mode], chatFeedbackModes.map(choice => ({
      label: copy.names[choice], checked: choice === mode,
      run: async () => {
        if (saving || mode === choice) return;
        saving = true;
        error.textContent = '';
        try {
          await saveChatFeedback(choice);
          render(choice);
          holder.querySelector('button')?.focus();
        } catch { error.textContent = copy.saveError; }
        finally { saving = false; }
      },
    })), copy.title, 'popup');
    holder.replaceChildren(menu.root);
  }

  const row = formGroup('', [[textPair(copy.title), holder]]);
  row.classList.add('chat-feedback-setting');
  row.append(error, details);
  void readChatFeedback().then(render);
  return row;
}
