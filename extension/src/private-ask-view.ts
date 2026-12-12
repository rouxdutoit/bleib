import { copy, language } from './copy';
import { kindLabels } from './owner-copy';
import { compactLabel } from './short-label';
import { compactPills } from './ui/compact-pills';
import { element } from './ui/elements';
import { pillPreview } from './ui/pill-preview';
import { crossGlyph, drawTick, mark, materialSymbol } from './ui/icons';

// The private ask (founder, 30 Nov; site/src/components/BleibCard.astro, `private`): the approval notice, drawn in
// bleib's own frame so the AI's page never holds a Private detail's words. The content script draws the same notice
// with the words left out, unseen. Both render one fixed-height pill band.

export const privateAskPort = 'private-ask';
export const privateAskPage = 'private-ask.html';
// Share takes no press for this long after the ask appears, moves or is shown again (clickjacking, brief item 4).
export const privateSettle = 400;

export type FramePill = { index: number; kind: string; text: string; slot?: string; private?: true; category?: string };
export type FrameView = { state: 'ask' | 'done'; provider: string; pills: FramePill[]; save?: true; rtl?: boolean };
export type ButtonBox = { x: number; y: number; width: number; height: number };

// What the frame tells the worker, and what the worker tells it.
export type FromFrame = { type: 'ready' } | { type: 'size'; height: number } | { type: 'share'; keyboard: boolean; button: ButtonBox } |
  { type: 'remove'; index: number } | { type: 'dismiss' } | { type: 'leave'; back: boolean };
export type ToFrame = { type: 'view'; view: FrameView } | { type: 'reask' } | { type: 'armed' } | { type: 'window' };

const categoryLabel = (category: string | undefined) => {
  const known = category && Object.hasOwn(kindLabels, category) ? category as keyof typeof kindLabels : 'private';
  return kindLabels[known][language === 'de' ? 1 : 0];
};

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') {
  return element(tag, text, className);
}

// Measure only inside the sealed frame. The outer pill keeps its fixed width regardless of these words.
function fitPrivateLabel(root: HTMLElement, pill: HTMLElement, label: HTMLElement, full: string, category: string) {
  const observer = new ResizeObserver(() => {
    if (!pill.isConnected) { observer.disconnect(); return; }
    label.textContent = full;
    if (label.scrollWidth > label.clientWidth) label.textContent = category;
    label.closest('button')?.setAttribute('aria-label', label.textContent);
  });
  observer.observe(root);
  observer.observe(pill);
}

export type Notice = { root: HTMLElement; share: HTMLButtonElement; removes: Map<number, HTMLButtonElement> };

// The notice itself. `replica` leaves out every Private detail's category and words and every control's action: it is
// the content script's unseen stand-in that sizes the frame.
export function privateNotice(view: FrameView, replica = false): Notice {
  const done = view.state === 'done';
  const title = view.save ? copy.saveTitle : done ? copy.added : copy.privateAsk.title(view.provider);
  const root = node('section', 'private-notice');
  root.dataset.ui = 'private-notice';
  root.dataset.state = view.state;
  root.toggleAttribute('data-save', Boolean(view.save));
  if (!replica) {
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', title);
  }
  const head = node('div', 'private-head');
  const tile = node('span', 'private-tile');
  tile.append(mark());
  const share = node('button', 'private-share');
  share.type = 'button';
  if (done) {
    // After the tap: the same white capsule, keeping its width, with the drawn tick.
    share.append(node('span', 'private-share-label', copy.privateAsk.share), drawTick());
    share.classList.add('done');
    share.disabled = true;
    share.setAttribute('aria-hidden', 'true');
  } else share.textContent = view.save ? copy.save : copy.privateAsk.share;
  head.append(tile, node('h2', 'private-title', title), share,
    node('p', 'private-sub', done ? copy.privateAsk.once : copy.privateAsk.needsOk));
  const pills = node('ul', 'private-pills');
  const removes = new Map<number, HTMLButtonElement>();
  // Show the lock first even if only the first chips fit at narrow widths.
  for (const item of [...view.pills].sort((a, b) => Number(Boolean(b.private)) - Number(Boolean(a.private)))) {
    const pill = node('span', item.private ? 'pill private-pill' : 'pill context-pill');
    if (item.kind === 'health' || item.category === 'health') pill.dataset.privacy = 'health';
    const category = item.private && !replica ? categoryLabel(item.category) : undefined;
    const label = compactLabel(item.text, item.kind, language, item.slot, category ? item.category ?? 'private' : undefined);
    const symbol = materialSymbol(item.private ? 'lock' : label.symbol);
    symbol.classList.add('symbol');
    const name = category ? `${category}: ${item.text}` : item.text;
    const words = node('span', item.private ? 'private-words' : 'private-label', label.text);
    pill.append(symbol, words);
    if (!replica) pillPreview(pill, name);
    if (category) fitPrivateLabel(root, pill, words, label.text, category);
    const remove = node('button', 'notice-x pill-remove');
    remove.type = 'button';
    remove.append(crossGlyph());
    if (!replica) {
      remove.setAttribute('aria-label', view.save ? copy.notNow : done ? copy.undoDetail(name) : copy.removeSuggestion(name));
      removes.set(item.index, remove);
    }
    pill.append(remove);
    const row = node('li', '');
    row.append(pill);
    pills.append(row);
  }
  root.append(head, pills);
  compactPills(pills, count => language === 'de' ? `${count} weitere Angaben` : `${count} more details`);
  if (replica) {
    root.setAttribute('aria-hidden', 'true');
    root.inert = true;
  }
  return { root, share, removes };
}
