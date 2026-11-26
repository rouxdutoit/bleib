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

export function placeComposerBanner(banner: HTMLElement, editor?: HTMLElement) {
  banner.style.removeProperty('--anchor-block');
  banner.style.removeProperty('--anchor-inline');
  banner.removeAttribute('data-no-room');
  if (!editor) return;
  const container = editor.closest('form[data-type="unified-composer"], fieldset, rich-textarea');
  const outer = container?.getBoundingClientRect();
  const composer = outer?.width && outer.height ? outer : editor.getBoundingClientRect();
  const bounds = banner.getBoundingClientRect();
  const style = getComputedStyle(banner);
  const edge = parseFloat(style.right) || 0;
  const gap = parseFloat(style.scrollMargin) || edge;
  if (!bounds.width || !bounds.height || composer.top >= innerHeight || composer.bottom <= 0) return;
  const sendButton = editor.closest('form')?.querySelector('button[type="submit"]') ??
    document.querySelector('main [data-testid="send-button"], main button[aria-label="Send message"], main #provider-send');
  const obstacles = [composer, ...(sendButton?.getClientRects().length ? [sendButton.getBoundingClientRect()] : [])];
  const end = innerWidth - bounds.width - edge;
  const trailing = Math.max(edge, Math.min(composer.right - bounds.width, end));
  const center = Math.max(edge, Math.min(composer.top, innerHeight - bounds.height - edge));
  const options = [
    [center, Math.max(...obstacles.map(rect => rect.right)) + gap],
    [Math.min(...obstacles.map(rect => rect.top)) - bounds.height - gap, trailing],
    [Math.max(...obstacles.map(rect => rect.bottom)) + gap, trailing],
    [center, Math.min(...obstacles.map(rect => rect.left)) - bounds.width - gap],
    [edge, end],
  ] as const;
  const position = options.find(([top, left]) =>
    top >= edge && left >= edge && top + bounds.height <= innerHeight - edge && left + bounds.width <= innerWidth - edge &&
    obstacles.every(rect => top >= rect.bottom || top + bounds.height <= rect.top ||
      left >= rect.right || left + bounds.width <= rect.left));
  if (position) setPoint(banner, ...position);
  else banner.setAttribute('data-no-room', '');
}

export function placeComposerChip(chip: HTMLElement, editor: HTMLElement) {
  const bounds = editor.getBoundingClientRect();
  chip.hidden = bounds.bottom <= 0 || bounds.top >= innerHeight;
  const frame = chip.getBoundingClientRect();
  setPoint(chip, Math.max(0, bounds.top - frame.height), Math.max(0, Math.min(bounds.left, innerWidth - frame.width)));
}

export function preserveHeight(node: HTMLElement) {
  node.style.setProperty('--preserved-height', node.getBoundingClientRect().height + 'px');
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
