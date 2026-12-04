import { symbolPill } from './ui/forms';
import { chatPanel as card } from './ui/layout';
import { copy, language } from './copy';
import { appendCardPill, cardPills, exactPill, pillRemove } from './ui/bleib-card';
import { askButton, chatAsk, shortAskLabel } from './ui/chat-ask';
import { isSlot, slotLabels } from '../../wallet/src/slots';
import type { SuggestedPill } from './messages';
import { compactLabel, shortLabel, type ShortLabel } from './short-label';
import { kindLabels, kindSymbol } from './owner-copy';
import { menuButton, type MenuEntry } from './ui/menu';
import { compactPills } from './ui/compact-pills';
import { keyLabel } from './lock-keys';

export function pill(fact: string, kind?: string, explicit?: ShortLabel) {
  const detail = explicit ?? shortLabel(fact, kind, language);
  const node = symbolPill(detail.text, detail.symbol);
  node.classList.add('context-pill');
  if (kind === 'health') node.dataset.privacy = 'health';
  return fact ? exactPill(node, fact) : node;
}

export const moreDetails = (count: number) => language === 'de' ? `${count} weitere Angaben` : `${count} more details`;

export function savedCard(text: string, kind: string | undefined,
  undo?: () => Promise<void>) {
  const memory = pill(text, kind);
  if (undo) pillRemove(memory, copy.undoDetail(shortLabel(text, kind, language).text), undo);
  const shell = card(undo ? copy.savedTo : copy.alreadySaved, cardPills(memory));
  shell.classList.add('chat-saved');
  return shell;
}

// An ask holding a Private detail is bleib's own frame (private-ask-view.ts), never this card.
type Choice = 'once' | 'introduce';
type AddedDetail = { remove: (index: number) => boolean | Promise<boolean>; extra?: HTMLElement };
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
  // The site's two-section card shows the question and purpose above what Add will put in the message. Each pill's ×
  // leaves a detail out; the last one dismisses the ask, and so does Escape.
  const { row, heading, info, addAction } = chatAsk(copy.shareTitle, undefined, dismiss, true, undefined, copy.privateAsk.needsOk);
  row.classList.add('chat-add');
  shortAskLabel(heading.querySelector<HTMLElement>('.chat-title-text')!, language === 'de' ? 'Zum Entwurf?' : 'Add to draft?', heading);
  row.toggleAttribute('data-first-share', first);
  let privacyNote = '';
  const describe = () => row.setAttribute('aria-description', [copy.exactFor(provider), privacyNote,
    selected.size === 1 ? copy.removeToDismiss : ''].filter(Boolean).join(' '));
  const pills = cardPills();
  const addOnce = askButton(copy.add, () => activate('once', addOnce), true);
  addOnce.classList.add('share-confirm');
  info.append(pills);
  // L4: the ask's … menu, text-led: this site, then each category among its details. Private details have none.
  const categories = [...new Set(suggestions.flatMap(item => item.category ? [item.category] : []))];
  const exclusions: MenuEntry[] = [
    { label: copy.notOnSite, run: () => exclude({ type: 'not-on-site' }) },
    ...categories.map(kind => ({ label: copy.dontSuggest(categoryName(kind, true).name), run: () => exclude({ type: 'not-this-kind', kind }) })),
  ];
  const entries = [...exclusions];
  const more = menuButton('', entries, copy.moreOptions, 'more');
  more.root.classList.add('share-more');
  addAction(more.root);
  addAction(addOnce);
  let completion: HTMLElement | undefined;
  let busy = false;

  function done({ remove, extra }: AddedDetail, winner: HTMLButtonElement) {
    const keyboard = winner.matches(':focus-visible');
    const added = cardPills();
    for (const item of selected.values()) {
      // Details under owner approval are not echoed into the chat overlay.
      const detail = compactLabel(item.detail ?? '', item.kind, language, item.slot);
      const node = exactPill(pill('', item.kind, detail), item.detail ?? '');
      const entry = appendCardPill(added, node);
      pillRemove(node, copy.undoDetail(detail.text), async () => {
        const keyboard = node.querySelector('.pill-remove')?.matches(':focus-visible');
        if (!await remove(item.index)) return;
        entry.remove();
        if (keyboard) added.querySelector<HTMLButtonElement>('.pill-remove')?.focus({ preventScroll: true });
      });
    }
    completion = card(copy.added, added, ...(extra ? [extra] : []));
    completion.querySelector('h2')?.classList.add('done');
    // AutoFill returns focus to the field after a choice: the caret goes back to the draft, and the tell's
    // undo stays one Alt+Shift+↓ away.
    compactPills(added, moreDetails);
    notify(completion, keyboard);
  }

  function focusResult() {
    (completion?.querySelector<HTMLButtonElement>('.pill-remove') ?? completion?.querySelector('button'))?.focus({ preventScroll: true });
  }

  async function activate(choice: Choice, winner: HTMLButtonElement) {
    if (!row.isConnected || busy || completion || !selected.size || winner.hidden || winner.disabled) return;
    busy = true;
    const buttons = [addOnce, more.trigger, ...pills.querySelectorAll('button')].filter(item => item !== winner);
    for (const item of buttons) item.disabled = true;
    try {
      const result = await add([...selected.keys()], choice);
      if (result) done(result, winner);
    } finally {
      busy = false;
      for (const item of buttons) item.disabled = false;
    }
  }

  function refresh() {
    const items = [...selected.values()];
    const always = canIntroduce && !first && items.length && items.every(item => item.canAlwaysAdd);
    entries.splice(0, entries.length, ...(always ? [{ heading: copy.ordinaryScope(provider) },
      { label: copy.alwaysAdd, run: () => activate('introduce', addOnce) }, 'separator' as const] : []), ...exclusions);
    row.toggleAttribute('data-always-add', Boolean(always));
    addOnce.disabled = !items.length;
    describe();
  }

  for (const item of suggestions) {
    const detail = compactLabel(item.detail ?? '', item.kind, language, item.slot);
    const node = pill('', item.kind, detail);
    const exact = item.detail ?? (item.slot && isSlot(item.slot) ? slotLabels[item.slot][language] : '');
    if (exact) exactPill(node, exact);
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
  compactPills(pills, moreDetails);
  return {
    card: row,
    focusResult,
    done: (result: AddedDetail) => done(result, addOnce),
    shortcut: () => activate('once', addOnce),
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
