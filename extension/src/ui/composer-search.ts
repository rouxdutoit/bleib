import { announcer } from './announcer';
import { button, element, pressButton } from './elements';
import { inlineProgress, searchField } from './forms';
import { pageLabel } from './page-text';
import { anchoredPopover } from './popover';
import { duration } from './position';

export type SearchRow = { id: string; label: string; detail?: string; preview?: string };
export type SearchLabels = { search: string; clear: string; results: string; looking: string; nothing: string;
  none: (query: string) => string; count: (count: number) => string };
// `find` answers undefined when bleib can't search (locked, no access, the page changed): the sheet closes and the caller
// says why where it says everything else.
// `note`: a line under the results, such as that Private details don't show here.
type SearchSource = { find(query: string): Promise<{ rows: SearchRow[]; note?: string } | undefined>; choose(id: string): void; closed?(): void };

// Search Your bleib at the composer, as Safari's AutoFill opens Passwords: a compact sheet at the key with a
// search field and the matching memories as rows. Choosing one adds it as a pick does, and the chat stays where it is.
export function composerSearch(labels: SearchLabels, source: SearchSource) {
  const popover = anchoredPopover('composer-search', 'dialog', labels.search);
  const { panel } = popover;
  const search = searchField(labels.search, 120, labels.clear);
  const results = element('div', '', 'menu-items composer-search-results');
  results.setAttribute('role', 'group');
  results.setAttribute('aria-label', labels.results);
  const live = announcer();
  panel.append(search.root, results, live.node);
  let anchor: HTMLElement | undefined;
  let revision = 0;
  // The revision whose matches are on screen: Return never chooses a row left from what was typed before.
  let shown = -1;
  let typing: ReturnType<typeof setTimeout> | undefined;
  let loading: ReturnType<typeof setTimeout> | undefined;

  function row(item: SearchRow) {
    const control = button('', () => {
      close(true);
      source.choose(item.id);
    });
    control.classList.add('menu-item', 'composer-search-row');
    control.append(pageLabel(item.label, 'menu-label'), ...(item.detail ? [pageLabel(item.detail, 'menu-detail')] : []));
    if (item.preview) {
      control.append(pageLabel(item.preview, 'menu-preview'));
      control.setAttribute('aria-description', item.preview);
    }
    control.setAttribute('aria-label', item.detail ? `${item.label}, ${item.detail}` : item.label);
    return control;
  }

  async function refresh(version: number) {
    const query = search.control.value.trim();
    loading = setTimeout(() => {
      if (version === revision) results.replaceChildren(inlineProgress(labels.looking));
    }, duration(panel, '--busy-delay'));
    const found = await source.find(query);
    clearTimeout(loading);
    if (version !== revision || !popover.isOpen()) return;
    if (!found) { close(false); return; }
    const { rows, note } = found;
    const empty = query ? labels.none(query) : labels.nothing;
    results.replaceChildren(...rows.length ? rows.map(row) : [element('p', empty, 'composer-search-empty')],
      ...note ? [element('p', note, 'composer-search-empty')] : []);
    shown = version;
    live.say([rows.length ? labels.count(rows.length) : empty, note].filter(Boolean).join(' '));
  }

  function rows() { return [...results.querySelectorAll<HTMLButtonElement>('.composer-search-row')]; }

  function close(restoreFocus: boolean) {
    revision++;
    clearTimeout(typing);
    clearTimeout(loading);
    popover.hide();
    if (restoreFocus) anchor?.focus({ preventScroll: true });
  }

  function open(from: HTMLElement) {
    anchor = from;
    search.setValue('');
    results.replaceChildren();
    // At a composer the sheet opens upward, as the menu it came from does, so it never covers the draft or Send.
    panel.classList.toggle('opens-up', Boolean(from.closest('[data-composer-attached]:not([data-dock="below"])')));
    popover.show(from);
    search.focusForSearch();
    void refresh(++revision);
  }

  search.control.addEventListener('input', () => {
    const version = ++revision;
    clearTimeout(typing);
    typing = setTimeout(() => { void refresh(version); }, 60);
  });
  search.control.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const first = rows()[0];
    if (!first || !['ArrowDown', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    // Return chooses the first match, as Return in Spotlight opens the top hit.
    if (event.key === 'Enter') { if (shown === revision) pressButton(first, event); }
    else first.focus();
  });
  results.addEventListener('keydown', event => {
    const list = rows();
    const index = list.indexOf(event.target as HTMLButtonElement);
    const steps: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: list.length - 1 };
    if (index < 0 || steps[event.key] === undefined) return;
    event.preventDefault();
    (list[steps[event.key]!] ?? (steps[event.key]! < 0 ? search.control : list.at(-1)))?.focus();
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    // Escape clears the field first, as a search field does, then closes the sheet.
    if (!search.control.value || event.target !== search.control) { close(true); return; }
    search.setValue('');
    void refresh(++revision);
  });
  // Typing here is bleib's, not the page's: an AI's own shortcuts never see it (some move focus to their composer).
  for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input']) panel.addEventListener(type, event => event.stopPropagation());
  panel.addEventListener('focusout', event => {
    if (popover.isOpen() && !panel.contains(event.relatedTarget as Node | null)) close(false);
  });
  panel.addEventListener('toggle', () => { if (!popover.isOpen()) source.closed?.(); });
  return { panel, open, close, isOpen: popover.isOpen };
}
