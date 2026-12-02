import { button, element } from './elements';
import { placePopover } from './position';

type OpenOptions = { source?: HTMLElement };

export function anchoredPopover(className: string, role: 'menu' | 'dialog' | 'tooltip', label: string, kind: 'auto' | 'hint' = 'auto') {
  const panel = element('div', '', 'anchored-popover glass ' + className);
  panel.id = `popover-${crypto.randomUUID()}`;
  panel.setAttribute('role', role);
  panel.setAttribute('aria-label', label);
  const native = typeof panel.showPopover === 'function';
  if (native) {
    panel.setAttribute('popover', kind);
    // Older native Popover implementations treat an unknown hint as manual, which would never light-dismiss.
    if (kind === 'hint' && panel.popover !== 'hint') panel.setAttribute('popover', 'auto');
  }
  else panel.hidden = true;
  const isOpen = () => native ? panel.matches(':popover-open') : !panel.hidden;
  function show(source: HTMLElement) {
    if (isOpen()) return;
    if (!native) {
      panel.hidden = false;
      return;
    }
    (panel.showPopover as (options?: OpenOptions) => void)({ source });
    if (!CSS.supports('position-area', 'block-end') || !('source' in ToggleEvent.prototype)) placePopover(panel, source);
  }
  function hide() {
    if (!isOpen()) return;
    if (native) panel.hidePopover();
    else panel.hidden = true;
  }
  return { panel, native, isOpen, show, hide };
}

export function popoverButton(label: string, content: HTMLElement[], open?: () => void) {
  const root = element('div', '', 'menu-anchor');
  const popover = anchoredPopover('card popover-panel', 'dialog', label);
  const sync = () => trigger.setAttribute('aria-expanded', String(popover.isOpen()));
  const close = () => { popover.hide(); sync(); trigger.focus(); };
  const trigger = button(label, () => {
    if (popover.isOpen()) close();
    else {
      popover.show(trigger);
      sync();
      popover.panel.focus();
      open?.();
    }
  });
  trigger.setAttribute('aria-controls', popover.panel.id);
  trigger.setAttribute('aria-haspopup', 'dialog');
  sync();
  popover.panel.tabIndex = -1;
  popover.panel.append(...content);
  popover.panel.addEventListener('toggle', sync);
  popover.panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
  });
  root.addEventListener('focusout', event => {
    if (!popover.native && !root.contains(event.relatedTarget as Node | null)) { popover.hide(); sync(); }
  });
  root.append(trigger, popover.panel);
  return root;
}
