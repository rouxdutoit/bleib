import { button, buttonIconLabel, element } from './elements';
import { downChevron } from './icons';
import { duration } from './position';
import { anchoredPopover } from './popover';

type Item = { label: string; run: () => void | Promise<void>; checked?: boolean; disabled?: boolean; destructive?: boolean };
type Entry = Item | 'separator';

function menuItem(entry: Entry, dismiss: () => void) {
  if (entry === 'separator') {
    const divider = element('div', '', 'menu-separator');
    divider.setAttribute('role', 'separator');
    return divider;
  }
  const control = button('', async () => { dismiss(); await entry.run(); });
  control.classList.add('menu-item');
  control.tabIndex = -1;
  control.disabled = entry.disabled ?? false;
  control.classList.toggle('destructive', entry.destructive ?? false);
  control.setAttribute('role', entry.checked === undefined ? 'menuitem' : 'menuitemradio');
  if (entry.checked !== undefined) control.setAttribute('aria-checked', String(entry.checked));
  const check = element('span', entry.checked ? '✓' : '', 'menu-check');
  check.setAttribute('aria-hidden', 'true');
  control.append(check, element('span', entry.label, 'menu-label'));
  return control;
}

export function menuButton(label: string, entries: Entry[], accessibleName = label) {
  const root = element('div', '', 'menu-anchor');
  const popover = anchoredPopover('menu-items', 'menu', accessibleName);
  const { panel } = popover;
  const trigger = button(label, () => popover.isOpen() ? close(true) : open());
  trigger.classList.add('menu-trigger');
  buttonIconLabel(trigger, downChevron(), true);
  trigger.setAttribute('aria-label', accessibleName);
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', panel.id);
  const items = entries.map(entry => menuItem(entry, () => close(true)));
  const enabled = items.filter(item => item instanceof HTMLButtonElement && !item.disabled);
  let anchor: HTMLElement = trigger;

  function close(restoreFocus: boolean) {
    if (!popover.isOpen()) return;
    popover.hide();
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) anchor.focus({ preventScroll: true });
  }

  function open(last = false, source: HTMLElement = trigger) {
    if (!enabled.length) return;
    anchor = source;
    resetTypeahead();
    popover.show(source);
    trigger.setAttribute('aria-expanded', 'true');
    const checked = enabled.find(control => control.getAttribute('aria-checked') === 'true');
    (last ? enabled.at(-1) : checked ?? enabled[0])?.focus({ preventScroll: true });
  }

  panel.append(...items);
  root.append(trigger, panel);
  panel.addEventListener('toggle', () => trigger.setAttribute('aria-expanded', String(popover.isOpen())));
  root.addEventListener('focusout', event => {
    if (!popover.native && !root.contains(event.relatedTarget as Node | null)) close(false);
  });
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    open(event.key === 'ArrowUp');
  });
  const resetTypeahead = menuKeys(panel, enabled, close);
  return { root, trigger, open };
}

function arrowIndex(key: string, current: number, length: number) {
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  if (key === 'ArrowDown') return (current + 1) % length;
  if (key === 'ArrowUp') return (current - 1 + length) % length;
  return undefined;
}

function menuKeys(panel: HTMLElement, enabled: HTMLElement[], close: (restore: boolean) => void) {
  let previous = '';
  let lastKey = 0;
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    const index = enabled.findIndex(control => control === event.target);
    const next = arrowIndex(event.key, index, enabled.length);
    if (next !== undefined) {
      event.preventDefault();
      enabled[next]?.focus();
      return;
    }
    if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
    const now = performance.now();
    const key = event.key.toLocaleLowerCase();
    previous = now - lastKey <= duration(panel, '--typeahead-time') && previous !== key ? previous + key : key;
    lastKey = now;
    const ordered = [...enabled.slice(index + 1), ...enabled.slice(0, index + 1)];
    const match = ordered.find(control => control.querySelector('.menu-label')?.textContent?.toLocaleLowerCase().startsWith(previous));
    if (match) { event.preventDefault(); match.focus(); }
  });
  return () => { previous = ''; };
}

export function contextMenu(source: HTMLElement, menu: ReturnType<typeof menuButton>) {
  function show(event: MouseEvent | KeyboardEvent) {
    if (!event.isTrusted) return;
    event.preventDefault();
    menu.open(false, source);
  }
  source.addEventListener('contextmenu', show);
  source.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey) show(event);
  });
}
