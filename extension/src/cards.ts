import { preserveHeight } from './ui/position';
import { complete, completeButton } from './ui/button-state';
import { closeGlyph, mark } from './ui/icons';
import { symbolPill } from './ui/forms';
import { chatPanel as card, notification } from './ui/layout';
import { providerGlyph } from './ui/provider-glyph';
import { copy, language } from './copy';
import { actions, button, element, iconButton } from './ui/elements';
import { menuButton } from './ui/menu';
import { isSlot, slotLabels } from '../../wallet/src/slots';
import type { SuggestedPill } from './messages';
import { factLabel } from './fact-labels';

export function pill(fact: string, kind?: string, explicit?: { text: string; symbol: ReturnType<typeof factLabel>['symbol'] }) {
  const detail = explicit ?? factLabel(fact, kind, language);
  return symbolPill(detail.text, detail.symbol);
}

export function savedCard(text: string, kind: string | undefined, undo?: () => Promise<void>) {
  const row = actions(pill(text, kind));
  if (undo) row.append(button(copy.undo, undo));
  row.classList.add('save-details');
  return notification(undo ? copy.savedTo : copy.alreadySaved, row);
}

export function aboutMeChip(remove: () => void) {
  const close = iconButton(copy.removeDraft, closeGlyph(), remove);
  close.classList.add('close');
  const chip = element('span', '', 'chip');
  chip.append(mark(), element('span', copy.aboutMe), close);
  return chip;
}

type Choice = 'once' | 'introduce';
type AddedDetail = { remove: () => void; firstMessage?: string };
type ShareHint = { shortcut?: string; privacy?: boolean };

export function shareCard(suggestions: SuggestedPill[], first: boolean, provider: string,
  add: (indices: number[], choice: Choice) => Promise<AddedDetail | undefined>, remove: (index: number) => void, dismiss: () => void) {
  const selected = new Map(suggestions.map(item => [item.index, item]));
  const pills = actions();
  pills.classList.add('share-details');
  const skip = button(copy.notNow, dismiss);
  skip.classList.add('plain');
  const justOnce = completeButton(copy.justOnce, copy.added, async () => activate('once', justOnce));
  const always = completeButton(copy.alwaysAdd, copy.alwaysOn, async () => activate('introduce', always));
  const back = button(copy.cancel, () => { alwaysStep = false; refresh(); more.trigger.focus(); });
  back.classList.add('plain');
  const footer = actions(skip, justOnce, back, always);
  footer.classList.add('share-footer');
  const more = menuButton(language === 'de' ? 'Mehr' : 'More', [{ label: copy.alwaysFor(provider), run: () => {
    alwaysStep = true;
    refresh();
    back.focus();
  } }], copy.moreShare, 'form');
  more.root.classList.add('share-consent-more');
  const scope = element('p', '', 'secondary share-scope');
  const exact = element('p', '', 'share-exact');
  const control = completeButton(copy.add, copy.added, async () => activate('once', control));
  const completion = element('div', '', 'share-completion');
  completion.setAttribute('role', 'status');
  const shell = card(copy.shareTitle, more.root, scope, exact, control, pills, footer, completion);
  shell.classList.toggle('share-consent', first);
  const title = shell.querySelector('h2')!;
  if (first) title.firstElementChild?.replaceWith(providerGlyph(provider));
  let busy = false;
  let finished = false;
  let alwaysStep = false;

  function done({ remove, firstMessage }: AddedDetail, winner: HTMLButtonElement) {
    finished = true;
    preserveHeight(shell);
    winner.hidden = false;
    complete(winner);
    for (const item of [always, control, footer]) if (item !== winner && !item.contains(winner)) item.hidden = true;
    title.removeAttribute('aria-description');
    title.removeAttribute('title');
    if (footer.contains(winner)) {
      footer.hidden = false;
      for (const item of footer.children) if (item !== winner) (item as HTMLElement).hidden = true;
    }
    more.root.hidden = scope.hidden = exact.hidden = true;
    pills.hidden = true;
    completion.replaceChildren(...(firstMessage ? [element('p', firstMessage, 'secondary')] : []), button(copy.undo, remove));
    completion.setAttribute('aria-label', winner === always ? copy.alwaysOn : copy.added);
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
    const canAlways = first && items.length > 0 && items.every(item => !item.privateDetail && item.detail);
    if (!canAlways) alwaysStep = false;
    always.hidden = back.hidden = !alwaysStep;
    more.root.hidden = !canAlways || alwaysStep;
    skip.hidden = alwaysStep;
    justOnce.hidden = !first || alwaysStep;
    control.hidden = first;
    justOnce.disabled = control.disabled = !items.length;
    scope.hidden = !canAlways;
    scope.textContent = alwaysStep ? copy.ordinaryScope(provider) : copy.exactFor(provider);
    title.querySelector('.chat-title-text')!.textContent = alwaysStep ? copy.alwaysFor(provider).slice(0, -1).trimEnd() : copy.shareTitle;
    exact.hidden = !canAlways;
    exact.textContent = canAlways ? `${copy.aboutMe}: ${items.map(item => item.detail).join(' · ')}` : '';
  }

  for (const item of suggestions) {
    const detail = factLabel(item.detail ?? '', item.kind, language, true);
    if (item.privateDetail) detail.text = copy.asksFirst(detail.text);
    const node = pill('', item.kind, detail);
    if (item.slot && isSlot(item.slot)) node.title = slotLabels[item.slot][language];
    const close = iconButton(copy.removeSuggestion(detail.text), closeGlyph(), () => {
      selected.delete(item.index);
      node.remove();
      refresh();
      (pills.querySelector('button') ?? (control.disabled ? skip : first ? justOnce : control)).focus();
      remove(item.index);
    });
    close.classList.add('close', 'remove-pill');
    node.append(close);
    pills.append(node);
  }
  refresh();
  return {
    card: shell, control,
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
