import { actions, button, element, iconButton } from './elements';
import { closeGlyph } from './icons';

type DialogContent = HTMLElement[] | { body: HTMLElement[]; primary?: HTMLButtonElement; subtitle?: string;
  initialFocus?: 'title'; cancel?: HTMLButtonElement; alternatives?: HTMLButtonElement[]; footer?: HTMLElement };

export function requestDialogClose(shell: HTMLDialogElement) {
  if (typeof shell.requestClose === 'function') shell.requestClose();
  else if (shell.dispatchEvent(new Event('cancel', { cancelable: true }))) shell.close();
}

function labelledDialog(title: string, appearance = '') {
  const shell = element('dialog', '', appearance);
  const heading = element('h2', title, 'sheet-title');
  heading.id = `dialog-title-${crypto.randomUUID()}`;
  shell.setAttribute('aria-labelledby', heading.id);
  return { shell, heading };
}

// A sheet title can carry one small pill, such as Pilot, on its own line (System Settings badges).
export function titleAccessory(shell: HTMLDialogElement, accessory: HTMLElement) {
  const heading = shell.querySelector('.sheet-title');
  if (!heading) return;
  const row = element('div', '', 'sheet-title-row');
  heading.replaceWith(row);
  row.append(heading, accessory);
}

// A sheet whose step changes can say what the new step does in its one description line.
export function describeDialog(shell: HTMLDialogElement, text: string) {
  const id = shell.getAttribute('aria-describedby');
  const description = id ? shell.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null;
  if (!description) return;
  description.textContent = text;
  description.hidden = !text;
}

export function showDialog(stage: HTMLElement, title: string, build: (shell: HTMLDialogElement) => DialogContent, closeLabel: string) {
  const { shell, heading } = labelledDialog(title);
  const body = element('div', '', 'card');
  const close = button(closeLabel, () => requestDialogClose(shell));
  const content = build(shell);
  if (Array.isArray(content)) {
    const dismiss = actions(close);
    dismiss.classList.add('dialog-dismiss');
    body.append(heading, ...content, dismiss);
  } else {
    if (content.initialFocus === 'title') {
      heading.tabIndex = -1;
      heading.autofocus = true;
      heading.classList.add('dialog-initial-title');
    }
    const footer = content.footer ?? element('div');
    footer.classList.add('sheet-actions');
    close.classList.add('plain');
    if (!content.footer) footer.append(content.cancel ?? close, ...(content.alternatives ?? []), ...(content.primary ? [content.primary] : []));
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

export function confirmEditedMemory(stage: HTMLElement, labels: {
  title: string; detail: string; keep: string; discard: string; save: string;
}, save: (output: HTMLElement) => Promise<boolean>) {
  return new Promise<boolean>(resolve => {
    let leave = false;
    const shell = showDialog(stage, labels.title, dialog => {
      const output = element('p', '', 'notice');
      output.setAttribute('role', 'alert');
      const discard = button(labels.discard, () => { leave = true; dialog.close(); });
      discard.classList.add('destructive');
      const keep = button(labels.keep, () => requestDialogClose(dialog));
      keep.autofocus = true;
      const commit = button(labels.save, async () => {
        if (!await save(output)) return;
        leave = true;
        dialog.close();
      }, true);
      return { body: [output], subtitle: labels.detail, cancel: keep, primary: commit, alternatives: [discard] };
    }, labels.keep);
    shell.classList.add('alert-panel');
    shell.setAttribute('role', 'alertdialog');
    shell.addEventListener('close', () => resolve(leave), { once: true });
  });
}

export function confirmDiscard(shell: HTMLDialogElement, labels: {
  title: string; detail: string; keep: string; discard: string;
}, discard: () => void) {
  const warning = showDialog(shell, labels.title, dialog => {
    const keep = button(labels.keep, () => requestDialogClose(dialog));
    keep.classList.add('plain');
    keep.autofocus = true;
    const remove = button(labels.discard, () => { dialog.close(); discard(); }, true);
    remove.classList.add('destructive-fill');
    return { body: [], subtitle: labels.detail, cancel: keep, primary: remove };
  }, labels.keep);
  warning.classList.add('alert-panel');
  warning.setAttribute('role', 'alertdialog');
  return warning;
}

export function showChatSheet(stage: HTMLElement, title: string, closeLabel: string, doneLabel: string,
  contents: HTMLElement[], dismissed: () => void | Promise<void>) {
  const { shell, heading } = labelledDialog(title, 'chat-sheet');
  const close = () => requestDialogClose(shell);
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
