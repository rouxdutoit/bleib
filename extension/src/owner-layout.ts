import { materialSymbol, type SymbolName } from './card-icons';
import { element } from './elements';

const providerIcons: Record<string, string> = {
  chatgpt: 'openai', openai: 'openai', claude: 'claude-color', anthropic: 'claude-color', gemini: 'gemini',
  'claude desktop': 'claude-color', 'claude code': 'claude-color',
};

export function ownerIcon(symbol: SymbolName) {
  const icon = materialSymbol(symbol);
  icon.classList.add('owner-icon');
  return icon;
}

export function iconTile(symbol: SymbolName) {
  const tile = element('span', '', 'icon-tile');
  tile.dataset.tone = symbol;
  tile.append(ownerIcon(symbol));
  return tile;
}

export function providerTile(name: string, provider?: string | null) {
  const source = [name, provider].map(value => value?.toLowerCase()).find(value =>
    value && Object.hasOwn(providerIcons, value));
  if (!source) return iconTile('person');
  const tile = element('span', '', 'icon-tile provider-icon');
  const image = element('img');
  image.alt = '';
  image.src = `owner-icons/${providerIcons[source]}.svg`;
  tile.dataset.brand = providerIcons[source];
  tile.append(image);
  return tile;
}

export function textPair(title: string, subtitle?: string) {
  const pair = element('span', '', 'cell-copy');
  const name = element('strong', title);
  name.dir = 'auto';
  pair.append(name);
  if (subtitle) {
    const detail = element('span', subtitle, 'secondary');
    detail.dir = 'auto';
    pair.append(detail);
  }
  return pair;
}

export function chevron() {
  const icon = element('span', '', 'chevron');
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

export function rowList(title: string, rows: HTMLElement, count?: HTMLElement) {
  const card = element('section', '', 'card list-card');
  const header = element('div', '', 'list-head');
  header.append(element('h2', title), ...(count ? [count] : []));
  card.append(header, rows);
  return card;
}

export function disclosureRow(label: HTMLElement, icon: HTMLElement, trailing?: HTMLElement) {
  const details = element('details', '', 'disclosure-row');
  const trigger = element('summary', '', 'owner-cell');
  trigger.append(icon, label, ...(trailing ? [trailing] : []), chevron());
  details.append(trigger);
  return details;
}
