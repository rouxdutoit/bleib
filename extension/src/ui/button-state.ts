import { drawTick } from './icons';
import { button, element } from './elements';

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
