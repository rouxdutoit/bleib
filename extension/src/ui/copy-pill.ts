import { button, element } from './elements';
import { copyGlyph, drawTick } from './icons';
import { status } from './layout';

const copiedFor = 1500;

// bleib.dev's command pill: the command on one line (it scrolls rather than breaks mid-flag) and a trailing
// icon-only Copy button. On copy the glyph becomes the yellow tick for a moment and "Copied" is announced.
export function copyPill(value: string, labels: { copy: string; copied: string; failed: string }) {
  const command = element('code', value);
  command.dataset.copyCommand = '';
  command.dir = 'ltr';
  command.title = value;
  // A long command scrolls sideways, so it must also be reachable from the keyboard.
  command.tabIndex = 0;
  // A command longer than the pill fades out where it is cut, never stopping mid-word at a hard edge (loop 1 P2-20);
  // scrolling shows the rest, and Copy always copies all of it.
  const cut = () => command.toggleAttribute('data-cut', command.scrollLeft + command.clientWidth < command.scrollWidth - 1);
  new ResizeObserver(cut).observe(command);
  command.addEventListener('scroll', cut, { passive: true });
  const feedback = status();
  const announce = element('span', '', 'copy-announce');
  announce.setAttribute('aria-live', 'polite');
  let reset: ReturnType<typeof setTimeout> | undefined;
  const control = button('', async () => {
    try {
      await navigator.clipboard.writeText(value);
      feedback.textContent = '';
      control.classList.add('done');
      announce.textContent = labels.copied;
      clearTimeout(reset);
      reset = setTimeout(() => { control.classList.remove('done'); announce.textContent = ''; }, copiedFor);
    } catch {
      feedback.textContent = labels.failed;
    }
  });
  control.classList.add('copy-command');
  control.dataset.ui = 'icon-button';
  control.setAttribute('aria-label', labels.copy);
  control.title = labels.copy;
  const glyph = copyGlyph();
  glyph.classList.add('button-icon', 'copy-glyph');
  const tick = drawTick();
  tick.classList.add('button-icon', 'copy-tick');
  control.append(glyph, tick);
  const pill = element('div', '', 'copy-pill');
  pill.append(command, control, announce);
  const root = element('div', '', 'stack');
  root.append(pill, feedback);
  return root;
}
