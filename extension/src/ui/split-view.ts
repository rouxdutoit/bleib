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
  // Type-select, as a Finder or Mail list: typed letters jump to the first row that starts with them (accessibility P2-23).
  let typed = '';
  let typedAt = 0;
  list.addEventListener('keydown', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const rows = [...list.querySelectorAll('button')];
    const index = rows.indexOf(event.target);
    if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      typed = (event.timeStamp - typedAt < 1000 ? typed : '') + event.key.toLocaleLowerCase();
      typedAt = event.timeStamp;
      const match = rows.find(row => (row.textContent ?? '').trim().toLocaleLowerCase().startsWith(typed));
      if (match) { event.preventDefault(); select(match); }
      return;
    }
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
