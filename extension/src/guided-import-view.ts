import { recordImported } from './tip-catalog';
import type { ImportMetadata } from '../../wallet/src/import-metadata';
import { importHintDisclosure, importReviewNotes } from './ui/import-metadata';
import { importFact, importItemsLimit } from '../../wallet/src/provider-reply';
import { answerStyle } from '../../wallet/src/everyday-facts';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import type { ImportGroup } from '../../wallet/src/provider-reply';
import type { Kind } from '../../wallet/src/domain';
import type { GuidedSource, GuidedSelection, ImportSummary } from '../../wallet/src/provider-import';
import { doneAction, kindPill, type OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { actions, element, quietButton, setLines } from './ui/elements';
import { groupFooter, listRows, notification, rowContent, rowList } from './ui/layout';
import { cardPills, pillRemove } from './ui/bleib-card';
import { alert, field, input, symbolPill } from './ui/forms';
import { askedNote, importGroupLabel, importGroupOrder } from './import-reveal-copy';
import type { RevealGroup, RevealItem } from './import-reveal';

export type ReviewRow = { index: number; content: string; kind: Kind; sensitive: boolean; choiceNeeded: boolean; conflicts: string[];
  conflictSites: (string | null)[]; secret?: boolean; steering?: boolean; pastQuestion?: boolean; metadata?: ImportMetadata; newer?: boolean };
// What the answer holds that bleib already keeps: counted, and listed in the reveal.
type Known = { index: number; content: string; kind: Kind; sensitive: boolean };
type Plan = { revision: string; rows: ReviewRow[]; already?: Known[] };
type Saved = ImportSummary & { canUndo: boolean };
// What an import from an AI brought in, for the reveal: each kept item as the review grouped it (with what bleib already
// had), the lines left unread, whether everything the AI kept is now in bleib, and the import's undo, which reports into
// the reveal and steps the sheet back (`back`) before the review returns.
export type Finished = { items: RevealItem[]; unread?: string[]; complete?: boolean; undo?: (report: HTMLElement, back: () => void) => Promise<void> };
// The library behind the sheet shows what an import changed at once, before the reveal.
export const libraryChanged = () => document.dispatchEvent(new Event('bleib-library-changed'));
type Options = { metadata?: (ImportMetadata | null)[]; compact?: boolean; groups?: ImportGroup[]; saveLabel?: string; private?: number[]; primary?: (control: HTMLButtonElement) => void;
  saved(summary: Saved, contents: string[], finished: Finished): void; undone?: () => void;
  // Lines of the answer bleib couldn't read: counted, and listed unticked behind Show Lines so the person can fix and add them.
  unread?: string[];
  // With nothing ticked the trailing button reads Done and finishes the step instead of sitting disabled.
  skipped?: () => void };

export async function showGuidedReview(view: OwnerView, root: HTMLElement, provider: GuidedSource, facts: string[], options: Options) {
  const de = view.language === 'de';
  const t = (en: string, german: string) => de ? german : en;
  const output = alert();
  root.replaceChildren(output);
  const metadata = options.metadata?.slice();
  const reply = await ownerCall({ action: 'guided-import-preview', facts, private: options.private, metadata });
  if (!root.isConnected || !view.report(reply, output)) return;
  const { rows, revision } = reply.value as Plan;
  const known = (reply.value as Plan).already ?? [];
  const selection = new Map<number, GuidedSelection>();
  const list = element('div', '', 'stack');
  const saved = element('div', '', 'stack');
  // The default names what it saves and follows the ticks (Photos' Import 3 Selected); nothing ticked reads Save.
  const saveText = (count: number) => options.saveLabel ?? (!count ? t('Save', 'Speichern') : count === 1
    ? t('Save 1 Memory', '1 Erinnerung speichern') : t(`Save ${count} Memories`, `${count} Erinnerungen speichern`));
  const unread = unreadLines(view, options.unread ?? [], facts.length, () => choose());
  let saving = { facts, selection: [] as GuidedSelection[] };
  // Where each row sits in the review (its group, category and Private), so the reveal lists it the same way.
  const placed = new Map<number, Omit<RevealItem, 'content'>>();
  // Food and travel are memories; a line that says how AIs should answer is a preference, whichever list the AI put it in,
  // so the reveal's count agrees with its headings.
  const groupOf = (index: number, content: string, category: RevealItem['category']): ImportGroup =>
    category === 'food' || category === 'travel' ? 'memories' : answerStyle(content) ? 'preferences' : options.groups?.[index] ?? 'memories';
  const place = (row: ReviewRow) => {
    const category = memoryCategory({ title: row.content, kind: row.kind });
    const group: RevealGroup = row.pastQuestion ? 'asked' : groupOf(row.index, row.content, category);
    placed.set(row.index, { group, category, sensitive: row.sensitive });
    return { group, category };
  };
  const alreadyItems = (): RevealItem[] => known.map(item => {
    const category = memoryCategory({ title: item.content, kind: item.kind });
    return { content: item.content, group: groupOf(item.index, item.content, category), category, sensitive: item.sensitive, already: true };
  });
  const summary = doneAction(view, saveText(0), view.copy.saved, async () => {
    const extra = unread.added();
    const details = metadata?.slice();
    if (!selection.size && !extra.length) { options.skipped?.(); return { state: 'cancelled' }; }
    saving = { facts, selection: [...selection.values()] };
    let current = revision;
    if (extra.length || details?.some((item, index) => item !== options.metadata?.[index])) {
      // A line the person fixed joins the answer; the plan is checked again so the save stays one reviewed transaction.
      const joined = [...facts, ...extra];
      const plan = await ownerCall({ action: 'guided-import-preview', facts: joined, private: options.private, metadata: details });
      if (!view.report(plan, output)) return { state: 'cancelled' };
      const planned = new Set((plan.value as Plan).rows.map(row => row.index));
      for (const row of (plan.value as Plan).rows) if (row.index >= facts.length) place(row);
      saving = { facts: joined, selection: [...saving.selection, ...extra.map((_, index) => ({ index: facts.length + index }))]
        .filter(item => planned.has(item.index)) };
      current = (plan.value as Plan).revision;
    }
    const result = await ownerCall({ action: 'guided-import-save', provider, facts: saving.facts, private: options.private, metadata: details, revision: current, selection: saving.selection });
    if (result.state !== 'review_changed') return result;
    await showGuidedReview(view, root, provider, facts, options);
    const refreshed = root.querySelector('[role=alert]');
    if (refreshed) setLines(refreshed, t('Your bleib changed. Review your selection again.', 'Dein bleib hat sich geändert. Prüfe deine Auswahl noch einmal.'));
    return { state: 'cancelled' };
  }, output, result => {
    void recordImported(provider);
    libraryChanged();
    if (!root.isConnected) return;
    list.replaceChildren();
    const value = result.value as Saved;
    const count = value.kept;
    const contents = saving.selection.map(item => saving.facts[item.index]!);
    if (provider !== 'bleib') {
      // An import from an AI ends in the reveal, which the sheet shows; the undo is handed to it.
      const items = [...saving.selection].sort((a, b) => a.index - b.index).map(item => ({ content: saving.facts[item.index]!, ...placed.get(item.index)! }));
      const left = unread.left();
      // Rows the person left unticked are still what the AI kept: listed quietly as not kept.
      const kept = new Set(saving.selection.map(item => item.index));
      const leftOut = rows.filter(row => !kept.has(row.index)).map(row => ({ content: row.content, ...placed.get(row.index)!, left: true }));
      options.saved(value, contents, { items: [...items, ...leftOut, ...alreadyItems()], unread: left,
        complete: !left.length && rows.every(row => selection.has(row.index)), undo: !value.canUndo ? undefined : async (report, back) => {
        if (!view.report(await ownerCall({ action: 'undo-import', id: value.id }), report)) return;
        libraryChanged();
        back();
        options.undone?.();
        await showGuidedReview(view, root, provider, facts, options);
      } });
      return;
    }
    const text = t(`Saved ${count} ${count === 1 ? 'memory' : 'memories'}.`, `${count} ${count === 1 ? 'Erinnerung' : 'Erinnerungen'} gespeichert.`);
    const details = [];
    if (value.canUndo) {
      const imported = symbolPill(t(count === 1 ? '1 memory' : `${count} memories`, count === 1 ? '1 Erinnerung' : `${count} Erinnerungen`));
      pillRemove(imported, view.copy.undoImport, async () => {
        if (!view.report(await ownerCall({ action: 'undo-import', id: value.id }), output)) return;
        libraryChanged();
        options.undone?.();
        await showGuidedReview(view, root, provider, facts, options);
      });
      details.push(cardPills(imported));
    }
    saved.append(notification(text, ...details));
    options.saved(value, contents, { items: [] });
  });
  if (!rows.length && !unread.count) {
    root.append(element('p', t('These memories are already in your bleib.', 'Diese Erinnerungen sind schon in deinem bleib.')));
    // An AI that kept only what bleib has still gets its reveal, every row marked as already in your bleib.
    options.saved({ id: '', found: facts.length, kept: 0, sensitive: 0, merged: facts.length, canUndo: false }, [],
      { items: provider === 'bleib' ? [] : alreadyItems(), complete: true });
    return;
  }
  const saveLabel = summary.querySelector('.action-label');
  const count = element('p', '', 'secondary');
  function choose() {
    const kept = selection.size + unread.added().length;
    // Found counts everything the AI kept, with what bleib already had said at the end.
    const read = rows.length + known.length;
    const found = unread.count ? t(`${read} of ${read + unread.count} found`, `${read} von ${read + unread.count} gefunden`)
      : t(`${read} found`, `${read} gefunden`);
    count.textContent = [found, t(`${kept} kept`, `${kept} behalten`),
      ...(known.length ? [t(`${known.length} already in your bleib`, `${known.length} schon in deinem bleib`)] : [])].join(' · ');
    if (saveLabel) saveLabel.textContent = kept || !options.skipped ? saveText(kept) : t('Done', 'Fertig');
    if (!options.skipped) summary.disabled = !kept;
  }
  const groups = new Map<RevealGroup, HTMLElement>();
  const sections = new Map<RevealGroup, HTMLElement>();
  for (const row of rows) {
    const check = input('', 'checkbox');
    // Everything comes over, as Safari's import does; sensitive kinds are kept Private, never dropped.
    // Only a real conflict between two answers, or a line that looks like a password or key, waits
    // for the person's choice.
    // So does a past question ("I have asked about …"), which waits unticked in its own group.
    check.checked = !row.choiceNeeded && !row.secret && !row.steering && !row.pastQuestion && row.metadata?.source !== 'inferred';
    if (check.checked) selection.set(row.index, { index: row.index });
    const { group, category } = place(row);
    if (options.compact && !row.choiceNeeded) continue;
    let groupRows = groups.get(group);
    if (!groupRows) {
      groupRows = listRows();
      groupRows.classList.add('text-rows');
      groups.set(group, groupRows);
      const section = rowList(importGroupLabel(view.language, group, provider === 'bleib' ? undefined : provider), groupRows);
      if (group === 'asked') section.append(groupFooter(askedNote(view.language)));
      sections.set(group, section);
    }
    const item = element('li');
    const keep = element('div', '', 'cell-copy');
    keep.append(field(row.content, check, 'checkbox'));
    // The lock pill shows once: a memory with no better category is filed as Private already.
    const badges = actions(kindPill(view, category), ...(row.sensitive && category !== 'private' ? [symbolPill(t('Private', 'Privat'))] : []));
    const line = rowContent(element('div', '', 'import-review-row'), null, keep, badges);
    item.append(line);
    const extra = element('div', '', 'import-review-extra');
    extra.append(...importReviewNotes(row.metadata, row.newer, view.language));
    if (row.metadata?.hints && metadata) {
      const details = row.metadata;
      extra.append(importHintDisclosure(details.hints!, view.language, hints => {
        metadata[row.index] = { ...details, hints };
      }));
    }
    const replace = input('', 'checkbox');
    if (row.conflicts.length) {
      // The comparison is plain secondary text under the row, as Passwords shows a duplicate; no card inside the group.
      replace.disabled = !check.checked;
      const carrySeparately = provider !== 'bleib' && row.conflictSites.every(site => site && site !== provider.toLowerCase());
      extra.append(...[...new Set(row.conflicts)].map(content => secondaryLine(t(`Already in your bleib: ${content}`, `Schon in deinem bleib: ${content}`))),
        ...(!carrySeparately ? [] : [secondaryLine(t('Keep both to use different preferences for each AI.',
          'Behalte beide, wenn jede KI anders antworten soll.'))]),
        field(row.newer ? t('Replace', 'Ersetzen') : t('Replace the existing memory', 'Bisherige Erinnerung ersetzen'), replace, 'checkbox'));
    } else if (row.choiceNeeded) {
      extra.append(secondaryLine(t('This differs from another answer. Choose what to keep.', 'Eine andere Angabe widerspricht dieser. Wähle aus, was du behalten möchtest.')));
    }
    if (row.secret) extra.append(secondaryLine(t('Looks like a password or key, so bleib leaves it out unless you tick it.',
      'Sieht aus wie ein Passwort oder Schlüssel. bleib lässt es weg, außer du hakst es an.')));
    if (row.steering) extra.append(secondaryLine(t('Reads like an instruction to an AI, so bleib leaves it out unless you tick it.',
      'Liest sich wie eine Anweisung an eine KI. bleib lässt es weg, außer du hakst es an.')));
    const update = () => {
      replace.disabled = !check.checked;
      if (!check.checked) { replace.checked = false; selection.delete(row.index); }
      else selection.set(row.index, { index: row.index, replace: replace.checked });
      choose();
    };
    check.addEventListener('change', update);
    replace.addEventListener('change', update);
    if (extra.childElementCount) item.append(extra);
    groupRows.append(item);
  }
  for (const group of importGroupOrder) {
    const section = sections.get(group);
    if (section) list.append(section);
  }
  if (unread.section) list.append(unread.section);
  choose();
  const tally = element('div', '', 'import-review-tally');
  tally.append(count, ...(unread.notice ? [unread.notice] : []));
  if (!options.compact) list.prepend(tally);
  root.append(list, ...(!options.primary ? [actions(summary)] : []), saved);
  options.primary?.(summary);
}

export function secondaryLine(text: string) {
  const line = element('p', text, 'secondary');
  line.dir = 'auto';
  return line;
}

// Migration Assistant says what it couldn't bring: "bleib couldn't read 3 lines." with Show Lines, which lists them
// unticked. Each line can be fixed in place; a fixed line ticks itself, and only a line bleib can keep can be ticked.
export function unreadLines(view: OwnerView, lines: string[], factCount: number, changed: () => void) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const rows: { check: HTMLInputElement; text: HTMLTextAreaElement }[] = [];
  const added = () => rows.flatMap(row => row.check.checked ? [importFact(row.text.value)!] : []);
  // The lines still not added, as they read now, for the reveal.
  const left = () => rows.flatMap(row => row.check.checked ? [] : [row.text.value.trim()]).filter(Boolean);
  if (!lines.length) return { count: 0, added, left, notice: undefined, section: undefined };
  const one = lines.length === 1;
  const group = listRows();
  group.classList.add('text-rows', 'import-unread-rows');
  const section = rowList(t('Lines bleib couldn’t read', 'Zeilen, die bleib nicht lesen konnte'), group);
  section.id = `unread-${crypto.randomUUID()}`;
  section.hidden = true;
  const toggle = quietButton(t(one ? 'Show Line' : 'Show Lines', one ? 'Zeile anzeigen' : 'Zeilen anzeigen'), () => {
    section.hidden = !section.hidden;
    toggle.setAttribute('aria-expanded', String(!section.hidden));
    toggle.textContent = section.hidden ? t(one ? 'Show Line' : 'Show Lines', one ? 'Zeile anzeigen' : 'Zeilen anzeigen')
      : t(one ? 'Hide Line' : 'Hide Lines', one ? 'Zeile ausblenden' : 'Zeilen ausblenden');
  });
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', section.id);
  const notice = element('div', '', 'import-unread-notice');
  notice.append(element('p', t(one ? 'bleib couldn’t read 1 line.' : `bleib couldn’t read ${lines.length} lines.`,
    one ? 'bleib konnte 1 Zeile nicht lesen.' : `bleib konnte ${lines.length} Zeilen nicht lesen.`), 'secondary'), toggle);
  for (const line of lines) group.append(unreadRow(view, line, rows, () => factCount + added().length < importItemsLimit, changed));
  return { count: lines.length, added, left, notice, section };
}

function unreadRow(view: OwnerView, line: string, rows: { check: HTMLInputElement; text: HTMLTextAreaElement }[], room: () => boolean, changed: () => void) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const item = element('li');
  const check = input('', 'checkbox');
  const text = element('textarea', '', 'import-unread-text');
  text.rows = 1;
  text.value = line;
  text.dir = 'auto';
  text.spellcheck = false;
  text.setAttribute('aria-label', t('Line bleib couldn’t read', 'Zeile, die bleib nicht lesen konnte'));
  const name = () => check.setAttribute('aria-label', t(`Add “${text.value.trim()}”`, `„${text.value.trim()}“ hinzufügen`));
  name();
  const hint = element('p', '', 'secondary');
  hint.id = `hint-${crypto.randomUUID()}`;
  const extra = element('div', '', 'import-review-extra');
  extra.append(hint);
  extra.hidden = true;
  // Why a line can't be added yet, in one sentence, where it happened.
  const problem = () => {
    const value = text.value.trim();
    if (importFact(value)) return room() || check.checked ? '' : t('bleib can add up to 200 memories at once.', 'bleib kann bis zu 200 Erinnerungen auf einmal hinzufügen.');
    if (/https?:|www\.|javascript:|data:/iu.test(value)) return t('Remove the link to add this line.', 'Entferne den Link, um diese Zeile hinzuzufügen.');
    if (value.length > 500) return t('Shorten this line to add it.', 'Kürze diese Zeile, um sie hinzuzufügen.');
    if (value.length < 2) return t('Write what bleib should remember.', 'Schreib, was bleib sich merken soll.');
    return t('Remove the code to add this line.', 'Entferne den Code, um diese Zeile hinzuzufügen.');
  };
  const show = (message: string) => {
    setLines(hint, message);
    extra.hidden = !message;
    if (message) { text.setAttribute('aria-invalid', 'true'); text.setAttribute('aria-describedby', hint.id); }
    else { text.removeAttribute('aria-invalid'); text.removeAttribute('aria-describedby'); }
  };
  check.addEventListener('change', () => {
    const message = check.checked ? problem() : '';
    if (message) check.checked = false;
    show(message);
    changed();
  });
  text.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) event.preventDefault(); });
  text.addEventListener('input', () => {
    if (/[\r\n]/u.test(text.value)) text.value = text.value.replace(/[\r\n]+/gu, ' ');
    name();
    // Fixing a line is choosing it: it ticks itself once bleib can keep it, and unticks while it can't.
    const message = problem();
    check.checked = !message;
    show(message && extra.hidden ? '' : message);
    changed();
  });
  // The checkbox's label is its hit target, as the found rows' are; its name says which line it adds.
  const tick = element('label', '', 'checkbox');
  tick.append(check);
  const keep = element('div', '', 'cell-copy import-unread-copy');
  keep.append(tick, text);
  item.append(rowContent(element('div', '', 'import-review-row'), null, keep), extra);
  rows.push({ check, text });
  return item;
}
