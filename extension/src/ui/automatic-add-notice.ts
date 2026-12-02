import { element, iconButton } from './elements';
import { mark } from './icons';

export function automaticAddNotice(card: HTMLElement, label: string, changed: (expanded: boolean) => void = () => {}) {
  const root = element('div', '', 'automatic-add-notice');
  const details = element('div', '', 'automatic-add-details');
  details.id = `automatic-add-details-${crypto.randomUUID()}`;
  details.append(card);

  const toggle = iconButton(label, mark(), () => {
    if (!collapse()) setExpanded(true);
  });
  toggle.classList.add('automatic-add-toggle');
  toggle.setAttribute('aria-controls', details.id);
  setExpanded(false);
  root.append(toggle, details);
  root.addEventListener('keydown', event => {
    if (event.isTrusted && !event.defaultPrevented && event.key === 'Escape' && collapse()) event.preventDefault();
  });

  function setExpanded(expanded: boolean) {
    toggle.setAttribute('aria-expanded', String(expanded));
    details.inert = !expanded;
    if (root.isConnected) changed(expanded);
  }

  function collapse() {
    if (details.inert) return false;
    if (details.matches(':focus-within')) toggle.focus({ preventScroll: true });
    setExpanded(false);
    return true;
  }

  return { root, toggle, collapse };
}
