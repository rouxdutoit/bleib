import { recordImported } from './tip-catalog';
import { answerStyle } from '../../wallet/src/everyday-facts';
import { memoryCategory, type MemoryCategory } from '../../wallet/src/memory-assistance';
import type { ImportGroup } from '../../wallet/src/provider-reply';
import type { Kind } from '../../wallet/src/domain';
import type { GuidedSelection, GuidedSource, ImportSummary } from '../../wallet/src/provider-import';
import type { OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { element } from './ui/elements';
import { field, input, select } from './ui/forms';
import { libraryChanged, secondaryLine, unreadLines } from './guided-import-view';
import { showReveal, type RevealGroup, type RevealItem, type RevealLive } from './import-reveal';
import { fromLocationSetting, locationSettingNote, maskSecret } from './import-reveal-copy';
import { providers, type Site } from './providers';

type Row = { index: number; content: string; kind: Kind; sensitive: boolean; choiceNeeded: boolean; conflicts: string[];
  conflictSites: (string | null)[]; secret?: boolean; steering?: boolean; pastQuestion?: boolean };
type Known = { index: number; content: string; kind: Kind; sensitive: boolean };
type Plan = { revision: string; rows: Row[]; already?: Known[] };
type Saved = ImportSummary & { canUndo: boolean };
// A conflict with what bleib already has is a choice between the two, never an unticked puzzle (journey loop 4 P2-4).
type Decision = 'keep' | 'use' | 'both';

export type ImportReveal = {
  name: GuidedSource;
  site: Site;
  facts: string[];
  groups: ImportGroup[];
  unread: string[];
  // Leading Not Now, then the one primary; both wait for `settle` before they act.
  footer(settle: () => Promise<boolean>): [HTMLButtonElement, HTMLElement];
  // What is in bleib now from this import, after each change (the checklist's count).
  saved(count: number): void;
};

// The reveal is the review (journey loop 4 P1-1): it opens with bleib's ticks and saves nothing until the person decides.
// Its forward actions (Switch Off, Not Now, Done) save the ticked rows; closing the tab without choosing saves nothing
// (loop 5 security P1-1). A line that looks like a password or key, or reads like an instruction to an AI, waits
// unticked with its reason.
// A row without its own tick keeps its words on the ticked rows' text edge.
function pastTick(content: string) {
  return element('span', content, 'cell-copy past-tick');
}

export async function revealImport(view: OwnerView, shell: HTMLDialogElement, report: HTMLElement, options: ImportReveal): Promise<HTMLElement | false> {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const preview = await ownerCall({ action: 'guided-import-preview', facts: options.facts });
  if (!view.report(preview, report)) return false;
  const { rows } = preview.value as Plan;
  const known = (preview.value as Plan).already ?? [];
  const groupOf = (index: number, content: string, category: MemoryCategory): ImportGroup =>
    category === 'food' || category === 'travel' ? 'memories' : answerStyle(content) ? 'preferences' : options.groups[index] ?? 'memories';
  const placed = (content: string, kind: Kind, index: number, asked = false): { category: MemoryCategory; group: RevealGroup } => {
    // A row's chip matches its heading: Gemini's location setting is a place among the memories (finding 25).
    if (fromLocationSetting(options.site, content)) return { category: 'location', group: 'memories' };
    const category = memoryCategory({ title: content, kind });
    return { category, group: asked ? 'asked' : groupOf(index, content, category) };
  };
  // Where a row came from, when it isn't something the AI remembered.
  const origin = (content: string) => fromLocationSetting(options.site, content)
    ? [secondaryLine(locationSettingNote(view.language, providers[options.site].name))] : [];
  const ticks = new Map<number, HTMLInputElement>();
  // Lines bleib itself leaves out for safety: they don't make the founder's line say less, they get a quiet line of their own.
  const heldBack = (row: Row) => Boolean(row.secret || row.steering);
  // What bleib leaves unticked by itself: those, and past questions (real-site finding 8). None makes the line say less.
  const leftByBleib = (row: Row) => heldBack(row) || Boolean(row.pastQuestion);
  const decisions = new Map<number, HTMLSelectElement>();
  let live: RevealLive | undefined;
  const unread = unreadLines(view, options.unread, options.facts.length, () => changed());
  const selection = (): GuidedSelection[] => rows.flatMap(row => {
    const decision = decisions.get(row.index)?.value as Decision | undefined;
    if (decision) return decision === 'keep' ? [] : [{ index: row.index, replace: decision === 'use' }];
    return ticks.get(row.index)?.checked ? [{ index: row.index }] : [];
  });
  const items: RevealItem[] = rows.map(row => {
    const { category, group } = placed(row.content, row.kind, row.index, row.pastQuestion);
    const item: RevealItem = { content: row.content, group, category, sensitive: row.sensitive };
    if (row.conflicts.length) {
      const existing = [...new Set(row.conflicts)];
      const both = row.conflictSites.every(site => site && site !== options.site) && group === 'preferences';
      const choice = select([['keep', t(`Keep “${existing[0]}”`, `„${existing[0]}“ behalten`)], ['use', t(`Use “${row.content}”`, `„${row.content}“ verwenden`)],
        ...(both ? [['both', t('Keep Both, One for Each AI', 'Beide behalten, je KI eine')] as [string, string]] : [])], 'keep');
      choice.setAttribute('aria-label', t(`Choose for “${row.content}”`, `Auswahl für „${row.content}“`));
      choice.addEventListener('change', () => changed());
      decisions.set(row.index, choice);
      const extra = element('div', '', 'import-review-extra');
      extra.append(...existing.map(content => secondaryLine(t(`Already in your bleib: ${content}`, `Schon in deinem bleib: ${content}`))), choice);
      return { ...item, extra, control: pastTick(row.content) };
    }
    const check = input('', 'checkbox');
    // Everything comes over, as Safari's import does; sensitive kinds are kept Private. Only a contradiction inside the
    // answer, a line that looks like a password or key (promise audit 3 N24) or one that steers an AI (loop 5 security
    // P1-1) waits for the person.
    check.checked = !row.choiceNeeded && !leftByBleib(row);
    check.addEventListener('change', () => changed());
    ticks.set(row.index, check);
    // The review's own row: the tick and the statement as one label, its hit target, in the copy column.
    const label = element('div', '', 'cell-copy');
    label.append(field(row.secret ? maskSecret(row.content) : row.content, check, 'checkbox'));
    const why = row.secret ? t('Looks like a password or key, so bleib leaves it out unless you tick it.',
      'Sieht aus wie ein Passwort oder Schlüssel. bleib lässt es weg, außer du hakst es an.')
      : row.steering ? t('Reads like an instruction to an AI, so bleib leaves it out unless you tick it.',
        'Liest sich wie eine Anweisung an eine KI. bleib lässt es weg, außer du hakst es an.')
      : row.choiceNeeded ? t('This differs from another answer. Choose what to keep.', 'Eine andere Angabe widerspricht dieser. Wähle aus, was du behalten möchtest.') : '';
    const notes = [...origin(row.content), ...(why ? [secondaryLine(why)] : [])];
    const extra = notes.length ? element('div', '', 'import-review-extra') : undefined;
    extra?.append(...notes);
    return { ...item, control: label, extra, counted: leftByBleib(row) ? () => check.checked : undefined, asked: row.pastQuestion };
  });
  for (const item of known) items.push({ content: item.content, ...placed(item.content, item.kind, item.index), sensitive: item.sensitive, already: true,
    control: pastTick(item.content) });

  let saved: { key: string; id?: string } = { key: '' };
  let queue: Promise<boolean> = Promise.resolve(true);
  let recorded = false;
  const facts = () => [...options.facts, ...unread.added()];
  const wanted = () => JSON.stringify([selection(), unread.added()]);
  // One save at a time, always for the latest ticks: take back what the last save added, then save the current choice.
  async function apply(): Promise<boolean> {
    const key = wanted();
    if (key === saved.key) return true;
    if (saved.id && !view.report(await ownerCall({ action: 'undo-import', id: saved.id }), report)) return false;
    saved = { key: JSON.stringify([[], []]) };
    const chosen = [...selection(), ...unread.added().map((_, index) => ({ index: options.facts.length + index }))];
    if (chosen.length) {
      const all = facts();
      const plan = await ownerCall({ action: 'guided-import-preview', facts: all });
      if (!view.report(plan, report)) return false;
      const planned = new Set((plan.value as Plan).rows.map(row => row.index));
      const result = await ownerCall({ action: 'guided-import-save', provider: options.name, facts: all,
        revision: (plan.value as Plan).revision, selection: chosen.filter(item => planned.has(item.index)) });
      if (!view.report(result, report)) return false;
      saved = { key, id: (result.value as Saved).canUndo ? (result.value as Saved).id : undefined };
      if (!recorded) { recorded = true; void recordImported(options.name); }
    } else saved = { key };
    libraryChanged();
    options.saved(chosen.length);
    return true;
  }
  const settle = () => queue = queue.then(apply, apply);
  // The figure and lines follow each tick at once; nothing is saved until a forward action calls `settle`.
  function changed() { live?.refresh(); }
  const left = (row: Row) => leftByBleib(row) && !ticks.get(row.index)?.checked;
  // "All" holds while only lines bleib left out for safety are unticked; the person leaving a line out, or an unread line,
  // makes it say only what is true (loop 5 journey P2-1).
  const complete = () => !unread.left().length && rows.every(row => decisions.has(row.index) || ticks.get(row.index)?.checked || left(row));
  const held = () => {
    const out = rows.filter(row => heldBack(row) && left(row));
    return { secrets: out.filter(row => row.secret).length, instructions: out.filter(row => !row.secret).length,
      first: out.length ? ticks.get(out[0]!.index) : undefined };
  };
  // From here on, what the footer's actions say (a save that failed, a memory being switched off) shows in the reveal.
  report = showReveal(view, shell, { name: options.name, site: options.site, items, unread: options.unread, complete, held,
    unreadSection: unread.section, fixed: () => unread.added().map(content => ({ content, sensitive: false,
      ...placed(content, 'preferences', options.facts.length) })), footer: options.footer(settle), bind: value => { live = value; } });
  if (!items.some(item => !item.already)) options.saved(0);
  return report;
}
