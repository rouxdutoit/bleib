import { element } from './elements';

function setPoint(control: HTMLElement, block: number, inline: number) {
  control.style.setProperty('--anchor-block', block + 'px');
  control.style.setProperty('--anchor-inline', inline + 'px');
}

export function placePopover(popover: HTMLElement, anchor: HTMLElement) {
  const target = anchor.getBoundingClientRect();
  const bounds = popover.getBoundingClientRect();
  const gutter = parseFloat(getComputedStyle(popover).scrollMargin) || 0;
  const below = target.bottom + bounds.height + gutter <= innerHeight;
  const above = target.top - bounds.height - gutter >= 0;
  const top = (popover.matches('.opens-up') ? !above && below : below) ? target.bottom + gutter : target.top - bounds.height - gutter;
  const inline = popover.matches('.menu-items') ? target.left : target.right - bounds.width;
  setPoint(popover, Math.max(gutter, top), Math.max(gutter, Math.min(inline, innerWidth - bounds.width - gutter)));
}

// The composer's drawn frame, which bleib's ask docks to. Gemini draws its rounded frame around rich-textarea and its
// Send button together, so the closest drawn box that also holds Send is the frame (real-site finding 22: the ask sat
// 11 px into Gemini's frame when it docked to rich-textarea).
export function composerFrame(editor: HTMLElement, send: string) {
  const known = editor.closest<HTMLElement>('form[data-type="unified-composer"], fieldset');
  if (known) return known;
  for (let node = editor.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.getBoundingClientRect().height > innerHeight / 2) break;
    if (node.querySelector(send) && drawn(node)) return node;
  }
  return editor.closest<HTMLElement>('rich-textarea') ?? editor;
}

function drawn(node: HTMLElement) {
  const style = getComputedStyle(node);
  return parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)';
}

// Docks each surface to the composer's top edge, `--chat-anchor-gap` above its frame: the ask and, in its place, the
// Added and Saved tells.
export function composerAnchor(...surfaces: HTMLElement[]) {
  // A local proxy keeps both sides of the CSS anchor in the same shadow tree.
  const proxy = element('div', '', 'composer-anchor');
  proxy.setAttribute('aria-hidden', 'true');
  let anchor: HTMLElement | undefined;
  const observer = new ResizeObserver(() => place(anchor));
  function place(frame?: HTMLElement) {
    if (anchor !== frame) {
      observer.disconnect();
      if (frame) observer.observe(frame);
      anchor = frame;
    }
    const bounds = frame?.getBoundingClientRect();
    const active = Boolean(bounds?.width && bounds.height);
    proxy.hidden = !active;
    if (active && bounds) setPoint(proxy, bounds.top, bounds.left);
    const dock = active && bounds ? freeDock(bounds, surfaces[0]!) : undefined;
    for (const surface of surfaces) attach(surface, active ? bounds : undefined, dock);
  }
  return { proxy, place, disconnect: () => observer.disconnect() };
}

type Dock = { side: 'below'; top: number } | { side: 'above'; bottom: number };

function attach(surface: HTMLElement, bounds: DOMRect | undefined, dock: Dock | undefined) {
  surface.toggleAttribute('data-composer-attached', Boolean(bounds));
  surface.removeAttribute('data-no-room');
  if (dock) surface.dataset.dock = dock.side;
  else surface.removeAttribute('data-dock');
  if (!bounds) {
    for (const property of ['--anchor-block', '--anchor-inline', '--composer-inline', '--dock-top']) surface.style.removeProperty(property);
    return;
  }
  const gap = parseFloat(getComputedStyle(surface).scrollMargin);
  surface.toggleAttribute('data-no-room', bounds.top <= gap || bounds.top >= innerHeight);
  surface.style.setProperty('--composer-bottom', (dock?.side === 'above' ? dock.bottom : innerHeight - bounds.top + gap) + 'px');
  surface.style.setProperty('--dock-top', (dock?.side === 'below' ? dock.top : 0) + 'px');
  surface.style.setProperty('--composer-width', bounds.width + 'px');
  surface.style.setProperty('--anchor-inline', bounds.left + 'px');
  surface.style.setProperty('--composer-inline', bounds.left + 'px');
}

// The AI's greeting, and the line under it, often fill the band just above an empty composer ("Ready when you are.",
// ChatGPT's "This chat can reference memory…"). The ask never covers that text and never hides
// what Add adds, so it docks in free room instead: below the composer, then above the greeting. Every line
// of the page's own text counts, not only headings; a conversation that scrolls under the composer doesn't.
function freeDock(frame: DOMRect, surface: HTMLElement): Dock | undefined {
  const style = getComputedStyle(surface);
  const gap = parseFloat(style.scrollMargin);
  const height = Math.max(pixels(style.getPropertyValue('--chat-ask-height')), surface.getBoundingClientRect().height);
  const lines = (top: number, bottom: number) => pageText({ top, bottom, left: frame.left, right: frame.right });
  let taken = lines(frame.top - gap - height, frame.top - gap);
  if (!taken.length) return undefined;
  // Free room keeps a full gap from the page's own lines on both sides, never touching one (re-test of 0.9.11: on Claude's
  // incognito chat the ask docked below sat flush on "Incognito sessions stay out of your history…").
  const below = frame.bottom + gap;
  if (below + height + gap <= innerHeight && !lines(frame.bottom, below + height + gap).length) return { side: 'below', top: below };
  // Above the greeting: the top of the text block over the composer, climbed line by line until free room shows.
  for (let step = 0; step < 6 && taken.length; step++) {
    const top = Math.min(...taken.map(line => line.top));
    if (top - gap - height < gap) return undefined;
    taken = lines(top - 2 * gap - height, top - gap);
    if (!taken.length) return { side: 'above', bottom: innerHeight - top + gap };
  }
  return undefined;
}

type Area = { top: number; bottom: number; left: number; right: number };
const meets = (box: DOMRect | Area, area: Area) => box.bottom > area.top && box.top < area.bottom && box.right > area.left && box.left < area.right;

// The lines of the page's own visible text in an area. A container that scrolls (the conversation, a sidebar's list)
// and the page's open popovers and dialogs are passed over: neither is the page's greeting. Fixed and positioned parts
// of the page can sit outside their parents' boxes, so every other element is entered.
function pageText(area: Area) {
  const found: DOMRect[] = [];
  const range = document.createRange();
  const visit = (node: Element) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (!child.textContent?.trim() || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        range.selectNodeContents(child);
        for (const line of range.getClientRects()) if (line.width && line.height && meets(line, area)) found.push(line);
      } else if (child instanceof Element && !(child instanceof HTMLScriptElement || child instanceof HTMLStyleElement)) {
        // A popover or dialog the page opens over everything is passing, not its greeting: it never moves the ask (a
        // page could otherwise shift Add under a cover, loop 5 security P2-1).
        if (child.matches(':popover-open, dialog[open]')) continue;
        if (child.scrollHeight > child.clientHeight + 1 && /auto|scroll/u.test(getComputedStyle(child).overflowY)) continue;
        visit(child);
      }
    }
  };
  if (document.body) visit(document.body);
  return found;
}

// A length token as the browser reads it on a custom property ("2.5rem", "192px"), in pixels.
function pixels(value: string) {
  const number = parseFloat(value);
  return value.trim().endsWith('rem') ? number * parseFloat(getComputedStyle(document.documentElement).fontSize) : number;
}

export function leaveRoomForAsk(tells: HTMLElement, ask?: HTMLElement) {
  const bounds = ask?.getBoundingClientRect();
  const shown = Boolean(bounds && bounds.width > 0 && bounds.height > 0);
  // Docked at the composer, a tell that comes while a card still shows there (an error after Add, a tip beside Save to
  // bleib?, "Choose Pause memory" over the settings guide) sits just above it, so neither covers the other; the Added
  // tell replaces the ask in place.
  if (tells.hasAttribute('data-composer-attached')) {
    tells.toggleAttribute('data-above-ask', shown);
    tells.style.setProperty('--ask-height', shown ? `${bounds!.height}px` : '0px');
    tells.removeAttribute('data-ask-has-priority');
    return;
  }
  const notice = tells.firstElementChild?.getBoundingClientRect();
  const obstructed = notice && bounds && shown &&
    bounds.top < notice.bottom && bounds.bottom > notice.top && bounds.left < notice.right && bounds.right > notice.left;
  tells.toggleAttribute('data-ask-has-priority', Boolean(obstructed));
}

export function duration(node: HTMLElement, token: '--notification-time' | '--notification-tip-time' | '--typeahead-time' | '--busy-delay') {
  const value = getComputedStyle(node).getPropertyValue(token).trim();
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
}

export function guideOutline() {
  const outline = element('div', '', 'guide-outline');
  outline.hidden = true;
  outline.setAttribute('aria-hidden', 'true');
  return outline;
}

export function placeGuideOutline(outline: HTMLElement, target?: HTMLElement) {
  outline.hidden = !target;
  if (!target) return;
  const bounds = target.getBoundingClientRect();
  outline.hidden = bounds.bottom < 0 || bounds.top > innerHeight;
  setPoint(outline, bounds.top, bounds.left);
  outline.style.setProperty('--guide-block', bounds.height + 'px');
  outline.style.setProperty('--guide-inline', bounds.width + 'px');
}

// A measured height a box must keep at least, such as the height bleib's private frame drew its notice at.
export function holdHeight(node: HTMLElement, height: number) {
  node.style.setProperty('--held-height', `${Math.min(Math.max(Math.ceil(height), 0), 800)}px`);
}
