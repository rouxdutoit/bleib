import { drawTick, mark, materialSymbol } from './card-icons';
import { copy, language } from './copy';
import { actions, button, element } from './elements';
import { factLabel } from './fact-labels';

export function pill(fact: string, kind?: string) {
  const detail = factLabel(fact, kind, language);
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
  const chip = element('span', '', 'chip');
  chip.append(element('span', copy.aboutMe), close);
  return chip;
}

export function shareCard(name: string, content: string, kinds: string[], add: () => Promise<(() => void) | undefined>) {
  const details = content.slice(content.indexOf(': ') + 2).split(' · ');
  const pills = actions(...details.map((detail, index) => pill(detail, kinds[index])));
  pills.classList.add('share-details');
  const status = element('p', copy.privateForTask(!kinds.includes('health'), !kinds.includes('work')), 'secondary');
  status.setAttribute('role', 'status');
  const control = completeButton(copy.add, copy.added, async () => {
    const remove = await add();
    if (!remove) return;
    complete(control);
    pills.replaceChildren(aboutMeChip(remove));
    status.textContent = copy.autoAdded;
  });
  return card(copy.shareTitle(name), control, pills, status, exactPreview(content));
}

export function addedCard(remove: () => void, automatic = false) {
  const status = element('span', copy.autoAdded, 'status');
  status.setAttribute('role', 'status');
  return card(copy.aboutMe, actions(aboutMeChip(remove),
    ...(automatic ? [element('span', copy.automatic, 'pill')] : [])), status);
}
