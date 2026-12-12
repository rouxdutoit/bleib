import { everyAIImported, readChecklist } from './import-checklist';
import { sites } from './providers';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import { clientDisplayName } from '../../wallet/src/client-names';
import { cleanFact, relevance } from '../../wallet/src/local-memory';
import { actions, button, element, iconButton } from './ui/elements';
import { searchField } from './ui/forms';
import { categoryItems, type Category } from './owner-categories';
import { recordTipEvent, showTip, tipActionPerformed, visibleTip } from './ui/tips';
import { shortcutLabel, tipContents, tipRules } from './tip-catalog';
import { askQuestions } from './onboarding-questions-view';
import { plusGlyph } from './ui/icons';
import { backControl, emptyState, nudgeRow, ownerIcon, rowContent, textPair } from './ui/layout';
import { contextMenu, menuButton, type MenuEntry } from './ui/menu';
import { selectionList, splitView } from './ui/split-view';
import { exportReminder, importPicker } from './owner-import-tour';
import { kindChoiceLabel, kindLabel, kindSymbol, type OwnerView, type Page } from './owner-controls';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { changeMemory, changeSharing, memoryDetailView, removeMemory } from './memory-detail-view';
import { removeImport, removeMemories } from './memory-bulk-delete';
import { memorySelection } from './owner-library-select';
import { memoryComposer } from './memory-composer';
import { mergeIdenticalCopies } from './memory-review';
import { formatDate, words, type MemoryDetail, type MemoryIndex } from './memory-library-copy';

type Sort = 'recent' | 'name' | 'category';
type Filter = 'all' | 'always';
// The window's sidebar lists the categories (Passwords); the library reports them and hears which one is chosen.
type CategoryList = { selected: Category; show(items: ReturnType<typeof categoryItems>, selected: Category): void;
  listen(choose: (key: Category) => void): void };
export type LibraryOptions = { review(): void; receipts(id?: string): Promise<void>; shortcuts(handle: (event: KeyboardEvent) => void): void;
  categories: CategoryList;
  guard(handle: () => Promise<boolean>): void; nudge?: { key: string; text: string; action?: () => void }; protect?: () => void | Promise<void>;
  // A tell on screen (the setup moment) holds the first tip until it has gone: one card at a time.
  tipsAfter?: Promise<void> };

export async function memories(view: OwnerView, options: LibraryOptions) {
  const { copy, language, stage } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const split = splitView(t('Memory list', 'Erinnerungsliste'), t('Memory details', 'Details zur Erinnerung'));
  const header = element('div', '', 'memory-list-header');
  const search = searchField(t('Search memories', 'Erinnerungen suchen'), 120, t('Clear Search', 'Suche leeren'), t('Search', 'Suchen'));
  // Without a sidebar (below 45em) the categories are one pop-up button at the head of the list.
  const picker = element('div', '', 'category-popup');
  let category: Category = options.categories.selected;
  let filter: Filter = 'all';
  let sort: Sort = 'recent';
  let entries: MemoryIndex[] = [];
  let indexed = false;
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

  const list = selectionList(row => split.isCompact() || selection.isActive() ? row.focus() : void select(row.dataset.memory!, false, true),
    row => void enterEdit(row.dataset.memory!), row => {
      const item = entries.find(entry => entry.id === row.dataset.memory);
      if (item) removeMemory(view, item, afterDelete(item.id));
    });
  // Delete keeps the person's place, as Mail and Passwords do: the next memory (or the one before
  // it) is selected, and a keyboard user's focus moves to its row. Undo selects the restored memory.
  const afterDelete = (id: string) => {
    const shown = filtered().map(item => item.id);
    const at = shown.indexOf(id);
    const next = shown[at + 1] ?? shown[at - 1];
    const keyboard = list.contains(document.activeElement) || document.activeElement === document.body;
    return async (restored?: string) => {
      await refresh(restored ?? next, Boolean(restored));
      if (!restored && keyboard && selected) updateSelection(selected);
    };
  };
  const selection = memorySelection(view, {
    shown: () => filtered().map(({ id, version }) => ({ id, version })),
    rows: () => [...list.querySelectorAll<HTMLButtonElement>('.memory-choice')],
    current: () => selected,
    changed: selectionChanged,
    // One memory goes as Delete takes one, with no alert; more ask once. The index is read again at Delete, so the
    // selection goes as it is now even if something changed elsewhere meanwhile.
    remove: count => {
      const only = count === 1 ? entries.find(entry => entry.id === selection.items()[0]?.id) : undefined;
      if (only) void removeMemory(view, only, afterSelection);
      else removeMemories(view, count, async () => { await refreshBehind(); return selection.items(); }, afterSelection);
    },
  });
  // A Delete from Select ends Select and keeps the keyboard in the list, so ⌘Z is one key away; its Undo selects the
  // first memory it brought back.
  const afterSelection = async (restored?: string) => {
    selection.leave();
    await refresh(restored, Boolean(restored));
    if (!restored) (list.querySelector<HTMLButtonElement>('.memory-choice[tabindex="0"]') ?? listBody.querySelector('button'))?.focus({ preventScroll: true });
  };
  const listBody = element('div', '', 'memory-list-body');
  const newButton = iconButton(t('New memory', 'Neue Erinnerung'), plusGlyph(), compose);
  newButton.classList.add('memory-add');
  newButton.setAttribute('aria-keyshortcuts', 'Meta+N Control+N');
  search.control.setAttribute('aria-keyshortcuts', 'Meta+F Control+F');
  const order = element('div');
  // Chat access is taught by the top library tip; other nudges are one line of status.
  const access = options.nudge?.key === 'provider-access' ? options.nudge : undefined;
  const nudge = localNudge(view, access ? undefined : options.nudge);
  const tips = element('div', '', 'library-tip');
  const duplicates = nudgeRow(t('Duplicate memories', 'Doppelte Erinnerungen'), button(t('Review', 'Prüfen'), options.review, true));
  duplicates.hidden = true;
  const tools = actions(search.root, order, selection.start, newButton);
  tools.classList.add('memory-column-toolbar');
  let sheet: HTMLDialogElement | undefined;
  header.append(tools, selection.bar, picker, duplicates, tips, nudge);
  listBody.append(list);
  split.list.append(header, listBody);
  const context = element('div', '', 'memory-context');
  split.list.append(context, selection.footer);
  split.detail.append(emptyState(t('Select a memory', 'Wähle eine Erinnerung')));
  split.detail.firstElementChild?.classList.add('memory-detail-empty');
  split.root.addEventListener('keydown', event => { selection.keydown(event); });
  stage.classList.add('split-workspace');
  stage.append(split.root);
  // Below the sidebar breakpoint, Back belongs beside the window title, like a Settings pane.
  const compactBack = backControl(t('Back to Memories', 'Zurück zu Erinnerungen'), back);
  compactBack.classList.add('split-back', 'memory-toolbar-back');
  stage.querySelector('.owner-toolbar .detail-heading')?.prepend(compactBack);
  options.guard(async () => !detail || await detail.canLeave());
  options.categories.listen(key => {
    category = key;
    rerender();
  });

  function renderSorter(focus = false) {
    const sorting: [Sort, string][] = [['recent', t('Recently Added', 'Zuletzt hinzugefügt')],
      ['name', t('Name', 'Name')], ['category', copy.kind]];
    // Private is one place, the sidebar's scope (the category pop-up when narrow), so View does not repeat it.
    const viewing: [Filter, string][] = [['all', t('All', 'Alle')], ['always', t('Always Added', 'Immer hinzugefügt')]];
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
    const items = categoryItems(view, entries);
    // A category from the URL waits for the whole index before it gives way to All.
    if (indexed && !items.some(item => item.key === category)) category = 'all';
    options.categories.show(items, category);
    const focused = picker.contains(document.activeElement);
    const choiceLabel = (item: typeof items[number]) => item.key === 'all' ? item.label : kindChoiceLabel(view, item.key);
    const selected = items.find(item => item.key === category);
    const label = selected ? choiceLabel(selected) : t('All', 'Alle');
    const menu = menuButton(label, items.map(item => ({ label: choiceLabel(item), name: true, checked: item.key === category, run: () => {
      category = item.key;
      rerender();
      picker.querySelector('button')?.focus();
    } })), copy.kind + ', ' + label, 'popup');
    picker.replaceChildren(menu.root);
    if (focused) menu.trigger.focus();
  }

  function filtered() {
    const found = entries.filter(entry => {
      const kind = memoryCategory(entry);
      if (category !== 'all' && (category === 'private' ? !entry.privateEntry : category !== kind)) return false;
      if (filter === 'always' && !entry.alwaysAdd &&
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
    picker.hidden = !entries.length;
    if (selected && !items.some(item => item.id === selected) && !detail?.isEditing()) clearDetail();
    list.replaceChildren(...items.slice(0, limit).map((entry, index) => {
      const row = element('li', '', 'memory-row');
      const active = selected === entry.id;
      const trigger = button('', event => selection.click(entry.id, event) ? undefined : select(entry.id, true));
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
      selection.decorate(trigger);
      contextMenu(trigger, (source, pointer) => openContext(entry, source, pointer));
      return row;
    }));
    listBody.replaceChildren(list);
    if (activeId) updateSelection(activeId);
    if (selection.isActive()) selection.paint();
    if (!items.length) {
      const message = query ? t(`No results for “${search.control.value.trim()}”`, `Keine Ergebnisse für „${search.control.value.trim()}“`) :
        !entries.length ? copy.empty : t('No memories in this view.', 'In dieser Ansicht gibt es keine Erinnerungen.');
      const placeholder = emptyState(message);
      if (query) placeholder.append(button(t('Clear Search', 'Suche leeren'), () => {
        search.control.value = '';
        search.control.dispatchEvent(new Event('input', { bubbles: true }));
        search.control.focus();
      }));
      // An empty bleib leads with bringing what the AIs already know (one tap does the most), then adding one by hand;
      // once every AI is in, Add a Memory is the one thing left.
      else if (!entries.length && !desktop && !everyAIImported(localStorage, sites)) {
        const add = button(t('Add a Memory', 'Erinnerung hinzufügen'), compose);
        placeholder.append(actions(add, button(t('Bring Your Memories', 'Erinnerungen mitnehmen'), () => importPicker(view), true)));
      } else if (!entries.length) placeholder.append(button(t('Add a Memory', 'Erinnerung hinzufügen'), compose, true));
      else placeholder.append(button(t('Clear Filters', 'Filter zurücksetzen'), () => { category = 'all'; filter = 'all'; rerender(); }));
      listBody.append(placeholder);
      if (!entries.length) listBody.append(...remind);
    } else if (items.length > limit) listBody.append(actions(button(copy.more, () => { limit += 80; refreshRows(); })));
  }

  // Select shows the count where a memory's details would be, and ending it opens the first memory again.
  function selectionChanged() {
    tools.hidden = selection.isActive();
    clearDetail();
    if (selection.isActive()) split.detail.replaceChildren(selection.summary);
    refreshRows();
    // Ending Select catches up with what changed elsewhere meanwhile, and opens the first memory again.
    if (!selection.isActive()) void refreshBehind();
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
      if (!selection.isActive()) button.setAttribute('aria-pressed', String(button.dataset.memory === selected));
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
    detail = memoryDetailView(view, value, refresh, back, () => options.receipts(id), (imported, leaving) => removeImport(view, imported, async restored => {
      leaving();
      await afterSelection(restored);
    }));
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
    const erase = { label: copy.delete, destructive: true, run: () => removeMemory(view, entry, afterDelete(entry.id)) };
    const imported = value.origin === 'import' ? value.source : undefined;
    const displaySource = imported && clientDisplayName(imported);
    const removeSource = imported ? [{ label: t(`Remove Everything from ${displaySource}’s Import…`, `Alles aus dem Import von ${displaySource} entfernen …`),
      destructive: true, run: () => removeImport(view, imported, afterSelection) }] : [];
    const rule = value.workingRule;
    const menu = menuButton(t('Memory actions', 'Aktionen für die Erinnerung'), rule ? [
      ...(rule.pack ? [] : [edit]), copyValue, {
        label: rule.disabled ? t('Switch On Rule', 'Regel einschalten') : t('Switch Off Rule', 'Regel ausschalten'),
        run: async () => {
          if (view.report(await ownerCall({ action: 'working-rule-enabled', id: value.id, version: value.version, enabled: Boolean(rule.disabled) }))) {
            await refresh(value.id);
          }
        },
      }, ...(rule.pack ? [] : ['separator', erase] as const),
    ] : [
      edit, copyValue,
      { label: value.fixedPrivacy ? t('Always Private', 'Immer privat') :
        value.privateEntry ? t('Mark as Not Private', 'Als nicht privat markieren') : t('Mark as Private', 'Als privat markieren'),
        disabled: value.fixedPrivacy, run: () => changeMemory(view, value,
          { sensitive: !value.privateEntry, ownerOnly: false }, refresh) },
      { label: t('Always Add For', 'Immer hinzufügen für'), submenu: value.choices.map(ai => ({
        label: ai.name, checked: ai.choice === 'always', disabled: ai.choice !== 'always' && !ai.allowed,
        run: () => changeSharing(view, value, ai.id, ai.choice === 'always' ? 'ask' : 'always', refresh),
      })), disabled: !value.choices.length },
      'separator', erase, ...removeSource,
    ] satisfies MenuEntry[]);
    menu.trigger.hidden = true;
    context.replaceChildren(menu.root);
    menu.open(false, source, pointer);
  }

  async function refresh(id?: string, reveal = true) {
    const oldOrder = filtered().map(item => item.id);
    const ticket = ++indexVersion;
    indexed = false;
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
    indexed = true;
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
      const found = tidy.state === 'owner_ok' ? tidy.value as Parameters<typeof mergeIdenticalCopies>[1] : [];
      if (await mergeIdenticalCopies(view, found, () => refresh(id, false))) return;
      repeats = found.some(item => item.type === 'duplicate');
    }
    await libraryTip(repeats);
    const tipShown = tips.hasChildNodes();
    duplicates.hidden = !repeats || tipShown;
    nudge.hidden = repeats || tipShown;
  }

  // Protect is offered only where the person sees it: never in this tab while they are in the AI's tab, nor during an
  // import still going on there; the next time this tab shows, it gets its turn.
  function protectSeen() {
    const touring = Boolean(readChecklist(localStorage, sites)?.active);
    if (document.visibilityState === 'visible' && !touring) return true;
    if (!touring) document.addEventListener('visibilitychange', () => { if (stage.isConnected && document.visibilityState === 'visible') void libraryTip(); }, { once: true });
    return false;
  }

  // One tip at a time, chosen by the rules in tip-catalog.ts. The empty state already teaches adding.
  async function libraryTip(band = false) {
    if (desktop || !stage.isConnected) return;
    // Without chat access bleib does nothing in the AIs, so that tip outranks every other one, even when empty.
    if (!entries.length && !access) return;
    await options.tipsAfter;
    if (!stage.isConnected) return;
    const contents = tipContents(language, {
      'chat-access': access?.action, protect: options.protect, answers: () => askQuestions(view, true),
      'try-chat': async () => { await ownerMessage({ action: 'provider-settings' }); },
      'connect-app': () => { location.hash = 'ais'; },
    }, { passphrase: protection === 'passphrase', shortcut: shortcutLabel() });
    const shown = await showTip(tipRules, 'library', contents, id => id === 'shortcut' ? { anchor: newButton, compact: node => tips.replaceChildren(node) } : { mount: node => tips.replaceChildren(node) }, {
      // While the duplicates row holds the band, only a tip that outranks it or points at a control may show.
      'chat-access': Boolean(access), protect: !band && Boolean(entries.length && protection && options.protect) && protectSeen(),
      answers: !band && entries.length > 0,
      // Try it in a chat retires once bleib has added something in a chat.
      'try-chat': !band && entries.length > 0 && !entries.some(entry => entry.lastUsed), shortcut: entries.length > 0,
      'connect-app': !band,
    });
    // The offer counts as made only once its tip is on screen; until then it waits for the next library visit.
    if (shown && visibleTip() === 'protect') {
      protection = undefined;
      await ownerMessage({ action: 'protection-shown' });
    }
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
    } else if (event.key.toLowerCase() === 'a' && entries.length && !(event.target instanceof Element && event.target.closest('input, textarea'))) {
      // ⌘A or Ctrl+A selects every memory in view, as in a Mac list; in the search field it selects the text.
      event.preventDefault();
      selection.selectAll();
    } else if (event.key.toLowerCase() === 'n') {
      event.preventDefault();
      void tipActionPerformed('shortcut-used');
      compose();
    }
  });
  // An import saved in a sheet over the library fills it in at once, behind the sheet, and so does coming back to this
  // window: the sidebar's categories and the rows never contradict what the sheet just said. Only the index
  // is read again; nothing takes focus, and tips and merges wait for the library's own refresh.
  async function refreshBehind() {
    const ticket = ++indexVersion;
    const accumulated: MemoryIndex[] = [];
    let offset: number | null = 0;
    do {
      const reply = await ownerCall({ action: 'memory-index', offset });
      if (!stage.isConnected || ticket !== indexVersion || reply.state !== 'owner_ok') return;
      const page = reply.value as Page<MemoryIndex>;
      accumulated.push(...page.items);
      offset = page.next;
    } while (offset !== null);
    entries = accumulated;
    indexed = true;
    rerender();
    const first = filtered()[0]?.id;
    if (!selected && first && !split.isCompact() && !selection.isActive()) await select(first, false);
  }
  const behind = () => {
    if (!stage.isConnected) {
      document.removeEventListener('bleib-library-changed', behind);
      document.removeEventListener('visibilitychange', returned);
      return;
    }
    void refreshBehind();
  };
  const returned = () => { if (!document.hidden && document.querySelector('dialog[open]')) behind(); };
  document.addEventListener('bleib-library-changed', behind);
  document.addEventListener('visibilitychange', returned);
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
    if (mode === 'select') selection.selectAll();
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
