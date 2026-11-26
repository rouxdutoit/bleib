import { element } from './elements';
import { listRows } from './layout';

export function splitView(listLabel: string, detailLabel: string) {
  const root = element('div', '', 'split-view');
  const list = element('section', '', 'split-list');
  const detail = element('section', '', 'split-detail');
  list.setAttribute('aria-label', listLabel);
  detail.setAttribute('aria-label', detailLabel);
  root.append(list, detail);
  return {
    root, list, detail,
    isCompact: () => getComputedStyle(root).getPropertyValue('--split-compact').trim() === '1',
    showDetail(show: boolean) { root.classList.toggle('split-has-selection', show); },
  };
}

export function selectionList(select: (row: HTMLButtonElement) => void, edit: (row: HTMLButtonElement) => void,
  remove?: (row: HTMLButtonElement) => void) {
  const list = listRows();
  list.classList.add('selection-list');
  list.addEventListener('keydown', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const rows = [...list.querySelectorAll('button')];
    const index = rows.indexOf(event.target);
    const steps: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 };
    if (event.key === 'Enter' && event.target.getAttribute('aria-pressed') === 'true') {
      event.preventDefault();
      edit(event.target);
    } else if (event.key === 'Delete' && event.target.getAttribute('aria-pressed') === 'true' && remove) {
      event.preventDefault();
      remove(event.target);
    } else if (steps[event.key] !== undefined) {
      event.preventDefault();
      const row = rows[Math.max(0, Math.min(rows.length - 1, steps[event.key]!))];
      if (row) select(row);
    }
  });
  return list;
}
