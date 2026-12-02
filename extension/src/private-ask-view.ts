import { copy, language } from './copy';
import { kindLabels, kindSymbol } from './owner-copy';
import { shortLabel } from './short-label';
import { crossGlyph, drawTick, mark, materialSymbol } from './ui/icons';

// The private ask (founder, 30 Nov; site/src/components/BleibCard.astro, `private`): the approval notice, drawn in
// bleib's own frame so the AI's page never holds a Private detail's words. The content script draws the same notice
// with the words left out, unseen, only to give the frame its height: a Private pill always takes a row of its own and
// never wraps, so that height never depends on the words.

export const privateAskPort = 'private-ask';
export const privateAskPage = 'private-ask.html';
// Share takes no press for this long after the ask appears, moves or is shown again (clickjacking, brief item 4).
export const privateSettle = 400;

export type FramePill = { index: number; kind: string; text: string; private?: true; category?: string };
export type FrameView = { state: 'ask' | 'done'; provider: string; pills: FramePill[] };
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
  const item = document.createElement(tag);
  item.className = className;
  if (text) item.textContent = text;
  return item;
}

export type Notice = { root: HTMLElement; share: HTMLButtonElement; removes: Map<number, HTMLButtonElement> };

// The notice itself. `replica` leaves out every Private detail's category and words and every control's action: it is
// the content script's unseen stand-in that sizes the frame.
export function privateNotice(view: FrameView, replica = false): Notice {
  const done = view.state === 'done';
  const title = done ? copy.added : copy.privateAsk.title(view.provider);
  const root = node('section', 'private-notice');
  root.dataset.ui = 'private-notice';
  root.dataset.state = view.state;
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
  } else share.textContent = copy.privateAsk.share;
  head.append(tile, node('h2', 'private-title', title), share,
    node('p', 'private-sub', done ? copy.privateAsk.once : copy.privateAsk.needsOk));
  const everyday = node('ul', 'private-pills');
  const secret = node('ul', 'private-pills private-rows');
  const removes = new Map<number, HTMLButtonElement>();
  for (const item of view.pills) {
    const pill = node('span', item.private ? 'pill private-pill' : 'pill');
    if (item.kind === 'health' || item.category === 'health') pill.dataset.privacy = 'health';
    if (!item.private) pill.classList.add('context-pill');
    if (item.private) {
      const symbol = materialSymbol('lock');
      symbol.classList.add('symbol');
      pill.append(symbol, node('span', 'private-category', replica ? '' : categoryLabel(item.category)),
        node('span', 'private-words', replica ? '' : item.text));
    } else {
      const label = shortLabel(item.text, item.kind, language);
      const symbol = materialSymbol(label.symbol ?? kindSymbol('preferences'));
      symbol.classList.add('symbol');
      pill.append(symbol, node('span', 'private-label', label.text));
    }
    const remove = node('button', 'notice-x pill-remove');
    remove.type = 'button';
    remove.append(crossGlyph());
    if (!replica) {
      const name = item.private ? `${categoryLabel(item.category)}: ${item.text}` : shortLabel(item.text, item.kind, language).text;
      remove.setAttribute('aria-label', done ? copy.undoDetail(name) : copy.removeSuggestion(name));
      removes.set(item.index, remove);
    }
    pill.append(remove);
    const row = node('li', '');
    row.append(pill);
    (item.private ? secret : everyday).append(row);
  }
  root.append(head, ...[everyday, secret].filter(list => list.childElementCount));
  if (replica) {
    root.setAttribute('aria-hidden', 'true');
    root.inert = true;
  }
  return { root, share, removes };
}
