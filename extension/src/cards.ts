import { closeGlyph, mark } from './ui/icons';
import { symbolPill } from './ui/forms';
import { chatPanel as card } from './ui/layout';
import { providerGlyph } from './ui/provider-glyph';
import { copy, language } from './copy';
import { actions, button, element, iconButton } from './ui/elements';
import { appendCardPill, cardPills, pillRemove } from './ui/bleib-card';
import { menuButton } from './ui/menu';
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

export function aboutMeChip(remove: () => void, receipt?: HTMLElement) {
  const close = iconButton(copy.removeDraft, closeGlyph(), remove);
  close.classList.add('close');
  const chip = element('span', '', 'chip');
  chip.append(mark(), element('span', copy.aboutMe), ...(receipt ? [receipt] : []), close);
  return chip;
}

type Choice = 'once' | 'introduce';
type AddedDetail = { remove: (index: number) => boolean; receipt?: HTMLElement; firstMessage?: string };
type ShareHint = { shortcut?: string; privacy?: boolean };

export function shareCard(suggestions: SuggestedPill[], first: boolean, provider: string, { canIntroduce, hasInsertion }: {
  canIntroduce: boolean; hasInsertion: boolean;
},
  add: (indices: number[], choice: Choice) => Promise<AddedDetail | undefined>, remove: (index: number) => void, dismiss: () => void, notify: (card: HTMLElement) => void) {
  const selected = new Map(suggestions.map(item => [item.index, item]));
  const pills = cardPills();
  pills.classList.add('share-details');
  const skip = button(copy.notNow, dismiss);
  skip.classList.add('plain');
  const justOnce = button(copy.justOnce, () => activate('once', justOnce), true);
  const always = button(copy.alwaysAdd, () => activate('introduce', always), true);
  const control = button(copy.add, () => activate('once', control), true);
  for (const action of [justOnce, always, control]) action.classList.add('share-confirm');
  const back = button(copy.cancel, () => { alwaysStep = false; refresh(); more.trigger.focus(); });
  back.classList.add('plain');
  const more = menuButton(language === 'de' ? 'Mehr' : 'More', [{ label: copy.alwaysFor(provider), run: () => {
    alwaysStep = true;
    refresh();
    back.focus();
  } }], copy.moreShare, 'form');
  more.root.classList.add('share-consent-more');
  const footer = actions(...(first ? [] : [more.root]), skip, justOnce, control, back, always);
  footer.classList.add('share-footer');
  const scope = element('p', '', 'secondary share-scope');
  const exact = element('p', '', 'share-exact');
  const completion = element('div', '', 'share-completion');
  const shell = card(copy.shareTitle, ...(first ? [more.root] : []), scope, exact, pills, footer, completion);
  shell.classList.add('chat-add');
  shell.classList.toggle('share-consent', first);
  const title = shell.querySelector('h2')!;
  title.setAttribute('aria-live', 'polite');
  const caption = title.querySelector('.chat-title-text')!;
  if (first) title.append(providerGlyph(provider));
  let busy = false;
  let finished = false;
  let alwaysStep = false;

  function done({ remove, firstMessage, receipt }: AddedDetail, winner: HTMLButtonElement) {
    const keyboard = winner.matches(':focus-visible');
    finished = true;
    title.removeAttribute('aria-description');
    title.removeAttribute('title');
    title.classList.add('done');
    caption.textContent = copy.added;
    more.root.hidden = scope.hidden = exact.hidden = true;
    pills.hidden = footer.hidden = true;
    title.querySelector('.owner-icon')?.remove();
    const added = cardPills();
    for (const item of selected.values()) {
      const detail = factLabel(item.detail ?? '', item.kind, language, true);
      const node = pill('', item.kind, detail);
      const row = appendCardPill(added, node);
      pillRemove(node, copy.undoDetail(detail.text), () => {
        if (!remove(item.index)) return;
        row.remove();
        added.querySelector('button')?.focus({ preventScroll: true });
      });
    }
    const summary = winner === always ? copy.alwaysOn : firstMessage;
    completion.replaceChildren(added, ...(summary ? [element('p', summary, 'secondary')] : []), ...(receipt ? [receipt] : []));
    notify(shell);
    if (keyboard) added.querySelector('button')?.focus({ preventScroll: true });
  }

  async function activate(choice: Choice, winner: HTMLButtonElement) {
    if (!shell.isConnected || busy || finished || !selected.size || winner.hidden || winner.disabled) return;
    busy = true;
    const buttons = [always, control, justOnce, skip, back, more.trigger, ...pills.querySelectorAll('button')];
    for (const item of buttons) if (item !== winner) item.disabled = true;
    try {
      const result = await add([...selected.keys()], choice);
      if (result) done(result, winner);
    } finally {
      busy = false;
      for (const item of buttons) if (item !== winner) item.disabled = false;
    }
  }

  function refresh() {
    const items = [...selected.values()];
    const everyday = items.length > 0 && items.every(item => !item.privateDetail && item.detail);
    const canAlways = canIntroduce && !hasInsertion && everyday;
    const showExact = everyday && (first || !canIntroduce || alwaysStep);
    if (!canAlways) alwaysStep = false;
    always.hidden = back.hidden = !alwaysStep;
    more.root.hidden = !canAlways || alwaysStep;
    skip.hidden = alwaysStep;
    justOnce.hidden = !first || alwaysStep;
    control.hidden = first || alwaysStep;
    justOnce.disabled = control.disabled = !items.length;
    scope.hidden = !showExact;
    scope.textContent = alwaysStep ? copy.ordinaryScope(provider) : copy.exactFor(provider);
    caption.textContent = alwaysStep ? copy.alwaysFor(provider).slice(0, -1).trimEnd() : copy.shareTitle;
    exact.hidden = !showExact;
    exact.textContent = showExact ? `${copy.aboutMe}: ${items.map(item => item.detail).join(' · ')}` : '';
  }

  for (const item of suggestions) {
    const detail = factLabel(item.detail ?? '', item.kind, language, true);
    if (item.privateDetail) detail.text = copy.asksFirst(detail.text);
    const node = pill('', item.kind, detail);
    if (item.slot && isSlot(item.slot)) node.title = slotLabels[item.slot][language];
    const row = appendCardPill(pills, node);
    pillRemove(node, copy.removeSuggestion(detail.text), () => {
      selected.delete(item.index);
      row.remove();
      refresh();
      (pills.querySelector('button') ?? (control.disabled ? skip : first ? justOnce : control)).focus();
      remove(item.index);
    });
  }
  refresh();
  return {
    card: shell,
    focusResult: () => completion.querySelector('button')?.focus({ preventScroll: true }),
    done: (result: AddedDetail) => done(result, control),
    shortcut: () => activate('once', justOnce.hidden ? control : justOnce),
    hint({ shortcut, privacy: showPrivacy }: ShareHint) {
      if (showPrivacy && !finished) {
        title.setAttribute('aria-description', copy.privateInBleib);
        title.title = copy.privateInBleib;
      }
      if (!shortcut) return;
      const keys = shortcut.replaceAll(' ', '').replace('⌥', 'Alt+').replace('⇧', 'Shift+').replace('⌘', 'Meta+');
      for (const item of [control, justOnce]) {
        item.title = copy.shortcut(shortcut);
        item.setAttribute('aria-keyshortcuts', keys);
      }
    },
  };
}
