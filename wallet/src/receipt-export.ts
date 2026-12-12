import { byteLength } from './primitives.js';
import { isV1Receipt, v1Record, validReceiptChain, walletV1Receipt, type Kind, type Receipt, type ReleaseReceipt, type V1Receipt } from './domain.js';
import { exportV1ReceiptEvidence, projectLocalV1Receipts } from './receipt-v1.js';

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

// How a v1 receipt's text was removed. A receipt that arrived already redacted has no known reason or date.
export type ReceiptRedactionState = { reason?: 'purge' | 'owner'; time: number | null };
type ReleasePosition = { chain: 'device' | 'server'; index: number };
export interface ReceiptView {
  receipt: Receipt; redaction: ReceiptRedactionState | null; notice?: PreSyncPurgeNotice; releasePosition?: ReleasePosition;
}
export interface ReceiptStates {
  redaction(id: string): ReceiptRedactionState | undefined;
  purgedAt(id: string): { time: number | null } | undefined;
  logicalMemory?(id: string): string;
}

const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
const originOf = (receipt: Receipt) => isV1Receipt(receipt) ? receipt.origin : '';

/** The protocol projection uses time, then the origin install ID, then the receipt ID. */
export function orderReceipts(receipts: Iterable<Receipt>): Receipt[] {
  return [...receipts].sort((a, b) => Date.parse(a.time) - Date.parse(b.time) ||
    compare(originOf(a), originOf(b)) || compare(a.receipt_id, b.receipt_id));
}

/** Project display evidence. The journal order still governs chain validation and the receipt hashes. */
export function receiptViews(receipts: Iterable<Receipt>, states: ReceiptStates): ReceiptView[] {
  const all = [...receipts];
  const before = all.filter((receipt): receipt is ReleaseReceipt => !isV1Receipt(receipt));
  const resolve = (entry: Receipt['entries'][number]) => states.purgedAt(entry.id)
    ? entry.id
    : states.logicalMemory?.(entry.id) ?? entry.id;
  const purged = new Set(before.flatMap(({ entries, skipped }) => [...entries, ...(skipped ?? []).map(item => item.entry)])
    .map(resolve).filter(id => states.purgedAt(id)));
  const device = projectPreSyncReceipts(before.filter(receipt => receipt.chain !== 'server'), 'device', purged, resolve).activity;
  const server = projectPreSyncReceipts(before.filter(receipt => receipt.chain === 'server'), 'server', purged, resolve).activity;
  const preSync = new Map<string, Pick<ReceiptView, 'notice' | 'releasePosition'>>();
  for (const [chain, rows] of [['device', device], ['server', server]] as const) {
    rows.forEach(({ receipt, notice }, position) => preSync.set(receipt.receipt_id, {
      releasePosition: { chain, index: position + 1 },
      ...(notice && { notice: notice as PreSyncPurgeNotice }),
    }));
  }
  const v1 = new Map(all.filter(isV1Receipt).map(receipt => [receipt.receipt_id, v1Record(receipt)]));
  const redactions = [...v1.keys()].flatMap(id => {
    const known = states.redaction(id);
    return known ? [{ type: 'receipt-redact', receipts: [id], ...(known.time === null ? {} : { time: known.time }) }] : [];
  });
  const verified = new Map(projectLocalV1Receipts([...v1.values()], redactions).map(({ receipt }) => [receipt.receiptId, receipt]));
  return orderReceipts(all).map(receipt => {
    if (!isV1Receipt(receipt)) {
      return { receipt, redaction: null, ...preSync.get(receipt.receipt_id) };
    }
    const record = verified.get(receipt.receipt_id)!;
    const redaction = states.redaction(receipt.receipt_id) ?? (record.salt === undefined ? { time: null } : null);
    return { receipt: record.salt === receipt.salt ? receipt : walletV1Receipt(record), redaction };
  });
}

export function receiptRedactionOf(redaction: ReceiptRedactionState) {
  return { status: 'redacted' as const, ...(redaction.reason ? { reason: redaction.reason } : {}),
    at: redaction.time === null ? null : new Date(redaction.time).toISOString() };
}

type KindOf = (entry: Receipt['entries'][number]) => Kind | undefined;

function exportV1Receipt(receipt: V1Receipt, redaction: ReceiptRedactionState | null, includeContent: boolean, kindOf: KindOf) {
  const released = receipt.grant_id !== 'nothing-released';
  const rules = receipt.working_rules;
  return {
    receipt_id: receipt.receipt_id,
    record_type: dpv + 'ConsentReceipt',
    origin: receipt.origin, chain: receipt.chain, index: receipt.index,
    user: { role: dpv + 'DataSubject', id: 'wallet-owner' },
    agent: { id: receipt.agent_id, name: receipt.agent },
    audience: {
      destination: receipt.destination, basis: receipt.destination_basis,
      provider: receipt.provider, model: receipt.model, host: receipt.destination_host,
    },
    purpose: receipt.purpose,
    ...(rules && { working_rules: { tool: rules.tool, count: rules.count, ...(rules.project === undefined ? {} : { project: rules.project }) } }),
    actions: released ? [dpv + 'Disclose'] : [],
    resources: receipt.entries.map(entry => {
      const kind = kindOf(entry) ?? (receipt.kinds.length === 1 ? receipt.kinds[0] : undefined);
      return { ...entry, ...(kind && receipt.kinds.includes(kind) ? { category: categories[kind] } : {}) };
    }),
    categories: [...new Set(receipt.kinds.map(kind => categories[kind]))],
    decision: released ? 'allow' : 'withheld',
    consent: { grant_ids: receipt.grant_ids, decisions: receipt.decisions },
    disclosed_at: released ? receipt.time : undefined,
    ...(includeContent ? { content: receipt.content, not_shared_kinds: receipt.not_shared_kinds } : {}),
    skipped: receipt.skipped,
    ...(redaction ? { redaction: receiptRedactionOf(redaction) } : {}),
    evidence: exportV1ReceiptEvidence(v1Record(receipt)),
  };
}

/** Release rows retain their journal chain order; v1 rows retain the protocol projection order. */
export function exportReceiptViews(views: readonly ReceiptView[], chain: { count: number; head: string | null }, includeContent = false,
  kindOf: KindOf = () => undefined, id?: string) {
  const before = views.filter(view => view.releasePosition !== undefined).sort((a, b) =>
    compare(a.releasePosition!.chain, b.releasePosition!.chain) || a.releasePosition!.index - b.releasePosition!.index);
  const v1 = views.filter((view): view is ReceiptView & { receipt: V1Receipt } => isV1Receipt(view.receipt));
  const exported = exportReceipts(before.map(view => view.receipt), chain, includeContent);
  const chains = new Map<string, { chain: string; origin?: string; count: number; head: string }>();
  for (const { receipt, releasePosition } of [...before, ...v1]) {
    const position = isV1Receipt(receipt) ? receipt : releasePosition!;
    const origin = isV1Receipt(receipt) ? receipt.origin : undefined;
    const key = (origin ?? '') + ' ' + position.chain;
    const prior = chains.get(key);
    if (!prior || position.index > prior.count) {
      chains.set(key, { chain: position.chain, ...(origin && { origin }), count: position.index, head: receipt.hash });
    }
  }
  return {
    ...exported,
    chains: [...chains].sort(([a], [b]) => compare(a, b)).map(([, value]) => value),
    receipts: [
      ...exported.receipts.flatMap((row, position) => {
        if (id && row.receipt_id !== id) return [];
        const { notice, releasePosition } = before[position]!;
        return [{ ...row, ...releasePosition!, ...(notice && { notice }) }];
      }),
      ...v1.filter(view => !id || view.receipt.receipt_id === id)
        .map(({ receipt, redaction }) => exportV1Receipt(receipt, redaction, includeContent, kindOf)),
    ],
  };
}
