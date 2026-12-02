import { button, element } from './elements';
import { pageLabel } from './page-text';
import { anchoredPopover } from './popover';
import { duration, placePopover } from './position';

const previews = new WeakMap<HTMLElement, { update(text: string): void }>();
let active: { close(): void } | undefined;

// The label reveals the full fact; its sibling × still only removes it. Native hint popovers keep menus open, and
// these same pointer/focus handlers cover browsers without interest invokers. Private asks use their separate frame.
export function pillPreview(pill: HTMLElement, exact: string) {
  const previous = previews.get(pill);
  if (previous) { previous.update(exact); return; }
  const label = pill.querySelector<HTMLElement>(':scope > span:not(.chat-ask-label-hidden)');
  if (!label || pill.closest('button, a')) return;
  const name = label.textContent ?? '';
  const popover = anchoredPopover('pill-detail opens-up', 'tooltip', '', 'hint');
  popover.panel.setAttribute('aria-label', exact);
  let words = pageLabel(exact, 'pill-detail-words');
  words.dir = 'auto';
  popover.panel.append(words);
  let pointer = false;
  let overDetail = false;
  let pinned = false;
  let pointerType = '';
  let entering: ReturnType<typeof setTimeout> | undefined;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  let watching: AbortController | undefined;
  let removal: MutationObserver | undefined;
  const trigger = button('', () => { pinned = pointerType === 'touch'; show(); });
  trigger.classList.add('pill-preview-trigger');
  trigger.setAttribute('aria-label', name);
  trigger.setAttribute('aria-controls', popover.panel.id);
  trigger.setAttribute('aria-expanded', 'false');
  label.classList.add('pill-preview-label');
  const icon = pill.querySelector(':scope > svg');
  trigger.append(...icon ? [icon, label] : [label]);
  // The hidden copy is metadata for bleib's own announcer; the button's description exposes the full fact to AT.
  const spoken = element('span', exact, 'chat-ask-label-hidden');
  spoken.hidden = true;
  pill.removeAttribute('title');
  pill.prepend(trigger, popover.panel, spoken);
  function describe(text: string) {
    if (text.trim() === name.trim()) {
      trigger.removeAttribute('aria-describedby');
      popover.panel.setAttribute('aria-hidden', 'true');
    } else {
      trigger.setAttribute('aria-describedby', popover.panel.id);
      popover.panel.removeAttribute('aria-hidden');
    }
  }
  describe(exact);

  function cleanup() {
    clearTimeout(entering);
    clearTimeout(leaving);
    watching?.abort();
    removal?.disconnect();
    watching = undefined;
    removal = undefined;
    trigger.setAttribute('aria-expanded', 'false');
    pinned = false;
    if (active === controller) active = undefined;
  }
  function close() { popover.hide(); cleanup(); }
  const controller = { close };
  function show() {
    clearTimeout(entering);
    clearTimeout(leaving);
    if (!pill.isConnected || !trigger.checkVisibility({ visibilityProperty: true }) || popover.isOpen()) return;
    active?.close();
    active = controller;
    popover.show(trigger);
    if (!popover.native) placePopover(popover.panel, trigger);
    trigger.setAttribute('aria-expanded', 'true');
    watching = new AbortController();
    const options = { capture: true, signal: watching.signal };
    window.addEventListener('scroll', event => {
      // Scrolling the full fact is reading it; moving its page or containing panel dismisses the hint.
      if (!(event.target instanceof Node) || !popover.panel.contains(event.target)) close();
    }, options);
    window.addEventListener('resize', close, options);
    // Escape closes this innermost layer even when a hover left focus in the provider's editor.
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !event.isTrusted) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }, options);
    if (!popover.native) pill.getRootNode().addEventListener('pointerdown', event => {
      if (event.target instanceof Node && !pill.contains(event.target)) close();
    }, options);
    removal = new MutationObserver(() => { if (!pill.isConnected) close(); });
    removal.observe(pill.getRootNode(), { childList: true, subtree: true });
    removal.observe(document.documentElement, { childList: true, subtree: true });
  }
  function leave() {
    clearTimeout(entering);
    clearTimeout(leaving);
    leaving = setTimeout(() => {
      if (!pointer && !overDetail && !pinned && !trigger.matches(':focus')) close();
    }, duration(popover.panel, '--pill-preview-leave'));
  }
  trigger.addEventListener('pointerdown', event => { pointerType = event.pointerType; });
  trigger.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    pointer = true;
    clearTimeout(leaving);
    entering = setTimeout(show, duration(popover.panel, '--pill-preview-delay'));
  });
  trigger.addEventListener('pointerleave', () => { pointer = false; leave(); });
  trigger.addEventListener('focus', show);
  trigger.addEventListener('blur', leave);
  popover.panel.addEventListener('pointerenter', () => { overDetail = true; clearTimeout(leaving); });
  popover.panel.addEventListener('pointerleave', () => { overDetail = false; leave(); });
  popover.panel.addEventListener('toggle', () => { if (!popover.isOpen()) cleanup(); });
  previews.set(pill, { update(text) {
    const replacement = pageLabel(text, 'pill-detail-words');
    replacement.dir = 'auto';
    words.replaceWith(replacement);
    words = replacement;
    spoken.textContent = text;
    popover.panel.setAttribute('aria-label', text);
    describe(text);
  } });
}
