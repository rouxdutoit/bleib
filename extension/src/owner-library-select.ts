import { actions, button, element, iconButton } from './ui/elements';
import { drawTick, materialSymbol } from './ui/icons';
import { emptyState } from './ui/layout';
import type { OwnerView } from './owner-controls';
import { words } from './memory-library-copy';

type Item = { id: string; version: number };
type SelectionHost = {
  // The rows the library shows, in their order (all of them, also those past "Show More").
  shown(): Item[];
  // The row buttons on screen.
  rows(): HTMLButtonElement[];
  // The one memory open before selecting began, where a first Shift-click starts its range.
  current(): string | undefined;
  // Select began or ended: the library redraws its rows and detail.
  changed(): void;
  remove(count: number): void;
};

// Select in Your bleib, as a Mac list selects: ⌘- or Ctrl-click adds a row, Shift-click a range, ⌘A or
// Ctrl+A all of them, and Select in the toolbar does the same without keys. Delete then takes the selection out in one
// step with one Undo; Escape or Done ends it.
export function memorySelection(view: OwnerView, host: SelectionHost) {
  const { copy, language } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const chosen = new Set<string>();
  let active = false;
  let anchor: string | undefined;
  // A toolbar symbol beside New, so the search field keeps its width in German too; its name says Select.
  const start = iconButton(t('Select', 'Auswählen'), materialSymbol('check_circle'), () => enter([]));
  start.classList.add('memory-select');
  const all = button('', () => (everything() ? clear() : selectAll()));
  const count = element('span', '', 'memory-select-count');
  const erase = button(copy.delete, removeChosen);
  erase.classList.add('destructive');
  const done = button(t('Done', 'Fertig'), leave, true);
  // As iOS Photos selects: Select All and Done at the top, the count and Delete in a bar under the list.
  const bar = actions(all, done);
  bar.classList.add('memory-column-toolbar', 'memory-select-toolbar');
  bar.hidden = true;
  const footer = actions(count, erase);
  footer.classList.add('memory-select-footer');
  footer.hidden = true;
  const summary = emptyState('');
  summary.classList.add('memory-detail-empty');
  summary.setAttribute('aria-live', 'polite');

  const everything = () => host.shown().length > 0 && host.shown().every(item => chosen.has(item.id));

  // Toggling repaints the rows in place, so focus and scroll stay where the person is.
  function paint() {
    const shown = new Set(host.shown().map(item => item.id));
    for (const id of [...chosen]) if (!shown.has(id)) chosen.delete(id);
    for (const row of host.rows()) row.setAttribute('aria-checked', String(chosen.has(row.dataset.memory!)));
    all.textContent = everything() ? t('Deselect All', 'Auswahl aufheben') : t('Select All', 'Alle auswählen');
    const label = chosen.size ? t(`${chosen.size} selected`, `${chosen.size} ausgewählt`) : t('Select memories', 'Erinnerungen auswählen');
    count.textContent = label;
    summary.querySelector('h2')!.textContent = label;
    if (chosen.size) erase.removeAttribute('aria-disabled');
    else erase.setAttribute('aria-disabled', 'true');
  }

  function enter(ids: string[]) {
    active = true;
    chosen.clear();
    for (const id of ids) chosen.add(id);
    anchor = ids.at(-1);
    bar.hidden = false;
    footer.hidden = false;
    host.changed();
    paint();
  }

  function leave() {
    if (!active) return;
    active = false;
    chosen.clear();
    anchor = undefined;
    bar.hidden = true;
    footer.hidden = true;
    host.changed();
  }

  function range(from: string, to: string) {
    const ids = host.shown().map(item => item.id);
    const [a, b] = [ids.indexOf(from), ids.indexOf(to)].sort((x, y) => x - y);
    if (a! < 0) chosen.add(to);
    else for (const id of ids.slice(a, b! + 1)) chosen.add(id);
  }

  // A row's click while selecting, or with ⌘, Ctrl or Shift: true when the selection took it.
  function click(id: string, event: MouseEvent) {
    const adding = event.metaKey || event.ctrlKey;
    if (!active && !adding && !event.shiftKey) return false;
    if (!active) {
      const open = host.current();
      enter(open ? [open] : []);
    }
    if (event.shiftKey && anchor) range(anchor, id);
    else if (chosen.has(id)) chosen.delete(id);
    else chosen.add(id);
    if (!event.shiftKey || !anchor) anchor = id;
    paint();
    return true;
  }

  function selectAll() {
    if (!active) enter([]);
    for (const item of host.shown()) chosen.add(item.id);
    paint();
  }

  function clear() {
    chosen.clear();
    paint();
  }

  const items = () => host.shown().filter(item => chosen.has(item.id));

  function removeChosen() {
    if (chosen.size) host.remove(items().length);
  }

  // Delete or Backspace deletes the selection, Escape ends Select; true when the key was the selection's.
  function keydown(event: KeyboardEvent) {
    if (!active || event.defaultPrevented || event.target instanceof Element && event.target.closest('input, textarea, dialog')) return false;
    if (event.key === 'Escape') leave();
    else if (['Delete', 'Backspace'].includes(event.key) && chosen.size) removeChosen();
    else return false;
    event.preventDefault();
    return true;
  }

  // A row while selecting is a checkbox that says whether it is chosen, and leads with the selection circle a Mac or
  // iPhone list draws in Select (filled with a tick once chosen).
  function decorate(row: HTMLButtonElement) {
    if (!active) return;
    row.removeAttribute('aria-pressed');
    row.setAttribute('role', 'checkbox');
    row.setAttribute('aria-checked', String(chosen.has(row.dataset.memory!)));
    if (row.querySelector('.select-circle')) return;
    const circle = element('span', '', 'select-circle');
    circle.setAttribute('aria-hidden', 'true');
    circle.append(drawTick());
    row.prepend(circle);
  }

  return { start, bar, footer, summary, isActive: () => active, items, click, selectAll, decorate, keydown, leave, paint };
}
