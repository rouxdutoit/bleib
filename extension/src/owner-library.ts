import { memoryCategory, type MemoryCategory } from '../../wallet/src/memory-assistance';
import { cleanFact, relevance } from '../../wallet/src/local-memory';
import { actions, button, element, iconButton } from './ui/elements';
import { categoryPill, searchField } from './ui/forms';
import { recordTipEvent, showTip, tipActionPerformed } from './ui/tips';
import { shortcutLabel, tipContents, tipRules } from './tip-catalog';
import { askQuestions } from './onboarding-questions-view';
import { plusGlyph } from './ui/icons';
import { emptyState, nudgeRow, ownerIcon, rowContent, textPair } from './ui/layout';
import { contextMenu, menuButton, type MenuEntry } from './ui/menu';
import { selectionList, splitView } from './ui/split-view';
import { exportReminder } from './owner-import-tour';
import { kindLabel, kindSymbol, type OwnerView, type Page } from './owner-controls';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { changeMemory, changeSharing, memoryDetailView, removeMemory } from './memory-detail-view';
import { memoryComposer } from './memory-composer';
import { formatDate, words, type MemoryDetail, type MemoryIndex } from './memory-library-copy';

type Sort = 'recent' | 'name' | 'category';
type Filter = 'all' | 'private' | 'always';
type Category = 'all' | MemoryCategory;
export type LibraryOptions = { review(): void; receipts(id?: string): Promise<void>; shortcuts(handle: (event: KeyboardEvent) => void): void;
  guard(handle: () => Promise<boolean>): void; nudge?: { key: string; text: string; action?: () => void }; protect?: () => void | Promise<void> };

export async function memories(view: OwnerView, options: LibraryOptions) {
  const { copy, language, stage } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const split = splitView(t('Memory list', 'Erinnerungsliste'), t('Memory details', 'Details zur Erinnerung'));
  const header = element('div', '', 'memory-list-header');
  const search = searchField(t('Search memories', 'Erinnerungen suchen'), 120, t('Clear search', 'Suche leeren'));
  const pills = element('div', '', 'category-pills');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', copy.kind);
  let category: Category = 'all';
  let filter: Filter = 'all';
  let sort: Sort = 'recent';
  let entries: MemoryIndex[] = [];
  const remind = desktop ? [] : await exportReminder(view);
  let protection: 'passkey' | 'passphrase' | undefined;
  let selected: string | undefined;
  let detail: ReturnType<typeof memoryDetailView> | undefined;
  let detailVersion = 0;
  let indexVersion = 0;
  let searchVersion = 0;
  let semantic = new Set<string>();
  let query = '';
  let limit = 80;

  const list = selectionList(row => split.isCompact() ? row.focus() : void select(row.dataset.memory!, false, true),
    row => void enterEdit(row.dataset.memory!), row => {
      const item = entries.find(entry => entry.id === row.dataset.memory);
      if (item) removeMemory(view, item, refresh);
    });
  const listBody = element('div', '', 'memory-list-body');
  const newButton = iconButton(t('New memory', 'Neue Erinnerung'), plusGlyph(), compose);
  newButton.classList.add('memory-add');
  newButton.setAttribute('aria-keyshortcuts', 'Meta+N Control+N');
  search.control.setAttribute('aria-keyshortcuts', 'Meta+F Control+F');
  const order = element('div');
  const pillRegion = element('div', '', 'category-pill-region');
  pillRegion.append(pills);
  // Chat access is taught by the top library tip; other nudges are one line of status.
  const access = options.nudge?.key === 'provider-access' ? options.nudge : undefined;
  const nudge = localNudge(view, access ? undefined : options.nudge);
  const tips = element('div', '', 'library-tip');
  const duplicates = nudgeRow(t('Duplicate memories', 'Doppelte Erinnerungen'), button(t('Review', 'Prüfen'), options.review));
  duplicates.hidden = true;
  const tools = actions(search.root, order, newButton);
  tools.classList.add('memory-column-toolbar');
  let sheet: HTMLDialogElement | undefined;
  header.append(tools, pillRegion, duplicates, tips, nudge);
  listBody.append(list);
  split.list.append(header, listBody);
  const context = element('div', '', 'memory-context');
  split.list.append(context);
  split.detail.append(emptyState(t('Select a memory', 'Wähle eine Erinnerung')));
  split.detail.firstElementChild?.classList.add('memory-detail-empty');
  stage.classList.add('split-workspace');
  stage.append(split.root);
  options.guard(async () => !detail || await detail.canLeave());

  function renderSorter(focus = false) {
    const sorting: [Sort, string][] = [['recent', t('Recently added', 'Zuletzt hinzugefügt')],
      ['name', t('Name', 'Name')], ['category', copy.kind]];
    const viewing: [Filter, string][] = [['all', t('All', 'Alle')],
      ['private', t('Private only', 'Nur private')], ['always', t('Always add', 'Immer hinzufügen')]];
    const menu = menuButton(t('View', 'Ansicht'), [
      { heading: t('Sort by', 'Sortieren nach') },
      ...sorting.map(([value, label]) => ({ label, checked: sort === value, run: () => { sort = value; rerender(true); } })),
      'separator', { heading: t('Show', 'Anzeigen') },
      ...viewing.map(([value, label]) => ({ label, checked: filter === value, run: () => { filter = value; rerender(true); } })),
    ], t('Sort and view', 'Sortierung und Ansicht'), 'form');
    order.replaceChildren(menu.root);
    if (focus) menu.trigger.focus();
  }

  function categories() {
    const counts = new Map<Category, number>([['all', entries.length]]);
    for (const entry of entries) {
      const key = memoryCategory(entry);
      if (key !== 'private') counts.set(key, (counts.get(key) ?? 0) + 1);
      if (entry.privateEntry) counts.set('private', (counts.get('private') ?? 0) + 1);
    }
    if (!counts.has(category)) category = 'all';
    const activeIndex = [...pills.children].findIndex(item => item === document.activeElement);
    const items = [...counts].sort(([a], [b]) => a === 'all' ? -1 : b === 'all' ? 1 :
      kindLabel(view, a).localeCompare(kindLabel(view, b), language));
    pills.replaceChildren(...items.map(([value, count]) => {
      const control = categoryPill(value === 'all' ? t('All', 'Alle') : kindLabel(view, value), count, category === value, () => {
        category = value;
        rerender();
      }, value === 'all' ? undefined : kindSymbol(value));
      control.dataset.category = value;
      control.tabIndex = category === value ? 0 : -1;
      return control;
    }));
    queueMicrotask(fadePills);
    if (activeIndex >= 0) (pills.children[activeIndex] as HTMLElement | undefined)?.focus();
  }

  function fadePills() {
    pillRegion.classList.toggle('has-previous-pills', pills.scrollLeft > 1);
    pillRegion.classList.toggle('has-more-pills', pills.scrollLeft + pills.clientWidth < pills.scrollWidth - 1);
  }
  pills.addEventListener('focusin', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    for (const option of pills.querySelectorAll('button')) option.tabIndex = option === event.target ? 0 : -1;
    event.target.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    fadePills();
  });
  pills.addEventListener('keydown', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const all = [...pills.querySelectorAll('button')];
    const index = all.indexOf(event.target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 :
      event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : undefined;
    if (next !== undefined) {
      event.preventDefault();
      all[next]?.focus();
    }
  });
  pills.addEventListener('scroll', fadePills, { passive: true });
  const pillSize = new ResizeObserver(() => {
    if (pills.isConnected) fadePills();
    else pillSize.disconnect();
  });
  pillSize.observe(pills);

  function filtered() {
    const found = entries.filter(entry => {
      const kind = memoryCategory(entry);
      if (category !== 'all' && (category === 'private' ? !entry.privateEntry : category !== kind)) return false;
      if (filter === 'private' && !entry.privateEntry || filter === 'always' && !entry.alwaysAdd &&
          !Object.values(entry.sharing ?? {}).includes('always') && !entry.automaticFor?.length) return false;
      return !query || semantic.has(entry.id) || [entry.title, kindLabel(view, kind), entry.privateEntry ? copy.private : '']
        .some(value => value.toLocaleLowerCase(language).includes(query)) || relevance(query, entry.title, entry.kind);
    });
    if (sort === 'recent') return found.sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
    return found.sort((a, b) => (sort === 'category' ?
      kindLabel(view, memoryCategory(a)).localeCompare(kindLabel(view, memoryCategory(b)), language) : 0) ||
      a.title.localeCompare(b.title, language, { sensitivity: 'base', numeric: true }));
  }

  function refreshRows() {
    const activeId = document.activeElement instanceof HTMLButtonElement ? document.activeElement.dataset.memory : undefined;
    const items = filtered();
    // An empty bleib is one sentence and one way to add (founder item 16): no rail, no selection pane.
    split.root.toggleAttribute('data-empty', !entries.length);
    pillRegion.hidden = !entries.length;
    if (selected && !items.some(item => item.id === selected) && !detail?.isEditing()) clearDetail();
    list.replaceChildren(...items.slice(0, limit).map((entry, index) => {
      const row = element('li', '', 'memory-row');
      const active = selected === entry.id;
      const trigger = button('', () => select(entry.id, true));
      trigger.classList.add('memory-choice');
      trigger.dataset.memory = entry.id;
      trigger.setAttribute('aria-pressed', String(active));
      trigger.tabIndex = active || !selected && index === 0 ? 0 : -1;
      const metadata = [];
      if (entry.privateEntry && category !== 'private') metadata.push(copy.private);
      if (entry.automaticFor?.length) metadata.push(entry.automaticFor.join(', '));
      else if (entry.lastUsed) metadata.push(t('Used', 'Verwendet') + ' ' + formatDate(entry.lastUsed, language));
      row.append(rowContent(trigger, ownerIcon(kindSymbol(memoryCategory(entry))), textPair(entry.title, metadata.join(' · '))));
      trigger.dataset.kind = memoryCategory(entry);
      contextMenu(trigger, (source, pointer) => openContext(entry, source, pointer));
      return row;
    }));
    listBody.replaceChildren(list);
    if (activeId) updateSelection(activeId);
    if (!items.length) {
      const message = query ? t(`No results for “${search.control.value.trim()}”`, `Keine Ergebnisse für „${search.control.value.trim()}“`) :
        !entries.length ? copy.empty : t('No memories in this view.', 'In dieser Ansicht gibt es keine Erinnerungen.');
      const placeholder = emptyState(message);
      if (query) placeholder.append(button(t('Clear search', 'Suche leeren'), () => {
        search.control.value = '';
        search.control.dispatchEvent(new Event('input', { bubbles: true }));
        search.control.focus();
      }));
      else if (!entries.length) placeholder.append(button(t('Add a memory', 'Erinnerung hinzufügen'), compose, true));
      else placeholder.append(button(t('Clear filters', 'Filter zurücksetzen'), () => { category = 'all'; filter = 'all'; rerender(); }));
      listBody.append(placeholder);
      if (!entries.length) listBody.append(...remind);
    } else if (items.length > limit) listBody.append(actions(button(copy.more, () => { limit += 80; refreshRows(); })));
  }

  function rerender(focus = false) {
    categories();
    renderSorter(focus);
    refreshRows();
  }

  function clearDetail() {
    selected = undefined;
    detail = undefined;
    detailVersion++;
    split.showDetail(false);
    const placeholder = emptyState(t('Select a memory', 'Wähle eine Erinnerung'));
    placeholder.classList.add('memory-detail-empty');
    split.detail.replaceChildren(placeholder);
  }

  async function back() {
    if (detail && !await detail.canLeave()) return;
    const id = selected;
    clearDetail();
    updateSelection(id);
  }

  function updateSelection(focus?: string) {
    for (const button of list.querySelectorAll<HTMLButtonElement>('.memory-choice')) {
      button.setAttribute('aria-pressed', String(button.dataset.memory === selected));
      button.tabIndex = button.dataset.memory === selected || !selected && button === list.querySelector('button') ? 0 : -1;
      if (focus && button.dataset.memory === focus) button.focus();
    }
  }

  async function readDetail(id: string) {
    const reply = await ownerCall({ action: 'memory-detail', id });
    if (!stage.isConnected || !view.report(reply)) return;
    return reply.value as MemoryDetail;
  }

  async function select(id: string, focusDetail: boolean, focusRow = false) {
    if (id !== selected && detail && !await detail.canLeave()) return;
    const version = ++detailVersion;
    selected = id;
    sessionStorage.setItem('bleib-selected-memory', id);
    updateSelection(focusRow ? id : undefined);
    detail = undefined;
    if (!split.isCompact() || focusDetail) split.showDetail(true);
    const value = await readDetail(id);
    if (!value || version !== detailVersion) return;
    detail = memoryDetailView(view, value, refresh, back, () => options.receipts(id));
    split.detail.replaceChildren(detail.tools, detail.root);
    if (focusDetail && split.isCompact()) detail.focus();
  }

  async function enterEdit(id: string) {
    if (selected !== id || !detail) await select(id, true);
    if (selected === id) {
      split.showDetail(true);
      detail?.edit();
    }
  }

  async function openContext(entry: MemoryIndex, source: HTMLElement, pointer: boolean) {
    const version = ++detailVersion;
    const value = await readDetail(entry.id);
    if (!value || !source.isConnected || version !== detailVersion) return;
    const copyValue = { label: t('Copy', 'Kopieren'), run: async () => {
        try { await navigator.clipboard.writeText(value.body.trim()); }
        catch { view.banner(t('Could not copy this memory.', 'Die Erinnerung konnte nicht kopiert werden.')); }
    } };
    const edit = { label: copy.edit, run: () => enterEdit(entry.id) };
    const erase = { label: copy.delete, destructive: true, run: () => removeMemory(view, entry, refresh) };
    const rule = value.workingRule;
    const menu = menuButton(t('Memory actions', 'Aktionen für die Erinnerung'), rule ? [
      ...(rule.pack ? [] : [edit]), copyValue, {
        label: rule.disabled ? t('Turn on rule', 'Regel einschalten') : t('Turn off rule', 'Regel ausschalten'),
        run: async () => {
          if (view.report(await ownerCall({ action: 'working-rule-enabled', id: value.id, version: value.version, enabled: Boolean(rule.disabled) }))) {
            await refresh(value.id);
          }
        },
      }, ...(rule.pack ? [] : ['separator', erase] as const),
    ] : [
      edit, copyValue,
      { label: value.fixedPrivacy ? t('Always private', 'Immer privat') :
        value.privateEntry ? t('Mark as Not Private', 'Als nicht privat markieren') : t('Mark as Private', 'Als privat markieren'),
        disabled: value.fixedPrivacy, run: () => changeMemory(view, value,
          { sensitive: !value.privateEntry, ownerOnly: false }, refresh) },
      { label: t('Always add for…', 'Immer hinzufügen für …'), submenu: value.choices.map(ai => ({
        label: ai.name, checked: ai.choice === 'always', disabled: ai.choice !== 'always' && !ai.allowed,
        run: () => changeSharing(view, value, ai.id, ai.choice === 'always' ? 'ask' : 'always', refresh),
      })), disabled: !value.choices.length },
      'separator', erase,
    ] satisfies MenuEntry[]);
    menu.trigger.hidden = true;
    context.replaceChildren(menu.root);
    menu.open(false, source, pointer);
  }

  async function refresh(id?: string, reveal = true) {
    const oldOrder = filtered().map(item => item.id);
    const ticket = ++indexVersion;
    const accumulated: MemoryIndex[] = [];
    let offset: number | null = 0;
    do {
      const reply = await ownerCall({ action: 'memory-index', offset });
      if (!stage.isConnected || ticket !== indexVersion || !view.report(reply)) return;
      const page = reply.value as Page<MemoryIndex>;
      accumulated.push(...page.items);
      offset = page.next;
      entries = [...accumulated];
      if (accumulated.length === page.items.length && !id) rerender();
    } while (offset !== null);
    // Ask only when the offer can be seen: a sheet on top would use it up unseen.
    if (options.protect && entries.length && !protection && !document.querySelector('dialog[open]')) {
      const result = await ownerMessage({ action: 'needs-protection' });
      if (!stage.isConnected || ticket !== indexVersion) return;
      if (result.state === 'tip') protection = result.value === 'passphrase' ? 'passphrase' : 'passkey';
    }
    if (!id && selected) {
      const index = oldOrder.indexOf(selected);
      id = [selected, oldOrder[index + 1], oldOrder[index - 1]].find(candidate => candidate && entries.some(entry => entry.id === candidate));
    }
    if (id && !entries.some(entry => entry.id === id)) id = undefined;
    if (!id) {
      clearDetail();
      if (!split.isCompact()) id = filtered()[0]?.id;
    }
    rerender();
    if (id) await select(id, reveal);
    // One band above the list: the chat-access tip outranks everything, then duplicates, then any other tip, then a nudge.
    const titles = entries.map(item => cleanFact(item.title));
    let repeats = false;
    if (new Set(titles).size !== titles.length) {
      const tidy = await ownerCall({ action: 'tidy-memories' });
      if (ticket !== indexVersion || !stage.isConnected) return;
      repeats = tidy.state === 'owner_ok' && (tidy.value as { type: string }[]).some(item => item.type === 'duplicate');
    }
    await libraryTip(repeats);
    const tipShown = tips.hasChildNodes();
    duplicates.hidden = !repeats || tipShown;
    nudge.hidden = repeats || tipShown;
  }

  // One tip at a time, chosen by the rules in tip-catalog.ts. The empty state already teaches adding.
  async function libraryTip(band = false) {
    if (desktop || !stage.isConnected) return;
    // Without chat access bleib does nothing in the AIs, so that tip outranks every other one, even when empty.
    if (!entries.length && !access) return;
    const contents = tipContents(language, {
      'chat-access': access?.action, protect: options.protect, answers: () => askQuestions(view, true),
      'try-chat': async () => { await ownerMessage({ action: 'provider-settings' }); },
      'connect-app': () => { location.hash = 'ais'; },
    }, { passphrase: protection === 'passphrase', shortcut: shortcutLabel() });
    await showTip(tipRules, 'library', contents, id => id === 'shortcut' ? { anchor: newButton, compact: node => tips.replaceChildren(node) } : { mount: node => tips.replaceChildren(node) }, {
      // While the duplicates row holds the band, only a tip that outranks it or points at a control may show.
      'chat-access': Boolean(access), 'passkey-domain': false, protect: !band && Boolean(entries.length && protection && options.protect),
      answers: !band && entries.length > 0,
      // Try it in a chat retires once bleib has added something in a chat.
      'try-chat': !band && entries.length > 0 && !entries.some(entry => entry.lastUsed), shortcut: entries.length > 0,
      'connect-app': !band,
    });
  }

  function compose() {
    if (sheet?.open) return;
    void (async () => {
      if (detail && !await detail.canLeave()) return;
      if (sheet?.open || !stage.isConnected) return;
      if (split.isCompact() && selected) clearDetail();
      newButton.focus();
      sheet = memoryComposer(view, added, () => { sheet = undefined; });
    })();
  }

  function added(id?: string) {
    void recordTipEvent('manual-add');
    search.control.value = '';
    search.control.dispatchEvent(new Event('input', { bubbles: true }));
    category = 'all';
    filter = 'all';
    return refresh(id, !split.isCompact());
  }

  search.control.addEventListener('input', async () => {
    const version = ++searchVersion;
    query = search.control.value.trim().toLocaleLowerCase(language);
    semantic = new Set();
    refreshRows();
    if (!query) return;
    const reply = await ownerCall({ action: 'memory-search', query, language });
    if (version !== searchVersion || !stage.isConnected || reply.state !== 'owner_ok') return;
    semantic = new Set(reply.value as string[]);
    refreshRows();
  });
  options.shortcuts(event => {
    if (!stage.isConnected || !event.isTrusted) return;
    if (event.defaultPrevented || (!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.target instanceof Element &&
        event.target.closest('dialog')) return;
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      if (split.isCompact() && selected) void back().then(() => { if (!selected) search.control.focus(); });
      else search.control.focus();
    } else if (event.key.toLowerCase() === 'n') {
      event.preventDefault();
      void tipActionPerformed('shortcut-used');
      compose();
    }
  });
  const savedSelection = sessionStorage.getItem('bleib-selected-memory');
  await refresh(savedSelection ?? undefined, !split.isCompact());
  if (FIXTURE_ORIGIN && /^http:\/\/localhost:\d+$/u.test(FIXTURE_ORIGIN)) Object.assign(globalThis, { async bleibPreviewOwner(mode: string) {
    const entry = entries[0];
    const row = list.querySelector<HTMLButtonElement>('.memory-choice');
    if (!entry || !row) return;
    if (mode === 'detail') await select(entry.id, false);
    if (mode === 'editing') await enterEdit(entry.id);
    if (mode === 'delete') removeMemory(view, entry, refresh);
    if (mode === 'context') await openContext(entry, row, true);
    if (mode === 'new') compose();
    if (mode === 'category') { category = memoryCategory(entry); rerender(); }
    if (mode === 'search' || mode === 'no-results') {
      search.control.value = mode === 'search' ? entry.title.split(/\s+/u).at(-1) ?? entry.title : 'unknown 2042';
      search.control.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } });
}

function localNudge(view: OwnerView, item?: LibraryOptions['nudge']) {
  const area = element('div', '', 'memory-nudge');
  if (!item || sessionStorage.getItem('bleib-dismissed-' + item.key)) return area;
  const dismiss = button(words(view.language, 'Dismiss', 'Ausblenden'), () => {
    sessionStorage.setItem('bleib-dismissed-' + item.key, '1');
    area.replaceChildren();
  });
  dismiss.classList.add('plain');
  area.append(nudgeRow(item.text, dismiss));
  return area;
}
