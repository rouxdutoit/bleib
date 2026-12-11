import { element, iconButton } from './elements';
import { mark } from './icons';

export function automaticAddNotice(card: HTMLElement, label: string,
  changed: (expanded: boolean, fromUser: boolean) => void = () => {}, leave?: () => void) {
  const root = element('div', '', 'automatic-add-notice');
  const details = element('div', '', 'automatic-add-details');
  details.id = `automatic-add-details-${crypto.randomUUID()}`;
  details.append(card);

  const toggle = iconButton(label, mark(), () => {
    setExpanded(details.inert, true);
  });
  toggle.classList.add('automatic-add-toggle');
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
