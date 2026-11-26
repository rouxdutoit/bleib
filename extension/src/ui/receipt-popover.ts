import { bleibCard, cardPills } from './bleib-card';
import { element, quietButton } from './elements';
import { popoverButton } from './popover';
import { duration, placePopover } from './position';

export type ReceiptPeek = { date: string; destination: string; why?: string; pills: HTMLElement[] };
type ReceiptCopy = { button: string; title: string; loading: string; unavailable: string; state: string; exact: string; activity: string };

export function receiptPopover(copy: ReceiptCopy, getMeta: () => Promise<ReceiptPeek | undefined>,
  getExact: () => Promise<string | undefined>, openActivity: () => Promise<void>, atTop = false) {
  const output = element('div', '', 'receipt-peek');
  const card = bleibCard(copy.title, output, quietButton(copy.activity, async () => {
    await openActivity();
    if (panel.matches(':popover-open')) panel.hidePopover();
    else panel.hidden = true;
    output.replaceChildren();
  }));
  const root = popoverButton(copy.button, [card], async () => {
    output.replaceChildren(element('p', copy.loading, 'secondary'));
    place();
    const meta = await getMeta();
    if (!output.isConnected || !root.querySelector('[aria-expanded=true]')) return;
    if (!meta) {
      output.replaceChildren(element('p', copy.unavailable, 'secondary'));
      place();
      return;
    }
    const exact = element('pre', '', 'save-exact');
    exact.dir = 'auto';
    const disclosure = element('details');
    disclosure.append(element('summary', copy.exact), exact);
    let revision = 0;
    disclosure.addEventListener('toggle', async () => {
      const current = ++revision;
      exact.textContent = '';
      place();
      if (!disclosure.open) return;
      const value = await getExact();
      if (current === revision && exact.isConnected && root.querySelector('[aria-expanded=true]')) {
        exact.textContent = value ?? copy.unavailable;
        place();
      }
    });
    output.replaceChildren(element('p', meta.destination + ' · ' + meta.date), element('p', copy.state, 'secondary'),
      ...(meta.why ? [element('p', meta.why, 'secondary')] : []), cardPills(...meta.pills), disclosure);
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
