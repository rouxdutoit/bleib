import { element } from './elements';

function setPoint(control: HTMLElement, block: number, inline: number) {
  control.style.setProperty('--anchor-block', block + 'px');
  control.style.setProperty('--anchor-inline', inline + 'px');
}

export function placePopover(popover: HTMLElement, anchor: HTMLElement) {
  const target = anchor.getBoundingClientRect();
  const bounds = popover.getBoundingClientRect();
  const gutter = parseFloat(getComputedStyle(popover).scrollMargin) || 0;
  const top = target.bottom + bounds.height + gutter <= innerHeight ? target.bottom + gutter : target.top - bounds.height - gutter;
  setPoint(popover, Math.max(gutter, top), Math.max(gutter, Math.min(target.right - bounds.width, innerWidth - bounds.width - gutter)));
}

export function composerFrame(editor: HTMLElement) {
  return editor.closest<HTMLElement>('form[data-type="unified-composer"], fieldset, rich-textarea') ?? editor;
}

export function composerAnchor(banner: HTMLElement) {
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
    banner.toggleAttribute('data-composer-attached', active);
    proxy.hidden = !active;
    banner.removeAttribute('data-no-room');
    if (!active || !bounds) {
      banner.style.removeProperty('--anchor-block');
      banner.style.removeProperty('--anchor-inline');
      return;
    }
    const gap = parseFloat(getComputedStyle(banner).scrollMargin);
    const bottom = innerHeight - bounds.top + gap;
    banner.toggleAttribute('data-no-room', bounds.top <= gap || bounds.top >= innerHeight);
    setPoint(proxy, bounds.top, bounds.left);
    banner.style.setProperty('--composer-bottom', bottom + 'px');
    banner.style.setProperty('--composer-width', bounds.width + 'px');
    banner.style.setProperty('--anchor-inline', bounds.left + 'px');
  }
  return { proxy, place, disconnect: () => observer.disconnect() };
}

export function placeComposerChip(chip: HTMLElement, home: ShadowRoot, editor?: HTMLElement, ask?: HTMLElement) {
  const bounds = editor && composerFrame(editor).getBoundingClientRect();
  const visible = Boolean(bounds && bounds.bottom > 0 && bounds.top < innerHeight);
  const parent = visible && ask ? ask : home;
  if (chip.parentNode !== parent) {
    if (parent === ask) ask.querySelector(':scope > .chat-title')?.after(chip);
    else parent.append(chip);
  }
  chip.hidden = !visible;
  if (!visible || !bounds || ask) return;
  const frame = chip.getBoundingClientRect();
  setPoint(chip, Math.max(0, bounds.top - frame.height), Math.max(0, Math.min(bounds.left, innerWidth - frame.width)));
}

export function leaveRoomForAsk(tells: HTMLElement, ask?: HTMLElement, chip?: HTMLElement) {
  const notice = tells.firstElementChild?.getBoundingClientRect();
  const obstructed = notice && [ask, chip].some(node => {
    if (!node || getComputedStyle(node).visibility !== 'visible') return false;
    const bounds = node.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.top < notice.bottom && bounds.bottom > notice.top &&
      bounds.left < notice.right && bounds.right > notice.left;
  });
  tells.toggleAttribute('data-ask-has-priority', Boolean(obstructed));
}

export function duration(node: HTMLElement, token: '--notification-time' | '--typeahead-time' | '--busy-delay') {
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
