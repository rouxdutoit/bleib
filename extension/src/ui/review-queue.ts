import { button, element } from './elements';
import { backControl, emptyState, listRows, rowContent, rowList, textPair } from './layout';
import { splitView } from './split-view';
import { ownerSymbol } from './owner-symbols';

export type QueueItem = { group: string; title: string; detail?: string; view: HTMLElement;
  icon?: () => HTMLElement | SVGSVGElement; activate?: () => void | Promise<void> };

export function reviewQueue(label: string, details: string, backLabel: string, empty: string) {
  const split = splitView(label, details);
  split.root.classList.add('review-split');
  const list = split.list;
  const detail = split.detail;
  let rows: HTMLButtonElement[] = [];
  let selected: QueueItem | undefined;
  let open: (index: number) => void;
  const back = backControl(backLabel, () => {
    split.showDetail(false);
    back.remove();
    rows.find(row => row.tabIndex === 0)?.focus();
  });
  back.classList.add('split-back');

  list.addEventListener('keydown', event => {
    const at = rows.indexOf(event.target as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 :
      event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : undefined;
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(rows.length - 1, next));
    if (!split.isCompact()) open(index);
    rows[index]?.focus();
  });
  // One inline tip band leads the list column and survives every update (TipKit's inline TipView).
  const tip = element('div', '', 'library-tip queue-tip');
  // A header (a summary) and a footer (Load more) travel with the rows and never sit beside an empty state.
  // `empty` overrides the empty state's line, as a filtered list says what it was filtered by.
  return { root: split.root, tip, update(items: QueueItem[], extras: { header?: HTMLElement; footer?: HTMLElement; empty?: string } = {}) {
    rows = [];
    list.replaceChildren(tip);
    back.remove();
    detail.replaceChildren();
    split.root.toggleAttribute('data-empty', !items.length);
    split.showDetail(false);
    if (!items.length) { list.append(emptyState(extras.empty ?? empty)); selected = undefined; return; }
    if (extras.header) list.append(extras.header);
    open = (index: number) => {
      const item = items[index];
      if (!item) return;
      selected = item;
      for (const [i, row] of rows.entries()) {
        row.setAttribute('aria-pressed', String(index === i));
        row.tabIndex = index === i ? 0 : -1;
      }
      const heading = split.root.closest('.workspace')?.querySelector('.owner-toolbar .detail-heading');
      if (heading) { heading.prepend(back); detail.replaceChildren(item.view); }
      else detail.replaceChildren(back, item.view);
      split.showDetail(true);
      if (split.isCompact()) back.focus();
    };
    const groups = new Map<string, HTMLElement>();
    for (const item of items) {
      let group = groups.get(item.group);
      if (!group) {
        group = listRows();
        group.classList.add('selection-list');
        groups.set(item.group, group);
        list.append(rowList(item.group, group));
      }
      const index = rows.length;
      const row = rowContent(button('', () => item.activate ? item.activate() : open(index)),
        item.icon?.() ?? ownerSymbol('review'), textPair(item.title, item.detail));
      row.classList.add('memory-choice');
      row.setAttribute('aria-pressed', 'false');
      row.tabIndex = index === 0 ? 0 : -1;
      const entry = element('li');
      entry.append(row);
      group.append(entry);
      rows.push(row);
    }
    if (extras.footer) list.append(extras.footer);
    if (!split.isCompact()) open(Math.max(0, items.indexOf(selected!)));
  } };
}
