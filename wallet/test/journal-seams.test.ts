import { applyPage, start } from '../src/sync/ops.js';
import { genesis, world } from './sync/support/world.js';
import { activeMemory } from '../src/memory.js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseRecoveryKit, unseal } from '../src/age.js';
import { canonical, createV1Receipt, sha256, type Entry, type ReleaseReceipt, type V1Receipt, type V1ReceiptInput } from '../src/domain.js';
import { purgeDue, purgeGrace, purgedDigest, type Change, type SyncPin, type Tombstone } from '../src/journal.js';
import { prepareKit, Store } from '../src/store.js';

// Synthetic, fictional values only.
const passphrase = 'synthetic journal seam fixture';
const peer = '9f8e7d6c-5b4a-4321-8fed-cba987654321';
let now: number;
const pin = (seq: number, epoch = 1) => ({ epoch, seq, head: (seq % 16).toString(16).repeat(64) });

let root: string;
let home: string;
let kit: string;
let store: Store;

beforeEach(async () => {
  now = Date.now();
  root = await mkdtemp(join(tmpdir(), 'bleib-seams-'));
  home = join(root, 'wallet');
  kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  store = await Store.unlock(home, passphrase);
});

afterEach(async () => {
  store.close();
  await rm(root, { recursive: true, force: true });
});

async function reopen() {
  store.close();
  store = await Store.unlock(home, passphrase);
}

async function journalText() {
  const identity = parseRecoveryKit(await readFile(kit, 'utf8'))!;
  const [journal] = (await readdir(home)).filter(name => name === 'journal' || name.startsWith('journal-') && !name.endsWith('.age'));
  const files = await readdir(join(home, journal!));
  return (await Promise.all(files.map(async file => unseal(identity, await readFile(join(home, journal!, file)))))).join('\n');
}

async function addEntry(title: string, extra: Partial<Entry> = {}) {
  const entry = await store.putEntry({ id: randomUUID(), version: 1, title, kind: 'preferences', sensitive: false, ...extra }, title);
  await store.commit({ entries: [entry] });
  return entry;
}

const receiptInput = (overrides: Partial<V1ReceiptInput>): V1ReceiptInput => ({
  receipt_id: randomUUID(), chain: 'everyday', origin: store.localInstall, previous: null, time: new Date(now).toISOString(),
  agent: 'Fictional Agent', agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'provider:Fictional',
  destination_basis: 'declared', provider: 'Fictional', model: null, purpose: 'Fictional trip planning', kinds: ['preferences'],
  grant_id: 'g-1', grant_ids: [], content: 'Shared: fictional aisle seats', entries: [], ...overrides,
});

function v1(overrides: Partial<V1ReceiptInput> = {}) {
  const input = receiptInput(overrides);
  return createV1Receipt({ ...input, previous: overrides.previous === undefined ? store.v1Head(input.chain, input.origin) : overrides.previous });
}

function release(content: string, entries: Entry[] = []): ReleaseReceipt {
  const body = { receipt_id: randomUUID(), time: new Date(now).toISOString(), agent: 'Fictional Agent',
    agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'provider:Fictional', destination_basis: 'declared' as const,
    provider: 'Fictional', model: null, purpose: 'Fictional', kinds: ['preferences' as const], grant_id: 'g-1', grant_ids: [],
    content, content_digest: sha256(content), entries: entries.map(({ id, version }) => ({ id, version })),
    prev_hash: store.receiptHeads().device };
  return { ...body, hash: sha256(canonical(body)) };
}

it('writes one install ID at the first open and refuses to change it', async () => {
  const install = store.localInstall;
  expect(install).toMatch(/^[0-9a-f-]{36}$/u);
  expect(await store.ensureInstallId()).toBe(install);
  await reopen();
  expect(store.localInstall).toBe(install);
  await expect(store.commit({ installId: peer })).rejects.toThrow('The install ID cannot change');
  await reopen();
  expect(store.localInstall).toBe(install);
});

const remoteApply = (change: Change, next: SyncPin) => store.applyRemote(change, next, store.syncPin);

it('keeps a head per (origin, chain) across reopen and closes the release chain at the first v1 receipt', async () => {
  const before = release('Shared before sync');
  await store.commit({ receipts: [before] });
  const everyday = v1();
  const local = v1({ chain: 'local', kinds: ['working-rules'], grant_id: 'nothing-released',
    working_rules: { tool: 'Fictional Tool', count: 1, project: 'website' } });
  const privateReceipt = v1({ chain: 'private', kinds: ['health'] });
  await store.commit({ receipts: [everyday, local, privateReceipt] });
  const second = v1();
  await store.commit({ receipts: [second] });
  expect(second).toMatchObject({ index: 2, prev_hash: everyday.hash });
  await reopen();
  const install = store.localInstall;
  expect(store.receiptHeads()).toEqual({ device: before.hash, v1: [
    { origin: install, chain: 'everyday', index: 2, hash: second.hash },
    { origin: install, chain: 'local', index: 1, hash: local.hash },
    { origin: install, chain: 'private', index: 1, hash: privateReceipt.hash },
  ] });
  expect(store.lastReceipt).toBe(second.hash);
  // The release chain stays as the pre-sync chain and takes no more receipts.
  await expect(store.commit({ receipts: [release('Shared after sync')] })).rejects.toThrow('Receipt chain verification failed');
  // A broken link or a receipt claiming another install's head is refused.
  await expect(store.commit({ receipts: [v1({ previous: null })] })).rejects.toThrow('Receipt chain verification failed');
  expect(store.syncEligibleReceipts().map(item => item.receipt_id)).toEqual([everyday.receipt_id, second.receipt_id]);
  expect(store.syncEligibleReceipts(true).map(item => item.receipt_id)).toEqual([everyday.receipt_id, privateReceipt.receipt_id, second.receipt_id]);
});

it('tombstones a deletion, restores it on Undo, and purges every tombstone of the memory with redaction', async () => {
  const shared = await addEntry('Fictional ferry preference');
  const plain = await addEntry('Fictional tea preference');
  const kept = release('Released fictional ferry text', [shared]);
  await store.commit({ receipts: [kept] });
  const receipt = v1({ content: 'Shared: fictional ferry text', entries: [{ id: shared.id, version: 1 }] });
  await store.commit({ receipts: [receipt] });

  await store.commit({ deletions: [{ id: shared.id, expires: now + 600_000 }, { id: plain.id, expires: now + 600_000 }] });
  const first = [...store.tombstones.values()];
  expect(first).toHaveLength(2);
  expect(first.find(item => item.memory === shared.id)).toMatchObject({ entries: [shared.id], undoUntil: now + 600_000,
    author: store.localInstall, restored: false });
  // Undo names the tombstone along with the restored entry.
  const again = await store.putEntry({ ...shared, version: 2 }, 'Fictional ferry preference');
  await expect(store.commit({ entries: [again] })).rejects.toThrow('Undo must name its tombstone');
  await expect(store.commit({ entries: [again], restores: first.filter(item => item.memory !== shared.id).map(item => item.id) }))
    .rejects.toThrow('Undo must name its tombstone');
  await store.commit({ entries: [again], restores: store.undoTombstones([again]) });
  expect(first.find(item => item.memory === shared.id)!.restored).toBe(true);
  await store.commit({ deletions: [{ id: shared.id, expires: now + 1_200_000 }] });

  await store.purgeDeletions(now + 1_200_000);
  expect(store.tombstones.size).toBe(0);
  expect(store.purgedTombstones()).toHaveLength(3);
  for (const item of store.purgedTombstones()) {
    expect(item).not.toHaveProperty('restored');
    expect([purgedDigest(shared.id), purgedDigest(plain.id)]).toContain(item.memory);
  }
  expect(store.purgedAt(shared.id)).toEqual({ time: now + 1_200_000 });
  expect(store.redaction(receipt.receipt_id)).toEqual({ reason: 'purge', time: now + 1_200_000 });
  const redacted = store.receipts.get(receipt.receipt_id) as V1Receipt;
  expect(redacted).not.toHaveProperty('content');
  expect(redacted).not.toHaveProperty('salt');
  expect(redacted.hash).toBe(receipt.hash);
  // Release receipts keep their text: the old rule has no redaction.
  expect(store.receipts.get(kept.receipt_id)).toEqual(kept);

  const journal = await journalText();
  expect(journal).not.toContain(plain.id);
  expect(journal).not.toContain('Fictional tea preference');
  expect(journal).not.toContain('Shared: fictional ferry text');
  expect(journal).not.toContain('Fictional trip planning');
  // The redacted receipt keeps verifying at its position after a restart.
  await reopen();
  expect(store.redaction(receipt.receipt_id)).toEqual({ reason: 'purge', time: now + 1_200_000 });
  expect(store.purgedAt(plain.id)).toEqual({ time: now + 1_200_000 });
  expect(store.receiptHeads().v1).toEqual([{ origin: store.localInstall, chain: 'everyday', index: 1, hash: receipt.hash }]);
});

it('plans purges on the D5 clock: the deleter at Undo end, a peer 24 hours later, never once restored', async () => {
  const entry = await addEntry('Fictional plant preference');
  await store.commit({ deletions: [{ id: entry.id, expires: now + 600_000 }] });
  const own = [...store.tombstones.values()][0]!;
  const remote: Tombstone = { id: randomUUID(), memory: randomUUID(), entries: [randomUUID()], undoUntil: now, author: peer };
  await remoteApply({ tombstones: [remote] }, pin(1));
  expect(store.purgePlan(now)).toEqual([]);
  expect(store.purgePlan(now + 600_000)).toEqual([own.id]);
  expect(store.purgePlan(now + purgeGrace)).toEqual([own.id]);
  expect(store.purgePlan(now + purgeGrace + 1)).toEqual([own.id, remote.id]);
  expect(purgeDue({ ...remote, restored: true }, store.localInstall, now + purgeGrace + 1)).toBe(false);
  // Reopen settles this install's deletion, but a sync purge is still planned at the original deadline.
  await reopen();
  expect(store.purgedAt(own.memory)).toEqual({ time: own.undoUntil });
  expect(store.purgedTombstones()).toMatchObject([{ id: own.id, author: own.author, time: own.undoUntil }]);
  expect(await readdir(join(home, 'entries'))).not.toContain(entry.file);
  expect(await journalText()).not.toContain(entry.title);
  expect(store.purgePlan(now)).toEqual([]);
  expect(store.purgePlan(now + 600_000)).toEqual([own.id]);
  expect(store.tombstones.get(remote.id)).toMatchObject({ restored: false });
});

it('applies a remote change with its pin, without an outbox echo, and refuses what only this install writes', async () => {
  const remote = createV1Receipt(receiptInput({ origin: peer, content: 'Peer shared fictional garden text',
    entries: [{ id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d', version: 1 }] }));
  await remoteApply({ receipts: [remote] }, pin(1));
  expect(store.syncPin).toEqual(pin(1));
  expect(store.outbox.size).toBe(0);
  expect(store.v1Head('everyday', peer)).toEqual({ index: 1, hash: remote.hash });
  expect(store.syncEligibleReceipts()).toEqual([]);
  // The relay echoing a receipt this store holds is skipped; a different body under its ID is refused.
  await remoteApply({ receipts: [remote] }, pin(2));
  expect(store.syncPin).toEqual(pin(2));
  await expect(remoteApply({ receipts: [{ ...remote, hash: 'f'.repeat(64) }] }, pin(3))).rejects.toThrow('Receipt chain verification failed');
  await expect(remoteApply({}, pin(2))).rejects.toThrow('The sync pin cannot move back');
  await expect(remoteApply({}, pin(5, 0))).rejects.toThrow('The sync pin cannot move back');
  await expect(remoteApply({ outbox: [{ id: 'op-1', op: {} }] }, pin(3))).rejects.toThrow('outbox');
  await expect(remoteApply({ installId: peer }, pin(3))).rejects.toThrow('local records');
  await expect(remoteApply({ receipts: [v1()] }, pin(3))).rejects.toThrow('Receipt chain verification failed');
  await expect(remoteApply({ receipts: [createV1Receipt(receiptInput({ origin: peer, chain: 'local', kinds: ['working-rules'],
    working_rules: { tool: 'Fictional Tool', count: 1 } }))] }, pin(3))).rejects.toThrow('Receipt chain verification failed');
  await expect(remoteApply({ receipts: [release('Peer release')] }, pin(3))).rejects.toThrow('Receipt chain verification failed');

  // A remote purge redacts the receipt; the next compaction takes its text and the memory ID off the disk.
  const memory = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  const tombstone: Tombstone = { id: randomUUID(), memory, entries: [randomUUID()], undoUntil: now, author: peer };
  await remoteApply({ tombstones: [tombstone] }, pin(3));
  await expect(remoteApply({ purges: [{ memory: randomUUID(), tombstones: [tombstone.id], time: now }] }, pin(4)))
    .rejects.toThrow('Unknown tombstone');
  await remoteApply({ purges: [{ memory, tombstones: [tombstone.id], time: now + purgeGrace + 1 }] }, pin(4));
  expect(store.redaction(remote.receipt_id)).toEqual({ reason: 'purge', time: now + purgeGrace + 1 });
  expect(store.receipts.get(remote.receipt_id)).not.toHaveProperty('content');
  expect(store.compactionNeeded).toBe(true);
  await store.purgeDeletions(now);
  expect(store.compactionNeeded).toBe(false);
  const journal = await journalText();
  expect(journal).not.toContain('Peer shared fictional garden text');
  expect(journal).not.toContain(tombstone.entries[0]);
  await reopen();
  expect(store.syncPin).toEqual(pin(4));
  expect(store.purgedAt(memory)).toEqual({ time: now + purgeGrace + 1 });
  expect(store.redaction(remote.receipt_id)).toEqual({ reason: 'purge', time: now + purgeGrace + 1 });
});

it('retains a withdrawn local copy with the verified pin and fences disclosure across reopen', async () => {
  const local = await addEntry('I prefer fictional ferries.');
  const memory = local.memoryId ?? local.id;
  const previous = release('Pre-sync history');
  await store.commit({ receipts: [previous, v1()] });
  await store.commit({ outbox: [{ id: 'existing', op: { type: 'pending' } }] });
  await store.applyRemote({}, pin(1), null, [{ memory, status: 'withdrawn', withdrawals: [randomUUID()], history: [] }]);
  await expect(store.applyRemote({}, pin(2), null)).rejects.toThrow('verified sync base');
  expect(store.entries.get(local.id)).toMatchObject({ syncWithdrawn: true });
  expect(await activeMemory(store, store.entries.get(local.id)!, now)).toBeUndefined();
  expect(await store.readEntry(store.entries.get(local.id)!)).toContain('fictional ferries');
  expect([...store.outbox.keys()]).toEqual(['existing']);
  await store.purgeDeletions(now, true);
  await reopen();
  expect(store.syncPin).toEqual(pin(1));
  expect(store.entries.get(local.id)).toMatchObject({ syncWithdrawn: true });
  expect(store.receipts.get(previous.receipt_id)).toEqual(previous);
  expect(await store.verifyReceipts()).toMatchObject({ count: 2 });
});

it('commits verified page data with its pin and rejects a tampered page before it can write', async () => {
  const w = await world();
  const prior = start(w.scope, w.a.sign);
  const { frame } = await genesis(w);
  const broken = frame.slice();
  broken[broken.length - 1] = broken[broken.length - 1]! ^ 1;
  await expect(applyPage(prior, [broken], w.identities.epoch1)).rejects.toThrow();
  expect(store.syncPin).toBeNull();

  const { state, projection } = await applyPage(prior, [frame], w.identities.epoch1);
  const [memory] = projection.memories;
  const [revision] = memory!.history;
  const entry = await store.putEntry({ id: randomUUID(), version: 1, title: revision!.title, kind: revision!.kind,
    sensitive: false, memoryId: memory!.memory }, revision!.text);
  await store.applyRemote({ entries: [entry] }, state.pin!, prior.pin, projection.memories);
  await reopen();
  expect(store.syncPin).toEqual(state.pin);
  expect(store.entries.get(entry.id)?.memoryId).toBe(memory!.memory);
  expect(await store.readEntry(store.entries.get(entry.id)!)).toBe(revision!.text);
  expect(store.outbox.size).toBe(0);
});

it('records and ignores remote restores and entries after a local purge', async () => {
  const entry = await addEntry('Fictional ferry preference');
  await store.commit({ deletions: [{ id: entry.id, expires: now + 600_000 }] });
  const [own] = store.tombstones.values();
  const { restored: _restored, ...tombstone } = own!;
  expect(_restored).toBe(false);
  await store.purgeDeletions(tombstone.undoUntil);

  await remoteApply({ restores: [tombstone.id] }, pin(1));
  expect(store.lastIgnoredRemote).toEqual({ pin: pin(1), entries: 0, restores: 1 });
  const late = await store.putEntry({ ...entry, id: randomUUID(), version: 2, memoryId: tombstone.memory }, 'Fictional late edit');
  await remoteApply({ tombstones: [tombstone], restores: [tombstone.id], entries: [late] }, pin(2));
  expect(store.entries.size).toBe(0);
  expect(store.tombstones.size).toBe(0);
  await store.purgeDeletions(now);
  await reopen();
  expect(store.lastIgnoredRemote).toEqual({ pin: pin(2), entries: 1, restores: 1 });
  expect(store.syncPin).toEqual(pin(2));
  expect(await readdir(join(home, 'entries'))).not.toContain(late.file);
  expect(await journalText()).not.toContain(late.id);
});

it('preserves an offline peer deletion for an on-time restore, even past the grace period', async () => {
  const entry = await addEntry('Fictional plant preference');
  const memory = entry.memoryId ?? entry.id;
  const receipt = v1({ entries: [{ id: memory, version: 1 }] });
  await store.commit({ receipts: [receipt] });
  const tombstone: Tombstone = { id: randomUUID(), memory, entries: [entry.id], undoUntil: now + 600_000, author: peer };
  await store.applyRemote({ tombstones: [tombstone] }, pin(1), null, [{ memory, status: 'deleted', withdrawals: [], history: [] }]);

  const late = tombstone.undoUntil + purgeGrace + 1;
  expect(store.nextPurgeAt()).toBe(Infinity);
  await store.purgeDeletions(late, true);
  await reopen();
  expect(store.purgedAt(memory)).toBeUndefined();
  expect(store.entries.has(entry.id)).toBe(false);
  expect(store.receipts.get(receipt.receipt_id)).toHaveProperty('content', receipt.content);
  const back = await store.putEntry({ ...entry, memoryId: memory, version: 2 }, 'Fictional plant preference');
  const active = [{ memory, status: 'active', withdrawals: [], history: [{}] }];
  await store.applyRemote({ entries: [back], restores: [tombstone.id] }, pin(2), pin(1), active);
  await store.completeRemoteCatchUp({ pin: pin(2), signedTime: late }, active);
  await store.purgeDeletions(late);
  expect(store.syncPin).toEqual(pin(2));
  expect(store.entries.get(back.id)).toMatchObject({ version: 2 });
  expect(store.tombstones.get(tombstone.id)?.restored).toBe(true);
});

it('uses signed head time for peer purge even when the local clock is 25 hours ahead', async () => {
  const entry = await addEntry('Fictional plant preference');
  const memory = entry.id;
  const deleted = [{ memory, status: 'deleted', withdrawals: [], history: [] }];
  const tombstone: Tombstone = { id: randomUUID(), memory, entries: [entry.id], undoUntil: now, author: peer };
  await store.applyRemote({ tombstones: [tombstone] }, pin(1), null, deleted);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 25 * 60 * 60 * 1000);
  try {
    await store.completeRemoteCatchUp({ pin: pin(1), signedTime: null }, deleted);
    expect(store.purgedAt(memory)).toBeUndefined();
    await store.completeRemoteCatchUp({ pin: pin(1), signedTime: now + purgeGrace }, deleted);
    expect(store.purgedAt(memory)).toBeUndefined();
    await expect(store.completeRemoteCatchUp({ pin: pin(2), signedTime: now + purgeGrace + 1 }, deleted)).rejects.toThrow('verified sync base');
    await store.completeRemoteCatchUp({ pin: pin(1), signedTime: now + purgeGrace + 1 }, deleted);
  } finally { clock.mockRestore(); }
  await store.purgeDeletions(now + purgeGrace + 1);
  expect(store.purgedAt(memory)).toEqual({ time: now + purgeGrace + 1 });
  expect(await readdir(join(home, 'entries'))).not.toContain(entry.file);
});

it('purges pending peer deletions on the next unlock after leaving sync', async () => {
  const entry = await addEntry('Fictional lighthouse preference');
  const restored = await addEntry('Fictional marina preference');
  const receipt = v1({ content: 'Shared fictional lighthouse', entries: [{ id: entry.id, version: 1 }] });
  const outboxId = randomUUID();
  await store.commit({ receipts: [receipt], outbox: [{ id: outboxId, op: { text: 'Fictional queued lighthouse' } }] });
  const pending: Tombstone = { id: randomUUID(), memory: entry.id, entries: [entry.id], undoUntil: now + 600_000, author: peer };
  const undone = { ...pending, id: randomUUID(), memory: restored.id, entries: [restored.id] };
  await store.applyRemote({ tombstones: [pending, undone], restores: [undone.id] }, pin(1), null,
    [{ memory: entry.id, status: 'deleted', withdrawals: [], history: [] }]);
  await store.leaveSync();
  await store.leaveSync();
  expect(store.purgedAt(entry.id)).toBeUndefined();
  expect(await readdir(join(home, 'entries'))).toContain(entry.file);

  await reopen();
  expect(store.purgedAt(entry.id)?.time).toBeLessThan(pending.undoUntil);
  expect(store.tombstones.get(undone.id)?.restored).toBe(true);
  expect(store.entries.has(restored.id)).toBe(true);
  expect(store.receipts.get(receipt.receipt_id)).not.toHaveProperty('content');
  expect(await readdir(join(home, 'entries'))).not.toContain(entry.file);
  const journal = await journalText();
  expect(journal).not.toContain(entry.title);
  expect(journal).not.toContain(receipt.content);
  expect(journal).not.toContain('Fictional queued lighthouse');
  expect(store.outbox.size).toBe(0);
  expect(store.purgePlan(pending.undoUntil + purgeGrace + 1)).toEqual([]);
  expect(store.syncEligibleReceipts()).toEqual([]);
  await expect(remoteApply({ restores: [pending.id] }, pin(2))).rejects.toThrow('left sync');
});

it('settles a pending deletion when a verified purge arrives before the local Undo deadline', async () => {
  const entry = await addEntry('Fictional tea preference');
  const memory = entry.id;
  const tombstone: Tombstone = { id: randomUUID(), memory, entries: [entry.id], undoUntil: now + 30_000, author: peer };
  await store.applyRemote({ tombstones: [tombstone] }, pin(1), null, [{ memory, status: 'deleted', withdrawals: [], history: [] }]);

  await remoteApply({ purges: [{ memory, tombstones: [tombstone.id], time: tombstone.undoUntil }] }, pin(2));
  expect(store.compactionNeeded).toBe(true);
  await store.purgeDeletions(now);
  await store.purgeDeletions(now - 30_000, true);
  await reopen();
  expect(store.nextPurgeAt()).toBe(Infinity);
  expect(store.tombstones.size).toBe(0);
  expect(store.purgedAt(memory)).toEqual({ time: tombstone.undoUntil });
  expect(await readdir(join(home, 'entries'))).not.toContain(entry.file);
  expect(await journalText()).not.toContain(entry.title);
});

it.each(['local', 'remote'])('purges the replaced histories when %s deletes the surviving memory', async source => {
  const a = await addEntry('Fictional rose preference', { memoryId: randomUUID() });
  const b = await addEntry('Fictional lily preference', { memoryId: randomUUID() });
  const merged = await store.putEntry({ id: randomUUID(), version: 1, title: 'Fictional flower preferences', kind: 'preferences',
    sensitive: false, memoryId: a.memoryId }, 'Fictional rose and lily preferences');
  const rose = v1({ content: 'Shared fictional rose', entries: [{ id: a.memoryId!, version: 1 }] });
  await store.commit({ receipts: [rose] });
  const lily = v1({ content: 'Shared fictional lily', entries: [{ id: b.memoryId!, version: 1 }] });
  await store.commit({ receipts: [lily], entries: [merged, { ...a, supersededBy: merged.id }, { ...b, supersededBy: merged.id }] });

  const until = now + 600_000;
  if (source === 'local') {
    await store.commit({ deletions: [{ id: merged.id, expires: until }] });
  } else {
    const tombstone: Tombstone = { id: randomUUID(), memory: a.memoryId!, entries: [merged.id], undoUntil: until, author: peer };
    await remoteApply({ tombstones: [tombstone], purges: [{ memory: tombstone.memory, tombstones: [tombstone.id], time: until }] }, pin(1));
  }
  await store.purgeDeletions(until);
  await reopen();
  for (const id of [a.id, a.memoryId!, b.id, b.memoryId!, merged.id]) expect(store.purgedAt(id)).toEqual({ time: until });
  for (const receipt of [rose, lily]) expect(store.receipts.get(receipt.receipt_id)).not.toHaveProperty('content');
  expect(store.entries.size).toBe(0);
  expect(await readdir(join(home, 'entries'))).toEqual([]);
  const journal = await journalText();
  expect(journal).not.toContain('Shared fictional rose');
  expect(journal).not.toContain('Shared fictional lily');
});

it('keeps the surviving memory live and revisable when a peer purges only the replaced memory', async () => {
  const a = await addEntry('Fictional rose preference', { memoryId: randomUUID() });
  const b = await addEntry('Fictional lily preference', { memoryId: randomUUID() });
  const merged = await store.putEntry({ ...a, id: randomUUID(), version: 2, title: 'Fictional flower preferences' }, 'Fictional flowers');
  await store.commit({ entries: [merged, { ...a, supersededBy: merged.id }, { ...b, supersededBy: merged.id }] });
  const receipt = v1({ entries: [{ id: a.memoryId!, version: 2 }] });
  await store.commit({ receipts: [receipt] });

  const tombstone: Tombstone = { id: randomUUID(), memory: b.memoryId!, entries: [b.id], undoUntil: now, author: peer };
  const active = [{ memory: a.memoryId!, status: 'active', withdrawals: [], history: [{}] }];
  await store.applyRemote({ tombstones: [tombstone], purges: [{ memory: tombstone.memory, tombstones: [tombstone.id], time: now }] },
    pin(1), null, active);
  await store.purgeDeletions(now);
  await reopen();
  expect(store.purgedAt(b.memoryId!)).toEqual({ time: now });
  expect(store.purgedAt(a.memoryId!)).toBeUndefined();
  expect(store.purgedAt(a.id)).toBeUndefined();
  expect(store.purgedAt(merged.id)).toBeUndefined();
  expect(store.entries.get(merged.id)?.supersededBy).toBeUndefined();
  expect(await store.readEntry(store.entries.get(merged.id)!)).toBe('Fictional flowers');
  expect(store.receipts.get(receipt.receipt_id)).toHaveProperty('content', receipt.content);
  expect(await readdir(join(home, 'entries'))).not.toContain(b.file);
  expect(await journalText()).not.toContain(b.title);

  const later = await store.putEntry({ ...merged, id: randomUUID(), version: 3 }, 'Fictional spring flowers');
  await store.applyRemote({ entries: [later, { ...merged, supersededBy: later.id }] }, pin(2), pin(1), active);
  expect(store.entries.get(later.id)).toMatchObject({ memoryId: a.memoryId, version: 3 });
  expect(store.lastIgnoredRemote).toBeUndefined();
});

it('scrubs a replaced predecessor from a pending peer deletion without discarding its restorable head', async () => {
  const a = await addEntry('Fictional rose preference', { memoryId: randomUUID() });
  const b = await addEntry('Fictional lily preference', { memoryId: randomUUID() });
  const merged = await store.putEntry({ ...a, id: randomUUID(), version: 2 }, 'Fictional flowers');
  await store.commit({ entries: [merged, { ...a, supersededBy: merged.id }, { ...b, supersededBy: merged.id }] });
  const first: Tombstone = { id: randomUUID(), memory: a.memoryId!, entries: [merged.id], undoUntil: now + 600_000, author: peer };
  const second: Tombstone = { ...first, id: randomUUID(), memory: b.memoryId!, entries: [b.id], undoUntil: now };
  await store.applyRemote({ tombstones: [first] }, pin(1), null,
    [{ memory: first.memory, status: 'deleted', withdrawals: [], history: [] }]);
  await remoteApply({ tombstones: [second], purges: [{ memory: second.memory, tombstones: [second.id], time: now }] }, pin(2));
  await store.purgeDeletions(now);
  await reopen();
  expect(await readdir(join(home, 'entries'))).not.toContain(b.file);
  expect(await readdir(join(home, 'entries'))).toContain(merged.file);
  expect(store.tombstones.has(first.id)).toBe(true);
  expect(store.purgedAt(first.memory)).toBeUndefined();

  const restored = await store.putEntry({ ...merged, version: 3 }, 'Fictional spring flowers');
  await remoteApply({ restores: [first.id], entries: [restored] }, pin(3));
  expect(store.entries.get(restored.id)).toMatchObject({ version: 3 });
  expect(store.entries.has(b.id)).toBe(false);
});

it('stops planning acknowledged or verified purges across compaction and reopen', async () => {
  const local = await addEntry('Fictional rose preference');
  await store.commit({ deletions: [{ id: local.id, expires: now }] });
  const [own] = store.tombstones.values();
  const remote: Tombstone = { id: randomUUID(), memory: randomUUID(), entries: [], undoUntil: now, author: peer };
  await remoteApply({ tombstones: [remote] }, pin(1));
  const later = now + purgeGrace + 1;
  expect(store.purgePlan(later)).toEqual([own!.id, remote.id]);

  await expect(store.markPurgesUploaded([randomUUID()])).rejects.toThrow('Unknown uploaded purge tombstone');
  await store.markPurgesUploaded([own!.id, own!.id]);
  await store.markPurgesUploaded([own!.id]);
  expect(store.purgePlan(later)).toEqual([remote.id]);
  await remoteApply({ purges: [{ memory: remote.memory, tombstones: [remote.id], time: later }] }, pin(2));
  expect(store.purgePlan(later)).toEqual([]);
  await store.purgeDeletions(later);
  await reopen();
  expect(store.purgePlan(later)).toEqual([]);
  expect(store.purgedTombstones().map(item => item.id)).toEqual(expect.arrayContaining([own!.id, remote.id]));
});
