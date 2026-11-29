// A bleib control on an AI's page acts only when the person could see it (loop 4 security P2-1). Page script can
// open its own top-layer element over bleib's, draw a decoy on it and let the click fall through (pointer-events:
// none) onto Add. As the system's own prompts are, bleib's controls stay inert while something covers them: a press
// counts only when, as the pointer went down, nothing the page opened after bleib's layer (a popover, a modal dialog,
// fullscreen) lay over the control, the page was in view, and bleib was the topmost hit at the pointer.
// The browser's own occlusion report (IntersectionObserver v2) was tried and left out: it also reports bleib's
// controls hidden under bleib's own cards and tips, so the person's real clicks would be lost.
// bleib's own pages (the window, the popup) run no page script, so the guard applies only on the web pages bleib joins,
// the AIs' pages, whose script is untrusted.
export const onPage = typeof location !== 'undefined' && /^https?:$/u.test(location.protocol);

const hosts = new Map<Element, number>();
const opened = new Map<Element, number>();
const pressed = new WeakMap<Element, boolean>();

function watchTopLayer() {
  document.addEventListener('toggle', event => {
    const target = event.target as Element;
    if (hosts.has(target)) return;
    if ((event as ToggleEvent).newState === 'open') opened.set(target, performance.now());
    else opened.delete(target);
  }, true);
}

// bleib's own popover layer; its controls are judged against what the page opened after it.
export function guardHost(host: HTMLElement) {
  if (!onPage) return;
  if (!hosts.size) watchTopLayer();
  hosts.set(host, performance.now());
}

const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const hostOf = (control: HTMLElement) => {
  const root = control.getRootNode();
  return root instanceof ShadowRoot && hosts.has(root.host) ? root.host : undefined;
};

// Nothing the page opened after bleib's layer lies over the control, and the page is in view.
function clear(control: HTMLElement, host: Element) {
  if (document.visibilityState !== 'visible' || document.fullscreenElement && document.fullscreenElement !== host) return false;
  const since = hosts.get(host) ?? 0;
  const box = control.getBoundingClientRect();
  for (const [layer, at] of opened) {
    if (!layer.isConnected) opened.delete(layer);
    else if (at > since && layer.matches(':popover-open, dialog:modal') && overlaps(layer.getBoundingClientRect(), box)) return false;
  }
  return true;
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
