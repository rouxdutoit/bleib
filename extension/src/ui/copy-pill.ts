import { complete, completeButton } from './button-state';
import { actions, element } from './elements';
import { symbolPill } from './forms';
import { status } from './layout';

export function copyPill(value: string, labels: { badge: string; copy: string; copied: string; failed: string }) {
  const pill = symbolPill(value);
  pill.lastElementChild?.classList.add('share-exact');
  pill.dataset.copyCommand = '';
  const feedback = status();
  const control = completeButton(labels.copy, labels.copied, async () => {
    try {
      await navigator.clipboard.writeText(value);
      complete(control);
      control.removeAttribute('aria-disabled');
      feedback.textContent = labels.copied;
    } catch {
      feedback.textContent = labels.failed;
    }
  });
  control.classList.remove('primary');
  const root = element('div', '', 'stack');
  root.append(actions(symbolPill(labels.badge), pill, control), feedback);
  return root;
}
