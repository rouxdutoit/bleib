import { validReceiptChain, type Receipt } from '../domain.js';
import { byteLength } from '../primitives.js';
import { exportReceipts } from '../receipt-export.js';
import { applyReceiptRedaction, receiptRedactions, verifyReceiptCommitment, type V1Receipt } from './receipts.js';
import type { Id, Operation, PreSyncPurgeNotice } from './types.js';

// The wallet-side receipt projections that the wallet seams wire into Activity and receipt export.
export const preSyncPurgeNotice: PreSyncPurgeNotice = 'from before sync; the text stays on this device';
type ResolveMemory = (entry: Receipt['entries'][number]) => Id | undefined;

// Verifies each v1 commitment and applies owner redaction or purge, including on the local chain.
export function projectLocalV1Receipts(receipts: readonly V1Receipt[], ops: readonly Operation[]) {
  const redaction = receiptRedactions(ops);
  return receipts.map(receipt => {
    verifyReceiptCommitment(receipt);
    return applyReceiptRedaction(receipt, redaction(receipt));
  });
}

// Export evidence for a v1 receipt: labelled salted digests, and the shared salt while the record is unredacted.
export function exportV1ReceiptEvidence(receipt: V1Receipt) {
  const digest = (label: string, hex: string) => ({ algorithm: 'sha-256', label, hex });
  const projectDigest = receipt.workingRules?.projectDigest;
  return {
    ...(receipt.salt === undefined ? {} : { salt: receipt.salt }),
    projection: {
      encoding: 'utf-8',
      ...(receipt.content === undefined ? {} : { byte_length: byteLength(receipt.content) }),
      digest: digest('receipt-content', receipt.contentDigest),
    },
    purpose_digest: digest('receipt-purpose', receipt.purposeDigest),
    ...(projectDigest === undefined ? {} : { project_digest: digest('receipt-project', projectDigest) }),
    ...(receipt.outboundDigest === undefined ? {} : {
      outbound_payload_digest: digest('receipt-outbound', receipt.outboundDigest),
    }),
    previous_hash: receipt.previous, receipt_hash: receipt.hash,
  };
}

// Pre-sync receipts keep their release bytes and verification. A purge of a referenced memory adds a local notice
// outside the hashed record, because the release hash covers the text.
export function projectPreSyncReceipts(receipts: readonly Receipt[], chain: 'device' | 'server',
  purged: ReadonlySet<Id>, resolveMemory: ResolveMemory, includeContent = false) {
  const head = { count: receipts.length, head: receipts.at(-1)?.hash ?? null };
  const activity = receipts.map(receipt => {
    const references = [...receipt.entries, ...(receipt.skipped ?? []).map(item => item.entry)];
    const affected = references.some(entry => {
      const memory = resolveMemory(entry);
      return memory !== undefined && purged.has(memory);
    });
    return { receipt, redaction: null, ...(affected ? { notice: preSyncPurgeNotice } : {}) };
  });
  const exported = exportReceipts(receipts, head, includeContent);
  return {
    valid: validReceiptChain(receipts, chain),
    activity,
    export: { ...exported, receipts: exported.receipts.map((receipt, index) => {
      const notice = activity[index]?.notice;
      return notice ? { ...receipt, notice } : receipt;
    }) },
  };
}
