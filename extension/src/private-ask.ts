import { language, loadLanguage } from './copy';
import { privateAskPort, privateNotice, privateSettle, type FromFrame, type Notice, type ToFrame } from './private-ask-view';
import { watchAccent } from './ui/appearance';

// bleib's own frame for the private ask, on the AI's page (or, as a safe fallback, bleib's own small window). Its words
// come from the worker over extension messaging only: never from the page, never through postMessage. One tap on Share
// is the consent (founder, 30 Nov), so Share counts only as the person's own press:
// - a trusted pointer press that went down on Share, or Return or Space on Share once the person's own Tab brought the
//   keyboard here (a page can focus this frame, but it can't send a trusted Tab or press);
// - not for privateSettle after the ask appears or is shown again;
// - in Chrome, only while IntersectionObserver v2 says Share is visible: nothing over it, not transparent, not filtered,
//   not transformed; the worker also asks the content script whether the frame moved.
// A refused press does nothing but show the ask again.

const windowed = new URLSearchParams(location.search).has('window');
document.body.classList.toggle('private-window', windowed);
const stopWatchingAccent = watchAccent(accent => { document.documentElement.dataset.accent = accent; });
addEventListener('pagehide', stopWatchingAccent, { once: true });
// Opened on its own (not in a page, not as bleib's window) it shows nothing and connects to nothing.
const framed = window.top !== window;
const send = (message: FromFrame) => { try { port?.postMessage(message); } catch { /* the ask is gone */ } };
const port = framed || windowed ? chrome.runtime.connect({ name: privateAskPort }) : undefined;

let notice: Notice | undefined;
let shownAt = Infinity;
// Chrome's IntersectionObserver v2; Firefox has no isVisible, and the worker asks the content script instead.
let visibleSince = Infinity;
let trackable = true;
let pressedOk = false;
let keyArmed = false;
let focusedAt = Infinity;

const now = () => performance.now();
const ready = () => now() - Math.max(shownAt, trackable ? visibleSince : shownAt) >= privateSettle;

// The notice's drawn height, so the page's stand-in is never shorter than what bleib draws here (0.9.11 P2: on Claude
// the frame clipped the notice's bottom corners). A Private pill never wraps, so the height says nothing about its words.
let reportedHeight = 0;
const sized = new ResizeObserver(entries => {
  const height = Math.ceil(entries.at(-1)?.borderBoxSize?.[0]?.blockSize ?? 0);
  if (height && height !== reportedHeight) { reportedHeight = height; send({ type: 'size', height }); }
});

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const visible = (entry as IntersectionObserverEntry & { isVisible?: boolean }).isVisible;
    if (visible === undefined) { trackable = false; continue; }
    if (!visible) visibleSince = Infinity;
    else if (visibleSince === Infinity) visibleSince = now();
  }
}, { threshold: [1], trackVisibility: true, delay: 100 } as IntersectionObserverInit);

// The notice glides in as every notice does; the wait starts once it has arrived.
function arrive(root: HTMLElement, again: boolean) {
  // The wait starts again; what IntersectionObserver v2 last said still holds until it says otherwise.
  shownAt = Infinity;
  pressedOk = false;
  const settle = () => { shownAt = now(); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { settle(); return; }
  root.classList.remove('arrive');
  if (again) void root.offsetWidth;
  root.classList.add('arrive');
  root.addEventListener('animationend', settle, { once: true });
  setTimeout(() => { if (shownAt === Infinity) settle(); }, 1000);
}

function show(message: Extract<ToFrame, { type: 'view' }>) {
  const previous = notice;
  notice = privateNotice(message.view);
  const { root, share, removes } = notice;
  for (const [index, remove] of removes) remove.addEventListener('click', event => { if (event.isTrusted) send({ type: 'remove', index }); });
  share.addEventListener('pointerdown', event => { pressedOk = event.isTrusted && event.isPrimary && ready(); }, true);
  share.addEventListener('focus', () => { focusedAt = now(); });
  share.addEventListener('blur', () => { focusedAt = Infinity; });
  share.addEventListener('click', event => {
    const keyboard = event.detail === 0;
    const pointer = !keyboard && pressedOk;
    pressedOk = false;
    if (!event.isTrusted || message.view.state !== 'ask') return;
    const keyed = keyboard && keyArmed && now() - focusedAt >= privateSettle && ready();
    if (!pointer && !keyed) { refuse(); return; }
    const box = share.getBoundingClientRect();
    send({ type: 'share', keyboard, button: { x: box.x, y: box.y, width: box.width, height: box.height } });
  });
  const focused = previous?.root.contains(document.activeElement);
  document.body.replaceChildren(root);
  sized.disconnect();
  if (!windowed) sized.observe(root);
  observer.disconnect();
  observer.observe(share);
  // It glides in once; the done words and a pill taken out change it in place.
  if (!previous && message.view.state === 'ask') arrive(root, false);
  else if (!previous) shownAt = now();
  if (focused) (root.querySelector<HTMLElement>('.pill-remove') ?? share).focus();
}

// A press before the ask settled, or covered: the ask shows itself again and waits.
function refuse() {
  if (notice) arrive(notice.root, true);
}

port?.onMessage.addListener((message: ToFrame) => {
  if (message.type === 'view') show(message);
  else if (message.type === 'reask') refuse();
  else if (message.type === 'armed' && notice) {
    keyArmed = true;
    notice.share.focus();
  }
});
port?.onDisconnect.addListener(() => {
  notice = undefined;
  observer.disconnect();
  sized.disconnect();
  document.body.replaceChildren();
});

document.addEventListener('keydown', event => {
  if (!event.isTrusted) return;
  if (event.key === 'Escape') { event.preventDefault(); send({ type: 'dismiss' }); return; }
  if (event.key === 'Tab') {
    // The person's own Tab moves through bleib's controls, and past either end back to their message.
    keyArmed = true;
    const controls = [...document.querySelectorAll<HTMLElement>('button:not(:disabled), summary')].filter(control =>
      control.checkVisibility({ visibilityProperty: true }));
    const at = controls.indexOf(document.activeElement as HTMLElement);
    if (!windowed && (event.shiftKey ? at <= 0 : at === controls.length - 1)) {
      event.preventDefault();
      send({ type: 'leave', back: event.shiftKey });
    }
    return;
  }
  // Typing meant for the message never presses Share.
  if (!['Enter', ' ', 'Shift'].includes(event.key)) keyArmed = false;
}, true);
// A press on bleib's frame leaves the caret in the person's message, as a press on every bleib control at the composer
// does (journey B P0-3); the keyboard reaches the frame by Tab.
if (!windowed) document.addEventListener('mousedown', event => { if ((event.target as Element | null)?.closest?.('button')) event.preventDefault(); }, true);
// A focus the page moves here arms nothing: only the person's Tab, here or at their message, does.
addEventListener('blur', () => { keyArmed = false; });

// bleib's Language setting, not the browser's (LOOPFIX 8): read before the worker sends the ask.
void loadLanguage().then(() => {
  document.documentElement.lang = language;
  send({ type: 'ready' });
});
