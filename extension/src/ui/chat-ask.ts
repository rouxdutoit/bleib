import { button, element, iconButton, quietButton } from './elements';
import { closeGlyph, mark } from './icons';

type Action = () => void | Promise<void>;

export function chatAsk(label: string, dismissLabel: string, dismiss: Action, visibleLabel = false) {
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
  row.append(mark(), ...(!visibleLabel ? [heading] : []), info, close);
  return { row, heading, info, close, addAction(control: HTMLButtonElement) { close.before(control); } };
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
