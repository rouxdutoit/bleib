import { symbolPill } from './ui/forms';
import { chatPanel as card } from './ui/layout';
import { copy, language } from './copy';
import { actions, element } from './ui/elements';
import { appendCardPill, cardPills, pillRemove } from './ui/bleib-card';
import { askButton, chatAsk } from './ui/chat-ask';
import { isSlot, slotLabels } from '../../wallet/src/slots';
import type { SuggestedPill } from './messages';
import { shortLabel, type ShortLabel } from './short-label';
import { kindLabels, kindSymbol } from './owner-copy';
import { menuButton } from './ui/menu';
import { keyLabel } from './lock-keys';

export function pill(fact: string, kind?: string, explicit?: ShortLabel) {
  const detail = explicit ?? shortLabel(fact, kind, language);
  return symbolPill(detail.text, detail.symbol);
}

export function savedCard(text: string, kind: string | undefined,
  undo?: () => Promise<void>) {
  const memory = pill(text, kind);
  if (undo) pillRemove(memory, copy.undoDetail(memory.textContent ?? text), undo);
  const shell = card(undo ? copy.savedTo : copy.alreadySaved, cardPills(memory));
  shell.classList.add('chat-saved');
  return shell;
}

type Choice = 'once' | 'private' | 'introduce';
// A Private detail goes in on the person's own press on Add (founder, 30 Nov: no passkey each time). The press must be
// the browser's trusted click on bleib's own unobscured control (button() and the click guard), and Add must have sat
// still on screen this long, so a page can't slide the ask under a click aimed at something else or flash it up just
// before one. A key sent to the composer (Tab, the add shortcut) only moves focus to Add.
export const privatePressDelay = 500;
type AddedDetail = { remove: (index: number) => boolean; receipt?: HTMLElement; firstMessage?: string; continued?: HTMLElement; extra?: HTMLElement };
type ShareHint = { shortcut?: string; privacy?: boolean; tab?: boolean };
export type AskExclusion = { type: 'not-on-site' } | { type: 'not-this-kind'; kind: string };

// A category's name and symbol as Your bleib files it; in an English menu item it is title-cased like the command.
export function categoryName(kind: string, menu = false) {
  const known = Object.hasOwn(kindLabels, kind) ? kind as keyof typeof kindLabels : 'private';
  const label = kindLabels[known][language === 'de' ? 1 : 0];
  const name = menu && language === 'en' ? label.replace(/(^|[\s-])(\p{Ll})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase()) : label;
  return { name, symbol: kindSymbol(known) };
}

// Modifier names reach aria-keyshortcuts in their spec spelling, whatever language Chrome names them in.
function shortcutKeys(shortcut: string) {
  const names: Record<string, string> = { '⌥': 'Alt', '⇧': 'Shift', '⌘': 'Meta', '⌃': 'Control', Umschalttaste: 'Shift', Umschalt: 'Shift',
    Strg: 'Control', Ctrl: 'Control', Befehl: 'Meta', Command: 'Meta', Wahltaste: 'Alt', Option: 'Alt' };
  const parts = shortcut.replaceAll(' ', '').split(/\+|(?<=[⌥⇧⌘⌃])/u).filter(Boolean);
  return parts.map(part => names[part] ?? part).join('+');
}

export function shareCard(suggestions: SuggestedPill[], first: boolean, provider: string, canIntroduce: boolean,
  add: (indices: number[], choice: Choice) => Promise<AddedDetail | undefined>, remove: (index: number) => void,
  dismiss: () => void, notify: (card: HTMLElement, keyboard: boolean) => void, exclude: (change: AskExclusion) => void) {
  const selected = new Map(suggestions.map(item => [item.index, item]));
  // Safari AutoFill: no trailing ×. Each pill's × leaves a detail out, the last one dismisses the ask, and so does Escape.
  const { row, info, addAction } = chatAsk(copy.shareTitle, undefined, dismiss);
  row.classList.add('chat-add');
  row.toggleAttribute('data-first-share', first);
  let privacyNote = '';
  const describe = () => row.setAttribute('aria-description', [copy.exactFor(provider), privacyNote,
    selected.size === 1 ? copy.removeToDismiss : ''].filter(Boolean).join(' '));
  const pills = cardPills();
  const holdsPrivate = () => [...selected.values()].some(item => item.privateDetail);
  const addOnce = askButton(copy.add, () => holdsPrivate() ? sharePrivate() : activate('once', addOnce), true);
  const always = askButton(copy.alwaysAdd, () => activate('introduce', always));
  always.title = copy.ordinaryScope(provider);
  always.setAttribute('aria-description', always.title);
  addOnce.classList.add('share-confirm');
  always.classList.add('share-always');
  info.append(pills, always);
  // L4: the ask's … menu, text-led: this site, then each category among its details. Private details have none.
  const categories = [...new Set(suggestions.flatMap(item => item.category ? [item.category] : []))];
  const more = menuButton('', [
    { label: copy.notOnSite, run: () => exclude({ type: 'not-on-site' }) },
    ...categories.map(kind => ({ label: copy.dontSuggest(categoryName(kind, true).name), run: () => exclude({ type: 'not-this-kind', kind }) })),
  ], copy.moreOptions, 'more');
  more.root.classList.add('share-more');
  addAction(more.root);
  addAction(addOnce);
  let completion: HTMLElement | undefined;
  let busy = false;

  function done({ remove, firstMessage, receipt, continued, extra }: AddedDetail, winner: HTMLButtonElement) {
    const keyboard = winner.matches(':focus-visible');
    const added = cardPills();
    for (const item of selected.values()) {
      // Details under owner approval are not echoed into the chat overlay.
      const detail = shortLabel(item.detail ?? '', item.kind, language);
      const node = pill('', item.kind, detail);
      const entry = appendCardPill(added, node);
      pillRemove(node, copy.undoDetail(detail.text), () => {
        if (!remove(item.index)) return;
        entry.remove();
        added.querySelector('button')?.focus({ preventScroll: true });
      });
    }
    const summary = winner === always ? copy.alwaysOn : firstMessage;
    completion = card(copy.added, added, ...(summary ? [element('p', summary, 'secondary')] : []),
      ...(receipt ? [receipt] : []), ...(continued ? [actions(continued)] : []), ...(extra ? [extra] : []));
    completion.querySelector('h2')?.classList.add('done');
    // AutoFill returns focus to the field after a choice: the caret goes back to the draft, and the tell's
    // undo stays one Alt+Shift+↓ away.
    notify(completion, keyboard);
  }

  function focusResult() {
    completion?.querySelector('button')?.focus({ preventScroll: true });
  }

  async function activate(choice: Choice, winner: HTMLButtonElement) {
    if (!row.isConnected || busy || completion || !selected.size || winner.hidden || winner.disabled) return;
    busy = true;
    const buttons = [always, addOnce, ...pills.querySelectorAll('button')].filter(item => item !== winner);
    for (const item of buttons) item.disabled = true;
    try {
      const result = await add([...selected.keys()], choice);
      if (result) done(result, winner);
    } finally {
      busy = false;
      for (const item of buttons) item.disabled = false;
    }
  }

  // Where Add sits and since when, watched once a frame while the ask holds a Private detail.
  let steadySince = Infinity;
  let place = '';
  let waited = 0;
  function watchPlace() {
    // It stops once the ask is answered or gone, or if it never reached the page.
    if (completion || !holdsPrivate() || !row.isConnected && (place || ++waited > 600)) return;
    if (row.isConnected) {
      const box = addOnce.getBoundingClientRect();
      const next = [box.left, box.top, box.width, box.height].join();
      if (next !== place) { place = next; steadySince = performance.now(); }
    }
    requestAnimationFrame(watchPlace);
  }
  requestAnimationFrame(watchPlace);

  function sharePrivate() {
    if (performance.now() - steadySince < privatePressDelay) return;
    return activate('private', addOnce);
  }

  function refresh() {
    const items = [...selected.values()];
    always.hidden = !canIntroduce || first || !items.length || !items.every(item => item.canAlwaysAdd);
    addOnce.disabled = !items.length;
    describe();
  }

  for (const item of suggestions) {
    const detail = shortLabel(item.detail ?? '', item.kind, language);
    if (item.privateDetail) detail.text = copy.asksFirst(detail.text);
    const node = pill('', item.kind, detail);
    const exact = item.detail ?? (item.slot && isSlot(item.slot) ? slotLabels[item.slot][language] : '');
    if (exact) node.title = exact;
    const entry = appendCardPill(pills, node);
    const leave = pillRemove(node, copy.removeSuggestion(detail.text), () => {
      // Leaving out the last detail is "Not Now": the ask goes, and this draft is not asked about again.
      if (selected.size === 1) { dismiss(); return; }
      // Only a keyboard removal moves on inside the row; after a click the caret stays in the draft.
      const keyboard = leave.matches(':focus-visible');
      selected.delete(item.index);
      entry.remove();
      refresh();
      if (keyboard) (pills.querySelector('button') ?? addOnce).focus();
      remove(item.index);
    });
    // The exact words this detail adds, for keyboard and screen-reader users who can't hover for the tooltip.
    if (exact) leave.setAttribute('aria-description', copy.addsExact(exact));
  }
  refresh();
  return {
    card: row,
    focusResult,
    done: (result: AddedDetail) => done(result, addOnce),
    shortcut: async () => { if (holdsPrivate()) addOnce.focus(); else await activate('once', addOnce); },
    hint({ shortcut, privacy, tab }: ShareHint) {
      if (privacy && !completion) { privacyNote = copy.privateInBleib; describe(); }
      const keys = [...(tab ? ['Tab'] : []), ...(shortcut ? [shortcutKeys(shortcut)] : [])];
      if (!keys.length) return;
      const named = shortcut && keyLabel(shortcut, language === 'de' ? 'de' : 'en');
      addOnce.title = copy.shortcut(tab && named ? copy.tabOr(named) : named || 'Tab');
      addOnce.setAttribute('aria-keyshortcuts', keys.join(' '));
    },
  };
}
