import { byteLength } from './primitives.js';
import * as z from 'zod';
import { backupLimit } from './backup.js';
import { kindSchema } from './request-schema.js';
import { captureSlots, UserError, validReceiptChain } from './domain.js';
import { maxMemoryBytes, splitMarkdown } from './memory.js';
import { ruleMeta } from './working-rules.js';

const id = z.uuid();
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
const time = z.iso.datetime();
const kindList = z.array(kindSchema).max(32);
const entryRef = z.strictObject({ id, version: z.int().positive() });

const entry = entryRef.extend({
  title: z.string().min(1).max(120),
  kind: kindSchema,
  sensitive: z.boolean(),
  ownerOnly: z.boolean().optional(),
  category: z.enum(['food', 'travel']).optional(),
  addedAt: z.number().int().nonnegative().optional(),
  reviewedAt: z.number().int().nonnegative().optional(),
  sharing: z.record(id, z.enum(['always', 'ask'])).optional(),
  alwaysAdd: z.literal(true).optional(),
  file: z.string().min(1).max(128),
  digest,
  sourceId: digest.optional(),
  slot: z.string().min(1).max(80).optional(),
  captureSlot: z.enum(captureSlots).optional(),
  supersededBy: id.optional(),
  automaticCapture: z.literal(true).optional(),
  // A memory told to bleib by its owner (Tell bleib) is captured by 'owner', not by an AI's id.
  captureAgentId: z.union([id, z.literal('owner')]).optional(),
  providerScope: z.enum(['chatgpt', 'claude', 'gemini']).optional(),
  workingRule: ruleMeta.optional(),
}).refine(({ id: entryId, version, file }) => {
  const prefix = `${entryId}.${version}.`;
  return file.startsWith(prefix) && file.endsWith('.md.age') && id.safeParse(file.slice(prefix.length, -7)).success;
});

const proposal = z.strictObject({
  id, time, agent: z.string().min(1).max(100), agentId: id.optional(),
  content: z.string().min(1).max(8000), kind: kindSchema, reason: z.string().min(1).max(500),
  pastedFrom: z.enum(['ChatGPT', 'Claude', 'Gemini']).optional(),
  exportSource: z.enum(['memory', 'chat']).optional(),
  importId: id.optional(), observedAt: z.number().int().positive().max(8.64e15).optional(),
  importHistory: z.array(z.strictObject({ content: z.string().min(2).max(8000),
    source: z.enum(['memory', 'chat']), observedAt: z.number().int().positive().max(8.64e15).optional() })).max(600).optional(),
  browserCapture: z.literal(true).optional(),
  status: z.enum(['saved', 'dismissed']).optional(),
});

const rule = z.strictObject({
  id, text: z.string().min(1).max(240), policy: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('block'), kind: kindSchema, hosted: z.boolean() }),
    z.strictObject({ type: z.literal('restrict'), kind: kindSchema, agentId: id, agentName: z.string().min(1).max(100) }),
    z.strictObject({ type: z.literal('constraint'), topic: z.string().min(1).max(80),
      currency: z.literal('EUR'), cents: z.int().positive().max(99_999_999) }),
  ]),
});

const grantId = z.union([id, z.templateLiteral(['automatic:', id, ':', kindSchema]), z.templateLiteral(['working-file:', id])]);

const ruleLearning = z.strictObject({
  id, family: z.enum(['apple-design', 'human-copy', 'no-bullets', 'real-chrome']).optional(), negative: z.boolean(),
  features: z.array(z.tuple([z.int().min(0).max(8191), z.number().min(0).max(1)]).readonly()).max(1024),
  sessions: z.array(z.base64url().length(43)).max(1), at: z.int().nonnegative(), offered: z.literal(true).optional(),
  trusted: z.literal(true).optional(),
});

const receipt = z.strictObject({
  receipt_id: id, chain: z.enum(['device', 'server']).optional(), time, agent: z.string().min(1).max(100), agent_id: id,
  destination: z.string().min(1).max(115), destination_basis: z.enum(['declared', 'observed']),
  browser_site: z.enum(['chatgpt', 'claude', 'gemini']).optional(),
  browser_account_hint: z.string().regex(/^[a-f0-9]{32}$/u).optional(),
  browser_share_mode: z.enum(['automatic', 'tap']).optional(),
  browser_write: z.literal('acknowledge').optional(),
  working_rules: z.strictObject({ tool: z.string().max(100), project: z.string().max(100).optional(), count: z.int().nonnegative().max(120) }).optional(),
  destination_host: z.string().min(1).max(260).optional(), outbound_digest: digest.optional(),
  provider: z.string().min(1).max(100).nullable(), model: z.string().min(1).max(240).nullable(),
  purpose: z.string().min(1).max(240), kinds: kindList,
  grant_id: z.union([grantId, z.literal('nothing-released')]), grant_ids: z.array(grantId).max(32),
  decisions: z.array(z.strictObject({ kind: kindSchema, grant_id: grantId,
    mode: z.enum(['once', 'always', 'automatic']), decided_at: time.optional() })).max(32).optional(),
  content: z.string().max(16_384), content_digest: digest,
  sensitive_kinds: kindList.optional(), not_shared_kinds: kindList.optional(),
  skipped: z.array(z.strictObject({ entry: entryRef, reason: z.enum(['unsafe_fact', 'fact_limit']) })).max(32).optional(),
  entries: z.array(entryRef).max(32), prev_hash: digest.nullable(), hash: digest,
});

export type SentBrowserReceipt = { id: string; kept?: number[] };
// The entries of a sent receipt still in the message: a strict, ordered subset, as all entries are recorded as no list.
export function validKept(kept: number[], count: number) {
  return kept.length > 0 && kept.length < count && kept.every((index, at) => Number.isInteger(index) && index >= 0 && index < count &&
    (at === 0 || index > kept[at - 1]!));
}
export function validRemoved(indices: number[], count: number) {
  return indices.length === count ? indices.every((index, at) => index === at) && count > 0 : validKept(indices, count);
}
const removedReceipt = z.strictObject({ id, indices: z.array(z.number().int().min(0)).max(32) });
const sentReceipt = z.strictObject({ id, kept: z.array(z.number().int().min(0)).max(64).optional() });

const markdown = z.string().min(1).max(backupLimit)
  .refine(text => byteLength(splitMarkdown(text).body) <= maxMemoryBytes);
export const backupVersion = 3 as const;
const backup = z.strictObject({
  formatVersion: z.literal([2, backupVersion]).optional(),
  entries: z.array(z.strictObject({ entry, markdown })),
  rules: z.array(rule), proposals: z.array(proposal), receipts: z.array(receipt), privateKinds: kindList,
  serverReceipts: z.array(receipt).optional(),
  insertedBrowserReceipts: z.array(id).optional(),
  sentBrowserReceipts: z.array(sentReceipt).optional(),
  removedBrowserReceipts: z.array(removedReceipt).optional(),
  ruleLearning: z.array(ruleLearning).max(256).optional(),
});

export type BackupContents = z.infer<typeof backup>;

function unique(ids: string[]) {
  return new Set(ids).size === ids.length;
}

function validHistory(entries: BackupContents['entries']) {
  const rooted = new Set<string>();
  const predecessors = new Map<string, string[]>();
  for (const { entry: { id, supersededBy } } of entries) {
    if (!supersededBy) rooted.add(id);
    else predecessors.set(supersededBy, [...(predecessors.get(supersededBy) ?? []), id]);
  }
  for (const id of rooted) for (const previous of predecessors.get(id) ?? []) rooted.add(previous);
  return rooted.size === entries.length;
}

export function parseBackup(data: string): BackupContents {
  try {
    const records = backup.parse(JSON.parse(data));
    const prepared = new Set(records.receipts.filter(receipt => receipt.browser_write).map(receipt => receipt.receipt_id));
    const inserted = records.insertedBrowserReceipts ?? [];
    const sent = records.sentBrowserReceipts ?? [];
    const removed = records.removedBrowserReceipts ?? [];
    const sizes = new Map(records.receipts.map(receipt => [receipt.receipt_id, receipt.entries.length]));
    if (!unique(inserted) || inserted.some(id => !prepared.has(id)) ||
        !unique(sent.map(item => item.id)) || sent.some(({ id, kept }) => !inserted.includes(id) || kept && !validKept(kept, sizes.get(id)!)) ||
        !unique(removed.map(item => item.id)) || removed.some(({ id, indices }) =>
          !inserted.includes(id) || !validRemoved(indices, sizes.get(id)!)) ||
        !unique(records.entries.map(item => item.entry.id)) ||
        !unique(records.rules.map(item => item.id)) ||
        !unique(records.proposals.map(item => item.id)) ||
        !validHistory(records.entries) || !unique([...records.receipts, ...(records.serverReceipts ?? [])].map(receipt => receipt.receipt_id)) ||
        !validReceiptChain(records.receipts, 'device') || !validReceiptChain(records.serverReceipts ?? [], 'server')) throw new Error('Invalid backup references');
    return records;
  } catch {
    throw new UserError('This backup contains invalid bleib data.');
  }
}
