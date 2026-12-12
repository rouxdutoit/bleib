import { byteLength } from './primitives.js';
import { validReceiptChain, type Kind, type Receipt } from './domain.js';

// The local notice for a pre-sync receipt whose memory was purged: the release hash covers the text, so it stays.
export const preSyncPurgeNotice = 'from before sync; the text stays on this device';
export type PreSyncPurgeNotice = typeof preSyncPurgeNotice;

const dpv = 'https://w3id.org/dpv#';
const pd = 'https://w3id.org/dpv/pd#';
const categories: Record<Kind, string> = {
  identity: pd + 'Identifying',
  contact: pd + 'Contact',
  preferences: pd + 'Preference',
  work: pd + 'Professional',
  education: pd + 'Education',
  location: pd + 'Location',
  schedule: pd + 'Behavioural',
  activities: pd + 'Behavioural',
  health: pd + 'Health',
  finances: pd + 'Financial',
  relationships: pd + 'Relationship',
  credentials: pd + 'Authenticating',
  private: dpv + 'PersonalData',
  'working-rules': pd + 'Preference',
};

export function exportReceipts(receipts: Iterable<Receipt>, chain: { count: number; head: string | null }, includeContent = false) {
  return {
    format: 'bleib-consent-disclosure/1',
    references: {
      consent_record: 'ISO/IEC TS 27560:2023',
      consent_receipt_draft: 'draft-zeng-osap-consent-receipts-00',
      projection_digest_draft: 'draft-ferro-schrock-memory-projection-record-00',
      vocabulary: 'https://w3id.org/dpv/2.3',
    },
    chain,
    receipts: [...receipts].map(receipt => ({
      receipt_id: receipt.receipt_id,
      record_type: dpv + 'ConsentReceipt',
      user: { role: dpv + 'DataSubject', id: 'wallet-owner' },
      agent: { id: receipt.agent_id, name: receipt.agent },
      audience: {
        destination: receipt.destination, basis: receipt.destination_basis,
        provider: receipt.provider, model: receipt.model, host: receipt.destination_host,
      },
      purpose: receipt.purpose,
      ...(receipt.working_rules && { working_rules: receipt.working_rules }),
      actions: receipt.content ? [dpv + 'Disclose'] : [],
      resources: receipt.entries.map((entry, index) => ({
        id: entry.id, version: entry.version, category: categories[receipt.kinds[index]!],
      })),
      decision: receipt.content ? 'allow' : 'withheld',
      consent: {
        grant_ids: receipt.grant_ids, decisions: receipt.decisions,
      },
      disclosed_at: receipt.content ? receipt.time : undefined,
      ...(includeContent ? { content: receipt.content, not_shared_kinds: receipt.not_shared_kinds } : {}),
      skipped: receipt.skipped,
      evidence: {
        projection: {
          encoding: 'utf-8', byte_length: byteLength(receipt.content ?? ''),
          digest: { algorithm: 'sha-256', hex: receipt.content_digest },
        },
        outbound_payload_digest: receipt.outbound_digest ? { algorithm: 'sha-256', hex: receipt.outbound_digest } : undefined,
        previous_hash: receipt.prev_hash, receipt_hash: receipt.hash,
      },
    })),
  };
}

// Pre-sync receipts keep their release bytes and verification. A purge of a referenced memory adds a local notice
// outside the hashed record, because the release hash covers the text.
export function projectPreSyncReceipts(receipts: readonly Receipt[], chain: 'device' | 'server',
  purged: ReadonlySet<string>, resolveMemory: (entry: Receipt['entries'][number]) => string | undefined, includeContent = false) {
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
