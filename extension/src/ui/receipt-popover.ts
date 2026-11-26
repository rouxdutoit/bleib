import { bleibCard, cardPills } from './bleib-card';
import { element, quietButton } from './elements';
import { popoverButton } from './popover';
import { placePopover } from './position';

export type ReceiptPeek = { date: string; destination: string; pills: HTMLElement[] };
type ReceiptCopy = { button: string; title: string; loading: string; unavailable: string; state: string; exact: string; activity: string };

export function receiptPopover(copy: ReceiptCopy, getMeta: () => Promise<ReceiptPeek | undefined>,
  getExact: () => Promise<string | undefined>, openActivity: () => Promise<void>) {
  const output = element('div', '', 'receipt-peek');
  const card = bleibCard(copy.title, output, quietButton(copy.activity, openActivity));
  const root = popoverButton(copy.button, [card], async () => {
    output.replaceChildren(element('p', copy.loading, 'secondary'));
    placePopover(panel, trigger);
    const meta = await getMeta();
    if (!output.isConnected || !root.querySelector('[aria-expanded=true]')) return;
    if (!meta) {
      output.replaceChildren(element('p', copy.unavailable, 'secondary'));
      placePopover(panel, trigger);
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
      placePopover(panel, trigger);
      if (!disclosure.open) return;
      const value = await getExact();
      if (current === revision && exact.isConnected && root.querySelector('[aria-expanded=true]')) {
        exact.textContent = value ?? copy.unavailable;
        placePopover(panel, trigger);
      }
    });
    output.replaceChildren(element('p', meta.destination + ' · ' + meta.date), element('p', copy.state, 'secondary'),
      cardPills(...meta.pills), disclosure);
    placePopover(panel, trigger);
  });
  root.classList.add('receipt-popover');
  const trigger = root.querySelector('button')!;
  const panel = root.querySelector<HTMLElement>('[role=dialog]')!;
  trigger.classList.add('plain', 'quiet-action');
  panel.addEventListener('toggle', event => {
    if (event instanceof ToggleEvent && event.newState === 'closed') output.replaceChildren();
  });
  return root;
}
