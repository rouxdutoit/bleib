import { button, element, routeLink } from './elements';
import { ownerIcon } from './layout';
import { sideChevron, type SymbolName } from './icons';

// A macOS 27 sidebar row: the accent-tinted symbol, the name and an optional count trailing in the secondary colour.
// A row with a URL is a link, so it can open in a new tab; without one (the desktop window) it is a button.
export function sidebarRow(label: string, icon: Element, open: () => void | Promise<void>, href?: string, count?: number) {
  const row = href ? routeLink('', href, open) : button('', open);
  row.classList.add('nav-item');
  const name = element('span', label, 'nav-label');
  name.dir = 'auto';
  row.append(icon, name);
  if (count !== undefined) row.append(element('span', String(count), 'nav-count'));
  return row;
}

export type SidebarItem = { key: string; label: string; count: number; symbol: SymbolName; href?: string };

// Rows under a parent row, which a trailing disclosure chevron shows or hides (Mail's and Finder's sidebar sections).
// The chevron appears with the pointer over the section; from the keyboard, Left and Right on the parent hide and show.
export function sidebarSection(parent: HTMLElement, label: string, labels: { show: string; hide: string }, expanded: boolean,
  toggled: (expanded: boolean) => void) {
  const root = element('div', '', 'sidebar-section');
  const group = element('div', '', 'sidebar-children');
  group.id = 'sidebar-children-' + Math.random().toString(36).slice(2);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  const disclosure = button('', () => set(!open));
  disclosure.classList.add('plain', 'sidebar-disclosure');
  disclosure.dataset.ui = 'icon-button';
  disclosure.append(sideChevron('right'));
  disclosure.firstElementChild!.classList.add('button-icon');
  // Pointer only, as the shelf chevrons were: the parent row's Left and Right keys do the same.
  disclosure.tabIndex = -1;
  disclosure.addEventListener('mousedown', event => event.preventDefault());
  parent.setAttribute('aria-controls', group.id);
  root.append(parent, disclosure, group);
  let open = expanded;
  let current: string | undefined;
  let rows: HTMLElement[] = [];

  function set(next: boolean, notify = true) {
    if (!next && group.contains(document.activeElement)) parent.focus();
    open = next;
    root.classList.toggle('collapsed', !open);
    group.hidden = !open || !rows.length;
    disclosure.hidden = !rows.length;
    disclosure.setAttribute('aria-label', open ? labels.hide : labels.show);
    disclosure.title = open ? labels.hide : labels.show;
    if (rows.length) parent.setAttribute('aria-expanded', String(open));
    else parent.removeAttribute('aria-expanded');
    markCurrent();
    if (notify) toggled(open);
  }

  // The selected child carries the selection while it can be seen; folded away, the parent row carries it.
  function markCurrent() {
    const shown = open && rows.some(row => row.dataset.key === current);
    for (const row of rows) {
      if (shown && row.dataset.key === current) row.setAttribute('aria-current', 'page');
      else row.removeAttribute('aria-current');
    }
    if (current !== undefined && !shown) parent.setAttribute('aria-current', 'page');
    else parent.removeAttribute('aria-current');
  }

  function show(items: SidebarItem[], selected: string | undefined, choose: (key: string) => void) {
    const focused = rows.find(row => row === document.activeElement)?.dataset.key;
    current = selected;
    rows = items.map(item => {
      const row = sidebarRow(item.label, ownerIcon(item.symbol), () => choose(item.key), item.href, item.count);
      row.dataset.key = item.key;
      row.classList.add('sidebar-child');
      return row;
    });
    group.replaceChildren(...rows);
    set(open, false);
    rows.find(row => row.dataset.key === focused)?.focus();
    root.dispatchEvent(new Event('sidebar-change', { bubbles: true }));
  }

  parent.addEventListener('keydown', event => {
    if (!rows.length || event.altKey || event.metaKey || event.ctrlKey) return;
    const rtl = getComputedStyle(parent).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key !== forward && event.key !== back) return;
    event.preventDefault();
    if (event.key === forward && !open) set(true);
    else if (event.key === back && open) set(false);
    else if (event.key === forward) rows[0]?.focus();
  });
  group.addEventListener('keydown', event => {
    const rtl = getComputedStyle(group).direction === 'rtl';
    if (event.key !== (rtl ? 'ArrowRight' : 'ArrowLeft') || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    parent.focus();
  });
  set(open, false);
  return { root, show, select(key: string | undefined) { current = key; markCurrent(); }, isOpen: () => open };
}

// One Tab stop for the whole sidebar: Up and Down (Home and End) move between the rows that can be seen, Return opens.
export function sidebarKeys(nav: HTMLElement) {
  const every = () => [...nav.querySelectorAll<HTMLElement>('.nav-item')];
  const rows = () => every().filter(row => !row.closest('[hidden]'));
  const rove = (target?: HTMLElement) => {
    const stop = target ?? rows().find(row => row.getAttribute('aria-current') === 'page') ?? rows()[0];
    for (const row of every()) row.tabIndex = row === stop ? 0 : -1;
  };
  nav.addEventListener('focusin', event => {
    if (event.target instanceof HTMLElement && event.target.matches('.nav-item')) rove(event.target);
  });
  nav.addEventListener('focusout', event => {
    if (!(event.relatedTarget instanceof Node && nav.contains(event.relatedTarget))) rove();
  });
  nav.addEventListener('sidebar-change', () => { if (!nav.contains(document.activeElement)) rove(); });
  nav.addEventListener('keydown', event => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('.nav-item') || event.altKey || event.metaKey || event.ctrlKey) return;
    const all = rows();
    const index = all.indexOf(event.target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 :
      event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, next))]?.focus();
  });
  rove();
  return rove;
}
