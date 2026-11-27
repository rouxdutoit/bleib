import { complete, completeButton } from './button-state';
import { element } from './elements';
import { status } from './layout';

// A command to copy: one line in a mono pill that scrolls rather than breaks mid-flag, with Copy inside it.
export function copyPill(value: string, labels: { copy: string; copied: string; failed: string }) {
  const command = element('code', value);
  command.dataset.copyCommand = '';
  command.dir = 'ltr';
  // A long command scrolls sideways, so it must also be reachable from the keyboard.
  command.tabIndex = 0;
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
  const pill = element('div', '', 'copy-pill');
  pill.append(command, control);
  const root = element('div', '', 'stack');
  root.append(pill, feedback);
  return root;
}
