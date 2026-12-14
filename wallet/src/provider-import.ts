import { randomUUID, sha256 } from './primitives.js';
import { canonical, UserError, type Entry, type Kind, type Proposal } from './domain.js';
import { memoryDefaults, pastQuestion, placedMemory } from './memory-assistance.js';
import type { BrowserSite } from './browser-memory.js';
import { cleanFact } from './local-memory.js';
import { secretLine, steeringLine } from './draft-secrets.js';
import { formatMemory, splitMarkdown } from './memory.js';
import type { MemoryApp } from './paste.js';
import { equivalentAnswer, exclusiveAnswer } from './guided-answers.js';
import { templateSlot } from './picker.js';
import { importDateRange, importMetadata, importSensitiveKinds, mergeImportMetadata, type ImportMetadata } from './import-metadata.js';
import type { JournalStore as Store } from './journal.js';

// The pasted-answer parser is pure, so the hosted app can import it without the store; it is re-exported here with the rest of import.
export * from './provider-reply.js';

export type ProviderDetail = { content: string; source: 'memory' | 'chat'; observedAt?: number; metadata?: ImportMetadata };
export type ImportSummary = { id: string; found: number; kept: number; sensitive: number; merged: number };
export type ImportUndo = { entries: Entry[]; previous: Entry[]; scoped?: { before: Entry; after: Entry }[]; expires: number };
type Classify = (content: string) => Promise<string>;
type Group = { kind: Kind; sensitive: boolean; details: ProviderDetail[]; prior?: Entry; priorTime?: number };
const replacements = new Set(['travel.seat', 'food.diet', 'food.drink', 'food.servings',
  'format.units', 'format.length', 'format.language', 'location.home']);
const chatter = /(?:^|\b)(?:right now|just this once|today|tonight|pretend|imagine|heute|diesmal|gerade eben|stell dir vor)\b|^(?:ok(?:ay)?|thanks|thank you|got it|danke|alles klar|hi|hello|hallo)[.! ]*$/iu;
const durableChat = /^(?:I (?:prefer|like|always|usually|am|live in|moved to|have|work as)|I['’]m|My .+ (?:is|has)|Ich (?:bevorzuge|mag|buche immer|wähle immer|koche normalerweise|bin|esse|wohne in|habe|arbeite als)|Mein.+ (?:ist|hat))\b/iu;

function classify(store: Store, content: string) {
  const { kind, sensitive } = memoryDefaults(content);
  return { kind, sensitive: sensitive || !placedMemory(content) || store.privateKinds.has(kind) };
}

function newest(a: ProviderDetail, b: ProviderDetail) {
  return (a.observedAt ?? 0) - (b.observedAt ?? 0) || Number(a.source === 'memory') - Number(b.source === 'memory');
}

async function writeDetails(store: Store, app: MemoryApp | 'bleib', group: Group, now: number, classifySlot: Classify, providerScope?: BrowserSite) {
  const entries: Entry[] = [];
  let next = group.prior && (group.details.at(-1)?.observedAt ?? 0) <= (group.priorTime ?? 0) ? group.prior : undefined;
  for (const detail of [...group.details].reverse()) {
    const id = randomUUID();
    const title = detail.content.slice(0, 80);
    const time = new Date(now).toISOString();
    const metadata = { source: { origin: 'import', basis: 'provided', at: new Date(detail.observedAt ?? now).toISOString() },
      x_import: { format: app, source: detail.source, observed_at: detail.observedAt,
        ...(detail.metadata && { details: detail.metadata }) } };
    const markdown = formatMemory(detail.content, metadata, { id, title, kind: group.kind,
      sensitive: group.sensitive, updated: time, created: time });
    next = await store.putEntry({ id, title, kind: group.kind, sensitive: group.sensitive, addedAt: now, version: 1,
      ...(providerScope ? { providerScope } : {}), ...(next ? { supersededBy: next.id } : {}),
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
  // What was kept, newest wording of each, so the owner can show the person exactly what came in.
  const added: { content: string; kind: Kind }[] = [];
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
      added.push({ content: latest.content, kind: group.kind });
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
  return { summary, undo, added };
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
    return !active || active.version !== saved.version || active.alwaysAdd || active.supersededBy !== saved.supersededBy || active.providerScope !== saved.providerScope;
  }) || undo.previous.some(previous => {
    const active = store.entries.get(previous.id);
    return !active || active.version !== previous.version || !added.has(active.supersededBy ?? '');
  }) || undo.scoped?.some(({ after }) => {
    const active = store.entries.get(after.id);
    return !active || canonical(active) !== canonical(after);
  })) throw new UserError('Some imported memories changed, so this import can no longer be undone.');
  const heads = undo.entries.filter(entry => !entry.supersededBy || !added.has(entry.supersededBy));
  await store.commit({ entries: [...undo.previous, ...(undo.scoped ?? []).map(item => item.before)], removedEntries: heads.map(entry => entry.id),
    removedProposals: [...store.proposals.values()].filter(item => item.importId === id).map(item => item.id) });
  await store.purgeDeletions(now, true);
}

export type GuidedSource = MemoryApp | 'bleib';
export type GuidedSelection = { index: number; replace?: boolean; review?: boolean };

function sourceSite(app: unknown): BrowserSite | undefined {
  if (app === 'ChatGPT') return 'chatgpt';
  if (app === 'Claude') return 'claude';
  if (app === 'Gemini') return 'gemini';
}

// `kept` lists the facts their source kept Private (a restored backup); they stay Private.
export async function planGuidedImport(store: Store, facts: string[], kept: readonly number[] = [],
  details: readonly (ImportMetadata | null)[] = [], now = Date.now()) {
  const requestedSlots = new Set(facts.map(exclusiveAnswer).filter(Boolean));
  const existing: { entry: Entry; content: string; site?: BrowserSite; latest?: number }[] = [];
  const known = new Set<number>();
  for (const entry of store.entries.values()) {
    if (entry.supersededBy) continue;
    const { body, metadata } = splitMarkdown(await store.readEntry(entry));
    const content = body.trim();
    for (const [index, fact] of facts.entries()) if (equivalentAnswer(content, fact)) known.add(index);
    if (requestedSlots.has(exclusiveAnswer(content))) {
      const imported = metadata.x_import as { format?: unknown; details?: ImportMetadata; observed_at?: number } | undefined;
      const latest = (entry.version === 1 ? importDateRange(imported?.details?.since)?.[1] ?? imported?.observed_at : undefined) ??
        Date.parse(String(metadata.updated ?? metadata.recorded_at));
      existing.push({ entry, content, site: sourceSite(imported?.format), latest: Number.isFinite(latest) ? latest : undefined });
    }
  }
  const unique: string[] = [];
  // What the answer holds that the wallet already keeps: counted and listed with the answer, never saved again.
  const already: { index: number; content: string; kind: Kind; sensitive: boolean }[] = [];
  const rows = facts.flatMap((content, index) => {
    if (unique.some(text => equivalentAnswer(text, content))) return [];
    unique.push(content);
    const detail = details.reduce<ImportMetadata | undefined>((combined, incoming, other) =>
      incoming && other < facts.length && equivalentAnswer(content, facts[other]!)
        ? mergeImportMetadata(combined, importMetadata(incoming, now)) : combined, undefined);
    const slot = exclusiveAnswer(content);
    const conflicts = slot ? existing.filter(row => exclusiveAnswer(row.content) === slot) : [];
    const earliest = importDateRange(detail?.since)?.[0];
    const newer = earliest !== undefined && conflicts.length > 0 &&
      conflicts.every(row => row.latest !== undefined && earliest > row.latest);
    if (known.has(index) && !newer) {
      already.push({ index, content, ...classify(store, content) });
      return [];
    }
    const choiceNeeded = !!slot && (conflicts.length > 0 || facts.some((other, ref) =>
      ref !== index && exclusiveAnswer(other) === slot && !equivalentAnswer(content, other)));
    const { kind, sensitive } = classify(store, content);
    // A password, key or card number in an answer is never ticked for the person.
    const secret = secretLine(content);
    // So is a line that tells the AI what to do instead of saying something about the person.
    const steering = !secret && steeringLine(content);
    // "I have asked about …" is chat history, rarely useful as context: it waits unticked in its own group.
    const asked = !secret && !steering && pastQuestion(content);
    // A provider category is a privacy vote. The local kind still decides where the note belongs and how it is used.
    const aiPrivate = detail?.sensitive !== undefined && Boolean(importSensitiveKinds[detail.sensitive]);
    const priorPrivate = newer && conflicts.some(({ entry }) => entry.sensitive || entry.ownerOnly || store.privateKinds.has(entry.kind));
    return [{ index, content, kind, sensitive: sensitive || secret || kept.includes(index) || aiPrivate || priorPrivate,
      conflicts, choiceNeeded, secret, steering, pastQuestion: asked, ...(detail && { metadata: detail }), ...(newer && { newer }) }];
  });
  const revision = sha256(JSON.stringify(rows));
  return { rows, revision, already };
}

export async function applyGuidedImport(store: Store, app: GuidedSource, facts: string[], selected: GuidedSelection[],
  revision: string, now: number, classifySlot: Classify, kept: readonly number[] = [], details: readonly (ImportMetadata | null)[] = []) {
  const plan = await planGuidedImport(store, facts, kept, details, now);
  if (plan.revision !== revision) throw new UserError('review_changed');
  const checked = new Map(selected.map(item => [item.index, item]));
  const chosen = plan.rows.filter(row => checked.has(row.index));
  if (checked.size !== selected.length || chosen.length !== checked.size) throw new UserError('review_changed');
  // Commit an arrival's held rows in the same journal transaction as the everyday notes.
  const id = randomUUID();
  const proposals: Proposal[] = [];
  const rows = chosen.filter(row => {
    if (!checked.get(row.index)?.review) return true;
    if (app === 'bleib' || row.secret || row.steering) throw new UserError('review_changed');
    if (![...store.proposals.values()].some(item => item.importId && equivalentAnswer(item.content, row.content))) {
      proposals.push(reviewDetail(app, row.kind, { content: row.content, source: 'memory' }, id, now));
    }
    return false;
  });
  if ([...store.proposals.values()].filter(item => item.importId).length + proposals.length > 1200) {
    throw new UserError('Review your earlier imports before adding more.');
  }
  const scope = sourceSite(app);
  const selectedSlots = rows.map(row => exclusiveAnswer(row.content));
  // A replacement always has just one winner. Keeping both adds independent entries.
  if (rows.some(row => checked.get(row.index)?.replace &&
      selectedSlots.filter(slot => slot && slot === exclusiveAnswer(row.content)).length > 1)) {
    throw new UserError('review_changed');
  }
  const undo: ImportUndo = { entries: [], previous: [], expires: now + 10 * 60_000 };
  const updates: Entry[] = [];
  for (const row of rows) {
    const replace = checked.get(row.index)?.replace;
    const perProvider = !replace && scope && row.conflicts.length > 0 &&
      row.conflicts.every(item => item.site && item.site !== scope) &&
      selectedSlots.filter(slot => slot && slot === exclusiveAnswer(row.content)).length === 1;
    const entries = await writeDetails(store, app, { kind: row.kind, sensitive: row.sensitive,
      details: [{ content: row.content, source: 'memory', metadata: row.metadata }] }, now, classifySlot, perProvider ? scope : undefined);
    // Replacing a prior owner-only note must preserve that restriction even when the new text is ordinary.
    if (row.newer && replace && row.conflicts.some(({ entry }) => entry.ownerOnly || Object.values(entry.sharing ?? {}).includes('ask'))) {
      entries[0] = { ...entries[0]!, ownerOnly: true };
    }
    undo.entries.push(...entries);
    for (const conflict of row.conflicts) {
      if (replace) {
        undo.previous.push(conflict.entry);
        updates.push({ ...conflict.entry, supersededBy: entries[0]!.id });
      } else if (perProvider && conflict.entry.providerScope !== conflict.site) {
        const after = { ...conflict.entry, providerScope: conflict.site };
        (undo.scoped ??= []).push({ before: conflict.entry, after });
        updates.push(after);
      }
    }
  }
  if (undo.entries.length || proposals.length) await store.commit({ entries: [...undo.entries, ...updates], proposals });
  return { summary: { id, found: facts.length, kept: undo.entries.length, sensitive: proposals.length,
    merged: facts.length - plan.rows.length }, undo };
}
