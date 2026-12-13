import { recordImported } from './tip-catalog';
import { answerStyle } from '../../wallet/src/everyday-facts';
import { memoryCategory, type MemoryCategory } from '../../wallet/src/memory-assistance';
import type { ImportGroup, ReplyUnread } from '../../wallet/src/provider-reply';
import { importHintDisclosure, importReviewNotes } from './ui/import-metadata';
import type { Kind } from '../../wallet/src/domain';
import type { GuidedSelection, GuidedSource, ImportSummary } from '../../wallet/src/provider-import';
import type { OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { element } from './ui/elements';
import { field, input, select } from './ui/forms';
import { libraryChanged, secondaryLine, unreadLines, type ReviewRow } from './guided-import-view';
import { showReveal, type RevealGroup, type RevealItem, type RevealLive } from './import-reveal';
import { fromLocationSetting, locationSettingNote, maskSecret } from './import-reveal-copy';
import { providers, type Site } from './providers';

type Known = { index: number; content: string; kind: Kind; sensitive: boolean };
type Plan = { revision: string; rows: ReviewRow[]; already?: Known[] };
type Saved = ImportSummary & { canUndo: boolean };
// A conflict with what bleib already has is a choice between the two, never an unticked puzzle.
type Decision = 'keep' | 'use' | 'both';

export type ImportReveal = {
  name: GuidedSource;
  site: Site;
  facts: string[];
  groups: ImportGroup[];
  unread: ReplyUnread;
  // Both footer actions wait for pending saves.
  footer(settle: () => Promise<boolean>): [HTMLButtonElement, HTMLElement];
  // What is in bleib now from this import, after each change (the checklist's count).
  saved(count: number): void;
};

// Tour arrivals are already in the wallet. Only additions and explicit conflict choices need saving here.
// A row without its own tick keeps its words on the ticked rows' text edge.
function pastTick(content: string) {
  return element('span', content, 'cell-copy past-tick');
}

type Source = Omit<ImportReveal, 'footer'> & { arrived?: boolean; added?: number[] };

async function prepare(view: OwnerView, output: () => HTMLElement, options: Source, refresh: () => void) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const metadata = options.unread.importMetadata?.slice();
  const preview = await ownerCall({ action: 'guided-import-preview', facts: options.facts, metadata });
  if (!view.report(preview, output())) return false;
  const { rows } = preview.value as Plan;
  const known = (preview.value as Plan).already ?? [];
  const groupOf = (index: number, content: string, category: MemoryCategory): ImportGroup =>
    category === 'food' || category === 'travel' ? 'memories' : answerStyle(content) ? 'preferences' : options.groups[index] ?? 'memories';
  const placed = (content: string, kind: Kind, index: number, asked = false): { category: MemoryCategory; group: RevealGroup } => {
    // A row's chip matches its heading: Gemini's location setting is a place among the memories.
    if (fromLocationSetting(options.site, content)) return { category: 'location', group: 'memories' };
    const category = memoryCategory({ title: content, kind });
    return { category, group: asked ? 'asked' : groupOf(index, content, category) };
  };
  // Where a row came from, when it isn't something the AI remembered.
  const origin = (content: string) => fromLocationSetting(options.site, content)
    ? [secondaryLine(locationSettingNote(view.language, providers[options.site].name))] : [];
  const ticks = new Map<number, HTMLInputElement>();
  // Lines bleib itself leaves out for safety get a quiet line of their own.
  const heldBack = (row: ReviewRow) => Boolean(row.secret || row.steering);
  // A past question also starts unticked.
  const leftByBleib = (row: ReviewRow) => heldBack(row) || Boolean(row.pastQuestion) || row.metadata?.source === 'inferred';
  const decisions = new Map<number, HTMLSelectElement>();
  const unread = unreadLines(view, options.unread, options.facts.length, () => changed());
  const selection = (): GuidedSelection[] => rows.flatMap(row => {
    const decision = decisions.get(row.index)?.value as Decision | undefined;
    if (decision) return decision === 'keep' ? [] : [{ index: row.index, replace: decision === 'use' }];
    return ticks.get(row.index)?.checked ? [{ index: row.index }] : [];
  });
  const pending = new Map<RevealItem, string>();
  const items: RevealItem[] = rows.map(row => {
    const { category, group } = placed(row.content, row.kind, row.index, row.pastQuestion);
    const item: RevealItem = { content: row.content, group, category, sensitive: row.sensitive };
    const notes = importReviewNotes(row.metadata, row.newer, view.language);
    if (row.metadata?.hints && metadata) {
      const details = row.metadata;
      notes.push(importHintDisclosure(details.hints!, view.language, hints => {
        metadata[row.index] = { ...details, hints };
        changed();
      }));
    }
    if (options.arrived && row.sensitive) notes.push(secondaryLine(t('Select to save as Private.', 'Zum privaten Speichern auswählen.')));
    if (row.conflicts.length) {
      const existing = [...new Set(row.conflicts)];
      const both = row.conflictSites.every(site => site && site !== options.site) && group === 'preferences';
      const choice = select([['keep', t(`Keep “${existing[0]}”`, `„${existing[0]}“ behalten`)], ['use', row.newer ? t('Replace', 'Ersetzen') : t(`Use “${row.content}”`, `„${row.content}“ verwenden`)],
        ...(both ? [['both', t('Keep Both, One for Each AI', 'Beide behalten, je KI eine')] as [string, string]] : [])], 'keep');
      choice.setAttribute('aria-label', t(`Choose for “${row.content}”`, `Auswahl für „${row.content}“`));
      choice.addEventListener('change', () => changed());
      decisions.set(row.index, choice);
      const extra = element('div', '', 'import-review-extra');
      extra.append(...notes, ...existing.map(content => secondaryLine(t(`Already in your bleib: ${content}`, `Schon in deinem bleib: ${content}`))), choice);
      return { ...item, extra, control: pastTick(row.content), counted: options.arrived ? () => choice.value !== 'keep' : undefined };
    }
    const check = input('', 'checkbox');
    // The automatic run already saved eligible rows. Every remaining row needs an explicit choice.
    check.checked = !options.arrived && !row.choiceNeeded && !leftByBleib(row);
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
    notes.push(...origin(row.content), ...(why ? [secondaryLine(why)] : []));
    const extra = notes.length ? element('div', '', 'import-review-extra') : undefined;
    extra?.append(...notes);
    const choice = { ...item, control: label, extra, counted: options.arrived || leftByBleib(row) ? () => check.checked : undefined, asked: row.pastQuestion };
    if (options.arrived && !heldBack(row) && !row.choiceNeeded) {
      pending.set(choice, JSON.stringify([row.content, row.kind, row.sensitive, row.metadata, group]));
    }
    return choice;
  });
  for (const item of known) items.push({ content: item.content, ...placed(item.content, item.kind, item.index), sensitive: item.sensitive, already: !options.added?.includes(item.index),
    control: pastTick(item.content) });

  let saved: { key: string; id?: string } = { key: '' };
  let queue: Promise<boolean> = Promise.resolve(true);
  let recorded = false;
  // One save at a time, always for the latest ticks: take back what the last save added, then save the current choice.
  async function apply(): Promise<boolean> {
    const chosen = selection();
    const added = unread.added();
    const details = metadata?.slice();
    const key = JSON.stringify([chosen, added, details]);
    if (key === saved.key) return true;
    if (saved.id && !view.report(await ownerCall({ action: 'undo-import', id: saved.id }), output())) return false;
    saved = { key: '' };
    chosen.push(...added.map((_, index) => ({ index: options.facts.length + index })));
    let count = 0;
    if (chosen.length) {
      const all = [...options.facts, ...added];
      const plan = await ownerCall({ action: 'guided-import-preview', facts: all, metadata: details });
      if (!view.report(plan, output())) return false;
      const current = (plan.value as Plan).rows;
      const planned = new Set(current.map(row => row.index));
      for (const { index } of chosen) {
        const row = current.find(item => item.index === index);
        const before = rows.find(item => item.index === index);
        if (row && JSON.stringify(row.conflicts) !== JSON.stringify(before?.conflicts ?? [])) {
          output().textContent = t('Your memories changed. Review them again.', 'Deine Erinnerungen haben sich geändert. Prüfe sie erneut.');
          return false;
        }
      }
      const selection = chosen.filter(item => planned.has(item.index));
      if (!selection.length) { options.saved(0); saved = { key }; return true; }
      const result = await ownerCall({ action: 'guided-import-save', provider: options.name, facts: all, metadata: details,
        revision: (plan.value as Plan).revision, selection });
      if (!view.report(result, output())) return false;
      count = (result.value as Saved).kept;
      saved = { key, id: (result.value as Saved).canUndo ? (result.value as Saved).id : undefined };
      if (!recorded) { recorded = true; void recordImported(options.name); }
    } else saved = { key };
    libraryChanged();
    options.saved(count);
    return true;
  }
  const settle = () => queue = queue.then(apply, apply);
  function changed() { refresh(); }
  const held = () => {
    const out = rows.filter(row => heldBack(row) && !ticks.get(row.index)?.checked);
    return { secrets: out.filter(row => row.secret).length, instructions: out.filter(row => !row.secret).length,
      first: out.length ? ticks.get(out[0]!.index) : undefined };
  };
  return { items, pending, held, settle, unreadSection: unread.section,
    fixed: () => unread.added().map(content => ({ content, sensitive: false, ...placed(content, 'preferences', options.facts.length) })) };
}

export async function revealImport(view: OwnerView, shell: HTMLDialogElement, report: HTMLElement, options: ImportReveal, sources?: Source[]): Promise<HTMLElement | false> {
  const inputs = sources ?? [options];
  let live: RevealLive | undefined;
  const parts: Exclude<Awaited<ReturnType<typeof prepare>>, false>[] = [];
  for (const source of inputs) {
    const part = await prepare(view, () => report, source, () => live?.refresh());
    if (!part || !shell.open || !shell.isConnected) return false;
    parts.push(part);
  }
  const held = () => parts.map(part => part.held()).reduce((all, next) => ({
    secrets: all.secrets + next.secrets, instructions: all.instructions + next.instructions, first: all.first ?? next.first,
  }));
  const settle = async () => {
    for (const part of parts) if (!await part.settle()) return false;
    return true;
  };
  // Identical rows need only one choice. Keep distinct conflicts, reasons for holding and hints separate.
  const items: RevealItem[] = [];
  const saved = new Map<string, RevealItem>();
  const pending = new Map<string, { names: string[]; label: HTMLElement }>();
  for (const [index, part] of parts.entries()) {
    for (const item of part.items) {
      if (inputs.length > 1 && item.counted) {
        const extra = item.extra ??= element('div', '', 'import-review-extra');
        const name = inputs[index]!.name;
        const key = part.pending.get(item);
        const same = key && pending.get(key);
        if (same) {
          same.names.push(name);
          same.label.textContent = new Intl.ListFormat(view.language).format(same.names);
          continue;
        }
        const label = secondaryLine(name);
        if (key) pending.set(key, { names: [name], label });
        extra.prepend(label);
      }
      if (!item.counted && inputs.length > 1) {
        const previous = saved.get(item.content);
        if (previous) {
          if (!item.already) previous.already = false;
          continue;
        }
        saved.set(item.content, item);
      }
      items.push(item);
    }
  }
  const unread = inputs.flatMap(input => input.unread);
  const unreadSection = unread.length ? element('div', '', 'stack') : undefined;
  for (const part of parts) if (part.unreadSection) unreadSection?.append(part.unreadSection);
  const name = new Intl.ListFormat(view.language).format(inputs.map(input => input.name));
  report = showReveal(view, shell, { name, site: inputs.length === 1 ? options.site : undefined, items,
    unread, staged: !sources, combined: inputs.length > 1, held, unreadSection, fixed: () => parts.flatMap(part => part.fixed()),
    footer: options.footer(settle), bind: value => { live = value; } });
  return report;
}
