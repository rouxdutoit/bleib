import { copy } from './copy';
import { actions, button, element } from './elements';

const symbols: Record<string, string> = {
  health: '♥', finances: '◈', location: '⌖', relationships: '♧', contact: '☎', identity: '◉',
  credentials: '⚿', work: '▤', education: '✦', schedule: '◷', activities: '◇', preferences: '✧', private: '◆',
};

export function pill(text: string, kind = 'private') {
  const detail = element('span', '', 'pill');
  const symbol = element('span', detailSymbol(text, kind), kind === 'health' ? 'symbol health' : 'symbol');
  symbol.setAttribute('aria-hidden', 'true');
  detail.append(symbol, element('bdi', text));
  return detail;
}

function detailSymbol(text: string, kind: string) {
  if (kind === 'preferences') {
    if (/\b(?:seats?|flight|train|rail|hotel\p{L}*|\p{L}*platz|bahn)\b/iu.test(text)) return '✈';
    if (/\b(?:vegetar\p{L}*|vegan\p{L}*|food|meal|spicy|scharf|essen)\b/iu.test(text)) return '♨';
    if (/\b(?:tea|coffee|tee|kaffee)\b/iu.test(text)) return '☕︎';
  }
  return Object.hasOwn(symbols, kind) ? symbols[kind]! : symbols.private!;
}

export function done(label: string, control: HTMLElement = element('span')) {
  const icon = element('span', '', 'tick-icon');
  icon.setAttribute('aria-hidden', 'true');
  const tick = element('i', '', 'tick');
  icon.append(tick);
  control.classList.add('done');
  control.replaceChildren(icon, document.createTextNode(label));
  if (control instanceof HTMLButtonElement) control.setAttribute('aria-disabled', 'true');
  else control.setAttribute('role', 'status');
  return control;
}

export function card(title: string, ...children: HTMLElement[]) {
  const shell = element('section', '', 'card');
  shell.append(element('h2', title), ...children);
  return shell;
}

export function savedCard(text: string, kind: string | undefined, undo?: () => Promise<void>) {
  const shell = card(undo ? copy.savedTo : copy.alreadySaved, actions(pill(text, kind), ...(undo ? [button(copy.undo, undo)] : [])));
  shell.firstElementChild?.setAttribute('aria-live', 'polite');
  return shell;
}

export function shareCard(name: string, content: string, kinds: string[], add: () => Promise<void>, allowed: boolean) {
  const details = content.slice(content.indexOf(': ') + 2).split(' · ');
  return card(copy.shareTitle(name), actions(...details.map((detail, index) => pill(detail, kinds[index]))),
    actions(button(copy.add, add, true), ...(allowed ? [done(copy.allowed)] : [])),
    element('p', copy.privateForTask(!kinds.includes('health'), !kinds.includes('work')), 'secondary'));
}

export function addedCard(remove: () => void, automatic = false) {
  const close = button('×', remove);
  close.setAttribute('aria-label', copy.removeDraft);
  close.classList.add('close');
  const chip = element('span', '', 'chip');
  chip.append(element('span', copy.aboutMe), close);
  return card(copy.autoAdded, actions(chip, done(copy.added), ...(automatic ? [element('span', copy.automatic, 'secondary')] : [])));
}
