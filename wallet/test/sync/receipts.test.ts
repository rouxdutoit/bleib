import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  receiptChain, receiptHash, receiptRedactions, receiptTextDigest, verifyReceiptChain, verifyReceiptCommitment,
  verifyReceiptText, withoutReceiptText,
} from '../../src/sync/receipts.js';
import { exportV1ReceiptEvidence, projectLocalV1Receipts } from '../../src/sync/wallet-seam.js';
import type { Operation } from '../../src/sync/types.js';
import { fixedSeed } from './support/keys.js';
import { fixtureText, localReceipt, receipt, time, uuid } from './support/world.js';

const origin = uuid(11);

describe('bleib-sync/1 receipts', () => {
  it('digests text with the shared 32-byte salt', () => {
    const salt = fixedSeed(7);
    const expected = createHash('sha256').update('bleib-sync/1 receipt-content\n').update(Buffer.alloc(32, 7))
      .update(JSON.stringify(fixtureText)).digest('hex');
    expect(receiptTextDigest('content', salt, fixtureText)).toBe(expected);
    expect(receiptTextDigest('purpose', salt, fixtureText)).not.toBe(expected);
    expect(() => receiptTextDigest('content', fixedSeed(7).slice(0, 22), fixtureText)).toThrow('DIGEST');
  });

  it('chooses local, private or everyday', () => {
    expect(receiptChain({ kinds: ['preferences'] })).toBe('everyday');
    expect(receiptChain({ kinds: ['health'] })).toBe('private');
    expect(receiptChain({ kinds: ['work'], privateKinds: ['work'] })).toBe('private');
    expect(receiptChain({ kinds: ['preferences'], sensitiveKinds: ['finances'] })).toBe('private');
    expect(receiptChain({ kinds: ['preferences'], browserShareMode: 'tap' })).toBe('private');
    expect(receiptChain({ kinds: ['preferences'], includesPrivate: true })).toBe('private');
    expect(receiptChain({ kinds: ['working-rules'], workingRules: { tool: 'fictional-tool', count: 1 } })).toBe('local');
  });

  it('commits a working-rules project on the local chain and redacts it with the text', () => {
    const local = localReceipt(origin, 1, 1, null, { kinds: ['working-rules'],
      workingRules: { tool: 'fictional-tool', count: 2, project: 'Fictional lunar survey' } } as never);
    expect(local.chain).toBe('local');
    expect(local.workingRules?.projectDigest).toBe(receiptTextDigest('project', fixedSeed(1), 'Fictional lunar survey'));
    expect(() => verifyReceiptCommitment(local)).not.toThrow();
    const redacted = withoutReceiptText(local);
    expect(redacted).not.toHaveProperty('salt');
    expect(redacted.workingRules).toEqual({ tool: 'fictional-tool', count: 2, projectDigest: local.workingRules?.projectDigest });
    expect(receiptHash(redacted)).toBe(local.hash);
    expect(verifyReceiptText(redacted)).toBe(false);
    expect(() => verifyReceiptText({ ...redacted, content: fixtureText } as never)).toThrow('DIGEST');
    expect(() => verifyReceiptText({ ...local, workingRules: { ...local.workingRules, project: 'Other' } } as never)).toThrow('DIGEST');
  });

  it('verifies one origin and chain from index 1', () => {
    const one = receipt(origin, 1, 1, null);
    const two = receipt(origin, 2, 2, one.hash);
    expect(verifyReceiptChain(origin, 'everyday', [one, two])).toEqual({ install: origin, chain: 'everyday', index: 2, hash: two.hash });
    expect(verifyReceiptChain(origin, 'everyday', [])).toBeNull();
    expect(() => verifyReceiptChain(origin, 'everyday', [two])).toThrow('RECEIPT_CHAIN');
    expect(() => verifyReceiptChain(origin, 'private', [one])).toThrow('RECEIPT_CHAIN');
    expect(() => verifyReceiptChain(uuid(12), 'everyday', [one])).toThrow('RECEIPT_CHAIN');
    expect(() => verifyReceiptChain(origin, 'everyday', [{ ...one, agent: 'Other fictional agent' }])).toThrow('RECEIPT_CHAIN');
    expect(() => verifyReceiptChain(origin, 'everyday', [{ ...one, purpose: 'Other' } as typeof one])).toThrow('DIGEST');
  });

  it('lets purge beat owner redaction at the earliest known time', () => {
    const one = receipt(origin, 1, 1, null);
    const ops: Operation[] = [
      { type: 'receipt-redact', id: uuid(8201), receipts: [one.receiptId], time: time + 5 },
      { type: 'receipt-redact', id: uuid(8202), receipts: [one.receiptId] },
    ];
    expect(receiptRedactions(ops)(one)).toEqual({ reason: 'owner', time: time + 5 });
    expect(receiptRedactions(ops.slice(1))(one)).toEqual({ reason: 'owner', time: null });
    const purges: Operation[] = [...ops, { type: 'purge', id: uuid(3201), memory: uuid(100), tombstones: [uuid(4001)], time: time + 9 }];
    expect(receiptRedactions(purges)(one)).toEqual({ reason: 'purge', time: time + 5 });
    expect(receiptRedactions([])(one)).toBeNull();
  });

  it('projects v1 receipts with redaction and exports labelled evidence', () => {
    const one = receipt(origin, 1, 1, null, { observedOutboundHex: 'ab'.repeat(32) });
    const [kept] = projectLocalV1Receipts([one], []);
    expect(kept).toEqual({ receipt: one, redaction: null });
    const [gone] = projectLocalV1Receipts([one], [{ type: 'receipt-redact', id: uuid(8201), receipts: [one.receiptId] }]);
    expect(gone?.redaction).toEqual({ reason: 'owner', time: null });
    expect(gone?.receipt).not.toHaveProperty('content');
    expect(() => projectLocalV1Receipts([{ ...one, hash: '0'.repeat(64) } as typeof one], [])).toThrow('RECEIPT_CHAIN');

    const evidence = exportV1ReceiptEvidence(one);
    expect(evidence).toMatchObject({ salt: one.salt, previous_hash: null, receipt_hash: one.hash,
      projection: { encoding: 'utf-8', byte_length: new TextEncoder().encode(fixtureText).length,
        digest: { algorithm: 'sha-256', label: 'receipt-content', hex: one.contentDigest } },
      outbound_payload_digest: { algorithm: 'sha-256', label: 'receipt-outbound', hex: one.outboundDigest } });
    const bare = exportV1ReceiptEvidence(gone!.receipt);
    expect(bare).not.toHaveProperty('salt');
    expect(bare.projection).not.toHaveProperty('byte_length');
  });
});
