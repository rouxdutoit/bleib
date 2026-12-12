import { openShadow } from '../content-instance';
import { overshoot } from './position';

// A bleib control on an AI's page acts only when the person could see it. Page script can
// open its own top-layer element over bleib's, draw a decoy on it and let the click fall through (pointer-events:
// none) onto Add. As the system's own prompts are, bleib's controls stay inert while something covers them: a press
// counts only when, as the pointer went down, no page layer in the top layer (a popover, a modal dialog, fullscreen)
// lay over the control, the page was in view, and bleib was the topmost hit at the pointer.
// The browser's own occlusion report (IntersectionObserver v2) was tried and left out: it also reports bleib's
// controls hidden under bleib's own cards and tips, so the person's real clicks would be lost.
// bleib's own pages (the window, the popup) run no page script, so the guard applies only on the web pages bleib joins,
// the AIs' pages, whose script is untrusted.
export const onPage = typeof location !== 'undefined' && /^https?:$/u.test(location.protocol);

const hosts = new Set<Element>();
const pressed = new WeakMap<Element, boolean>();

// bleib's own popover layer; its controls are judged against every page layer open over them.
export function guardHost(host: HTMLElement) {
  if (onPage) hosts.add(host);
}

const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const layerSelector = ':popover-open, dialog:modal';
const pageInView = (host: Element) => document.visibilityState === 'visible' &&
  (!document.fullscreenElement || document.fullscreenElement === host);
const hostOf = (control: HTMLElement) => {
  const root = control.getRootNode();
  return root instanceof ShadowRoot && hosts.has(root.host) ? root.host : undefined;
};
const shown = { opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true };
// A layer draws something the person could take for bleib's control: it, or anything in it, is rendered and visible.
const drawn = (layer: Element) => layer.checkVisibility(shown) || [...layer.querySelectorAll('*')].slice(0, 400).some(node => node.checkVisibility(shown));

// Nothing the page has open in the top layer (a popover, a modal dialog, fullscreen) lies over the control, and the
// page is in view. The page's layers are read from the document as the pointer goes down, not learnt from toggle
// events, which page script can stop before bleib hears them; a page layer over bleib's
// control blocks the press whether or not it takes pointer events.
function clear(control: HTMLElement, host: Element) {
  if (!pageInView(host)) return false;
  const box = control.getBoundingClientRect();
  for (const layer of document.querySelectorAll(layerSelector)) {
    if (!hosts.has(layer) && overlaps(layer.getBoundingClientRect(), box) && drawn(layer)) return false;
  }
  return true;
}

// Private consent needs both paint visibility in the frame and a fresh check of the page's top layer. Hit testing
// omits pointer-events: none. Overlapping page layers block consent regardless of their hit testing or paint order.
export function clearOfPageLayers(control: HTMLElement, host: Element) {
  if (!pageInView(host) || !host.matches(':popover-open')) return false;
  const box = control.getBoundingClientRect();
  const roots: ParentNode[] = [document];
  for (const root of roots) {
    for (const layer of root.querySelectorAll(layerSelector)) {
      if (layer !== host && !hosts.has(layer) && overlaps(layer.getBoundingClientRect(), box)) return false;
    }
    for (const element of root.querySelectorAll('*')) {
      if (!(element instanceof HTMLElement) || element === host || hosts.has(element)) continue;
      const shadow = element.shadowRoot ?? openShadow(element);
      if (shadow) roots.push(shadow);
    }
  }
  return true;
}

const everydayAsks = new WeakMap<HTMLElement, () => boolean>();

// Watch only the visible ask's lifetime. Sample again at activation, before the next animation frame can catch a move.
export function watchEverydayAsk(card: HTMLElement, surface: HTMLElement, dwell: number, position: () => void) {
  const add = card.querySelector<HTMLButtonElement>('.share-confirm')!;
  let pointerReady = false;
  card.addEventListener('pointerdown', event => {
    if (event.isTrusted && event.composedPath().includes(add)) pointerReady = everydayAskReady(card);
  }, true);
  card.addEventListener('click', event => {
    if (!event.composedPath().includes(add)) return;
    if (!event.isTrusted || event.detail > 0 && !pointerReady || !everydayAskReady(card)) event.stopImmediatePropagation();
    pointerReady = false;
  }, true);
  let place = '';
  let since = 0;
  function sample(reset = false) {
    const { x, y, width, height } = card.getBoundingClientRect();
    // On screen, not merely rendered: checkVisibility doesn't test the viewport (J66/J67 review S-1).
    const onScreen = x >= -overshoot && y >= -overshoot && x + width <= innerWidth + overshoot &&
      y + height <= innerHeight + overshoot;
    const visible = width > 0 && height > 0 && onScreen && !surface.hasAttribute('data-no-room') &&
      card.checkVisibility(shown) && document.visibilityState === 'visible';
    const next = [x, y, width, height, visible].join();
    const now = performance.now();
    if (reset || next !== place) { place = next; since = now; }
    const ready = visible && now - since >= dwell;
    if (ready) add.removeAttribute('aria-disabled');
    else if (!add.hasAttribute('aria-disabled')) add.setAttribute('aria-disabled', 'true');
    return ready;
  }
  // The pill can reflow inside an unchanged card, for example when forced colours add a border.
  const previewSize = new ResizeObserver(position);
  for (const label of card.querySelectorAll('.pill-preview-label')) previewSize.observe(label);
  const placement = new MutationObserver(() => sample(true));
  placement.observe(surface, { attributes: true, attributeFilter: ['data-no-room'] });
  const visibility = () => sample(true);
  document.addEventListener('visibilitychange', visibility);
  everydayAsks.set(card, sample);
  sample();
  function watch() {
    if (card.isConnected) { sample(); requestAnimationFrame(watch); }
    else {
      previewSize.disconnect();
      placement.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    }
  }
  requestAnimationFrame(watch);
}

export function everydayAskReady(card: HTMLElement, settled = true) {
  const host = hostOf(card);
  return Boolean(host && (!settled || everydayAsks.get(card)?.()) && clearOfPageLayers(card, host));
}

// bleib's layer is the page's topmost hit at the pointer, and inside it, this control.
function topmostAt(control: HTMLElement, host: Element, event: MouseEvent) {
  const hit = (control.getRootNode() as ShadowRoot).elementFromPoint(event.clientX, event.clientY);
  return document.elementsFromPoint(event.clientX, event.clientY)[0] === host && Boolean(hit && control.contains(hit));
}

// A pointer press is judged as it goes down, against the page the person saw: the press itself can retire a tip and
// move the row before the click lands.
export function guardControl(control: HTMLElement) {
  if (!onPage) return;
  control.addEventListener('pointerdown', event => {
    const host = hostOf(control);
    if (host && event.isTrusted) pressed.set(control, clear(control, host) && topmostAt(control, host, event));
  }, true);
}

export function unobscured(control: HTMLElement, event: MouseEvent) {
  const host = onPage ? hostOf(control) : undefined;
  if (!host) return true;
  // A key press on a focused control has no pointer to test.
  if (event.detail === 0) return clear(control, host);
  const seen = pressed.get(control) === true;
  pressed.delete(control);
  return seen;
}
