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
  const row = actions(pill(text, kind), ...(undo ? [button(copy.undo, undo)] : []));
  row.classList.add('save-details');
  const shell = card(undo ? copy.savedTo : copy.alreadySaved, row);
  shell.querySelector('h2')?.setAttribute('aria-live', 'polite');
  return shell;
}

function exactPreview(content: string) {
  const preview = element('details', '', 'draft-preview');
  const text = element('pre', content);
  text.dir = 'auto';
  preview.append(element('summary', copy.previewLabel), element('p', copy.sharedWhenAdded), text);
  return preview;
}

function aboutMeChip(remove: () => void) {
  const close = button('×', remove);
  close.setAttribute('aria-label', copy.removeDraft);
  close.classList.add('close');
  const chip = pill(copy.aboutMe, undefined, { text: copy.aboutMe, symbol: 'person' });
  chip.className = 'chip';
  chip.append(close);
  return chip;
}

type AddedDetail = { remove: () => void; content: string };

export function shareCard(name: string, suggestions: SuggestedPill[],
  add: (indices: number[]) => Promise<AddedDetail | undefined>, remove: (index: number) => void, dismiss: () => void) {
  const selected = new Map(suggestions.map(item => [item.index, item]));
  const pills = actions();
  pills.classList.add('share-details');
  const status = element('p', '', 'secondary');
  status.setAttribute('role', 'status');
  const preview = exactPreview('');
  const skip = button(copy.notNow, dismiss);
  const footer = actions(skip, status);
  footer.classList.add('share-footer');
  const done = ({ remove, content }: AddedDetail) => {
    for (const row of [pills, footer]) row.style.minBlockSize = `${row.getBoundingClientRect().height}px`;
    complete(control);
    pills.replaceChildren(aboutMeChip(remove));
    status.textContent = copy.autoAdded;
    skip.remove();
    preview.querySelector('pre')!.textContent = content;
  };
  const control = completeButton(copy.add, copy.added, async () => {
    for (const button of pills.querySelectorAll('button')) button.disabled = true;
    skip.disabled = true;
    try {
      const added = await add([...selected.keys()]);
      if (added) done(added);
    } finally {
      for (const button of pills.querySelectorAll('button')) button.disabled = false;
      skip.disabled = false;
    }
  });
  const refresh = () => {
    const items = [...selected.values()];
    const ordinary = items.filter(item => !item.privateDetail);
    status.textContent = copy.privateInBleib;
    control.disabled = !items.length;
    preview.hidden = !items.length;
    preview.querySelector('pre')!.textContent = [
      ordinary.length ? copy.aboutMe + ': ' + ordinary.map(item => item.detail).join(' · ') : '',
      items.some(item => item.privateDetail) ? copy.privatePreview : '',
    ].filter(Boolean).join('\n');
  };
  for (const item of suggestions) {
    const detail = factLabel(item.detail ?? '', item.kind, language, true);
    if (item.privateDetail) detail.text = copy.asksFirst(detail.text);
    const node = pill('', item.kind, detail);
    if (item.slot && isSlot(item.slot)) node.title = slotLabels[item.slot][language];
    const close = button('×', () => {
      selected.delete(item.index);
      node.remove();
      refresh();
      (pills.querySelector('button') ?? (control.disabled ? skip : control)).focus();
      remove(item.index);
    });
    close.classList.add('close', 'remove-pill');
    close.setAttribute('aria-label', copy.removeSuggestion(detail.text));
    node.append(close);
    pills.append(node);
  }
  refresh();
  return { card: card(copy.shareTitle(name), control, pills, footer, preview), done, control };
}

export function addedCard(remove: () => void, automatic = false) {
  const status = element('span', copy.autoAdded, 'status');
  status.setAttribute('role', 'status');
  return card(copy.aboutMe, actions(aboutMeChip(remove),
    ...(automatic ? [element('span', copy.automatic, 'pill'), button(copy.undo, remove)] : [])), status);
}
