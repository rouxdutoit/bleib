import type { Site } from '../providers';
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

// Gemini's Stop can replace Send while the rounded field still surrounds the inset rich-textarea.
export function composerFrame(editor: HTMLElement, send: string, site?: Site) {
  const known = editor.closest<HTMLElement>('form[data-type="unified-composer"], fieldset');
  if (known) return known;
  const rich = editor.closest<HTMLElement>('rich-textarea');
  const start = site === 'gemini' && rich ? rich : editor.parentElement;
  let withSend: HTMLElement | undefined;
  for (let node = start; node && node !== document.body; node = node.parentElement) {
    if (node.getBoundingClientRect().height > innerHeight / 2) break;
    const style = getComputedStyle(node);
    if (!drawn(style)) continue;
    if (site === 'gemini' && parseFloat(style.borderStartStartRadius) > 0) return node;
    if (!withSend && node.querySelector(send)) {
      if (site !== 'gemini') return node;
      withSend = node;
    }
  }
  return withSend ?? rich ?? editor;
}

function drawn(style: CSSStyleDeclaration) {
  return parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)';
}

// Prefer the band above the composer. If a provider control reserves it, try the band below.
export function composerAnchor(surface: HTMLElement, ...tells: HTMLElement[]) {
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
    const rect = frame?.getBoundingClientRect();
    const bounds = rect?.width && rect.height ? rect : undefined;
    // While bleib asks an AI, its status card keeps one place: an AI hiding or redrawing its composer mid-answer
    // (ChatGPT while Thinking) never drops the card to a corner (0.10.3, founder review).
    if (!bounds && surface.hasAttribute('data-composer-attached') && surface.querySelector(':scope > .import-ask')) return;
    proxy.hidden = !bounds;
    if (bounds) setPoint(proxy, bounds.top, bounds.left);
    const dock = attach(surface, bounds, frame);
    const ask = dock && surface.querySelector<HTMLElement>(':scope > .chat-card:not(.tour-card)');
    const height = ask ? ask.getBoundingClientRect().height : 0;
    for (const tell of tells) attach(tell, bounds, frame, height && dock ? { dock, height } : undefined);
  }
  return { proxy, place, disconnect: () => observer.disconnect() };
}

type Dock = 'above' | 'below';
type Stack = { dock: Dock; height: number };

function attach(surface: HTMLElement, bounds?: DOMRect, composer?: HTMLElement, ask?: Stack) {
  surface.toggleAttribute('data-composer-attached', Boolean(bounds));
  if (!bounds || !composer) {
    surface.removeAttribute('data-no-room');
    surface.removeAttribute('data-dock');
    surface.removeAttribute('data-content-width');
    surface.removeAttribute('dir');
    for (const property of ['--anchor-block', '--composer-inline', '--composer-width', '--ask-height']) surface.style.removeProperty(property);
    return;
  }
  const contentWidth = surface.matches('.chat-tells') ||
    Boolean(surface.querySelector(':scope > :is(.chat-suggestion:not(.tour-card), .import-ask, .private-ask)'));
  surface.toggleAttribute('data-content-width', contentWidth);
  // Apply the composer's direction and cap before testing the candidate bands.
  const rtl = getComputedStyle(composer).direction === 'rtl';
  surface.dir = rtl ? 'rtl' : 'ltr';
  surface.style.setProperty('--composer-width', bounds.width + 'px');
  const style = getComputedStyle(surface);
  const gap = parseFloat(style.scrollMargin);
  surface.style.setProperty('--composer-bottom', (innerHeight - bounds.top + gap) + 'px');
  surface.style.setProperty('--anchor-block', (bounds.bottom + gap) + 'px');
  surface.style.setProperty('--composer-inline', (rtl ? innerWidth - bounds.right : bounds.left) + 'px');
  const dock = availableDock(bounds, surface, composer, gap, style, ask);
  if (dock === 'below') surface.dataset.dock = dock;
  else surface.removeAttribute('data-dock');
  surface.toggleAttribute('data-no-room', !dock);
  surface.style.setProperty('--ask-height', ask && ask.dock === dock ? (ask.height + gap) + 'px' : '0px');
  return dock;
}

function availableDock(frame: DOMRect, surface: HTMLElement, composer: HTMLElement, gap: number, style: CSSStyleDeclaration, ask?: Stack): Dock | undefined {
  if (frame.bottom <= 0 || frame.top >= innerHeight || clippedHeading(surface)) return;
  // The available viewport can cap the layer before this measurement. Its overflowing content still needs its whole
  // height; reading only the capped box would mistake a clipped preview for a card that fits.
  const bounds = surface.getBoundingClientRect();
  const automatic = surface.querySelector<HTMLElement>(':scope > .automatic-add-notice');
  const toggle = automatic?.querySelector<HTMLElement>(':scope > .automatic-add-toggle');
  const collapsed = toggle?.getAttribute('aria-expanded') === 'false';
  const content = surface.querySelector<HTMLElement>(':scope > .bleib-card, .automatic-add-details > .bleib-card');
  const height = collapsed ? toggle.getBoundingClientRect().height
    : Math.max(pixels(style.getPropertyValue('--chat-ask-height')), bounds.height, surface.scrollHeight, content?.scrollHeight ?? 0);
  const compact = surface.matches('.composer-no-room');
  const card = compact || surface.hasAttribute('data-content-width') ? bounds : frame;
  const { left, right } = collapsed ? toggle.getBoundingClientRect() : card;
  // Some composers overshoot the viewport by a pixel or two at narrow widths, and a mark flush with their edge must
  // still show (CI: automatic tell at 360 px). The allowance is capped: a page that pushes its composer frame far
  // offscreen must not dock bleib's ask out of sight (J66/J67 review S-1).
  if (left < Math.max(-overshoot, Math.min(0, frame.left)) ||
      right > Math.min(innerWidth + overshoot, Math.max(innerWidth, frame.right))) return;
  // Keep the compact key and automatic mark in their existing band, including when the mark expands.
  const docks: Dock[] = compact && !ask ? ['above'] :
    automatic && !collapsed ? [surface.dataset.dock === 'below' ? 'below' : 'above'] :
      ask?.dock === 'below' ? ['below', 'above'] : ['above', 'below'];
  return docks.find(dock => {
    const offset = gap + (ask?.dock === dock ? ask.height + gap : 0);
    const top = dock === 'above' ? frame.top - offset - height : frame.bottom + offset;
    const bottom = top + height;
    return top >= gap && bottom <= innerHeight - gap && !providerControlIn({ top, bottom, left, right }, composer);
  });
}

// The most a composer frame may overshoot the viewport and still carry bleib's ask, in CSS pixels.
export const overshoot = 2;

export function clippedHeading(surface: HTMLElement) {
  const selector = ':scope > .chat-suggestion:not(.tour-card) :is(.chat-title-text, .chat-ask-sub), ' +
    ':scope > .private-ask :is(.private-title, .private-sub)';
  const labels = ':scope > .chat-add :is(.pill-preview-label, .compact-more summary)';
  return [...surface.querySelectorAll<HTMLElement>(selector + ', ' + labels)]
    .some(line => line.scrollWidth > line.clientWidth + 1);
}

type Area = { top: number; bottom: number; left: number; right: number };
const meets = (box: DOMRect | Area, area: Area) => box.bottom > area.top && box.top < area.bottom && box.right > area.left && box.left < area.right;

// Observed new-chat help copy, not an app action: these exact external documents may sit behind the transient card.
// Keep the exception provider-bound and semantic; navigation, button roles and other links still reserve their space.
const introHelpDocuments: Record<string, readonly string[]> = {
  'https://gemini.google.com': [
    'https://support.google.com/gemini/answer/13275745?p=temp_chats#temp_chats',
    'https://support.google.com/gemini/answer/13666746',
  ],
};

function helpCopyLink(control: HTMLElement) {
  return control instanceof HTMLAnchorElement && control.target === '_blank' &&
    control.parentElement?.matches('p:not([role])') && (control.getAttribute('role') ?? 'link') === 'link' && !control.hasAttribute('aria-haspopup') &&
    !control.closest('nav, header, footer, [role=navigation], [role=toolbar], [role=menu], button, label') &&
    Boolean(introHelpDocuments[location.origin]?.includes(control.href));
}

// ChatGPT links the display name in its new-chat greeting to Settings. The name can sit behind the ask as greeting
// copy, while links in navigation or controls and links to other destinations still reserve their space.
function newChatGreetingLink(control: HTMLElement) {
  return location.origin === 'https://chatgpt.com' && location.pathname === '/' &&
    control instanceof HTMLAnchorElement && control.origin === location.origin && control.pathname.startsWith('/settings/') &&
    control.closest('h1') && (control.getAttribute('role') ?? 'link') === 'link' && !control.hasAttribute('aria-haspopup') &&
    !control.closest('nav, header, footer, menu, button, label, [role=navigation], [role=banner], [role=contentinfo], ' +
      '[role=toolbar], [role=menu], [role=menubar], [role=menuitem], [role=button]');
}

function providerControlIn(area: Area, composer: HTMLElement) {
  const controls = 'button, a[href], input:not([type=hidden]), textarea, select, summary, ' +
    '[role=button], [role=link], [role=menuitem], [role=combobox], [role=textbox], [contenteditable=true]';
  return [...document.querySelectorAll<HTMLElement>(controls)].some(control => {
    // A passing page popover must not reposition Add underneath a cover; click guarding handles those layers.
    if (control.closest(':popover-open, dialog[open]') || !control.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height || !meets(box, area)) return false;
    if (helpCopyLink(control) || newChatGreetingLink(control)) return false;
    return !scrollsWithHistory(control, composer, area.bottom - area.top);
  });
}

function pinnedBefore(composer: HTMLElement, scroller: HTMLElement) {
  for (let node: HTMLElement | null = composer; node && node !== scroller; node = node.parentElement) {
    if (/^(sticky|fixed)$/u.test(getComputedStyle(node).position)) return true;
  }
  return false;
}

// Only a separate branch that can move clear of the ask may pass behind it. Normal-flow nodes move with their
// scroller even if offsetParent is outside it. Absolute nodes move with their containing blocks.
function scrollsWithHistory(control: HTMLElement, composer: HTMLElement, travel: number) {
  const containingBlocks: (Element | null)[] = [];
  for (let branch = control, parent = branch.parentElement; parent && parent !== document.body;
    branch = parent, parent = branch.parentElement) {
    const position = getComputedStyle(branch).position;
    if (position === 'sticky' || position === 'fixed' || branch.contains(composer) || composer.contains(branch)) return false;
    if (position === 'absolute') containingBlocks.push(branch.offsetParent);
    if (!composer.contains(parent) && parent.scrollHeight - parent.clientHeight >= travel &&
        /^(auto|scroll)$/u.test(getComputedStyle(parent).overflowY) &&
        containingBlocks.every(block => block && parent.contains(block)) &&
        (!parent.contains(composer) || pinnedBefore(composer, parent))) return true;
  }
  return false;
}

// A length token as the browser reads it on a custom property ("2.5rem", "192px"), in pixels.
function pixels(value: string) {
  const number = parseFloat(value);
  return value.trim().endsWith('rem') ? number * parseFloat(getComputedStyle(document.documentElement).fontSize) : number;
}

export function duration(node: HTMLElement, token: '--notification-time' | '--notification-tip-time' | '--typeahead-time' | '--busy-delay' | '--pill-preview-delay' | '--pill-preview-leave') {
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
