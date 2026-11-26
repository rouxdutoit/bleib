import { actions, button, element, iconButton } from './elements';
import { closeGlyph } from './icons';

type DialogContent = HTMLElement[] | { body: HTMLElement[]; primary: HTMLButtonElement; subtitle?: string; cancel?: HTMLButtonElement };

function labelledDialog(title: string, appearance = '') {
  const shell = element('dialog', '', appearance);
  const heading = element('h2', title);
  heading.id = `dialog-title-${crypto.randomUUID()}`;
  shell.setAttribute('aria-labelledby', heading.id);
  return { shell, heading };
}

export function showDialog(stage: HTMLElement, title: string, build: (shell: HTMLDialogElement) => DialogContent, closeLabel: string) {
  const { shell, heading } = labelledDialog(title);
  const body = element('div', '', 'card');
  const close = button(closeLabel, () => shell.close());
  const content = build(shell);
  if (Array.isArray(content)) {
    const dismiss = actions(close);
    dismiss.classList.add('dialog-dismiss');
    body.append(heading, ...content, dismiss);
  } else {
    const footer = element('div', '', 'sheet-actions');
    footer.append(content.cancel ?? close, content.primary);
    body.append(heading);
    if (content.subtitle) {
      const subtitle = element('p', content.subtitle, 'secondary');
      subtitle.id = `description-${heading.id}`;
      shell.setAttribute('aria-describedby', subtitle.id);
      body.append(subtitle);
    }
    body.append(...content.body, footer);
  }
  shell.append(body);
  shell.addEventListener('close', () => shell.remove(), { once: true });
  stage.append(shell);
  shell.showModal();
  return shell;
}

export function showChatSheet(stage: HTMLElement, title: string, closeLabel: string, doneLabel: string,
  contents: HTMLElement[], dismissed: () => void | Promise<void>) {
  const { shell, heading } = labelledDialog(title, 'chat-sheet');
  const close = () => {
    if (typeof shell.requestClose === 'function') shell.requestClose();
    else if (shell.dispatchEvent(new Event('cancel', { cancelable: true }))) shell.close();
  };
  const x = iconButton(closeLabel, closeGlyph(), close);
  x.classList.add('close', 'plain');
  const done = button(doneLabel, close);
  done.classList.add('plain');
  const header = element('header', '', 'chat-sheet-header');
  header.append(x, heading, done);
  shell.append(header, ...contents);
  if ('closedBy' in HTMLDialogElement.prototype) shell.setAttribute('closedby', 'any');
  else {
    let outside = false;
    const onBackdrop = (event: MouseEvent) => {
      if (event.target !== shell) return false;
      const box = shell.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    };
    shell.addEventListener('pointerdown', event => { outside = onBackdrop(event); });
    shell.addEventListener('click', event => { if (outside && onBackdrop(event)) close(); outside = false; });
  }
  shell.addEventListener('close', () => {
    void dismissed();
    void Promise.allSettled(shell.getAnimations().map(animation => animation.finished)).then(() => shell.remove());
  }, { once: true });
  stage.append(shell);
  shell.showModal();
  return shell;
}
