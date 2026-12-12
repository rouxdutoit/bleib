import { privateMemory } from '../memory-assistance.js';
import { utf8 } from '../primitives.js';
import { as64, check, encode, field, from64, isRecord, shape } from './codec.js';
import { bytesHash, hash } from './crypto.js';
import type {
  Id, LocalReceipt, LocalReceiptKind, Operation, Receipt, ReceiptChain, ReceiptDraft, ReceiptHead, Redaction, WorkingRules,
  WorkingRulesInput,
} from './types.js';

export type V1Receipt = Receipt | LocalReceipt;
type TextField = 'content' | 'purpose' | 'outbound' | 'project';

// Removes the redactable group: salt, content, purpose and the working-rules project. Every digest stays.
function retainedFields(receipt: object) {
  const retained: Record<string, unknown> = { ...receipt };
  delete retained.content;
  delete retained.purpose;
  delete retained.salt;
  const rules = retained.workingRules;
  if (isRecord(rules) && Object.hasOwn(rules, 'project')) {
    const copy = { ...rules };
    delete copy.project;
    retained.workingRules = copy;
  }
  return retained;
}

export function withoutReceiptText<T extends V1Receipt>(receipt: T): T {
  return retainedFields(receipt) as T;
}

export function receiptHash(receipt: object) {
  const record = retainedFields(receipt);
  delete record.hash;
  return hash('receipt-record', record);
}

// SHA-256 of the label, the 32 raw salt bytes and the value encoded as a JSON string.
export function receiptTextDigest(purpose: TextField, salt: string, value: string) {
  const saltBytes = from64(salt);
  check(saltBytes.length === 32, 'DIGEST');
  const text = utf8(encode(value));
  const bytes = new Uint8Array(saltBytes.length + text.length);
  bytes.set(saltBytes);
  bytes.set(text, saltBytes.length);
  return bytesHash('receipt-' + purpose, bytes);
}

// Checks supplied text against its salted digests and returns whether the record still carries its salt.
export function verifyReceiptText(receipt: V1Receipt) {
  const { salt, content, purpose } = receipt;
  const rules: WorkingRules | undefined = receipt.workingRules;
  if (content !== undefined) check(salt !== undefined && receiptTextDigest('content', salt, content) === receipt.contentDigest, 'DIGEST');
  if (purpose !== undefined) check(salt !== undefined && receiptTextDigest('purpose', salt, purpose) === receipt.purposeDigest, 'DIGEST');
  const project = rules?.project;
  if (project !== undefined) {
    check(salt !== undefined && receiptTextDigest('project', salt, project) === rules?.projectDigest, 'DIGEST');
  }
  const salted = salt !== undefined;
  check((content !== undefined) === salted && (purpose !== undefined) === salted &&
    (rules?.projectDigest === undefined || (project !== undefined) === salted), 'RECEIPT_CHAIN');
  return salted;
}

const privateKind = (kind: LocalReceiptKind, privateKinds: readonly LocalReceiptKind[]) =>
  privateMemory({ sensitive: false, ownerOnly: false, kind }, new Set(privateKinds));

export type ChainChoice = {
  workingRules?: WorkingRulesInput; includesPrivate?: boolean; kinds: readonly LocalReceiptKind[];
  sensitiveKinds?: readonly LocalReceiptKind[]; privateKinds?: readonly LocalReceiptKind[]; browserShareMode?: 'automatic' | 'tap';
};

// Local for working rules, then private for a Private entry, kind or tap, then everyday.
export function receiptChain(input: ChainChoice): ReceiptChain {
  if (input.workingRules !== undefined) return 'local';
  return input.includesPrivate || input.browserShareMode === 'tap' ||
    [...input.kinds, ...(input.sensitiveKinds ?? [])].some(kind => privateKind(kind, input.privateKinds ?? []))
    ? 'private' : 'everyday';
}

const freshSalt = () => as64(crypto.getRandomValues(new Uint8Array(32)));

// Creates a v1 receipt with one fresh salt shared by its content, purpose, outbound and project digests.
export function receiptValue(input: ReceiptDraft, salt = freshSalt()): V1Receipt {
  const { observedOutboundHex, workingRules, ...fields } = input;
  check(!Object.hasOwn(fields, 'outboundDigest'), 'SHAPE');
  if (observedOutboundHex !== undefined) shape('hash', observedOutboundHex);
  let rules: WorkingRules | undefined;
  if (workingRules !== undefined) {
    const { tool, count, project } = workingRules;
    rules = project === undefined ? { tool, count } : { tool, count, project,
      projectDigest: receiptTextDigest('project', salt, project) };
  }
  const data = { ...fields, salt, contentDigest: receiptTextDigest('content', salt, input.content),
    purposeDigest: receiptTextDigest('purpose', salt, input.purpose),
    ...(observedOutboundHex === undefined ? {} : { outboundDigest: receiptTextDigest('outbound', salt, observedOutboundHex) }),
    ...(rules === undefined ? {} : { workingRules: rules }),
  };
  const record: unknown = { ...data, hash: receiptHash(data) };
  shape(data.chain === 'local' ? 'localReceipt' : 'receipt', record);
  return record;
}

export function verifyReceiptCommitment(item: V1Receipt) {
  shape(field(item, 'chain') === 'local' ? 'localReceipt' : 'receipt', item, 'DECODED_SHAPE');
  verifyReceiptText(item);
  check(item.hash === receiptHash(item), 'RECEIPT_CHAIN');
}

type ReceiptPosition = Pick<V1Receipt, 'hash' | 'index'>;
export function verifyReceiptLink(item: Pick<V1Receipt, 'index' | 'previous'>, previous?: ReceiptPosition) {
  check(item.index === (previous?.index ?? 0) + 1 && item.previous === (previous?.hash ?? null), 'RECEIPT_CHAIN');
}

// Verifies one (origin, chain) from index 1 and a null predecessor.
export function verifyReceiptChain(origin: Id, chain: ReceiptChain, records: readonly V1Receipt[]):
  (Omit<ReceiptHead, 'chain'> & { chain: ReceiptChain }) | null {
  let previous: ReceiptPosition | undefined;
  for (const receipt of records) {
    check(receipt.origin === origin && receipt.chain === chain, 'RECEIPT_CHAIN');
    verifyReceiptCommitment(receipt);
    verifyReceiptLink(receipt, previous);
    previous = receipt;
  }
  return previous ? { install: origin, chain, index: previous.index, hash: previous.hash } : null;
}

type RedactionSource = Pick<Operation, 'type'> & Partial<{ memory: Id; receipts: Id[]; time: number }>;
type Referencing = Pick<V1Receipt, 'receiptId' | 'entries' | 'skipped'>;

// Purge takes priority over owner redaction; the time is the smallest known display time, or null.
export function receiptRedactions(ops: readonly RedactionSource[]) {
  const purges = new Map<Id, number | null>();
  const owners = new Map<Id, number | null>();
  const earliest = (left: number | null | undefined, right: number | null | undefined) =>
    left == null ? right ?? null : right == null ? left : Math.min(left, right);
  for (const op of ops) {
    if (op.type === 'purge' && op.memory !== undefined) purges.set(op.memory, earliest(purges.get(op.memory), op.time));
    if (op.type === 'receipt-redact') for (const id of op.receipts ?? []) owners.set(id, earliest(owners.get(id), op.time));
  }
  return (receipt: Referencing): Redaction | null => {
    let time = owners.get(receipt.receiptId);
    let reason: Redaction['reason'] | null = owners.has(receipt.receiptId) ? 'owner' : null;
    for (const { id } of [...receipt.entries, ...(receipt.skipped ?? []).map(item => item.entry)]) {
      if (!purges.has(id)) continue;
      reason = 'purge';
      time = earliest(time, purges.get(id));
    }
    return reason ? { reason, time: time ?? null } : null;
  };
}

export function applyReceiptRedaction<T extends V1Receipt>(receipt: T, redaction: Redaction | null) {
  return { receipt: redaction ? withoutReceiptText(receipt) : receipt, redaction };
}
