import { button, element } from './elements';
import { chevron } from './layout';
import { duration, placePopover } from './position';

type Item = { label: string; run: () => void | Promise<void>; checked?: boolean; disabled?: boolean; destructive?: boolean };
type Entry = Item | 'separator';
type OpenOptions = { source?: HTMLElement };

export function menuButton(label: string, entries: Entry[], accessibleName = label) {
  const root = element('div', '', 'menu-anchor');
  const menu = element('div', '', 'menu-items glass');
  const native = typeof menu.showPopover === 'function';
  if (native) menu.setAttribute('popover', 'auto');
  else menu.hidden = true;
  menu.id = `menu-${crypto.randomUUID()}`;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', accessibleName);
  const trigger = button(label, () => isOpen() ? close(true) : open());
  trigger.classList.add('menu-trigger');
  trigger.append(chevron());
  trigger.setAttribute('aria-label', accessibleName);
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', menu.id);
  const enabled: HTMLButtonElement[] = [];
  let previous = '';
  let lastKey = 0;
  let anchor: HTMLElement = trigger;

  function isOpen() {
    return native ? menu.matches(':popover-open') : !menu.hidden;
  }

  function close(restoreFocus: boolean) {
    if (!isOpen()) return;
    if (native) menu.hidePopover();
    else menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) anchor.focus({ preventScroll: true });
  }

  function open(last = false, source: HTMLElement = trigger) {
    if (!enabled.length) return;
    anchor = source;
    previous = '';
    if (!isOpen()) {
      if (native) {
        (menu.showPopover as (options?: OpenOptions) => void)({ source });
        if (!CSS.supports('position-area', 'block-end') || !('source' in ToggleEvent.prototype)) placePopover(menu, source);
      } else menu.hidden = false;
    }
    trigger.setAttribute('aria-expanded', 'true');
    const checked = enabled.find(control => control.getAttribute('aria-checked') === 'true');
    (last ? enabled.at(-1) : checked ?? enabled[0])?.focus({ preventScroll: true });
  }

  for (const entry of entries) {
    if (entry === 'separator') {
      const divider = element('div', '', 'menu-separator');
      divider.setAttribute('role', 'separator');
      menu.append(divider);
      continue;
    }
    const control = button('', async () => { close(true); await entry.run(); });
    control.tabIndex = -1;
    control.disabled = entry.disabled ?? false;
    control.classList.toggle('destructive', entry.destructive ?? false);
    control.setAttribute('role', entry.checked === undefined ? 'menuitem' : 'menuitemradio');
    if (entry.checked !== undefined) control.setAttribute('aria-checked', String(entry.checked));
    const check = element('span', entry.checked ? '✓' : '', 'menu-check');
    check.setAttribute('aria-hidden', 'true');
    control.append(check, element('span', entry.label, 'menu-label'));
    menu.append(control);
    if (!control.disabled) enabled.push(control);
  }
  root.append(trigger, menu);
  menu.addEventListener('toggle', () => trigger.setAttribute('aria-expanded', String(isOpen())));
  root.addEventListener('focusout', event => {
    if (!native && !root.contains(event.relatedTarget as Node | null)) close(false);
  });
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    open(event.key === 'ArrowUp');
  });

  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab') {
      close(true);
      return;
    }
    const index = enabled.findIndex(control => control === event.target);
    const next = arrowIndex(event.key, index, enabled.length);
    if (next !== undefined) {
      event.preventDefault();
      enabled[next]?.focus();
    } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = performance.now();
      const key = event.key.toLocaleLowerCase();
      previous = now - lastKey <= duration(menu, '--typeahead-time') && previous !== key ? previous + key : key;
      lastKey = now;
      const ordered = [...enabled.slice(index + 1), ...enabled.slice(0, index + 1)];
      const match = ordered.find(control => control.querySelector('.menu-label')?.textContent?.toLocaleLowerCase().startsWith(previous));
      if (match) { event.preventDefault(); match.focus(); }
    }
  });
  return { root, trigger, open };
}

function arrowIndex(key: string, current: number, length: number) {
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  if (key === 'ArrowDown') return (current + 1) % length;
  if (key === 'ArrowUp') return (current - 1 + length) % length;
  return undefined;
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
