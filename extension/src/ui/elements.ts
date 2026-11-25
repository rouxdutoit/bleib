import { useClick } from '../messages';

const nativeControls = {
  a: 'link', button: 'button', input: 'input', textarea: 'text-field',
  select: 'select', summary: 'disclosure', dialog: 'sheet', progress: 'progress',
} as const;

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, content = '', className = '') {
  const node = document.createElement(tag);
  if (Object.hasOwn(nativeControls, tag)) node.dataset.ui = nativeControls[tag as keyof typeof nativeControls];
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

export function button(title: string, action: () => void | Promise<void>, primary = false) {
  const control = element('button', title, primary ? 'primary' : '');
  control.type = 'button';
  control.addEventListener('click', async event => {
    if (!useClick(event) || control.disabled || control.hasAttribute('aria-disabled') || control.hasAttribute('aria-busy')) return;
    control.setAttribute('aria-busy', 'true');
    try {
      await action();
    } finally {
      control.removeAttribute('aria-busy');
    }
  });
  return control;
}

export function actions(...children: HTMLElement[]) {
  const row = element('div', '', 'actions');
  row.append(...children);
  return row;
}

export function link(title: string, href: string, external = false) {
  const control = element('a', title, 'action');
  control.href = href;
  if (external) {
    control.target = '_blank';
    control.rel = 'noopener noreferrer';
  }
  return control;
}

export function submitButton(title: string) {
  const control = element('button', title, 'primary');
  control.type = 'submit';
  return control;
}
