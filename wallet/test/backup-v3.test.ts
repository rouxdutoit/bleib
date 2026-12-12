import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { generateIdentity, identityToRecipient, parseRecoveryKit } from '../src/age.js';
import { createBackup, openBackup } from '../src/backup.js';
import { backupVersion, parseBackup, parseBackupV2 } from '../src/backup-records.js';
import { canonical, createV1Receipt, receiptChain, sha256, type ReleaseReceipt, type V1Receipt, type V1ReceiptInput } from '../src/domain.js';
import { prepareKit, Store } from '../src/store.js';

// Synthetic, fictional values only. The v2 fixture is described in fixtures/backup-v2/README.md.
const passphrase = 'synthetic backup v3 fixture';
const now = Date.parse('2026-12-05T09:30:00Z');
const v2Text = await readFile(new URL('./sync/fixtures/backup-v2/backup.json', import.meta.url), 'utf8');
const invalid = 'This backup contains invalid bleib data.';

let root: string;
const stores: Store[] = [];

beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'bleib-v3-')); });
afterEach(async () => {
  for (const store of stores.splice(0)) store.close();
  await rm(root, { recursive: true, force: true });
});

async function wallet(name: string) {
  const home = join(root, name);
  const kit = join(root, name + '-kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const store = await Store.unlock(home, passphrase);
  stores.push(store);
  return { home, store, identity: parseRecoveryKit(await readFile(kit, 'utf8'))! };
}

async function restore(identity: string, ciphertext: Uint8Array) {
  const home = join(root, 'restored-' + randomUUID());
  await mkdir(home, { mode: 0o700 });
  await Store.restoreBackup(home, identity, passphrase, ciphertext);
  const store = await Store.unlock(home, passphrase);
  stores.push(store);
  return store;
}

function v1(store: Store, overrides: Partial<V1ReceiptInput> = {}) {
  const chain = overrides.chain ?? 'everyday';
  return createV1Receipt({
    receipt_id: randomUUID(), chain, origin: store.localInstall, previous: store.v1Head(chain), time: new Date(now).toISOString(),
    agent: 'Fictional Agent', agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'provider:Fictional',
    destination_basis: 'declared', provider: 'Fictional', model: null, purpose: 'Fictional planning', kinds: ['preferences'],
    grant_id: 'nothing-released', grant_ids: [], content: 'Shared: fictional text', entries: [], ...overrides,
  });
}

function release(store: Store, content: string): ReleaseReceipt {
  const body = { receipt_id: randomUUID(), time: new Date(now).toISOString(), agent: 'Fictional Agent',
    agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'local', destination_basis: 'declared' as const,
    provider: null, model: null, purpose: 'Fictional', kinds: [], grant_id: 'nothing-released' as const, grant_ids: [],
    content, content_digest: sha256(content), entries: [], prev_hash: store.receiptHeads().device };
  return { ...body, hash: sha256(canonical(body)) };
}

it('reads the real v2 fixture and restores its receipts as the local pre-sync chain', async () => {
  const v2 = parseBackupV2(v2Text);
  expect(v2.formatVersion).toBe(2);
  const read = parseBackup(v2Text);
  expect(read).not.toHaveProperty('formatVersion');
  expect({ ...read, formatVersion: 2 }).toStrictEqual(v2);
  expect(backupVersion).toBe(3);

  const identity = await generateIdentity();
  const store = await restore(identity, await createBackup(identity, await identityToRecipient(identity), v2Text));
  expect(store.entries.size).toBe(v2.entries.length);
  const receipts = [...store.receipts.values()];
  expect(receipts.map(item => item.receipt_id)).toEqual(v2.receipts.map(item => item.receipt_id));
  // Byte for byte under the old rule: the receipts are stored as they were, working-rules project included.
  expect(receipts).toEqual(v2.receipts);
  expect(receipts.map(receiptChain)).toEqual(['legacy', 'legacy', 'legacy']);
  expect(receipts[1]).toMatchObject({ working_rules: { tool: 'Claude Code', project: 'website', count: 1 } });
  expect(store.receiptHeads()).toEqual({ device: v2.receipts.at(-1)!.hash, v1: [] });
  expect(store.syncEligibleReceipts()).toEqual([]);
  expect(store.installId).toMatch(/^[0-9a-f-]{36}$/u);

  // The first v1 receipt closes the pre-sync chain; it stays verifiable and never becomes sync-eligible.
  const first = v1(store);
  await store.commit({ receipts: [first] });
  await expect(store.commit({ receipts: [release(store, 'More')] })).rejects.toThrow('Receipt chain verification failed');
  expect(store.syncEligibleReceipts().map(item => item.receipt_id)).toEqual([first.receipt_id]);
});

it('backs up every chain, redactions and purges in v3, and a restore keeps them closed under a new install', async () => {
  const { store, identity } = await wallet('source');
  const before = release(store, 'Released before sync');
  await store.commit({ receipts: [before] });
  const kept = await store.putEntry({ id: randomUUID(), version: 1, title: 'Fictional garden', kind: 'preferences', sensitive: false,
    memoryId: randomUUID() }, 'I like a fictional garden.');
  const gone = await store.putEntry({ id: randomUUID(), version: 1, title: 'Fictional pond', kind: 'preferences', sensitive: false },
    'I like a fictional pond.');
  await store.commit({ entries: [kept, gone] });
  const append = async (overrides: Partial<V1ReceiptInput>) => {
    const receipt = v1(store, overrides);
    await store.commit({ receipts: [receipt] });
    return receipt;
  };
  const everyday = await append({ entries: [{ id: kept.id, version: 1 }] });
  const purged = await append({ content: 'Shared: fictional pond', entries: [{ id: gone.id, version: 1 }] });
  const local = await append({ chain: 'local', kinds: ['working-rules'], working_rules: { tool: 'Fictional Tool', count: 1, project: 'website' } });
  const privateOne = await append({ chain: 'private', kinds: ['health'] });
  await store.commit({ deletions: [{ id: gone.id, expires: now }] });
  await store.purgeDeletions(now);
  expect(store.redaction(purged.receipt_id)).toEqual({ reason: 'purge', time: now });
  const pending = await store.putEntry({ id: randomUUID(), version: 1, title: 'Fictional orchard', kind: 'preferences',
    sensitive: false }, 'A fictional orchard is nearby.');
  await store.commit({ entries: [pending] });
  const undoUntil = Date.now() + 600_000;
  await store.commit({ deletions: [{ id: pending.id, expires: undoUntil }] });
  const tombstone = [...store.tombstones.values()][0]!;

  const ciphertext = await store.backup();
  const data = parseBackup(await openBackup(identity, ciphertext));
  expect(data.formatVersion).toBe(3);
  expect(data.receipts.map(item => item.receipt_id)).toEqual([before, everyday, purged, local, privateOne].map(item => item.receipt_id));
  expect(data.receiptRedactions).toEqual([{ id: purged.receipt_id, reason: 'purge', time: now }]);
  expect(data.purged).toHaveLength(1);
  expect(data.tombstones).toMatchObject([{ id: tombstone.id, memory: pending.id, undoUntil }]);
  expect(JSON.stringify(data)).not.toContain('Fictional orchard');
  // The purged memory's text and title are not in the backup; its receipt keeps only digests.
  expect(JSON.stringify(data)).not.toContain('Shared: fictional pond');
  expect(JSON.stringify(data)).not.toContain('Fictional pond');

  const restored = await restore(identity, ciphertext);
  expect(restored.installId).not.toBe(store.installId);
  expect([...restored.receipts.values()]).toEqual([...store.receipts.values()]);
  expect(restored.receipts.get(purged.receipt_id)).not.toHaveProperty('content');
  expect(restored.redaction(purged.receipt_id)).toEqual({ reason: 'purge', time: now });
  expect(restored.purgedAt(gone.id)).toEqual({ time: now });
  expect(restored.entries.get(kept.id)?.memoryId).toBe(kept.memoryId);
  expect(restored.receiptHeads()).toEqual(store.receiptHeads());
  expect(restored.tombstones.get(tombstone.id)).toEqual(tombstone);
  // The old origin's chains are closed here: this install appends to its own.
  expect(restored.syncEligibleReceipts()).toEqual([]);
  expect(restored.v1Head('everyday')).toBeNull();
});

it('refuses v3 in the v2 reader with an upgrade message and refuses broken v1 chains', async () => {
  const { store, identity } = await wallet('source');
  await store.commit({ receipts: [v1(store)] });
  const text = await openBackup(identity, await store.backup());
  const data = JSON.parse(text) as { formatVersion: number; receipts: V1Receipt[] };
  // The v2 validator still refuses a v3 backup and now explains the version requirement.
  expect(() => parseBackupV2(text)).toThrow('This backup was made by a newer bleib.');
  expect(() => parseBackupV2(JSON.stringify({ ...JSON.parse(v2Text), formatVersion: 3 }))).toThrow('This backup was made by a newer bleib.');
  expect(() => parseBackup(JSON.stringify({ ...data, formatVersion: 4 }))).toThrow('This backup was made by a newer bleib. Update bleib, then restore it.');
  expect(() => parseBackup(JSON.stringify({ ...data, receipts: [{ ...data.receipts[0]!, origin: randomUUID() }] }))).toThrow(invalid);
  expect(() => parseBackup(JSON.stringify({ ...data, receipts: [{ ...data.receipts[0]!, salt: undefined, content: undefined }] })))
    .toThrow(invalid);
  const after = JSON.parse(v2Text) as { receipts: unknown[] };
  expect(() => parseBackup(JSON.stringify({ ...data, receipts: [...data.receipts, after.receipts[0]] }))).toThrow(invalid);
  const unseen = { id: randomUUID(), reason: 'owner', time: null };
  expect(parseBackup(JSON.stringify({ ...data, receiptRedactions: [unseen] })).receiptRedactions).toEqual([unseen]);
});

it('redacts receipts and scrubs a restored pending tombstone at its deadline', async () => {
  const { store, identity } = await wallet('source');
  const entry = await store.putEntry({ id: randomUUID(), version: 1, title: 'Fictional orchard', kind: 'preferences',
    sensitive: false }, 'A fictional orchard is nearby.');
  await store.commit({ entries: [entry] });
  const receipt = v1(store, { content: 'Shared: fictional orchard', entries: [{ id: entry.id, version: 1 }] });
  await store.commit({ receipts: [receipt] });
  const undoUntil = Date.now() + 600_000;
  await store.commit({ deletions: [{ id: entry.id, expires: undoUntil }] });
  const [tombstone] = store.tombstones.values();
  const ciphertext = await store.backup();
  const restored = await restore(identity, ciphertext);

  expect(restored.entries.size).toBe(0);
  expect(restored.nextPurgeAt()).toBe(undoUntil);
  await restored.purgeDeletions(undoUntil - 1, true);
  expect(restored.receipts.get(receipt.receipt_id)).toEqual(receipt);
  expect(restored.tombstones.has(tombstone!.id)).toBe(true);
  await restored.purgeDeletions(undoUntil);
  expect(restored.nextPurgeAt()).toBe(Infinity);
  expect(restored.tombstones.size).toBe(0);
  expect(restored.redaction(receipt.receipt_id)).toEqual({ reason: 'purge', time: undoUntil });
  const after = restored.receipts.get(receipt.receipt_id);
  expect(after?.hash).toBe(receipt.hash);
  for (const field of ['content', 'purpose', 'salt']) expect(after).not.toHaveProperty(field);
  const scrubbed = parseBackup(await openBackup(identity, await restored.backup()));
  expect(scrubbed.tombstones).toBeUndefined();
  expect(scrubbed.purged).toMatchObject([{ id: tombstone!.id, time: undoUntil }]);
  expect(scrubbed.purged![0]!.memory).not.toBe(entry.id);
});
