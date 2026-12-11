import type { SuggestedPill } from './messages';
import { privateAskPage, privateNotice, privateSettle, type ButtonBox, type FrameView } from './private-ask-view';
import { clearOfPageLayers } from './ui/click-guard';
import { holdHeight } from './ui/position';

// The content script's part of the private ask: bleib's frame, docked at the composer like every ask, over an unseen
// stand-in sized from public copy and a fixed allowance per sealed pill. The frame reports only its single band's
// height. The page never gets the words: they reach the frame from
// the worker. This side only watches where the frame sits, and answers the worker's one question before a share: has the
// frame sat still, and is the whole notice drawn as bleib drew it, with nothing over it?

export type FrameCheck = { steady: boolean; clear: boolean; drawn: boolean };

// A frame that the page has made see-through, filtered, clipped, masked, blended or transformed (other than moved) on
// its way to the screen. Chrome also reports this from inside the frame (IntersectionObserver v2).
function tampered(node: Element) {
  const look = getComputedStyle(node);
  const transform = look.transform;
  const moved = transform === 'none' || /^matrix\(1, 0, 0, 1, [^,]+, [^,]+\)$/u.test(transform);
  return look.opacity !== '1' || look.filter !== 'none' || look.visibility !== 'visible' || !moved ||
    look.clipPath !== 'none' || look.mixBlendMode !== 'normal' || (look.maskImage || 'none') !== 'none' ||
    look.translate !== 'none' && look.translate !== '0px' || look.scale !== 'none' || look.rotate !== 'none' ||
    look.contentVisibility === 'hidden';
}

// Every box between the frame and the page's root, across bleib's closed shadow root to its popover host.
function lineage(frame: HTMLElement) {
  const nodes: Element[] = [];
  for (let node: Node | null = frame; node; ) {
    if (node instanceof Element) nodes.push(node);
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }
  return nodes;
}

export function privateAskNonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function frameAddress(address: string | undefined, nonce: string) {
  const own = new URL(chrome.runtime.getURL(privateAskPage));
  const supplied = address ? new URL(address) : own;
  const url = supplied.protocol === own.protocol && supplied.pathname === own.pathname && !supplied.search && !supplied.hash ? supplied : own;
  url.hash = nonce;
  return url.href;
}

export function privateAskFrame(pills: SuggestedPill[], provider: string, address: string | undefined, nonce: string, labels: (item: SuggestedPill) => { kind: string; text: string },
  gone: () => void, save?: true) {
  const card = document.createElement('div');
  // An ask at the composer like any other (positioning, Tab, Escape), drawn by bleib's frame.
  card.className = 'private-ask chat-card chat-add';
  card.dataset.ui = 'private-ask';
  let shown = pills;
  let state: FrameView['state'] = 'ask';
  const replica = () => privateNotice({ state, provider, save, pills: shown.map(item => item.privateDetail
    ? { index: item.index, kind: 'private', text: '', private: true } : { index: item.index, ...labels(item) }) }, true).root;
  let stand = replica();
  // The stand-in follows the frame: the done words, a pill taken out.
  const redraw = () => {
    const next = replica();
    stand.replaceWith(next);
    stand = next;
  };
  const frame = document.createElement('iframe');
  frame.className = 'private-ask-frame';
  frame.title = 'bleib';
  frame.src = frameAddress(address, nonce);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('allowtransparency', 'true');
  card.append(stand, frame);

  // Where the frame sits, once a frame, and since when.
  let place = '';
  let since = Infinity;
  let watching = true;
  let away = 0;
  const box = () => { const rect = frame.getBoundingClientRect(); return [rect.left, rect.top, rect.width, rect.height].join(); };
  function watch() {
    if (!watching) return;
    if (!card.isConnected) {
      // Moving to the tells keeps it on the page; gone for a few frames, it was taken away.
      if (++away > 3) { watching = false; gone(); return; }
    } else {
      away = 0;
      const next = box();
      if (next !== place) { place = next; since = performance.now(); }
    }
    requestAnimationFrame(watch);
  }
  requestAnimationFrame(watch);

  function raise(host: HTMLElement) {
    since = performance.now();
    try {
      if (host.matches(':popover-open')) host.hidePopover();
      host.popover = 'manual';
      host.showPopover();
    } catch { /* The press check requires an open popover. */ }
  }

  function check(button: ButtonBox | undefined): FrameCheck {
    const root = frame.getRootNode();
    if (!card.isConnected || !(root instanceof ShadowRoot)) return { steady: false, clear: false, drawn: false };
    const { host } = root;
    if (host instanceof HTMLElement && !host.matches(':popover-open')) {
      raise(host);
      return { steady: false, clear: false, drawn: false };
    }
    const now = box();
    if (now !== place) { place = now; since = performance.now(); }
    const steady = performance.now() - since >= privateSettle;
    const rect = frame.getBoundingClientRect();
    // Share's centre, on the page: the topmost thing there must be bleib's layer, and inside it this frame.
    const point = button && { x: rect.left + button.x + button.width / 2, y: rect.top + button.y + button.height / 2 };
    const topmost = Boolean(point && document.elementsFromPoint(point.x, point.y)[0] === host &&
      root.elementsFromPoint(point.x, point.y)[0] === frame);
    const clear = topmost && clearOfPageLayers(frame, host);
    const drawn = !lineage(frame).some(tampered);
    return { steady, clear, drawn };
  }

  return {
    card,
    frame,
    check,
    raise,
    done() { state = 'done'; redraw(); },
    removed(index: number) { shown = shown.filter(item => item.index !== index); redraw(); },
    // An in-place move retains the paired document. A move that reloads registers a new fragment first.
    async moveTo(parent: HTMLElement, register: () => Promise<string | undefined>) {
      const move = (parent as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void }).moveBefore;
      if (move) { try { move.call(parent, card, null); return true; } catch { /* moved the plain way below */ } }
      const fresh = await register();
      if (!fresh || !card.isConnected) return false;
      const url = new URL(frame.src);
      url.hash = fresh;
      card.remove();
      frame.src = url.href;
      parent.append(card);
      return true;
    },
    // The height bleib's frame drew its notice at: the stand-in never leaves the frame shorter than that.
    fit(height: number) { holdHeight(card, height); },
    focus() { frame.focus(); },
    stop() { watching = false; },
    // A fresh document is needed even if only the fragment changed.
    retry(fresh: string) {
      frame.remove();
      frame.src = frameAddress(undefined, fresh);
      card.append(frame);
    },
  };
}
