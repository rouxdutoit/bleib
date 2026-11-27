import { button, element, iconButton, quietButton } from './elements';
import { closeGlyph, mark } from './icons';

type Action = () => void | Promise<void>;

// The row leads with the bleib mark, or with another symbol where the ask is a warning (P2-18).
export function chatAsk(label: string, dismissLabel: string, dismiss: Action, visibleLabel = false, leading: SVGSVGElement = mark()) {
  const row = element('div', '', 'chat-ask chat-card');
  row.dataset.ui = 'chat-ask';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  const heading = element('h2', label, visibleLabel ? 'chat-ask-label' : 'chat-ask-label-hidden');
  if (visibleLabel) heading.title = label;
  const info = element('div', '', 'chat-ask-info');
  const close = iconButton(dismissLabel, closeGlyph(), dismiss);
  close.title = dismissLabel;
  close.classList.add('plain', 'chat-ask-dismiss');
  if (visibleLabel) info.append(heading);
  if (leading.dataset.symbol) leading.classList.add('symbol', 'chat-ask-symbol');
  row.append(leading, ...(!visibleLabel ? [heading] : []), info, close);
  return { row, heading, info, close, addAction(control: HTMLElement) { close.before(control); } };
}

// Safari AutoFill's key at the field: the only resting bleib control, shown while the composer is focused and empty.
// Pressing it keeps the caret in the provider's editor.
export function composerUse(label: string, shortcut: string, action: Action) {
  const control = button('', action);
  control.classList.add('composer-use');
  control.dataset.ui = 'composer-use';
  control.setAttribute('aria-label', label);
  control.setAttribute('aria-keyshortcuts', shortcut);
  control.title = label;
  control.append(mark());
  control.addEventListener('pointerdown', event => event.preventDefault());
  return control;
}

export function askButton(label: string, action: Action, prominent = false) {
  const control = prominent ? button(label, action, true) : quietButton(label, action);
  control.classList.add('chat-ask-button');
  return control;
}

export function shortAskLabel(node: HTMLElement, short: string) {
  const full = node.textContent ?? '';
  const narrow = element('span', short, 'chat-ask-short-label');
  narrow.setAttribute('aria-hidden', 'true');
  node.setAttribute('aria-label', full);
  node.replaceChildren(element('span', full, 'chat-ask-full-label'), narrow);
}
