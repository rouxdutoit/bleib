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
// Added and Saved tells (real-site finding 23).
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
    const room = active && bounds ? headingRoom(bounds, surfaces[0]!) : undefined;
    for (const surface of surfaces) attach(surface, active ? bounds : undefined, room);
  }
  return { proxy, place, disconnect: () => observer.disconnect() };
}

function attach(surface: HTMLElement, bounds: DOMRect | undefined, room: number | undefined) {
  surface.toggleAttribute('data-composer-attached', Boolean(bounds));
  surface.removeAttribute('data-no-room');
  if (room === undefined) {
    surface.removeAttribute('data-compact');
    surface.style.removeProperty('--heading-room');
  } else {
    const narrowest = pixels(getComputedStyle(surface).getPropertyValue('--chat-ask-compact-min'));
    surface.dataset.compact = 'line';
    surface.style.setProperty('--heading-room', room + 'px');
    // A pill cut off at the edge is no suggestion: without room for whole pills the ask is the key and its Add.
    const pills = surface.querySelector('.chat-ask-info');
    if (room < narrowest || pills && pills.scrollWidth > pills.clientWidth + 1) surface.dataset.compact = 'key';
  }
  if (!bounds) {
    for (const property of ['--anchor-block', '--anchor-inline', '--composer-inline']) surface.style.removeProperty(property);
    return;
  }
  const gap = parseFloat(getComputedStyle(surface).scrollMargin);
  surface.toggleAttribute('data-no-room', bounds.top <= gap || bounds.top >= innerHeight);
  surface.style.setProperty('--composer-bottom', innerHeight - bounds.top + gap + 'px');
  surface.style.setProperty('--composer-width', bounds.width + 'px');
  surface.style.setProperty('--anchor-inline', bounds.left + 'px');
  surface.style.setProperty('--composer-inline', bounds.left + 'px');
}

// The AI's greeting often sits just above an empty composer ("Ready when you are."). A one-line ask docked there would
// cover it (real-site finding 22), so the ask keeps to the room between the composer's leading edge and the heading.
function headingRoom(frame: DOMRect, surface: HTMLElement) {
  const style = getComputedStyle(surface);
  const gap = parseFloat(style.scrollMargin);
  const band = { top: frame.top - gap - pixels(style.getPropertyValue('--chat-ask-height')), bottom: frame.top - gap };
  let room: number | undefined;
  const text = document.createRange();
  for (const heading of document.querySelectorAll<HTMLElement>('h1, h2, h3, [role="heading"]')) {
    // A centred heading's box runs the column's width; its words are what the ask must not cover.
    text.selectNodeContents(heading);
    const box = text.getBoundingClientRect();
    if (!box.width || box.bottom <= band.top || box.top >= band.bottom || box.right <= frame.left || box.left >= frame.right) continue;
    room = Math.min(room ?? Infinity, Math.max(0, box.left - frame.left - gap));
  }
  return room;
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
  // tell replaces the ask in place (real-site finding 23).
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
