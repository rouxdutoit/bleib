import { drawTick, mark, materialSymbol } from './card-icons';
import { copy, language } from './copy';
import { actions, button, element } from './elements';
import { isSlot, slotLabels } from '../../wallet/src/slots';
import type { SuggestedPill } from './messages';
import { factLabel } from './fact-labels';

export function pill(fact: string, kind?: string, explicit?: { text: string; symbol: ReturnType<typeof factLabel>['symbol'] }) {
  const detail = explicit ?? factLabel(fact, kind, language);
  const node = element('span', '', 'pill');
  const icon = materialSymbol(detail.symbol);
  icon.classList.add('symbol');
  node.append(icon, element('span', detail.text));
  return node;
}

export function completeButton(title: string, completed: string, action: () => Promise<void>) {
  const control = button(title, action, true);
  const initial = element('span', title, 'action-label');
  const success = element('span', '', 'done-label');
  success.setAttribute('aria-hidden', 'true');
  success.append(drawTick(), document.createTextNode(completed));
  control.classList.add('complete-action');
  control.replaceChildren(initial, success);
  return control;
}

export function complete(control: HTMLButtonElement) {
  control.setAttribute('aria-disabled', 'true');
  control.removeAttribute('aria-busy');
  control.classList.add('done');
  control.querySelector('.action-label')?.setAttribute('aria-hidden', 'true');
  control.querySelector('.done-label')?.removeAttribute('aria-hidden');
}

export async function waitForCompletion(control: HTMLButtonElement) {
  await Promise.allSettled(control.getAnimations({ subtree: true }).map(animation => animation.finished));
}

function cardTitle(title: string) {
  const heading = element('h2', '', 'chat-title');
  const badge = element('span', '', 'brand-mark');
  badge.append(mark());
  heading.append(badge, element('span', title, 'chat-title-text'));
  return heading;
}

export function card(title: string, ...children: HTMLElement[]) {
  const shell = element('section', '', 'card chat-card');
  shell.append(cardTitle(title), ...children);
  return shell;
}

export function savedCard(text: string, kind: string | undefined, undo?: () => Promise<void>) {
  const row = actions(pill(text, kind));
  if (undo) {
    const control = button(copy.undo, undo);
    control.classList.add('plain');
    row.append(control);
  }
  row.classList.add('save-details');
  const shell = card(undo ? copy.savedTo : copy.alreadySaved, row);
  shell.querySelector('h2')?.setAttribute('aria-live', 'polite');
  return shell;
}

export function aboutMeChip(remove: () => void) {
  const close = button('×', remove);
  close.setAttribute('aria-label', copy.removeDraft);
  close.classList.add('close');
  const chip = pill(copy.aboutMe, undefined, { text: copy.aboutMe, symbol: 'person' });
  chip.className = 'chip';
  chip.append(close);
  return chip;
}

type Choice = 'once' | 'introduce';
type AddedDetail = { remove: () => void };
type ShareHint = { shortcut?: string; privacy?: boolean };

export function shareCard(suggestions: SuggestedPill[], first: boolean,
  add: (indices: number[], choice: Choice) => Promise<AddedDetail | undefined>, remove: (index: number) => void, dismiss: () => void) {
  const selected = new Map(suggestions.map(item => [item.index, item]));
  const pills = actions();
  pills.classList.add('share-details');
  const skip = button(copy.notNow, dismiss);
  skip.classList.add('plain');
  const justOnce = completeButton(copy.justOnce, copy.added, async () => activate('once', justOnce));
  justOnce.classList.replace('primary', 'plain');
  const footer = actions(justOnce, skip);
  footer.classList.add('share-footer');
  const always = completeButton(copy.alwaysAdd, copy.alwaysOn, async () => activate('introduce', always));
  always.classList.add('first-share-action');
  const control = completeButton(copy.add, copy.added, async () => activate('once', control));
  const completion = element('div', '', 'share-completion');
  completion.setAttribute('role', 'status');
  const shell = card(copy.shareTitle, always, control, pills, footer, completion);
  const title = shell.querySelector('h2')!;
  let busy = false;
  let finished = false;

  function done({ remove }: AddedDetail, winner: HTMLButtonElement) {
    finished = true;
    shell.style.minBlockSize = shell.getBoundingClientRect().height + 'px';
    shell.style.alignContent = 'start';
    complete(winner);
    for (const item of [always, control, footer]) if (item !== winner && !item.contains(winner)) item.hidden = true;
    title.removeAttribute('aria-description');
    title.removeAttribute('title');
    if (winner === justOnce) { footer.hidden = false; skip.hidden = true; }
    pills.hidden = true;
    completion.replaceChildren(button(copy.undo, remove));
    completion.setAttribute('aria-label', winner === always ? copy.alwaysOn : copy.added);
  }

  async function activate(choice: Choice, winner: HTMLButtonElement) {
    if (!shell.isConnected || busy || finished || !selected.size || winner.hidden || winner.disabled) return;
    busy = true;
    const buttons = [always, control, justOnce, skip, ...pills.querySelectorAll('button')];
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
    const canAlways = first && [...selected.values()].every(item => !item.privateDetail) && selected.size > 0;
    always.hidden = justOnce.hidden = !canAlways;
    control.hidden = canAlways;
    control.disabled = !selected.size;
  }

  for (const item of suggestions) {
    const detail = factLabel(item.detail ?? '', item.kind, language, true);
    if (item.privateDetail) detail.text = copy.asksFirst(detail.text);
    const node = pill('', item.kind, detail);
    if (item.slot && isSlot(item.slot)) node.title = slotLabels[item.slot][language];
    const close = button('×', () => {
      selected.delete(item.index);
      node.remove();
      refresh();
      (pills.querySelector('button') ?? (control.disabled ? skip : always.hidden ? control : always)).focus();
      remove(item.index);
    });
    close.classList.add('close', 'remove-pill');
    close.setAttribute('aria-label', copy.removeSuggestion(detail.text));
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
