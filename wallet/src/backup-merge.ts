import type { BackupContents } from './backup-records.js';
import { canonical, normalize, sha256, UserError } from './domain.js';
import { randomUUID } from './primitives.js';
import type { JournalStore } from './journal.js';
import { formatMemory, splitMarkdown } from './memory.js';

const reviewLimit = 200;

export function backupEntryRestrictions(entry: BackupContents['entries'][number]['entry']) {
  // A per-app Ask from another vault cannot map safely to this vault's recipient IDs.
  const ownerOnly = Object.values(entry.sharing ?? {}).includes('ask') ? true : entry.ownerOnly;
  return { ...entry, ownerOnly, sharing: undefined, alwaysAdd: ownerOnly ? undefined : entry.alwaysAdd };
}

export async function planBackupMerge(store: JournalStore, contents: BackupContents) {
  const known = new Set<string>();
  for (const { id, ...entry } of store.entries.values()) {
    known.add(id);
    if (!entry.supersededBy) known.add(normalize(splitMarkdown(await store.readEntry({ id, ...entry })).body));
  }
  const rows: BackupContents['entries'] = [];
  for (const row of contents.entries) {
    const { entry, markdown } = row;
    if (rows.length === reviewLimit || entry.supersededBy || entry.workingRule || known.has(entry.id)) continue;
    const body = normalize(splitMarkdown(markdown).body);
    if (!body || known.has(body)) continue;
    known.add(body);
    rows.push(row);
  }
  const revision = sha256(canonical({ rows, privateKinds: contents.privateKinds }));
  return { rows, revision, omitted: contents.entries.length - rows.length };
}

export async function mergeBackup(store: JournalStore, contents: BackupContents, revision: string, now: number) {
  const plan = await planBackupMerge(store, contents);
  if (plan.revision !== revision) throw new UserError('review_changed');
  const time = new Date(now).toISOString();
  const privateKinds = new Set([...store.privateKinds, ...contents.privateKinds]);
  const entries = [];
  for (const { entry, markdown } of plan.rows) {
    const id = randomUUID();
    const { body, metadata } = splitMarkdown(markdown);
    const sensitive = entry.sensitive || metadata.sensitivity === 'sensitive' || privateKinds.has(entry.kind);
    const copy = formatMemory(body, metadata, { id, title: entry.title, kind: entry.kind, sensitive, updated: time,
      created: typeof metadata.recorded_at === 'string' ? metadata.recorded_at : time });
    entries.push(await store.putEntry({ ...backupEntryRestrictions(entry), id, version: 1, sensitive, alwaysAdd: undefined,
      sourceId: undefined, captureAgentId: undefined, automaticCapture: undefined, memoryId: undefined }, copy));
  }
  if (entries.length) await store.commit({ entries });
  return entries;
}
