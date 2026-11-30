import { button, element, iconButton, setLines } from './elements';
import { crossGlyph, mark } from './icons';

const removal = new WeakMap<HTMLButtonElement, () => Promise<void>>();

// Anatomy and measurements come from site/src/components/BleibCard.astro.
export function bleibCard(title: string, ...body: HTMLElement[]) {
  const tile = element('span', '', 'bleib-card-mark');
  tile.append(mark());
  const heading = element('h2', '', 'chat-title');
  // One sentence per line (founder): a two-sentence title breaks after the first.
  heading.append(tile, setLines(element('span', '', 'chat-title-text'), title));
  const card = element('section', '', 'chat-card bleib-card');
  card.dataset.ui = 'bleib-card';
  card.append(heading, ...body);
  return card;
}

export function cardPills(...pills: HTMLElement[]) {
  const list = element('ul', '', 'bleib-card-pills');
  list.setAttribute('role', 'list');
  for (const pill of pills) appendCardPill(list, pill);
  return list;
}

export function appendCardPill(list: HTMLElement, pill: HTMLElement) {
  const row = element('li');
  row.append(pill);
  list.append(row);
  return row;
}

// Decision 2: a fact shows once. The pill carries the short label; the exact sentence is its tooltip and accessible name.
export function exactPill(pill: HTMLElement, exact: string) {
  if (!exact) return pill;
  pill.title = exact;
  for (const child of pill.children) child.setAttribute('aria-hidden', 'true');
  const spoken = element('span', exact, 'chat-ask-label-hidden');
  spoken.dir = 'auto';
  pill.append(spoken);
  return pill;
}

export function pillRemove(pill: HTMLElement, label: string, run: () => void | Promise<void>) {
  let running = false;
  const apply = async () => {
    if (running || !remove.isConnected || remove.disabled || remove.getAttribute('aria-disabled') === 'true') return;
    running = true;
    try { await run(); } finally { running = false; }
  };
  const remove = noticeClose(label, apply);
  removal.set(remove, apply);
  remove.classList.add('pill-remove');
  pill.append(remove);
  return remove;
}

// Every × on a bleib card, ask or tip: the site's 18 px circle with its geometric cross, named for what it does.
export function noticeClose(label: string, run: () => void | Promise<void>) {
  const close = iconButton(label, crossGlyph(), run);
  close.classList.add('notice-x');
  return close;
}

// A tell's Undo for something that is gone (a deletion), as Mail's Undo: a text button, not a × that reads as dismiss.
// ⌘Z reaches it as it reaches a pill's ×; `spoken` names what it brings back.
export function tellUndo(label: string, spoken: string, run: () => void | Promise<void>) {
  let running = false;
  const apply = async () => {
    if (running || !control.isConnected || control.disabled) return;
    running = true;
    try { await run(); } finally { running = false; }
  };
  const control = button(label, apply);
  control.classList.add('plain', 'tell-undo');
  control.setAttribute('aria-label', spoken);
  removal.set(control, apply);
  return control;
}

export function undoFromKeyboard(event: KeyboardEvent, banner: HTMLElement) {
  if (!event.isTrusted || event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey || event.altKey ||
      !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z' ||
      event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select, dialog'))) return false;
  const controls = banner.querySelectorAll<HTMLButtonElement>('.pill-remove, .tell-undo');
  const control = controls.length === 1 ? controls[0] : undefined;
  const run = control && removal.get(control);
  if (!run || !control.checkVisibility()) return false;
  event.preventDefault();
  void run();
  return true;
}
