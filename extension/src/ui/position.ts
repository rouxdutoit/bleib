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
    // Measure after applying the public composer width: a previous narrow card's extra wrapping must not decide fit.
    for (const surface of surfaces) if (bounds) surface.style.setProperty('--composer-width', bounds.width + 'px');
    const fits = active && bounds && frame ? fitsAbove(bounds, surfaces[0]!, frame) : undefined;
    for (const surface of surfaces) {
      const automatic = surface.querySelector(':scope > .automatic-add-notice');
      const noticeFits = automatic && active && bounds && frame ? fitsAbove(bounds, surface, frame) : fits;
      attach(surface, active ? bounds : undefined, noticeFits);
    }
  }
  return { proxy, place, disconnect: () => observer.disconnect() };
}

function attach(surface: HTMLElement, bounds: DOMRect | undefined, fits: boolean | undefined) {
  surface.toggleAttribute('data-composer-attached', Boolean(bounds));
  surface.removeAttribute('data-no-room');
  surface.removeAttribute('data-dock');
  if (!bounds) {
    for (const property of ['--anchor-block', '--anchor-inline', '--composer-inline']) surface.style.removeProperty(property);
    return;
  }
  const gap = parseFloat(getComputedStyle(surface).scrollMargin);
  surface.toggleAttribute('data-no-room', fits === false || bounds.top <= gap || bounds.top >= innerHeight);
  surface.style.setProperty('--composer-bottom', (innerHeight - bounds.top + gap) + 'px');
  surface.style.setProperty('--composer-width', bounds.width + 'px');
  surface.style.setProperty('--anchor-inline', bounds.left + 'px');
  surface.style.setProperty('--composer-inline', bounds.left + 'px');
}

// Every attached card stays directly above its composer. A decorative greeting may pass behind this transient layer;
// a provider control may not. If this one band cannot hold the full preview, the existing Open bleib route takes over.
function fitsAbove(frame: DOMRect, surface: HTMLElement, composer: HTMLElement) {
  const style = getComputedStyle(surface);
  const gap = parseFloat(style.scrollMargin);
  // The available viewport can cap the layer before this measurement. Its overflowing content still needs its whole
  // height; reading only the capped box would mistake a clipped preview for a card that fits.
  const bounds = surface.getBoundingClientRect();
  const automatic = surface.querySelector<HTMLElement>(':scope > .automatic-add-notice');
  const toggle = automatic?.querySelector<HTMLElement>(':scope > .automatic-add-toggle');
  const collapsed = toggle?.getAttribute('aria-expanded') === 'false';
  const content = automatic?.querySelector<HTMLElement>('.automatic-add-details > .bleib-card');
  const height = collapsed ? toggle.getBoundingClientRect().height
    : Math.max(pixels(style.getPropertyValue('--chat-ask-height')), bounds.height, surface.scrollHeight, content?.scrollHeight ?? 0);
  const offset = automatic && surface.hasAttribute('data-above-ask') ? pixels(style.getPropertyValue('--ask-height')) + gap : 0;
  const bottom = frame.top - gap - offset;
  if (bottom - height < gap) return false;
  // The explicit fallback is a compact leading key. Controls at the opposite edge still block a full card, not this key.
  const width = collapsed ? toggle.getBoundingClientRect().width : surface.matches('.composer-no-room') ? bounds.width : frame.width;
  const left = collapsed ? frame.right - width : frame.left;
  return !providerControlIn({ top: bottom - height, bottom, left, right: left + width }, composer);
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
    // Historical Copy/Retry actions scroll with the conversation behind this transient layer. They are not persistent
    // composer controls; treating their entire scroll panel as a collision would suppress ordinary suggestions.
    for (let parent = control.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (!parent.contains(composer) && parent.scrollHeight > parent.clientHeight + 1 && /auto|scroll/u.test(getComputedStyle(parent).overflowY)) return false;
    }
    return true;
  });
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
