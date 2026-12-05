import { element } from './ui/elements';

// The WAI-ARIA toolbar pattern for bleib's ask at the composer. Tab belongs to Add while an add ask shows (L4), so the
// ask's other controls have a documented key of their own: Alt+Shift+↓ from the composer moves focus into the ask,
// ←/→ (and ↑/↓) move between its controls, Home and End jump to either end, and Escape dismisses it. Tab and Shift+Tab
// leave it for the composer. The composer's aria-describedby names this path while something of bleib's shows.
// The details behind "+N" are part of the row once it is open, as in bleib's sealed frame (private-ask.ts): a closed
// disclosure's content is skipped by checkVisibility, which getClientRects alone does not see.
export function toolbarControls(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>('button:not(:disabled), summary')].filter(item =>
    !item.closest('.menu-items, [inert], [hidden]') && item.checkVisibility({ visibilityProperty: true }));
}

// Roving tabindex: one control of the toolbar is in the tab order, the one last focused, else its primary.
export function makeToolbar(root: HTMLElement) {
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-orientation', 'horizontal');
  const sync = (current?: EventTarget | null) => {
    const items = toolbarControls(root);
    const focused = items.find(item => item === current);
    const active = focused ?? items.find(item => item.classList.contains('primary')) ?? items[0];
    for (const item of items) item.tabIndex = item === active ? 0 : -1;
  };
  root.addEventListener('focusin', event => sync(event.target));
  sync();
  return root;
}

// Moves focus within a toolbar for an arrow, Home or End key; returns whether it handled the key.
export function moveInToolbar(event: KeyboardEvent, root: HTMLElement) {
  const items = toolbarControls(root);
  const index = items.findIndex(item => item === event.target);
  if (!items.length || index < 0) return false;
  const back = getComputedStyle(root).direction === 'rtl' ? 1 : -1;
  const steps: Record<string, number> = { ArrowRight: -back, ArrowLeft: back, ArrowDown: 1, ArrowUp: -1 };
  const step = steps[event.key];
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : step === undefined ? undefined : index + step;
  if (next === undefined) return false;
  event.preventDefault();
  items[(next + items.length) % items.length]?.focus({ preventScroll: true });
  return true;
}

// The key path as the platform names it, for the composer's description and the spoken ask.
export function focusKeysLabel(language: 'en' | 'de', mac = /Mac/u.test(navigator.platform)) {
  if (mac) return language === 'de' ? 'Wahl-Umschalt-Abwärtspfeil' : 'Option-Shift-Down Arrow';
  return language === 'de' ? 'Alt+Umschalttaste+Abwärtspfeil' : 'Alt+Shift+Down Arrow';
}

// A hidden node outside the shadow root that the provider's editor points at with aria-describedby while something
// of bleib's shows at the composer. Only bleib's own id is added and taken away; the page's own ids stay as they were.
export function composerDescription(host: HTMLElement) {
  const node = element('span');
  node.id = 'bleib-composer-keys-' + crypto.randomUUID();
  node.hidden = true;
  host.append(node);
  let described: HTMLElement | undefined;
  const others = (editor: HTMLElement) => (editor.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(id => id && id !== node.id);
  function clear() {
    const editor = described;
    described = undefined;
    node.textContent = '';
    if (!editor) return;
    const ids = others(editor);
    if (ids.length) editor.setAttribute('aria-describedby', ids.join(' '));
    else editor.removeAttribute('aria-describedby');
  }
  return {
    node,
    clear,
    set(editor: HTMLElement, text: string) {
      if (described && described !== editor) clear();
      node.textContent = text;
      const ids = others(editor);
      if (editor.getAttribute('aria-describedby') !== [...ids, node.id].join(' ')) editor.setAttribute('aria-describedby', [...ids, node.id].join(' '));
      described = editor;
    },
  };
}
