import { bleibCard, noticeClose } from './bleib-card';
import { button, element, quietButton } from './elements';
import { mark } from './icons';

type Action = () => void | Promise<void>;

// Suggestions use the site's card: a two-line notification header, then the removable details. Warnings and locked
// states have no details to preview, so they keep their compact row and its own dismissal.
export function chatAsk(label: string, dismissLabel: string | undefined, dismiss: Action, visibleLabel = false, leading: SVGSVGElement = mark(), subtitle = '') {
  if (dismissLabel === undefined) {
    const row = bleibCard(label);
    row.classList.add('chat-ask', 'chat-suggestion');
    row.dataset.ui = 'chat-ask';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    const heading = row.querySelector<HTMLHeadingElement>('.chat-title')!;
    const tile = heading.querySelector<HTMLElement>('.bleib-card-mark')!;
    const header = element('div', '', 'chat-ask-head');
    const commands = element('div', '', 'chat-ask-actions');
    const sub = element('p', subtitle, 'chat-ask-sub');
    header.append(tile, heading, commands, sub);
    const info = element('div', '', 'chat-ask-info');
    row.append(header, info);
    return { row, heading, info, close: undefined, addAction(control: HTMLElement) { commands.append(control); } };
  }
  const row = element('div', '', 'chat-ask chat-card');
  row.dataset.ui = 'chat-ask';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  const heading = element('h2', label, visibleLabel ? 'chat-ask-label' : 'chat-ask-label-hidden');
  if (visibleLabel) heading.title = label;
  const info = element('div', '', 'chat-ask-info');
  const close = dismissLabel === undefined ? undefined : noticeClose(dismissLabel, dismiss);
  if (close && dismissLabel) {
    close.title = dismissLabel;
    close.classList.add('chat-ask-dismiss');
  }
  if (visibleLabel) info.append(heading);
  if (leading.dataset.symbol) leading.classList.add('symbol', 'chat-ask-symbol');
  row.append(leading, ...(!visibleLabel ? [heading] : []), info, ...(close ? [close] : []));
  return { row, heading, info, close, addAction(control: HTMLElement) { if (close) close.before(control); else row.append(control); } };
}

export function tabPrompt(title: string, line: string, action?: { label: string; run: Action }) {
  const ask = chatAsk(title, undefined, () => {}, true, undefined, line);
  ask.row.classList.add('tour-card');
  if (action) ask.addAction(askButton(action.label, action.run, true));
  return ask.row;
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

export function shortAskLabel(node: HTMLElement, short: string, named = node) {
  const full = node.textContent ?? '';
  const narrow = element('span', short, 'chat-ask-short-label');
  narrow.setAttribute('aria-hidden', 'true');
  named.setAttribute('aria-label', full);
  node.replaceChildren(element('span', full, 'chat-ask-full-label'), narrow);
}
