import { describe, expect, it } from 'vitest';
import {
  disclosure, isPrivate, ledgerFrom, meet, overlayMemory, reduce, validateLedger, validateSyncBatch,
} from '../../src/sync/reducer.js';
import type {
  Delete, Id, Label, LabelChange, LedgerItem, Operation, PrivateKinds, PrivateSync, Purge, ReceiptAppend, Restore, Withdraw,
} from '../../src/sync/types.js';
import { receipt, revision, time, uuid } from './support/world.js';

const a = uuid(11);
const b = uuid(12);
const memory = uuid(100);
const r = (n: number) => revision(n).revision;
const label = (overrides: Partial<Label> = {}): Label => ({ sensitive: false, ownerOnly: false, providers: null, ...overrides });
const fold = (batches: [Operation[], Id][]) =>
  batches.reduce<LedgerItem[]>((ledger, [ops, author]) => ledgerFrom(ledger, ops, author), []);
const project = (ops: Operation[], author = a) => reduce(ledgerFrom([], ops, author));
const first = (ops: Operation[], author = a) => project(ops, author).memories[0];
const deletion = (n: number, revisions: Id[], undoUntil = time): Delete =>
  ({ type: 'delete', id: uuid(3000 + n), memory, tombstone: uuid(4000 + n), revisions, undoUntil });
const change = (type: LabelChange['type'], n: number, value: Label, revisions: Id[], parents: Id[] = []): LabelChange =>
  ({ type, id: uuid(5000 + n), memory, parents, revisions, label: value });
const privateSync = (n: number, enabled: boolean, parents: Id[] = []): PrivateSync =>
  ({ type: 'private-sync', id: uuid(6000 + n), parents, enabled, consent: enabled ? 'consent-v' + n : null });
const append = (item: ReturnType<typeof receipt>, n: number, basis?: Id): ReceiptAppend =>
  ({ type: 'receipt-append', id: uuid(8000 + n), receipt: item, ...(basis ? { privateSync: basis } : {}) });

describe('bleib-sync/1 reducer', () => {
  it('meets labels and maps Private through the wallet rule', () => {
    expect(meet(label({ providers: ['b.example', 'a.example'] }), label({ sensitive: true, providers: ['a.example'] })))
      .toEqual(label({ sensitive: true, providers: ['a.example'] }));
    expect(meet(label(), label({ ownerOnly: true, providers: [] }))).toEqual(label({ ownerOnly: true, providers: [] }));
    expect(isPrivate(label(), 'preferences', [])).toBe(false);
    expect(isPrivate(label(), 'health', [])).toBe(true);
    expect(isPrivate(label(), 'work', ['work'])).toBe(true);
    expect(isPrivate(label({ ownerOnly: true }), undefined, [])).toBe(true);
    expect(isPrivate(label(), undefined, ['work'])).toBe(false);
  });

  it('orders revisions causally and reports conflicts', () => {
    const ops = [revision(1), revision(2, { parents: [r(1)] }), revision(3, { parents: [r(1)] })];
    expect(first(ops)).toMatchObject({ status: 'conflict', heads: [r(2), r(3)] });
    const merged = first([...ops.reverse(), revision(4, { parents: [r(2), r(3)] })]);
    expect(merged).toMatchObject({ status: 'active', heads: [r(4)] });
    expect(merged?.history.map(item => item.id)).toEqual([r(1), r(2), r(3), r(4)]);
    expect(() => project([revision(2, { parents: [uuid(9999)] })])).toThrow('CAUSAL');
    expect(() => project([revision(2, { parents: [uuid(9999)], memory: 101 }), revision(9999 - 2000, { memory: 102 })]))
      .toThrow('CAUSAL');
  });

  it('deduplicates by operation identity and rejects collisions', () => {
    const ledger = ledgerFrom([], [revision(1)], a);
    expect(ledgerFrom(ledger, [revision(1)], a)).toEqual(ledger);
    expect(() => ledgerFrom(ledger, [{ ...revision(1), title: 'Other fictional title' }], a)).toThrow('OP_COLLISION');
    expect(() => ledgerFrom(ledger, [revision(1)], b)).toThrow('OP_COLLISION');
    expect(() => ledgerFrom([], [{ ...revision(1), extra: true }], a)).toThrow('SHAPE');
    expect(validateLedger(ledger)).toBe(ledger);
    const [item] = ledger;
    expect(() => validateLedger([{ ...item!, digest: '0'.repeat(64) }])).toThrow('CHECKPOINT');
  });

  it('applies D5 generations through delete, restore and purge', () => {
    const deleted = [revision(1), deletion(1, [r(1)])];
    expect(first(deleted)).toMatchObject({ status: 'deleted', heads: [], activeTombstones: [uuid(4001)] });
    const restore: Restore = { type: 'restore', id: uuid(3101), memory, tombstones: [uuid(4001)], revision: uuid(2101),
      source: r(1), previous: [], privacy: [] };
    expect(first([...deleted, restore])).toMatchObject({ status: 'active', heads: [uuid(2101)], activeTombstones: [] });
    const next = revision(5, { parents: [uuid(2101)], generation: [uuid(4001)] });
    expect(first([...deleted, restore, next])).toMatchObject({ status: 'active', heads: [r(5)] });
    expect(() => project([...deleted, restore, revision(5, { parents: [uuid(2101)] })])).toThrow('GENERATION');
    // A revision concurrent with the delete stays suppressed in the old generation.
    const concurrent = first([...deleted, revision(6, { parents: [r(1)] })]);
    expect(concurrent).toMatchObject({ status: 'deleted', suppressed: [r(1), r(6)] });

    const restricted = change('label-restrict', 1, label({ sensitive: true }), [r(1)]);
    const purge: Purge = { type: 'purge', id: uuid(3201), memory, tombstones: [uuid(4001)], time: time + 3 };
    const ledger = ledgerFrom([], [...deleted, restricted, purge], a);
    expect(reduce(ledger).memories[0]).toMatchObject({ status: 'purged', history: [], heads: [], label: label() });
    expect(ledger.find(item => item.op.id === revision(1).id)?.op).not.toHaveProperty('text');
    expect(ledger.find(item => item.op.id === restricted.id)?.op).not.toHaveProperty('label');
    expect(validateLedger(ledger)).toBe(ledger);
  });

  it('enforces label direction and counts a loosen only once heads observe it', () => {
    const restricted = change('label-restrict', 1, label({ sensitive: true, providers: ['a.example'] }), [r(1)]);
    expect(first([revision(1), restricted])?.label).toEqual(label({ sensitive: true, providers: ['a.example'] }));
    expect(() => project([revision(1), restricted, change('label-restrict', 2, label(), [r(1)], [restricted.id])]))
      .toThrow('LABEL_DIRECTION');
    expect(() => project([revision(1), restricted,
      change('label-loosen', 2, label({ sensitive: true, ownerOnly: true }), [r(1)], [restricted.id])])).toThrow('LABEL_DIRECTION');
    const loosen = change('label-loosen', 2, label(), [r(1)], [restricted.id]);
    expect(first([revision(1), restricted, loosen])?.label).toEqual(label());
    // A later head that did not observe the loosen keeps the restriction.
    expect(first([revision(1), restricted, loosen, revision(2, { parents: [r(1)] })])?.label)
      .toEqual(label({ sensitive: true, providers: ['a.example'] }));
    expect(first([revision(1), restricted, loosen, revision(2, { parents: [r(1)], privacy: [loosen.id] })])?.label)
      .toEqual(label());
  });

  it('lets a concurrent private-sync disable win', () => {
    const enable = privateSync(1, true);
    const disable = privateSync(2, false);
    expect(project([enable]).privateSync).toEqual({ enabled: true, consent: 'consent-v1', heads: [enable.id] });
    expect(project([enable, disable]).privateSync).toEqual({ enabled: false, consent: null, heads: [enable.id, disable.id] });
    const again = privateSync(3, true, [enable.id, disable.id]);
    expect(project([enable, disable, again]).privateSync).toEqual({ enabled: true, consent: 'consent-v3', heads: [again.id] });
    expect(() => project([{ ...enable, consent: null }])).toThrow('CAUSAL');
    const kinds: PrivateKinds = { type: 'private-kinds', id: uuid(6101), parents: [], kinds: ['work'] };
    expect(project([kinds]).privateKinds).toEqual(['work']);
  });

  it('gates Private memories while private sync is off', () => {
    const health = [revision(1, { kind: 'health' })];
    expect(() => validateSyncBatch([], health, ledgerFrom([], health, a), a)).toThrow('PRIVATE_SYNC_OFF');
    const enabled = [privateSync(1, true), ...health];
    expect(() => validateSyncBatch([], enabled, ledgerFrom([], enabled, a), a)).not.toThrow();
    const prior = ledgerFrom([], [revision(1)], a);
    const restrict = [change('label-restrict', 1, label({ ownerOnly: true }), [r(1)])];
    expect(() => validateSyncBatch(prior, restrict, ledgerFrom(prior, restrict, a), a)).toThrow('PRIVATE_SYNC_OFF');
    const kinds: Operation[] = [{ type: 'private-kinds', id: uuid(6101), parents: [], kinds: ['preferences'] }];
    expect(() => validateSyncBatch(prior, kinds, ledgerFrom(prior, kinds, a), a)).toThrow('PRIVATE_SYNC_OFF');
  });

  it('withdraws history to skeletons and re-enters behind the barrier', () => {
    const withdraw: Withdraw = { type: 'withdraw', id: uuid(3301), memory, heads: [r(1)] };
    const prior = ledgerFrom([], [revision(1)], a);
    const ledger = ledgerFrom(prior, [withdraw], a);
    expect(() => validateSyncBatch(prior, [withdraw], ledger, a)).not.toThrow();
    const remote = reduce(ledger).memories[0]!;
    expect(remote).toMatchObject({ status: 'withdrawn', history: [], withdrawals: [withdraw.id], withdrawnHeads: [r(1)] });
    expect(ledger.find(item => item.op.id === revision(1).id)?.op).not.toHaveProperty('text');
    const local = reduce(prior).memories[0];
    expect(overlayMemory(local, remote).history).toEqual(local?.history);
    expect(overlayMemory(undefined, remote).history).toEqual([]);

    const reentry = revision(2, { parents: [r(1)], withdrawals: [withdraw.id] });
    const back = reduce(ledgerFrom(ledger, [reentry], a)).memories[0]!;
    expect(back).toMatchObject({ status: 'active', heads: [r(2)] });
    expect(back.history.map(item => item.id)).toEqual([r(2)]);
    expect(overlayMemory(local, back)).toBe(back);
    expect(() => project([revision(1), withdraw, revision(2, { withdrawals: [withdraw.id] })])).toThrow('CAUSAL');

    const two = ledgerFrom([], [revision(1), revision(2, { parents: [r(1)] })], a);
    const stale: Withdraw = { ...withdraw, heads: [r(1)] };
    expect(() => validateSyncBatch(two, [stale], ledgerFrom(two, [stale], a), a)).toThrow('CAUSAL');
  });

  it('verifies receipt chains, acknowledgements and redaction', () => {
    const one = receipt(a, 1, 1, null, { browserWrite: 'acknowledge' });
    const two = receipt(a, 2, 2, one.hash);
    const ops: Operation[] = [revision(1), append(one, 1), append(two, 2)];
    const projection = project(ops);
    expect(projection.receiptHeads).toEqual([{ install: a, chain: 'everyday', index: 2, hash: two.hash }]);
    expect(projection.activity.map(row => [row.receipt.receiptId, row.insertion, row.redaction]))
      .toEqual([[one.receiptId, 'unconfirmed', null], [two.receiptId, null, null]]);
    expect(() => project(ops, b)).toThrow('RECEIPT_CHAIN');
    expect(() => project([append(one, 1), append(receipt(a, 3, 1, null), 3)])).toThrow('RECEIPT_CHAIN');
    expect(() => project([append({ ...one, content: 'Altered fictional text' } as typeof one, 1)])).toThrow('DIGEST');
    expect(() => project([append(receipt(a, 4, 1, null, { includesPrivate: true }), 4)])).toThrow('RECEIPT_CHAIN');

    const insert: Operation = { type: 'insert', id: uuid(8101), receipt: one.receiptId };
    const send: Operation = { type: 'send', id: uuid(8102), receipt: one.receiptId, insertion: insert.id, kept: [0] };
    expect(project([...ops, insert]).activity[0]?.insertion).toBe('unsent');
    expect(project([...ops, insert, send]).activity[0]).toMatchObject({ insertion: 'sent', kept: [0] });
    expect(() => project([...ops, insert, { ...send, kept: [1] }])).toThrow('RECEIPT_ACK');
    expect(() => project([...ops, { ...insert, receipt: two.receiptId }])).toThrow('RECEIPT_ACK');
    expect(() => reduce(fold([[ops, a], [[insert], b]]))).toThrow('RECEIPT_ACK');

    const redact: Operation = { type: 'receipt-redact', id: uuid(8201), receipts: [one.receiptId], time: time + 5 };
    const owner = ledgerFrom([], [...ops, redact], a);
    expect(reduce(owner).activity[0]?.redaction).toEqual({ reason: 'owner', time: time + 5 });
    const redacted = owner.find(item => item.op.id === uuid(8001))?.op;
    expect(redacted).toMatchObject({ receipt: { contentDigest: one.contentDigest, hash: one.hash } });
    expect((redacted as ReceiptAppend).receipt).not.toHaveProperty('content');
    expect((redacted as ReceiptAppend).receipt).not.toHaveProperty('salt');
    // A redacted copy is accepted once the ledger holds the redaction.
    expect(() => ledgerFrom([], [append((redacted as ReceiptAppend).receipt, 1)], a)).toThrow('RECEIPT_CHAIN');
    expect(() => ledgerFrom(owner, [append((redacted as ReceiptAppend).receipt, 1)], a)).not.toThrow();

    const purge: Purge = { type: 'purge', id: uuid(3201), memory, tombstones: [uuid(4001)], time: time + 3 };
    const both = reduce(ledgerFrom(owner, [deletion(1, [r(1)]), purge], a));
    expect(both.activity[0]?.redaction).toEqual({ reason: 'purge', time: time + 3 });
    expect(both.activity[1]?.redaction).toEqual({ reason: 'purge', time: time + 3 });
  });

  it('drops private events without an accepted basis', () => {
    const enable = privateSync(1, true);
    const item = receipt(a, 1, 1, null, { includesPrivate: true });
    const accepted = project([enable, append(item, 1, enable.id)]);
    expect(accepted.receiptHeads).toEqual([{ install: a, chain: 'private', index: 1, hash: item.hash }]);
    const dropped = project([enable, privateSync(2, false), append(item, 1, enable.id)]);
    expect(dropped.activity).toEqual([]);
    const ops = [enable, privateSync(2, false), append(item, 1, enable.id)];
    expect(() => validateSyncBatch([], ops, ledgerFrom([], ops, a), a)).toThrow('PRIVATE_SYNC_OFF');
    expect(() => project([privateSync(2, false), append(item, 1, uuid(6002))])).toThrow('CAUSAL');
  });

  it('offers only active memories whose provider scope is known', () => {
    const scoped = (value: Label) => project([revision(1), change('label-restrict', 1, value, [r(1)])]);
    expect(disclosure(project([revision(1)]), [])).toHaveLength(1);
    expect(disclosure(scoped(label({ providers: ['a.example'] })), ['a.example'])).toHaveLength(1);
    expect(disclosure(scoped(label({ providers: ['a.example'] })), ['b.example'])).toEqual([]);
    expect(disclosure(scoped(label({ providers: [] })), ['a.example'])).toEqual([]);
    expect(disclosure(scoped(label({ ownerOnly: true })), ['a.example'])).toEqual([]);
    expect(disclosure(project([revision(1), deletion(1, [r(1)])]), [])).toEqual([]);
  });
});
