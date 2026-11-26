import { element, iconButton } from './elements';
import { closeGlyph, mark } from './icons';

// Anatomy and measurements come from site/src/components/BleibCard.astro.
export function bleibCard(title: string, ...body: HTMLElement[]) {
  const tile = element('span', '', 'bleib-card-mark');
  tile.append(mark());
  const heading = element('h2', '', 'chat-title');
  heading.append(tile, element('span', title, 'chat-title-text'));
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

export function pillRemove(pill: HTMLElement, label: string, run: () => void | Promise<void>) {
  const remove = iconButton(label, closeGlyph(), run);
  const visual = element('span', '', 'pill-remove-visual');
  visual.append(...remove.childNodes);
  remove.append(visual);
  remove.classList.add('pill-remove');
  pill.append(remove);
  return remove;
}
