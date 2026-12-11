import { button, buttonIconLabel, element } from './elements';
import { pageLabel } from './page-text';
import { onPage } from './click-guard';
import { downChevron, materialSymbol, plusGlyph, popUpChevrons } from './icons';
import { duration } from './position';
import { anchoredPopover } from './popover';

// Menus are text-led, as macOS 27 hides menu item icons: no leading symbols on commands.
// `shortcut` is the key equivalent shown trailing, as `{ label: '⌥⇧L', keys: 'Alt+Shift+L' }`.
// `name` marks an item that is a name rather than a command (a category), which keeps its own case.
type Item = { label: string; run?: () => void | Promise<void>; checked?: boolean; disabled?: boolean; destructive?: boolean;
  submenu?: Entry[]; preview?: string; shortcut?: { label: string; keys: string }; name?: boolean };
export type MenuEntry = Item | 'separator' | { heading: string };
type Entry = MenuEntry;

function menuItem(entry: Entry, dismiss: () => void, sub: (items: Entry[]) => void) {
  if (entry === 'separator') {
    const divider = element('div', '', 'menu-separator');
    divider.setAttribute('role', 'separator');
    return divider;
  }
  if ('heading' in entry) {
    const title = element('div', entry.heading, 'menu-heading');
    title.setAttribute('role', 'presentation');
    return title;
  }
  const control = button('', async () => {
    if (entry.submenu) sub(entry.submenu);
    else { dismiss(); await entry.run?.(); }
  });
  control.classList.add('menu-item');
  control.tabIndex = -1;
  // Dimmed items stay reachable and are read as dimmed; button() ignores activating them.
  if (entry.disabled) control.setAttribute('aria-disabled', 'true');
  control.classList.toggle('destructive', entry.destructive ?? false);
  if (entry.name) control.dataset.name = '';
  control.setAttribute('role', entry.checked === undefined ? 'menuitem' : 'role' in entry && entry.role === 'menuitemcheckbox' ? entry.role : 'menuitemradio');
  if (entry.checked !== undefined) control.setAttribute('aria-checked', String(entry.checked));
  const check = element('span', entry.checked ? '✓' : '', 'menu-check');
  check.setAttribute('aria-hidden', 'true');
  control.append(check, pageLabel(entry.label, 'menu-label'));
  // A label drawn as generated content on an AI's page is also the item's name, for every assistive technology.
  if (onPage) control.setAttribute('aria-label', entry.label);
  if (entry.preview) {
    control.append(pageLabel(entry.preview, 'menu-preview'));
    control.setAttribute('aria-description', entry.preview);
  }
  if (entry.shortcut) {
    control.setAttribute('aria-keyshortcuts', entry.shortcut.keys);
    const keys = element('span', entry.shortcut.label, 'menu-shortcut');
    keys.setAttribute('aria-hidden', 'true');
    control.append(keys);
  }
  if (entry.submenu) {
    control.setAttribute('aria-haspopup', 'menu');
    const arrow = element('span', '›', 'menu-submenu');
    arrow.setAttribute('aria-hidden', 'true');
    control.append(arrow);
    control.addEventListener('keydown', event => {
      if (event.key !== 'ArrowRight' || entry.disabled) return;
      event.preventDefault();
      sub(entry.submenu!);
    });
  }
  return control;
}

// `more` is the 24 px "…" accessory (AppKit's action button); `add` is the 28 px + in a composer's leading slot.
// `popup` is macOS's pop-up button: its title is the current value and it ends in the up/down chevrons, as a native
// select does (forms.ts). `form` is a pull-down on the same fill: an action name such as View and one down chevron.
export function menuButton(label: string, entries: Entry[], accessibleName = label, variant?: 'form' | 'popup' | 'plain' | 'more' | 'add') {
  const root = element('div', '', 'menu-anchor');
  const popover = anchoredPopover('menu-items', 'menu', accessibleName);
  const { panel } = popover;
  const trigger = button(label, event => popover.isOpen() ? close(true) : open(false, trigger, event.detail > 0));
  trigger.classList.add('menu-trigger');
  if (variant === 'more' || variant === 'add') {
    trigger.replaceChildren(variant === 'more' ? materialSymbol('more_horiz') : plusGlyph());
    trigger.firstElementChild!.classList.add('button-icon');
    trigger.classList.add('plain', variant === 'more' ? 'more-menu' : 'add-menu');
    trigger.dataset.ui = 'icon-button';
    trigger.title = accessibleName;
  } else {
    if (variant) trigger.classList.add(variant === 'plain' ? 'plain' : 'form-popup');
    if (variant === 'popup') trigger.classList.add('pop-up');
    buttonIconLabel(trigger, variant === 'popup' ? popUpChevrons() : downChevron(), true);
  }
  trigger.setAttribute('aria-label', accessibleName);
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', panel.id);
  let enabled: HTMLButtonElement[] = [];
  let parentLabel: string | undefined;
  function render(items: Entry[]) {
    panel.classList.toggle('has-checks', items.some(item => typeof item === 'object' && 'checked' in item));
    const controls = items.map(entry => menuItem(entry, () => close(true), submenu => {
      parentLabel = typeof entry === 'object' && 'label' in entry ? entry.label : undefined;
      render(submenu);
      enabled.find(control => control.getAttribute('aria-checked') === 'true')?.focus();
      if (!panel.contains(document.activeElement)) enabled[0]?.focus();
    }));
    enabled = controls.filter((item): item is HTMLButtonElement => item instanceof HTMLButtonElement && !item.disabled);
    resetTypeahead();
    panel.replaceChildren(...controls);
  }
  let anchor: HTMLElement = trigger;

  function close(restoreFocus: boolean) {
    if (!popover.isOpen()) return;
    popover.hide();
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) anchor.focus({ preventScroll: true });
  }

  function open(last = false, source: HTMLElement = trigger, pointer = false) {
    parentLabel = undefined;
    render(entries);
    if (!enabled.length) return;
    anchor = source;
    panel.toggleAttribute('data-pointer-open', pointer);
    resetTypeahead();
    panel.style.setProperty('--menu-trigger-width', source === trigger ? `${trigger.getBoundingClientRect().width}px` : '0px');
    // A menu on a row that sits on a chat composer opens away from it, so it never covers the draft or Send: upward,
    // or downward when the row is docked below the composer (0.9.11 P2: it opened over ChatGPT's draft).
    panel.classList.toggle('opens-up', Boolean(source.closest('[data-composer-attached]:not([data-dock="below"])')));
    popover.show(source);
    trigger.setAttribute('aria-expanded', 'true');
    if (pointer) {
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
    } else {
      const available = enabled.filter(item => item.getAttribute('aria-disabled') !== 'true');
      (last ? available.at(-1) : available[0])?.focus({ preventScroll: true });
    }
  }

  panel.addEventListener('pointermove', event => {
    if (event.isTrusted) panel.removeAttribute('data-pointer-open');
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' || !parentLabel) return;
    event.preventDefault();
    const selected = parentLabel;
    parentLabel = undefined;
    render(entries);
    enabled.find(control => control.querySelector('.menu-label')?.textContent === selected)?.focus();
  });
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
  const resetTypeahead = menuKeys(panel, () => enabled, close);
  return { root, trigger, open };
}

function arrowIndex(key: string, current: number, length: number) {
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  if (key === 'ArrowDown') return (current + 1) % length;
  if (key === 'ArrowUp') return (current - 1 + length) % length;
  return undefined;
}

function menuKeys(panel: HTMLElement, items: () => HTMLElement[], close: (restore: boolean) => void) {
  let previous = '';
  let lastKey = 0;
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    const enabled = items();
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

export function contextMenu(source: HTMLElement, open: (source: HTMLElement, pointer: boolean) => void) {
  function show(event: MouseEvent | KeyboardEvent) {
    if (!event.isTrusted) return;
    event.preventDefault();
    open(source, event instanceof MouseEvent && event.button === 2);
  }
  source.addEventListener('contextmenu', show);
  source.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey) show(event);
  });
}
