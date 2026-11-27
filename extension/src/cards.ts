import { symbolPill } from './ui/forms';
import { chatPanel as card } from './ui/layout';
import { copy, language } from './copy';
import { actions, element } from './ui/elements';
import { appendCardPill, cardPills, pillRemove } from './ui/bleib-card';
import { askButton, chatAsk } from './ui/chat-ask';
import { isSlot, slotLabels } from '../../wallet/src/slots';
import type { SuggestedPill } from './messages';
import { factLabel } from './fact-labels';

export function pill(fact: string, kind?: string, explicit?: { text: string; symbol: ReturnType<typeof factLabel>['symbol'] }) {
  const detail = explicit ?? factLabel(fact, kind, language);
  return symbolPill(detail.text, detail.symbol);
}

export function savedCard(text: string, kind: string | undefined,
  undo?: () => Promise<void>) {
  const memory = pill(text, kind);
  if (undo) pillRemove(memory, copy.undo, undo);
  const shell = card(undo ? copy.savedTo : copy.alreadySaved, cardPills(memory));
  shell.classList.add('chat-saved');
  shell.querySelector('h2')?.setAttribute('aria-live', 'polite');
  return shell;
}

type Choice = 'once' | 'introduce';
type AddedDetail = { remove: (index: number) => boolean; receipt?: HTMLElement; firstMessage?: string; continued?: HTMLElement };
type ShareHint = { shortcut?: string; privacy?: boolean };

export function shareCard(suggestions: SuggestedPill[], first: boolean, provider: string, canIntroduce: boolean,
  add: (indices: number[], choice: Choice) => Promise<AddedDetail | undefined>, remove: (index: number) => void,
  dismiss: () => void, notify: (card: HTMLElement) => void) {
  const selected = new Map(suggestions.map(item => [item.index, item]));
  // Safari AutoFill: no trailing ×. Each pill's × leaves a detail out, the last one dismisses the ask, and so does Escape.
  const { row, info, addAction } = chatAsk(copy.shareTitle, undefined, dismiss);
  row.classList.add('chat-add');
  row.toggleAttribute('data-first-share', first);
  let privacyNote = '';
  const describe = () => row.setAttribute('aria-description', [copy.exactFor(provider), privacyNote,
    selected.size === 1 ? copy.removeToDismiss : ''].filter(Boolean).join(' '));
  const pills = cardPills();
  const addOnce = askButton(copy.add, () => activate('once', addOnce), true);
  const always = askButton(copy.alwaysAdd, () => activate('introduce', always));
  always.title = copy.ordinaryScope(provider);
  always.setAttribute('aria-description', always.title);
  addOnce.classList.add('share-confirm');
  always.classList.add('share-always');
  info.append(pills, always);
  addAction(addOnce);
  let completion: HTMLElement | undefined;
  let busy = false;

  function done({ remove, firstMessage, receipt, continued }: AddedDetail, winner: HTMLButtonElement) {
    const keyboard = winner.matches(':focus-visible');
    const added = cardPills();
    for (const item of selected.values()) {
      // Details under owner approval are not echoed into the chat overlay.
      const detail = factLabel(item.detail ?? '', item.kind, language, true);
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
      ...(receipt ? [receipt] : []), ...(continued ? [actions(continued)] : []));
    completion.querySelector('h2')?.classList.add('done');
    notify(completion);
    if (keyboard) focusResult();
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

  function refresh() {
    const items = [...selected.values()];
    always.hidden = !canIntroduce || first || !items.length || !items.every(item => item.canAlwaysAdd);
    addOnce.disabled = !items.length;
    describe();
  }

  for (const item of suggestions) {
    const detail = factLabel(item.detail ?? '', item.kind, language, true);
    if (item.privateDetail) detail.text = copy.asksFirst(detail.text);
    const node = pill('', item.kind, detail);
    const exact = item.detail ?? (item.slot && isSlot(item.slot) ? slotLabels[item.slot][language] : '');
    if (exact) node.title = exact;
    const entry = appendCardPill(pills, node);
    pillRemove(node, copy.removeSuggestion(detail.text), () => {
      // Leaving out the last detail is "Not Now": the ask goes, and this draft is not asked about again.
      if (selected.size === 1) { dismiss(); return; }
      selected.delete(item.index);
      entry.remove();
      refresh();
      (pills.querySelector('button') ?? addOnce).focus();
      remove(item.index);
    });
  }
  refresh();
  return {
    card: row,
    focusResult,
    done: (result: AddedDetail) => done(result, addOnce),
    shortcut: () => activate('once', addOnce),
    hint({ shortcut, privacy }: ShareHint) {
      if (privacy && !completion) { privacyNote = copy.privateInBleib; describe(); }
      if (!shortcut) return;
      const keys = shortcut.replaceAll(' ', '').replace('⌥', 'Alt+').replace('⇧', 'Shift+').replace('⌘', 'Meta+');
      addOnce.title = copy.shortcut(shortcut);
      addOnce.setAttribute('aria-keyshortcuts', keys);
    },
  };
}
