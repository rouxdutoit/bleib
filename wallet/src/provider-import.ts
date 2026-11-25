import { randomUUID } from './primitives.js';
import { sensitiveKind, UserError, type Entry, type Kind, type Proposal } from './domain.js';
import { assessBrowserCapture } from './browser-memory.js';
import { cleanFact } from './local-memory.js';
import { formatMemory, splitMarkdown } from './memory.js';
import { classifyMemory, type MemoryApp } from './paste.js';
import { templateSlot } from './picker.js';
import type { JournalStore as Store } from './journal.js';

export type ProviderDetail = { content: string; source: 'memory' | 'chat'; observedAt?: number };
export type ImportSummary = { id: string; found: number; kept: number; sensitive: number; merged: number };
export type ImportUndo = { entries: Entry[]; previous: Entry[]; expires: number };
type Classify = (content: string) => Promise<string>;
type Group = { kind: Kind; sensitive: boolean; details: ProviderDetail[]; prior?: Entry; priorTime?: number };
const replacements = new Set(['travel.seat', 'food.diet', 'food.drink', 'food.servings',
  'format.units', 'format.length', 'format.language', 'location.home']);
const chatter = /(?:^|\b)(?:right now|just this once|today|tonight|pretend|imagine|heute|diesmal|gerade eben|stell dir vor)\b|^(?:ok(?:ay)?|thanks|thank you|got it|danke|alles klar|hi|hello|hallo)[.! ]*$/iu;
const durableChat = /^(?:I (?:prefer|like|always|usually|am|live in|moved to|have|work as)|I['’]m|My .+ (?:is|has)|Ich (?:bevorzuge|mag|buche immer|wähle immer|koche normalerweise|bin|esse|wohne in|habe|arbeite als)|Mein.+ (?:ist|hat))\b/iu;

function classify(store: Store, content: string) {
  const capture = assessBrowserCapture(content);
  const kind = capture.kind === 'private' ? classifyMemory(content).kind : capture.kind;
  return { kind, sensitive: !capture.automatic || sensitiveKind(kind) || store.privateKinds.has(kind) };
}

function newest(a: ProviderDetail, b: ProviderDetail) {
  return (a.observedAt ?? 0) - (b.observedAt ?? 0) || Number(a.source === 'memory') - Number(b.source === 'memory');
}

async function writeDetails(store: Store, app: MemoryApp, group: Group, now: number, classifySlot: Classify) {
  const entries: Entry[] = [];
  let next = group.prior && (group.details.at(-1)?.observedAt ?? 0) <= (group.priorTime ?? 0) ? group.prior : undefined;
  for (const detail of [...group.details].reverse()) {
    const id = randomUUID();
    const title = detail.content.slice(0, 80);
    const time = new Date(now).toISOString();
    const metadata = { source: { origin: 'import', basis: 'provided', at: new Date(detail.observedAt ?? now).toISOString() },
      x_import: { format: app, source: detail.source, observed_at: detail.observedAt } };
    const markdown = formatMemory(detail.content, metadata, { id, title, kind: group.kind,
      sensitive: group.sensitive, updated: time, created: time });
    next = await store.putEntry({ id, title, kind: group.kind, sensitive: group.sensitive, addedAt: now, version: 1,
      ...(group.sensitive ? { ownerOnly: true } : {}), ...(next ? { supersededBy: next.id } : {}),
      slot: await classifySlot(detail.content) }, markdown);
    entries.push(next);
  }
  return entries;
}

async function existingImports(store: Store) {
  const known = new Set<string>();
  const slots = new Map<string, { entry: Entry; time: number; replaceable: boolean } | null>();
  for (const entry of store.entries.values()) {
    const { metadata, body } = splitMarkdown(await store.readEntry(entry));
    known.add(cleanFact(body));
    if (entry.supersededBy || entry.sensitive || entry.ownerOnly || store.privateKinds.has(entry.kind) ||
        !entry.slot || !replacements.has(entry.slot)) continue;
    const imported = metadata.x_import as { observed_at?: unknown } | undefined;
    const providerTime = imported?.observed_at;
    const time = typeof providerTime === 'number' ? providerTime : Date.parse(String(metadata.updated ?? metadata.recorded_at));
    if (!Number.isFinite(time)) continue;
    const replaceable = entry.version === 1 && !entry.alwaysAdd && typeof providerTime === 'number';
    slots.set(entry.slot, slots.has(entry.slot) ? null : { entry, time, replaceable });
  }
  for (const item of store.proposals.values()) if (!item.status) known.add(cleanFact(item.content));
  return { known, slots };
}

function reviewDetail(app: MemoryApp, kind: Kind, detail: ProviderDetail, batch: string, now: number): Proposal {
  return { id: randomUUID(), agent: app, pastedFrom: app, exportSource: detail.source,
    content: detail.content, kind, reason: 'From your data export.', importId: batch,
    ...(detail.observedAt ? { observedAt: detail.observedAt } : {}), time: new Date(now).toISOString() };
}

export async function importDetails(store: Store, app: MemoryApp, input: ProviderDetail[], now: number, classifySlot: Classify) {
  const { known, slots } = await existingImports(store);
  const groups = new Map<string, Group>();
  const summary: ImportSummary = { id: randomUUID(), found: 0, kept: 0, sensitive: 0, merged: 0 };
  const dated = input.map(detail => detail.observedAt !== undefined && detail.observedAt > now
    ? { ...detail, observedAt: undefined } : detail);
  for (const detail of dated.reverse().sort((a, b) => newest(b, a))) {
    if (detail.content.endsWith('?') || chatter.test(detail.content) || detail.source === 'chat' && !durableChat.test(detail.content)) continue;
    summary.found++;
    const key = cleanFact(detail.content);
    if (known.has(key)) { summary.merged++; continue; }
    known.add(key);
    const classification = classify(store, detail.content);
    const slot = templateSlot(detail.content);
    const groupKey = slot && replacements.has(slot) ? classification.kind + ':' + slot + ':' + classification.sensitive : key;
    const group = groups.get(groupKey) ?? { ...classification, details: [] };
    group.details.unshift(detail);
    const prior = slot && !group.sensitive && slots.get(slot);
    if (prior && detail === group.details.at(-1) && detail.observedAt &&
        (prior.replaceable || detail.observedAt < prior.time)) {
      group.prior = prior.entry;
      group.priorTime = prior.time;
    }
    groups.set(groupKey, group);
  }
  const proposals: Proposal[] = [];
  const undo: ImportUndo = { entries: [], previous: [], expires: now + 10 * 60_000 };
  const updates = [];
  for (const group of groups.values()) {
    const latest = group.details.at(-1)!;
    const earlier = group.details.at(-2);
    if (earlier && (!latest.observedAt || latest.observedAt === earlier.observedAt)) {
      proposals.push(...group.details.map(detail => reviewDetail(app, group.kind, detail, summary.id, now)));
      continue;
    }
    summary.merged += group.details.length - 1;
    if (group.sensitive) {
      const proposal = reviewDetail(app, group.kind, latest, summary.id, now);
      if (earlier) proposal.importHistory = group.details.slice(0, -1);
      proposals.push(proposal);
      continue;
    }
    const entries = await writeDetails(store, app, group, now, classifySlot);
    undo.entries.push(...entries);
    if (!entries[0]!.supersededBy) {
      summary.kept++;
      if (group.prior) {
        undo.previous.push(group.prior);
        updates.push({ ...group.prior, supersededBy: entries[0]!.id });
      }
    } else summary.merged++;
  }
  summary.sensitive = proposals.length;
  if ([...store.proposals.values()].filter(item => item.importId).length + proposals.length > 1200) {
    throw new UserError('Review your earlier imports before adding more.');
  }
  if (undo.entries.length || proposals.length) await store.commit({ entries: [...undo.entries, ...updates], proposals });
  return { summary, undo };
}

export async function settleImport(store: Store, id: string, choice: 'keep' | 'remove', now: number, classifySlot: Classify, item?: string) {
  const proposals = [...store.proposals.values()].filter(row => row.importId === id && (!item || row.id === item));
  const entries: Entry[] = [];
  if (choice === 'keep') {
    for (const row of proposals) {
      if (!row.pastedFrom || !row.exportSource) continue;
      const details = [...(row.importHistory ?? []), { content: row.content, source: row.exportSource, observedAt: row.observedAt }];
      entries.push(...await writeDetails(store, row.pastedFrom, { sensitive: true, kind: row.kind, details }, now, classifySlot));
    }
  }
  if (proposals.length) await store.commit({ entries, removedProposals: proposals.map(row => row.id) });
  if (choice === 'remove' && proposals.length) await store.purgeDeletions(now, true);
  return entries;
}

export async function undoImport(store: Store, id: string, undo: ImportUndo, now: number) {
  const added = new Set(undo.entries.map(entry => entry.id));
  if (undo.expires <= now || undo.entries.some(saved => {
    const active = store.entries.get(saved.id);
    return !active || active.version !== saved.version || active.alwaysAdd || active.supersededBy !== saved.supersededBy;
  }) || undo.previous.some(previous => {
    const active = store.entries.get(previous.id);
    return !active || active.version !== previous.version || !added.has(active.supersededBy ?? '');
  })) throw new UserError('Some imported memories changed, so this import can no longer be undone.');
  const heads = undo.entries.filter(entry => !entry.supersededBy || !added.has(entry.supersededBy));
  await store.commit({ entries: undo.previous, removedEntries: heads.map(entry => entry.id),
    removedProposals: [...store.proposals.values()].filter(item => item.importId === id).map(item => item.id) });
  await store.purgeDeletions(now, true);
}
