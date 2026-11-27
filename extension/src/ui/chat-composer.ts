import { element, submitButton } from './elements';
import { sendArrow } from './icons';

// Whether focus last moved by Tab, so the composer can show its ring for keyboard focus only.
let tabbing = false;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', event => { if (event.key === 'Tab') tabbing = true; }, true);
  document.addEventListener('pointerdown', () => { tabbing = false; }, true);
}

export function sendsDraft(event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'isComposing'>) {
  return event.key === 'Enter' && !event.shiftKey && !event.isComposing;
}

// `leading` takes the composer's leading slot, as Messages' + (a 28 px menu button).
export function chatComposer(label: string, sendLabel: string, send: (text: string) => Promise<void>, maximum = 2400, leading?: HTMLElement) {
  const form = element('form', '', 'site-composer');
  const draft = element('textarea');
  draft.rows = 1;
  draft.maxLength = maximum;
  draft.placeholder = label;
  draft.setAttribute('aria-label', label);
  draft.autofocus = true;
  const submit = submitButton('');
  submit.className = 'composer-send';
  submit.dataset.ui = 'icon-button';
  submit.setAttribute('aria-label', sendLabel);
  submit.append(sendArrow());
  submit.disabled = true;
  draft.addEventListener('focus', () => form.toggleAttribute('data-keyboard-focus', tabbing));
  draft.addEventListener('blur', () => form.removeAttribute('data-keyboard-focus'));
  const enable = () => { submit.disabled = draft.readOnly || !draft.value.trim(); };
  draft.addEventListener('input', enable);
  draft.addEventListener('keydown', event => {
    if (sendsDraft(event)) {
      event.preventDefault();
      if (!submit.disabled) form.requestSubmit();
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    draft.readOnly = true;
    enable();
    try { await send(draft.value.trim()); }
    finally {
      draft.readOnly = false;
      enable();
    }
  });
  form.append(...(leading ? [leading] : []), draft, submit);
  return { form, draft, clear() { draft.value = ''; enable(); } };
}
