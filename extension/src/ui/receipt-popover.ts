import { bleibCard, cardPills } from './bleib-card';
import { element, quietButton } from './elements';
import { popoverButton } from './popover';
import { duration, placePopover } from './position';

// The wallet writes a receipt's purpose as "Task → detail, detail · Task → detail". The details repeat the
// pills, so the meta line names each task once.
export function purposeTasks(purpose = '') {
  return [...new Set(purpose.split(' · ').map(part => part.split(' → ')[0]!.trim()).filter(Boolean))];
}

// The receipt names what was shared with the same pills as the ask, says what it was for in its meta line and shows
// the exact text inline, so one look answers "what did this AI get?" (loop 1 P1-5).
export type ReceiptPeek = { date: string; why?: string; state?: string; pills: HTMLElement[]; exact?: string };
type ReceiptCopy = { button: string; title: string; loading: string; unavailable: string; state: string; activity: string };

export function receiptPopover(copy: ReceiptCopy, getMeta: () => Promise<ReceiptPeek | undefined>,
  openActivity: () => Promise<void>, atTop = false) {
  const output = element('div', '', 'receipt-peek');
  const card = bleibCard(copy.title, output, quietButton(copy.activity, async () => {
    await openActivity();
    if (panel.matches(':popover-open')) panel.hidePopover();
    else panel.hidden = true;
    output.replaceChildren();
  }));
  const heading = card.querySelector<HTMLElement>('.chat-title')!;
  heading.tabIndex = -1;
  const root = popoverButton(copy.button, [card], async () => {
    // Focus lands on the title, not on the yellow container, so no ring outlines the whole popover.
    heading.focus({ preventScroll: true });
    output.replaceChildren(element('p', copy.loading, 'secondary'));
    place();
    const meta = await getMeta();
    if (!output.isConnected || trigger.getAttribute('aria-expanded') !== 'true') return;
    if (!meta) {
      output.replaceChildren(element('p', copy.unavailable, 'secondary'));
      place();
      return;
    }
    const line = element('p', '', 'receipt-line');
    line.append(element('span', [...purposeTasks(meta.why), meta.date].join(' · ')), element('span', meta.state ?? copy.state, 'secondary'));
    // The exact text reads as plain secondary text on the card, as in the Activity detail, never as a field (loop-2 P2-3).
    const exact = element('p', meta.exact ?? '', 'save-exact secondary');
    exact.dir = 'auto';
    output.replaceChildren(line, ...(meta.pills.length ? [cardPills(...meta.pills)] : []), ...(meta.exact ? [exact] : []));
    place();
  });
  root.classList.add('receipt-popover');
  const trigger = root.querySelector('button')!;
  const panel = root.querySelector<HTMLElement>('[role=dialog]')!;
  const place = () => { if (!atTop) placePopover(panel, trigger); };
  panel.classList.toggle('chat-receipt-tell', atTop);
  trigger.classList.add('plain', 'quiet-action');
  if (atTop) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = () => clearTimeout(timer);
    const resume = () => {
      pause();
      if (trigger.getAttribute('aria-expanded') !== 'true' || panel.matches(':hover, :focus-within')) return;
      timer = setTimeout(() => {
        if (panel.matches(':popover-open')) panel.hidePopover();
      }, duration(panel, '--notification-time'));
    };
    panel.addEventListener('focusout', () => queueMicrotask(resume));
    panel.addEventListener('pointerleave', resume);
    panel.addEventListener('focusin', pause);
    panel.addEventListener('pointerenter', pause);
    panel.addEventListener('toggle', resume);
  }
  panel.addEventListener('toggle', event => {
    if (event instanceof ToggleEvent && event.newState === 'closed') output.replaceChildren();
  });
  return root;
}
