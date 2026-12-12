import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { canonical, createV1Receipt, sha256, v1Record, walletV1Receipt, type ReleaseReceipt, type V1Receipt, type V1ReceiptInput } from '../src/domain.js';
import { exportReceiptViews, exportReceipts, orderReceipts, preSyncPurgeNotice, receiptViews, type ReceiptStates } from '../src/receipt-export.js';
import { as64, withoutReceiptText } from '../src/receipt-v1.js';

// Synthetic, fictional values only.
const origins = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'] as const;
const memory = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const at = (minute: number) => new Date(Date.UTC(2026, 11, 5, 9, minute)).toISOString();
const salt = as64(new Uint8Array(32).fill(9));
const none: ReceiptStates = { redaction: () => undefined, purgedAt: () => undefined };

function v1(overrides: Partial<V1ReceiptInput> = {}) {
  return createV1Receipt({
    receipt_id: randomUUID(), chain: 'everyday', origin: origins[0], previous: null, time: at(10), agent: 'Fictional Agent',
    agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'provider:Fictional', destination_basis: 'declared',
    provider: 'Fictional', model: null, purpose: 'Fictional planning', kinds: ['preferences'], grant_id: 'g-1', grant_ids: ['g-1'],
    content: 'Shared: fictional text', entries: [{ id: memory, version: 1 }], ...overrides,
  }, salt);
}

function release(previous: ReleaseReceipt | null, time: string, entries = [{ id: memory, version: 1 }],
  fields: Partial<Pick<ReleaseReceipt, 'chain' | 'receipt_id'>> = {}): ReleaseReceipt {
  const body = { receipt_id: randomUUID(), time, ...fields, agent: 'Fictional Agent', agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f',
    destination: 'provider:Fictional', destination_basis: 'declared' as const, provider: 'Fictional', model: null, purpose: 'Fictional',
    kinds: ['preferences' as const], grant_id: 'g-1', grant_ids: ['g-1'], content: 'Released fictional text',
    content_digest: sha256('Released fictional text'), entries, prev_hash: previous?.hash ?? null };
  return { ...body, hash: sha256(canonical(body)) };
}

it('orders every chain by stable time, then origin, then receipt ID, without changing predecessor links', () => {
  const first = release(null, at(5));
  // A stepped-back clock affects display order while its predecessor stays committed.
  const second = release(first, at(4));
  const third = release(second, at(20));
  const ids = ['ffffffff-0000-4000-8000-000000000000', '00000000-0000-4000-8000-000000000000'];
  const late = v1({ time: at(30) });
  const tieB = v1({ origin: origins[1], time: at(10), receipt_id: ids[1]! });
  const tieA2 = v1({ time: at(10), receipt_id: ids[0]! });
  const tieA1 = v1({ time: at(10), receipt_id: ids[1]!, chain: 'private', kinds: ['health'] });
  const same = v1({ origin: origins[1], time: at(5) });
  expect(second.prev_hash).toBe(first.hash);
  expect(orderReceipts([late, third, tieB, first, tieA2, second, tieA1, same]).map(item => item.receipt_id))
    .toEqual([second, first, same, tieA1, tieA2, tieB, third, late].map(item => item.receipt_id));
});

it('reports a redacted v1 receipt as redacted with its date, keeping every salted digest and the predecessor', () => {
  const kept = v1({ observed_outbound_hex: 'ab'.repeat(32) });
  const next = v1({ previous: { index: kept.index, hash: kept.hash }, chain: 'everyday', time: at(11) });
  const redacted = walletV1Receipt(withoutReceiptText(v1Record(next)));
  const local = v1({ chain: 'local', kinds: ['working-rules'], working_rules: { tool: 'Fictional Tool', count: 1, project: 'website' } });
  const arrived = walletV1Receipt(withoutReceiptText(v1Record(v1({ origin: origins[1] }))));
  const time = Date.parse(at(40));
  const states: ReceiptStates = { ...none, redaction: id => id === redacted.receipt_id ? { reason: 'purge', time } : undefined };
  const views = receiptViews([kept, redacted, local, arrived], states);
  const redactions = new Map(views.map(view => [view.receipt.receipt_id, view.redaction]));
  expect([kept, redacted, local, arrived].map(item => redactions.get(item.receipt_id)))
    .toEqual([null, { reason: 'purge', time }, null, { time: null }]);
  const exported = exportReceiptViews(views, { count: 4, head: arrived.hash }, true);
  const byId = new Map(exported.receipts.map(item => [item.receipt_id, item as Record<string, unknown>]));
  const label = (name: string, hex: string) => ({ algorithm: 'sha-256', label: name, hex });

  expect(byId.get(kept.receipt_id)).toMatchObject({ origin: origins[0], chain: 'everyday', index: 1, content: 'Shared: fictional text',
    purpose: 'Fictional planning', evidence: { salt, previous_hash: null, receipt_hash: kept.hash,
      projection: { encoding: 'utf-8', byte_length: 22, digest: label('receipt-content', kept.content_digest) },
      purpose_digest: label('receipt-purpose', kept.purpose_digest),
      outbound_payload_digest: label('receipt-outbound', kept.outbound_digest!) } });
  expect(byId.get(kept.receipt_id)).not.toHaveProperty('redaction');

  const gone = byId.get(redacted.receipt_id)!;
  expect(gone).toMatchObject({ redaction: { status: 'redacted', reason: 'purge', at: at(40) }, index: 2,
    evidence: { previous_hash: kept.hash, receipt_hash: next.hash, purpose_digest: label('receipt-purpose', next.purpose_digest),
      projection: { digest: label('receipt-content', next.content_digest) } } });
  expect(gone.content).toBeUndefined();
  expect(gone.purpose).toBeUndefined();
  expect(gone.evidence).not.toHaveProperty('salt');

  expect(byId.get(local.receipt_id)).toMatchObject({ chain: 'local', working_rules: { tool: 'Fictional Tool', count: 1, project: 'website' },
    evidence: { salt, project_digest: label('receipt-project', local.working_rules!.project_digest!) } });
  expect(byId.get(arrived.receipt_id)).toMatchObject({ origin: origins[1], redaction: { status: 'redacted', at: null } });
});

it('keeps pre-sync receipts byte for byte and pins the stated purge limitation', () => {
  const first = release(null, at(1));
  const other = release(first, at(2), [{ id: randomUUID(), version: 1 }]);
  const plain = exportReceipts([first, other], { count: 2, head: other.hash }, true);
  const exportedPlain = exportReceiptViews(receiptViews([first, other], none), { count: 2, head: other.hash }, true);
  expect(exportedPlain.receipts).toEqual(plain.receipts.map((row, index) => ({ ...row, chain: 'device', index: index + 1 })));

  const purged: ReceiptStates = { ...none, purgedAt: id => id === memory ? { time: 1 } : undefined };
  const views = receiptViews([first, other], purged);
  expect(views.map(view => view.notice)).toEqual(['from before sync; the text stays on this device', undefined]);
  expect(preSyncPurgeNotice).toBe('from before sync; the text stays on this device');
  const exported = exportReceiptViews(views, { count: 2, head: other.hash }, true);
  expect(exported.receipts[0]).toEqual({ ...plain.receipts[0], chain: 'device', index: 1, notice: preSyncPurgeNotice });
  expect(exported.receipts[1]).toEqual({ ...plain.receipts[1], chain: 'device', index: 2 });
  // The old rule cannot redact: the text and its unsalted digest stay as they were released.
  expect(exported.receipts[0]).toMatchObject({ content: 'Released fictional text',
    evidence: { projection: { digest: { algorithm: 'sha-256', hex: sha256('Released fictional text') } } } });
});

it('refuses a v1 receipt whose commitment does not verify', () => {
  const receipt = v1();
  expect(() => receiptViews([{ ...receipt, content: 'Other fictional text' } as V1Receipt], none)).toThrow();
  expect(() => receiptViews([{ ...receipt, origin: origins[1] }], none)).toThrow();
});

it('exports release rows in chain order with positions and independent counts even when clocks tie or step back', () => {
  const first = release(null, at(8), [], { receipt_id: 'device-z' });
  const second = release(first, at(8), [], { receipt_id: 'device-a', chain: 'device' });
  const serverFirst = release(null, at(6), [], { receipt_id: 'server-z', chain: 'server' });
  const serverSecond = release(serverFirst, at(5), [], { receipt_id: 'server-a', chain: 'server' });
  const views = receiptViews([first, second, serverFirst, serverSecond], none);
  const proof = { count: 4, head: second.hash };
  const report = exportReceiptViews(views, proof);
  expect(report.receipts.map(row => [row.receipt_id, row.chain, row.index])).toEqual([
    ['device-z', 'device', 1], ['device-a', 'device', 2], ['server-z', 'server', 1], ['server-a', 'server', 2],
  ]);
  expect(report.chains).toEqual([
    { chain: 'device', count: 2, head: second.hash }, { chain: 'server', count: 2, head: serverSecond.hash },
  ]);
  const selected = exportReceiptViews(views, proof, false, undefined, 'server-a');
  expect(selected.receipts).toEqual([report.receipts[3]]);
  expect(selected.chains).toEqual(report.chains);
});
