import { bleibCard, cardPills } from './bleib-card';
import { button, element, quietButton } from './elements';
import { symbolPill } from './forms';
import { chevron } from './layout';
import { popoverButton } from './popover';
import { duration, placePopover } from './position';

// The wallet writes a receipt's purpose as "Task → detail, detail · Task → detail". The details repeat the
// kind pills, so the popover shows each task once, as a pill.
export function purposeTasks(purpose = '') {
  return [...new Set(purpose.split(' · ').map(part => part.split(' → ')[0]!.trim()).filter(Boolean))];
}

// AppKit's disclosure triangle: a chevron that turns, then the label, on the content edge.
function disclosure(label: string, region: HTMLElement, toggled: (open: boolean) => void) {
  region.id = `receipt-exact-${crypto.randomUUID()}`;
  region.hidden = true;
  const control = button('', () => {
    region.hidden = !region.hidden;
    control.setAttribute('aria-expanded', String(!region.hidden));
    toggled(!region.hidden);
  });
  control.classList.add('plain', 'quiet-action', 'receipt-disclosure');
  control.setAttribute('aria-expanded', 'false');
  control.setAttribute('aria-controls', region.id);
  control.append(chevron(), element('span', label));
  return control;
}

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
    const exact = element('pre', '', 'save-exact');
    exact.dir = 'auto';
    let revision = 0;
    const reveal = disclosure(copy.exact, exact, async open => {
      const current = ++revision;
      exact.textContent = '';
      place();
      if (!open) return;
      const value = await getExact();
      if (current === revision && exact.isConnected && trigger.getAttribute('aria-expanded') === 'true') {
        exact.textContent = value ?? copy.unavailable;
        place();
      }
    });
    const line = element('p', '', 'receipt-line');
    line.append(element('span', meta.destination + ' · ' + meta.date), element('span', copy.state, 'secondary'));
    const purpose = purposeTasks(meta.why).map(task => symbolPill(task, 'checklist'));
    output.replaceChildren(line, cardPills(...purpose, ...meta.pills), reveal, exact);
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
