import { placedMemory } from './memory-assistance.js';
import { relevance, safeExcerpt } from './local-memory.js';
import { parse, stringify } from 'yaml';
import * as z from 'zod';
import { normalize, sensitiveKind, UserError } from './domain.js';
import type { BrowserSite } from './browser-memory.js';
import type { Ask, Entry, Kind, Preview } from './domain.js';
import type { JournalStore as Store } from './journal.js';
import { byteLength } from './primitives.js';

export const maxMemoryBytes = 128 * 1024;
type Metadata = Record<string, unknown>;

function object(value: unknown): Metadata {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Metadata : {};
}

export function splitMarkdown(markdown: string) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(markdown);
  if (match?.index !== 0) return { body: markdown, metadata: {} as Metadata };
  return { body: markdown.slice(match[0].length), metadata: object(parse(match[1] ?? '', {
    maxAliasCount: 0, logLevel: 'error',
  })) };
}

const pcpDate = z.string().regex(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/)
  .refine(value => Number.isFinite(Date.parse(value)));
const weight = z.number().min(0).max(1);
const pcpFields: Readonly<Record<string, z.ZodType | undefined>> = {
  type: z.enum(['episodic', 'semantic', 'procedural']),
  tags: z.array(z.string()),
  lifecycle: z.enum(['active', 'validated', 'stale', 'archived']),
  confidence: weight, importance: weight,
  valid_from: pcpDate, valid_until: pcpDate, expires: z.iso.datetime(),
  partition: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  derived_from: z.array(z.string()),
  relations: z.array(z.object({ rel: z.string(), target: z.string(), confidence: weight.optional() }).strict()),
};
const pcpSource = z.object({
  origin: z.enum(['chat', 'agent', 'connector', 'import', 'user', 'consolidation']).optional(),
  basis: z.enum(['provided', 'observed', 'inferred']).optional(),
  at: pcpDate.optional(),
});

export function formatMemory(body: string, metadata: Metadata, options: {
  id: string; title: string; kind: Kind; sensitive: boolean; updated: string; created: string;
  importedFrom?: { format: ImportDialect; file: string; digest: string };
}) {
  if (byteLength(body) > maxMemoryBytes) throw new UserError('This note is too large.');
  const { id, title, kind, sensitive, updated, created, importedFrom } = options;
  const source = object(metadata.source);
  const basis = pcpSource.shape.basis.safeParse(source.basis).data;
  const origin = pcpSource.shape.origin.safeParse(source.origin).data;
  const at = pcpSource.shape.at.safeParse(source.at).data;
  const attributes: Metadata = Object.fromEntries(Object.entries(metadata).filter(([key, value]) =>
    /^x[_-]/.test(key) || (Object.hasOwn(pcpFields, key) && pcpFields[key]?.safeParse(value).success)));
  // An unrecognized validity limit should never make a note eligible for sharing.
  if (['valid_from', 'valid_until', 'expires'].some(key => Object.hasOwn(metadata, key) && !Object.hasOwn(attributes, key))) {
    attributes.lifecycle = 'archived';
  }
  const provenance = importedFrom ? { ...importedFrom, original: metadata } : attributes.x_import;
  const frontmatter = {
    ...attributes,
    id, title, updated, recorded_at: created, x_category: kind, x_created: created,
    sensitivity: sensitive || sensitiveKind(kind) ? 'sensitive' : 'normal',
    source: {
      origin: importedFrom ? 'import' : origin ?? 'user',
      basis: basis ?? 'provided',
      ...(at ? { at } : {}),
    },
    ...(provenance === undefined ? {} : { x_import: provenance }),
  };
  return `---\n${stringify(frontmatter, { aliasDuplicateObjects: false })}---\n${body}`;
}

export type ImportDialect = 'openclaw' | 'hermes';

const stopWords = new Set([
  'a', 'an', 'and', 'are', 'about', 'be', 'can', 'could', 'does', 'for', 'from', 'have', 'how',
  'in', 'is', 'it', 'my', 'of', 'on', 'or', 'please', 'that', 'the', 'this', 'to', 'was', 'what',
  'when', 'where', 'which', 'with', 'you', 'your',
  'das', 'der', 'die', 'ein', 'eine', 'für', 'ist', 'mein', 'mit', 'und', 'von', 'was', 'welche',
]);
const words = (text: string) => normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const eligibleLine = (line: string) => line.length >= 2 && line.length <= 240 &&
  /[\p{L}\p{N}]/u.test(line) && !/[\p{Cc}\p{Cf}]/u.test(line) &&
  !/^(?:[#><`~]|(?:\+|-){3}|\|)/.test(line);
// When a validity date ends, in milliseconds. A date-only valid_until lasts to the end of that day (UTC). NaN when unreadable.
const deadline = (input: unknown, endOfDay = false) => {
  if (typeof input !== 'string') return Number.NaN;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input);
  return Date.parse(endOfDay && dateOnly ? `${input}T23:59:59.999Z` : input);
};
// A missing date never expires. An unreadable one counts as expired.
const dateExpired = (input: unknown, now: number, endOfDay = false) => input !== undefined && !(deadline(input, endOfDay) >= now);

// Keep explicit owner-only entries outside every AI release, including private approvals.
export const keptFromAIs = (entry: Pick<Entry, 'ownerOnly' | 'syncWithdrawn'>) => entry.ownerOnly === true || entry.syncWithdrawn === true;

/**
 * Reads an entry an AI may be given now. Returns nothing for owner-only, superseded, unreviewed unplaced imports,
 * archived, stale, expired or not yet valid notes. expiresAt is the earliest end of valid_until and expires, when set.
 */
export async function activeMemoryNote(store: Pick<Store, 'readEntry'>, entry: Entry, now: number) {
  if (keptFromAIs(entry) || entry.supersededBy) return;
  const { body, metadata } = splitMarkdown(await store.readEntry(entry));
  const imported = object(metadata.x_import);
  // Earlier importers could mark an unplaced fact ordinary. Keep those notes in the library until the owner reviews them.
  if (!entry.sensitive && metadata.x_classification_confirmed !== true &&
      ['ChatGPT', 'Claude', 'Gemini', 'bleib'].includes(String(imported.format)) && !placedMemory(body.trim())) return;
  if (metadata.lifecycle === 'archived' || metadata.lifecycle === 'stale' ||
      dateExpired(metadata.valid_until, now, true) || dateExpired(metadata.expires, now) ||
      (metadata.valid_from !== undefined &&
       (!Number.isFinite(Date.parse(String(metadata.valid_from))) || Date.parse(String(metadata.valid_from)) > now))) return;
  const cutoffs = [deadline(metadata.valid_until, true), deadline(metadata.expires)].filter(Number.isFinite);
  return { body, imported, ...(cutoffs.length ? { expiresAt: Math.min(...cutoffs) } : {}) };
}

export async function activeMemory(store: Store, entry: Entry, now: number) {
  return (await activeMemoryNote(store, entry, now))?.body;
}

export function availableToProvider(entry: Entry, site?: BrowserSite) {
  return !entry.syncWithdrawn && (!entry.providerScope || entry.providerScope === site);
}

export async function project(store: Store, ask: Ask, now: number, site?: BrowserSite): Promise<Preview> {
  const query = words(ask.question || ask.purpose);
  const terms = [...new Set(query.filter(word => word.length > 1 && !stopWords.has(word)))];
  const matching = new Map<Kind, { entry: Entry; line: string; score: number }>();
  for (const entry of store.entries.values()) {
    if (keptFromAIs(entry) || entry.supersededBy || entry.kind === 'working-rules' || !ask.kinds.includes(entry.kind) || !availableToProvider(entry, site)) continue;
    const body = await activeMemory(store, entry, now);
    if (body === undefined) continue;
    let fence = '';
    for (const raw of body.split(/\r?\n/)) {
      const trimmed = raw.trim();
      const marker = /^(?:`{3,}|~{3,})/.exec(trimmed)?.[0];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length) fence = '';
        continue;
      }
      if (fence || !eligibleLine(trimmed)) continue;
      const line = trimmed.replace(/^(?:[-*+] |\d+\. )/, '');
      const tokens = new Set(words(line));
      const score = relevance(ask.question || ask.purpose, line, entry.kind)
        ? 1 + terms.filter(term => tokens.has(term)).length : 0;
      if (score > (matching.get(entry.kind)?.score ?? 0)) matching.set(entry.kind, { entry, line, score });
    }
  }
  const selected = ask.kinds.flatMap(kind => {
    const match = matching.get(kind);
    return match ? [match] : [];
  }).sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id)).slice(0, 2);
  return {
    content: selected.map(item => item.line).join('\n'),
    entries: selected.map(({ entry: { id, version } }) => ({ id, version })),
    releasedKinds: selected.map(item => item.entry.kind),
    sensitiveKinds: selected.filter(item => store.privateKinds.has(item.entry.kind) || sensitiveKind(item.entry.kind) || item.entry.sensitive ||
      !safeExcerpt(item.line, item.entry.kind)).map(item => item.entry.kind),
  };
}
