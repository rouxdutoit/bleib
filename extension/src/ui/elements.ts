import { useClick } from '../messages';
import { guardControl, unobscured } from './click-guard';

const nativeControls = {
  a: 'link', button: 'button', input: 'input', textarea: 'text-field',
  select: 'select', summary: 'disclosure', dialog: 'sheet', progress: 'progress',
} as const;

// Founder, loop 5: one sentence per line in short blocks (card text, subtitles, notes under groups, footnotes, the reveal
// and import sheets). A second sentence starts its own line; the space stays, so the spoken and copied text is unchanged.
const shortBlock = 320;
const abbreviation = /(?:\be\.g|\bi\.e|\bz\.\s?B|\bu\.\s?a|\bbzw|\betc|\bvs|\bNr|\bca|\bDr|\bSt|\bMr|\bMrs|\bNo)\.$/u;
const boundary = /([.!?…✓])(\s+)(?=[\p{Lu}„“"‘(]|bleib\b)/gu;
export function sentences(text: string) {
  if (text.length > shortBlock || /\n/u.test(text)) return [text];
  const parts: string[] = [];
  let start = 0;
  for (const match of text.matchAll(boundary)) {
    const end = match.index + match[1]!.length;
    if (abbreviation.test(text.slice(start, end))) continue;
    parts.push(text.slice(start, end + match[2]!.length));
    start = end + match[2]!.length;
  }
  parts.push(text.slice(start));
  return parts.filter(Boolean);
}
// Sets a block's text with each sentence on its own line.
export function setLines<T extends Element>(node: T, text: string) {
  const parts = sentences(text);
  if (parts.length < 2) { node.textContent = text; return node; }
  node.replaceChildren(...parts.flatMap((part, index) => index ? [document.createElement('br'), part] : [part]));
  return node;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, content = '', className = '') {
  const node = document.createElement(tag);
  // bleib never shows the browser's validation bubbles: its forms check themselves and keep the primary dimmed until
  // they can go (founder, loop 5).
  if (node instanceof HTMLFormElement) node.noValidate = true;
  if (Object.hasOwn(nativeControls, tag)) node.dataset.ui = nativeControls[tag as keyof typeof nativeControls];
  if (content) {
    if (['p', 'li', 'dd', 'small', 'figcaption'].includes(tag) || /\bsecondary\b/u.test(className)) setLines(node, content);
    else node.textContent = content;
  }
  if (className) node.className = className;
  return node;
}

const presses = new WeakMap<HTMLButtonElement, (event: MouseEvent) => Promise<void>>();

export function button(title: string, action: (event: MouseEvent) => void | Promise<void>, primary = false) {
  const control = element('button', title, primary ? 'primary' : '');
  control.type = 'button';
  const run = async (event: MouseEvent) => {
    if (control.disabled || control.hasAttribute('aria-disabled') || control.hasAttribute('aria-busy')) return;
    control.setAttribute('aria-busy', 'true');
    try {
      await action(event);
    } finally {
      control.removeAttribute('aria-busy');
    }
  };
  presses.set(control, run);
  guardControl(control);
  control.addEventListener('click', async event => { if (useClick(event) && unobscured(control, event)) await run(event); });
  return control;
}

// Return on a sheet presses its default button (HIG Buttons), and Escape can answer a sheet as its dismissal does. A
// script click is untrusted and ignored, so the sheet's own trusted key or cancel event runs the button's action
// directly; it returns false for a button bleib didn't make.
export function pressButton(control: HTMLButtonElement, event: Event) {
  const run = presses.get(control);
  if (!run || !event.isTrusted) return false;
  void run(new MouseEvent('click'));
  return true;
}

export function actions(...children: HTMLElement[]) {
  const row = element('div', '', 'actions');
  row.append(...children);
  return row;
}

export function quietButton(title: string, action: () => void | Promise<void>) {
  const control = button(title, action);
  control.classList.add('plain', 'quiet-action');
  return control;
}

export function link(title: string, href: string, external = false, appearance: 'button' | 'text' = 'button') {
  const control = element('a', title, appearance === 'button' ? 'action' : '');
  control.href = href;
  if (external) {
    control.target = '_blank';
    control.rel = 'noopener noreferrer';
  }
  return control;
}

export function routeLink(title: string, href: string, open: () => void | Promise<void>) {
  const control = link(title, href);
  control.addEventListener('click', event => {
    if (!event.isTrusted || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void open();
  });
  return control;
}

export function submitButton(title: string) {
  const control = element('button', title, 'primary');
  control.type = 'submit';
  return control;
}

export function buttonLabel(title: string) {
  return element('span', title, 'button-label');
}

export function buttonIconLabel(control: HTMLElement, icon: SVGSVGElement, trailing = false) {
  const label = buttonLabel(control.textContent ?? '');
  const line = element('span', '', 'button-line');
  icon.classList.add('button-icon');
  line.append(...(trailing ? [label, icon] : [icon, label]));
  control.replaceChildren(line);
}

export function iconButton(title: string, icon: SVGSVGElement, action: () => void | Promise<void>) {
  const control = button('', action);
  control.dataset.ui = 'icon-button';
  control.setAttribute('aria-label', title);
  icon.classList.add('button-icon');
  control.append(icon);
  return control;
}
