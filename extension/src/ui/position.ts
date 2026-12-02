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

export function composerFrame(editor: HTMLElement) {
  return editor.closest<HTMLElement>('form[data-type="unified-composer"], fieldset, rich-textarea') ?? editor;
}

export function composerAnchor(banner: HTMLElement, placeNotice: (bounds?: DOMRect) => void) {
  // A local proxy keeps both sides of the CSS anchor in the same shadow tree.
  const proxy = element('div', '', 'composer-anchor');
  proxy.setAttribute('aria-hidden', 'true');
  let anchor: HTMLElement | undefined;
  let attachBanner = false;
  const observer = new ResizeObserver(() => place(anchor, attachBanner));
  function place(frame: HTMLElement | undefined, attach: boolean) {
    if (anchor !== frame) {
      observer.disconnect();
      if (frame) observer.observe(frame);
      anchor = frame;
    }
    const bounds = frame?.getBoundingClientRect();
    attachBanner = attach;
    const active = attach && Boolean(bounds?.width && bounds.height);
    banner.toggleAttribute('data-composer-attached', active);
    proxy.hidden = !active;
    banner.removeAttribute('data-no-room');
    if (!active || !bounds) {
      banner.style.removeProperty('--anchor-block');
      banner.style.removeProperty('--anchor-inline');
      placeNotice(bounds);
      return;
    }
    const gap = parseFloat(getComputedStyle(banner).scrollMargin);
    const bottom = innerHeight - bounds.top + gap;
    banner.toggleAttribute('data-no-room', bounds.top <= gap || bounds.top >= innerHeight);
    setPoint(proxy, bounds.top, bounds.left);
    banner.style.setProperty('--composer-bottom', bottom + 'px');
    banner.style.setProperty('--composer-width', bounds.width + 'px');
    banner.style.setProperty('--anchor-inline', bounds.left + 'px');
    placeNotice(bounds);
  }
  return { proxy, place, disconnect: () => observer.disconnect() };
}

export function placeDraftNotice(region: HTMLElement, frame?: DOMRect, prompt?: HTMLElement) {
  const gap = parseFloat(getComputedStyle(region).scrollMargin) || 0;
  const above = Math.min(frame?.top ?? 0, prompt?.getBoundingClientRect().top ?? innerHeight);
  const available = above - 2 * gap;
  const left = Math.max(0, frame?.left ?? 0);
  const right = Math.min(innerWidth, frame?.right ?? 0);
  const toggle = region.querySelector<HTMLElement>('.automatic-add-toggle');
  const minTarget = toggle?.offsetHeight ?? 0;
  const noRoom = !frame?.height || frame.top >= innerHeight || available <= 0 || available < minTarget || right - left <= 0;
  region.toggleAttribute('data-no-room', noRoom);
  region.removeAttribute('data-ask-has-priority');
  if (noRoom) return;
  region.style.setProperty('--composer-bottom', innerHeight - above + gap + 'px');
  region.style.setProperty('--composer-width', right - left + 'px');
  region.style.setProperty('--composer-right', innerWidth - right + 'px');
  region.style.setProperty('--anchor-inline', left + 'px');
}

export function leaveRoomForAsk(tells: HTMLElement, ask?: HTMLElement) {
  const notice = tells.firstElementChild?.getBoundingClientRect();
  const bounds = ask?.getBoundingClientRect();
  const obstructed = notice && bounds && bounds.width > 0 && bounds.height > 0 &&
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
