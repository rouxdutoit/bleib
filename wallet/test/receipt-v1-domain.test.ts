import { describe, expect, it } from 'vitest';
import {
  canonical, chooseReceiptChain, createV1Receipt, isV1Receipt, logicalMemoryIds, receiptChain, sha256, v1Record,
  validReceiptChain, walletV1Receipt, type Entry, type ReleaseReceipt, type V1Receipt, type V1ReceiptInput,
} from '../src/domain.js';
import { as64, receiptHash, receiptTextDigest, withoutReceiptText } from '../src/receipt-v1.js';

// Synthetic, fictional values only.
const origin = '0b9a3c6e-1f2d-4a5b-8c7d-112233445566';
const other = '9f8e7d6c-5b4a-4321-8fed-cba987654321';
const memory = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const salt = as64(new Uint8Array(32).fill(7));
const content = 'About me: I prefer aisle seats on fictional ferries.';
const purpose = 'Trip planning for a fictional island';
const outboundHex = 'ab'.repeat(32);
const time = Date.UTC(2026, 11, 5, 9, 30);

const input = (overrides: Partial<V1ReceiptInput> = {}): V1ReceiptInput => ({
  receipt_id: crypto.randomUUID(), chain: 'everyday', origin, previous: null, time: new Date(time).toISOString(),
  agent: 'Fictional Agent', agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'provider:Fictional',
  destination_basis: 'declared', provider: 'Fictional', model: null, purpose, kinds: ['preferences', 'preferences'],
  grant_id: 'automatic:5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f:preferences', grant_ids: [], content,
  decisions: [{ kind: 'preferences', grant_id: 'g-1', mode: 'once', decided_at: undefined }],
  sensitive_kinds: [], not_shared_kinds: ['working-rules', 'health'], entries: [{ id: memory, version: 1 }, { id: other, version: 2 }],
  ...overrides,
});

const release = (previous: string | null): ReleaseReceipt => {
  const body = { receipt_id: crypto.randomUUID(), time: new Date(time).toISOString(), agent: 'Fictional Agent',
    agent_id: '5d1f0c2e-7a3b-4c9d-8e1f-2a3b4c5d6e7f', destination: 'local', destination_basis: 'declared' as const,
    provider: null, model: null, purpose, kinds: [], grant_id: 'nothing-released', grant_ids: [], content: '',
    content_digest: sha256(''), entries: [], prev_hash: previous };
  return { ...body, hash: sha256(canonical(body)) };
};

describe('v1 receipts in the wallet', () => {
  it('salts every free-text digest and keeps no unsalted digest of free text', () => {
    const receipt = createV1Receipt(input({ observed_outbound_hex: outboundHex }), salt);
    expect(receipt).toMatchObject({ chain: 'everyday', origin, index: 1, salt, prev_hash: null,
      content_digest: receiptTextDigest('content', salt, content), purpose_digest: receiptTextDigest('purpose', salt, purpose),
      outbound_digest: receiptTextDigest('outbound', salt, outboundHex) });
    const values = JSON.stringify(receipt);
    for (const unsalted of [sha256(content), sha256(purpose), outboundHex]) expect(values).not.toContain(unsalted);
    // Sync sets: sorted without repeats, and working rules stay off a chain that can sync.
    expect(receipt.kinds).toEqual(['preferences']);
    expect(receipt.not_shared_kinds).toEqual(['health']);
    expect(receipt.decisions).toEqual([{ kind: 'preferences', grant_id: 'g-1', mode: 'once' }]);
    expect(receipt.hash).toBe(receiptHash(v1Record(receipt)));
    expect(isV1Receipt(receipt)).toBe(true);
    expect(validReceiptChain([receipt], 'everyday', null)).toBe(true);
  });

  it('salts the working-rules project on the local chain', () => {
    const receipt = createV1Receipt(input({ chain: 'local', kinds: ['working-rules'], grant_id: 'nothing-released',
      decisions: undefined, working_rules: { tool: 'Fictional Tool', count: 1, project: 'website' } }), salt);
    expect(receipt.working_rules).toEqual({ tool: 'Fictional Tool', count: 1, project: 'website',
      project_digest: receiptTextDigest('project', salt, 'website') });
    expect(receipt.not_shared_kinds).toEqual(['health', 'working-rules']);
    expect(validReceiptChain([receipt], 'local', null)).toBe(true);
    expect(JSON.stringify(receipt)).not.toContain(sha256('website'));
  });

  it('verifies each (origin, chain) from its head and fails a tampered origin', () => {
    const one = createV1Receipt(input());
    const two = createV1Receipt(input({ previous: { index: one.index, hash: one.hash } }));
    expect(two).toMatchObject({ index: 2, prev_hash: one.hash });
    expect(validReceiptChain([one, two], 'everyday', null)).toBe(true);
    expect(validReceiptChain([two], 'everyday', { index: 1, hash: one.hash })).toBe(true);
    expect(validReceiptChain([two], 'everyday', null)).toBe(false);
    expect(validReceiptChain([one], 'everyday', null, new Map([[one.receipt_id, one]]))).toBe(false);
    // The origin sits inside the record hash: moving a receipt to another install breaks it.
    expect(validReceiptChain([{ ...one, origin: other }], 'everyday', null)).toBe(false);
    expect(validReceiptChain([{ ...one, origin: other }], 'everyday', null, undefined, other)).toBe(false);
    expect(validReceiptChain([one, { ...two, origin: other }], 'everyday', null)).toBe(false);
    expect(validReceiptChain([{ ...one, index: 2 }], 'everyday', { index: 1, hash: one.hash })).toBe(false);
    expect(validReceiptChain([{ ...one, content: 'Other' }], 'everyday', null)).toBe(false);
    expect(validReceiptChain([{ ...one, chain: 'private' }], 'private', null)).toBe(false);
    // A field outside the hash, or a time spelled differently, is refused rather than ignored.
    expect(validReceiptChain([{ ...one, note: 'x' } as V1Receipt], 'everyday', null)).toBe(false);
    expect(validReceiptChain([{ ...one, time: one.time.replace('.000Z', 'Z') }], 'everyday', null)).toBe(false);
  });

  it('keeps a redacted receipt verifying at its position', () => {
    const receipt = createV1Receipt(input({ chain: 'local', kinds: ['working-rules'], decisions: undefined,
      working_rules: { tool: 'Fictional Tool', count: 2, project: 'website' } }));
    const redacted = walletV1Receipt(withoutReceiptText(v1Record(receipt)));
    expect(redacted).not.toHaveProperty('salt');
    expect(redacted).not.toHaveProperty('content');
    expect(redacted).not.toHaveProperty('purpose');
    expect(redacted.working_rules).toEqual({ tool: 'Fictional Tool', count: 2, project_digest: receipt.working_rules?.project_digest });
    expect(redacted.hash).toBe(receipt.hash);
    expect(validReceiptChain([redacted], 'local', null)).toBe(true);
    expect(validReceiptChain([{ ...redacted, content }], 'local', null)).toBe(false);
  });

  it('picks the release rule for release chains, byte for byte', () => {
    const one = release(null);
    const two = release(one.hash);
    expect(validReceiptChain([one, two], 'device')).toBe(true);
    expect(validReceiptChain([{ ...two, chain: 'device' }], 'device', one.hash)).toBe(false);
    expect(validReceiptChain([{ ...one, chain: 'server' }], 'server')).toBe(false);
    expect(validReceiptChain([one], 'device', { index: 1, hash: one.hash } as never)).toBe(false);
    expect(validReceiptChain([createV1Receipt(input())], 'device')).toBe(false);
    expect(validReceiptChain([one], 'everyday', null)).toBe(false);
    expect([receiptChain(one), receiptChain({ ...one, chain: 'server' }), receiptChain(createV1Receipt(input()))])
      .toEqual(['legacy', 'server', 'everyday']);
  });

  it('chooses local, then private, then everyday at creation', () => {
    const base = { kinds: ['preferences'] as const, includesPrivate: false, privateKinds: new Set<never>() };
    expect(chooseReceiptChain({ ...base, kinds: ['preferences'] })).toBe('everyday');
    expect(chooseReceiptChain({ ...base, kinds: ['working-rules'], working_rules: { tool: 't', count: 1 } })).toBe('local');
    expect(chooseReceiptChain({ ...base, kinds: ['health'], working_rules: { tool: 't', count: 1 } })).toBe('local');
    expect(chooseReceiptChain({ ...base, kinds: ['preferences', 'working-rules'] })).toBe('local');
    expect(chooseReceiptChain({ ...base, kinds: ['health'] })).toBe('private');
    expect(chooseReceiptChain({ ...base, kinds: ['preferences'], includesPrivate: true })).toBe('private');
    expect(chooseReceiptChain({ ...base, kinds: ['preferences'], sensitive_kinds: ['finances'] })).toBe('private');
    expect(chooseReceiptChain({ ...base, kinds: ['work'], privateKinds: new Set(['work'] as const) })).toBe('private');
    expect(chooseReceiptChain({ ...base, kinds: ['preferences'], browser_share_mode: 'tap' })).toBe('private');
  });

  it('resolves the stable logical memory ID of an entry', () => {
    const entry = (id: string, extra: Partial<Entry> = {}): Entry => ({ id, version: 1, file: id + '.1.x.md.age',
      digest: '0'.repeat(64), title: 'Fictional', kind: 'preferences', sensitive: false, ...extra });
    const entries = new Map([
      ['a', entry('a', { supersededBy: 'b' })], ['b', entry('b', { supersededBy: 'c' })], ['c', entry('c')],
      ['m', entry('m', { memoryId: memory, supersededBy: 'n' })], ['n', entry('n')], ['z', entry('z', { supersededBy: 'c' })],
    ]);
    const resolve = logicalMemoryIds(entries);
    // c merged a's and z's histories: it continues the lower ID, and z keeps its own.
    expect(['a', 'b', 'c', 'z'].map(resolve)).toEqual(['a', 'a', 'a', 'z']);
    expect(['m', 'n'].map(resolve)).toEqual([memory, memory]);
    expect(resolve('gone')).toBe('gone');
  });
});
