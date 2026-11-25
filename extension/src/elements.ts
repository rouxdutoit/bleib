import { useClick } from './messages';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, content = '', className = '') {
  const node = document.createElement(tag);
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
