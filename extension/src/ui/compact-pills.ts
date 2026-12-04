import { element } from './elements';

// Move overflow into a disclosure so a hidden chip and its remove button stay reachable.
export function compactPills(list: HTMLElement, moreLabel: (count: number) => string) {
  list.classList.add('compact-pills');
  const more = element('li', '', 'compact-more');
  more.hidden = true;
  const disclosure = element('details');
  const trigger = element('summary', '', 'pill');
  const overflow = element('ul', '', list.classList.contains('private-pills') ? 'private-pills' : 'bleib-card-pills');
  overflow.classList.add('compact-overflow');
  disclosure.append(trigger, overflow);
  more.append(disclosure);
  const put = (rows: HTMLElement[], count: number) => {
    const visible = rows.length > count ? count - 1 : count;
    const hidden = Math.max(0, rows.length - visible);
    if (!hidden && disclosure.open) disclosure.open = false;
    more.hidden = !hidden;
    trigger.textContent = '+' + hidden;
    trigger.setAttribute('aria-label', moreLabel(hidden));
    for (const [index, row] of rows.entries()) {
      if (index >= visible) {
        if (row.parentElement !== overflow) overflow.append(row);
      } else if (row.parentElement !== list || !more.isConnected) list.insertBefore(row, more);
    }
  };
  list.append(more);
  const reflow = () => {
    const rows = [...list.children, ...overflow.children].filter((row): row is HTMLElement => row instanceof HTMLElement && row !== more);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const style = getComputedStyle(list);
    const wide = parseFloat(style.getPropertyValue('--compact-pill-wide-width'));
    const medium = parseFloat(style.getPropertyValue('--compact-pill-medium-width'));
    const count = list.clientWidth >= rem * wide ? 5 : list.clientWidth >= rem * medium ? 4 : 3;
    put(rows, count);
  };
  const mutation = new MutationObserver(records => {
    if (records.some(record => record.removedNodes.length)) reflow();
  });
  let mounted = false;
  const resize = new ResizeObserver(() => {
    if (list.isConnected) { mounted = true; reflow(); }
    else if (mounted) { resize.disconnect(); mutation.disconnect(); }
  });
  resize.observe(list);
  mutation.observe(list, { childList: true });
  mutation.observe(overflow, { childList: true });
  disclosure.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !disclosure.open) return;
    event.preventDefault();
    event.stopPropagation();
    disclosure.open = false;
    trigger.focus();
  });
}
