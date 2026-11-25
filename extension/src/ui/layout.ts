import { mark, materialSymbol, type SymbolName } from './icons';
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

export function providerIcon(name: string, provider?: string | null) {
  const source = [name, provider].map(value => value?.toLowerCase()).find(value =>
    value && Object.hasOwn(providerIcons, value));
  if (!source) return ownerIcon('smart_toy');
  const image = element('img', '', 'owner-icon provider-icon');
  image.alt = '';
  image.src = `owner-icons/${providerIcons[source]}.svg`;
  image.dataset.brand = providerIcons[source];
  return image;
}

export function textPair(title: string, subtitle?: string) {
  const pair = element('span', '', 'cell-copy');
  const name = element('strong', title);
  name.dir = 'auto';
  pair.append(name);
  if (subtitle) pair.append(secondaryText(subtitle));
  return pair;
}

function secondaryText(text: string) {
  const detail = element('span', text, 'secondary');
  detail.dir = 'auto';
  return detail;
}

export function listRowText(title: string, metadata: string[]) {
  const label = textPair(title);
  const detail = secondaryText('');
  const unique = [...new Set(metadata)];
  return { label, showInSection(heading?: string) {
    const subtitle = unique.filter(value => value !== heading).join(' · ');
    if (!subtitle) detail.remove();
    else {
      detail.textContent = subtitle;
      if (!detail.parentNode) label.append(detail);
    }
  } };
}

export function chevron() {
  const icon = element('span', '', 'chevron');
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

export function rowList(title: string, rows: HTMLElement) {
  const group = element('section', '', 'grouped-list');
  group.append(element('h2', title, 'group-heading'), rows);
  return group;
}

export function listRows() {
  const rows = element('ul', '', 'group-rows');
  rows.setAttribute('role', 'list');
  return rows;
}

export function rowContent<T extends HTMLElement>(cell: T, icon: HTMLElement | SVGSVGElement, label: HTMLElement, trailing?: HTMLElement) {
  cell.classList.add('owner-cell');
  icon.classList.add('row-symbol');
  cell.append(icon, label);
  if (trailing) cell.append(trailing);
  return cell;
}

export function disclosureRow(label: HTMLElement, icon: HTMLElement | SVGSVGElement, trailing?: HTMLElement) {
  const details = element('details', '', 'disclosure-row');
  const accessory = element('span', '', 'row-accessory');
  if (trailing) accessory.append(trailing);
  accessory.append(chevron());
  details.append(rowContent(element('summary'), icon, label, accessory));
  return details;
}

export function toolbarTitle(title: HTMLHeadingElement, command: HTMLButtonElement, header: HTMLElement) {
  header.classList.add('owner-toolbar');
  title.classList.add('toolbar-title');
  command.classList.add('toolbar-command');
  header.append(title, command);
}

export function panel(...children: HTMLElement[]) {
  const root = element('section', '', 'card');
  root.append(...children);
  return root;
}

export function status(message = '') {
  const output = element('p', message, 'status');
  output.setAttribute('role', 'status');
  return output;
}

export function emptyState(message: string) {
  const output = status(message);
  output.classList.add('card', 'empty-state');
  return output;
}

export function windowLayout(app: HTMLElement, toolbar: HTMLElement, navigation: HTMLElement, content: HTMLElement) {
  app.classList.add('owner-unlocked');
  app.replaceChildren(toolbar, navigation, content);
}

export function chatPanel(title: string, ...children: HTMLElement[]) {
  const heading = element('h2', '', 'chat-title');
  heading.append(mark(), element('span', title, 'chat-title-text'));
  const shell = panel(heading, ...children);
  shell.classList.add('chat-card');
  return shell;
}

export function notification(title: string, ...children: HTMLElement[]) {
  const shell = chatPanel(title, ...children);
  shell.classList.add('notification');
  shell.querySelector('h2')?.setAttribute('aria-live', 'polite');
  return shell;
}
