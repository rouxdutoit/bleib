import { drawTick, materialSymbol, sidebarGlyph, type SymbolName } from './icons';
import { bleibCard } from './bleib-card';
import { button, element } from './elements';

const providerIcons: Record<string, string> = {
  chatgpt: 'openai', openai: 'openai', claude: 'claude-color', anthropic: 'claude-color', gemini: 'gemini',
  'claude desktop': 'claude-color', 'claude code': 'claude-color', 'codex cli': 'openai', 'gemini cli': 'gemini',
};

export function ownerIcon(symbol: SymbolName) {
  const icon = materialSymbol(symbol);
  icon.classList.add('owner-icon');
  return icon;
}

export function providerIcon(name: string, provider?: string | null) {
  const source = [name, provider].map(value => value?.toLowerCase()).find(value =>
    value && Object.hasOwn(providerIcons, value));
  // Apps without a mark of their own get a neutral symbol: a terminal for coding tools, a robot otherwise.
  if (!source) return ownerIcon(name.toLowerCase() === 'cursor' ? 'terminal' : 'smart_toy');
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

export function chevron() {
  const icon = element('span', '', 'chevron');
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

export function detailHeading(title: string, back?: { label: string; run(): void | Promise<void> }) {
  const header = element('div', '', 'detail-heading');
  if (back) {
    const control = button('', back.run);
    control.classList.add('plain', 'detail-back');
    control.setAttribute('aria-label', back.label);
    control.append(chevron());
    header.append(control);
  }
  const heading = element('h1', title, 'pane-title');
  heading.tabIndex = -1;
  header.append(heading);
  return header;
}

// An empty title leaves the group without a heading, as System Settings does for a lone status row.
export function rowList(title: string, rows: HTMLElement) {
  const group = element('section', '', 'grouped-list');
  if (title) group.append(element('h2', title, 'group-heading'));
  group.append(rows);
  return group;
}

export function formGroup(title: string, contents: readonly (readonly [HTMLElement, HTMLElement])[]) {
  const rows = listRows();
  rows.classList.add('text-rows');
  for (const [label, accessory] of contents) {
    const item = element('li');
    item.append(rowContent(element('div'), null, label, accessory));
    rows.append(item);
  }
  return rowList(title, rows);
}

export function listRows() {
  const rows = element('ul', '', 'group-rows');
  rows.setAttribute('role', 'list');
  return rows;
}

export function rowContent<T extends HTMLElement>(cell: T, icon: HTMLElement | SVGSVGElement | null, label: HTMLElement, trailing?: HTMLElement) {
  cell.classList.add('owner-cell');
  if (icon) { icon.classList.add('row-symbol'); cell.append(icon); }
  cell.append(label);
  if (trailing) cell.append(trailing);
  return cell;
}

// A nudge is one 40 px row of status with its action trailing (blueprint 02).
export function nudgeRow(text: string, ...controls: HTMLElement[]) {
  const row = element('div', '', 'nudge-row');
  const label = element('p', text);
  label.dir = 'auto';
  row.append(label, ...controls);
  return row;
}

// A fixed value that cannot change: a small lock and the value, in place of a control.
export function lockedValue(text: string) {
  const value = element('span', '', 'secondary locked-value');
  value.append(ownerIcon('lock'), element('span', text));
  return value;
}

// An empty group says so in one quiet line with no symbol, as System Settings does.
export function placeholderRow(text: string) {
  const cell = element('div', '', 'owner-cell placeholder-row');
  cell.append(element('span', text, 'secondary'));
  return cell;
}

export function placeholderGroup(title: string, text: string) {
  const rows = listRows();
  const item = element('li');
  item.append(placeholderRow(text));
  rows.append(item);
  return rowList(title, rows);
}

// An empty section of a record reads in one secondary line under its heading, with no box around one line (Passwords).
export function emptyGroup(title: string, text: string) {
  const group = element('section', '', 'grouped-list empty-group');
  const line = element('p', text, 'group-empty');
  line.dir = 'auto';
  group.append(element('h2', title, 'group-heading'), line);
  return group;
}

// A group's explanation sits once under its rows, on the row text inset.
export function groupFooter(text: string) {
  const footer = element('p', text, 'group-footer');
  footer.dir = 'auto';
  return footer;
}

// A row that goes somewhere: its current value, if any, then the trailing chevron, and the whole row opens the place
// where it changes (System Settings). A row never only reveals an instruction to go there.
export function navigationRow(label: HTMLElement, icon: HTMLElement | SVGSVGElement | null, open: () => void | Promise<void>, value?: string) {
  let trailing: HTMLElement = chevron();
  if (value) {
    trailing = element('span', '', 'row-accessory');
    trailing.append(element('span', value, 'secondary'), chevron());
  }
  const row = rowContent(button('', open), icon, label, trailing);
  row.classList.add('navigation-row');
  return row;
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
  const output = panel(element('h2', message));
  output.classList.add('empty-state');
  return output;
}

export function windowLayout(app: HTMLElement, toolbar: HTMLElement, navigation: HTMLElement, content: HTMLElement) {
  app.classList.add('owner-unlocked');
  app.replaceChildren(toolbar, navigation, content);
}

export function ownerFrame(app: HTMLElement, navigation: HTMLElement, content: HTMLElement) {
  app.classList.add('owner-unlocked', 'owner-window');
  app.replaceChildren(navigation, content);
}

export function ownerToolbar(title: string, navigation: HTMLElement, back?: { label: string; run(): void | Promise<void> }) {
  const bar = element('header', '', 'owner-toolbar');
  const compact = element('nav', '', 'compact-owner-menu');
  const control = navigation.querySelector('button');
  compact.setAttribute('aria-label', control?.getAttribute('aria-label') ?? title);
  if (control) {
    const icon = sidebarGlyph();
    icon.classList.add('button-icon');
    control.dataset.ui = 'icon-button';
    control.replaceChildren(icon);
  }
  compact.append(navigation);
  bar.append(compact, detailHeading(title, back));
  return bar;
}

export const chatPanel = bleibCard;

export function notification(title: string, ...children: HTMLElement[]) {
  const shell = chatPanel(title, ...children);
  shell.classList.add('notification');
  shell.querySelector('h2')?.setAttribute('aria-live', 'polite');
  return shell;
}

export function completionNotice(title: string, detail: string) {
  return notification(title, ...(detail ? [element('p', detail, 'secondary')] : []));
}

// The founder's lines are stored whole; the first sentence is the headline and the rest is the line.
export function founderLine(text: string): [string, string?] {
  const split = /^(.+?[.!?])\s+(.+)$/su.exec(text);
  return split ? [split[1]!, split[2]!] : [text];
}

// A founder success moment (decision 4): a drawn yellow tick, one short headline and one line.
export function successMoment(title: string, line?: string) {
  const root = element('div', '', 'success-moment done');
  root.setAttribute('role', 'status');
  root.append(drawTick(), element('h3', title), ...(line ? [element('p', line, 'secondary')] : []));
  return root;
}

// A one-time success moment over the window, like a macOS HUD: it leaves on the first click or key,
// or a few seconds after the window is in front, and never takes focus.
export function showMoment(host: HTMLElement, title: string, line?: string, lifetime = 4000) {
  const overlay = element('div', '', 'moment-overlay');
  overlay.append(successMoment(title, line));
  host.append(overlay);
  const ended = new AbortController();
  const leave = () => { ended.abort(); overlay.remove(); };
  for (const type of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(type, leave, { capture: true, signal: ended.signal });
  const count = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', count);
    const timer = setTimeout(leave, lifetime);
    ended.signal.addEventListener('abort', () => clearTimeout(timer));
  };
  document.addEventListener('visibilitychange', count, { signal: ended.signal });
  count();
  return overlay;
}
