import { actions, button, element } from './elements';

type DialogContent = HTMLElement[] | { body: HTMLElement[]; primary: HTMLButtonElement; subtitle?: string };

export function showDialog(stage: HTMLElement, title: string, build: (shell: HTMLDialogElement) => DialogContent, closeLabel: string) {
  const shell = element('dialog');
  const heading = element('h2', title);
  heading.id = `dialog-title-${crypto.randomUUID()}`;
  shell.setAttribute('aria-labelledby', heading.id);
  const body = element('div', '', 'card');
  const close = button(closeLabel, () => shell.close());
  const content = build(shell);
  if (Array.isArray(content)) {
    const dismiss = actions(close);
    dismiss.classList.add('dialog-dismiss');
    body.append(heading, ...content, dismiss);
  } else {
    const footer = element('div', '', 'sheet-actions');
    footer.append(close, content.primary);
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
