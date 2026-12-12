import { element, iconButton } from './elements';
import { mark } from './icons';

let trackingKeys = false;
let keyboardFocus = false;
let keyTimer: ReturnType<typeof setTimeout> | undefined;

// Chrome can carry :focus-visible from the editor to a script-focused button. Only a keyboard navigation in the
// current event may give this compact mark its focus ring.
function trackKeyboardFocus() {
  if (trackingKeys) return;
  trackingKeys = true;
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.isComposing || !['Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    keyboardFocus = true;
    clearTimeout(keyTimer);
    keyTimer = setTimeout(() => { keyboardFocus = false; }, 0);
  }, true);
  window.addEventListener('pointerdown', () => { keyboardFocus = false; }, true);
}

export function automaticAddNotice(card: HTMLElement, label: string,
  changed: (expanded: boolean, fromUser: boolean) => void = () => {}, leave?: () => void) {
  trackKeyboardFocus();
  const root = element('div', '', 'automatic-add-notice');
  const details = element('div', '', 'automatic-add-details');
  details.id = `automatic-add-details-${crypto.randomUUID()}`;
  details.append(card);

  const toggle = iconButton(label, mark(), () => {
    setExpanded(details.inert, true);
  });
  toggle.classList.add('automatic-add-toggle');
  toggle.addEventListener('pointerdown', () => toggle.removeAttribute('data-keyboard-focus'));
  toggle.addEventListener('focus', () => toggle.toggleAttribute('data-keyboard-focus', keyboardFocus));
  toggle.addEventListener('blur', () => toggle.removeAttribute('data-keyboard-focus'));
  toggle.setAttribute('aria-controls', details.id);
  setExpanded(false);
  root.append(toggle, details);
  root.addEventListener('keydown', event => {
    if (event.isTrusted && !event.defaultPrevented && event.key === 'Escape' && (collapse() || leave)) {
      event.preventDefault();
      leave?.();
    }
  });

  function setExpanded(expanded: boolean, fromUser = false) {
    if (!expanded && details.matches(':focus-within')) toggle.focus({ preventScroll: true });
    toggle.setAttribute('aria-expanded', String(expanded));
    details.inert = !expanded;
    if (root.isConnected) changed(expanded, fromUser);
  }

  function collapse() {
    if (details.inert) return false;
    setExpanded(false);
    return true;
  }

  return { root, toggle, setExpanded, collapse };
}
