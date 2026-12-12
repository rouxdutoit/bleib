import { utf8 } from '../primitives.js';
import {
  canonicalDepth, check as checkRule, encode, field, receiptSchemas, schemaBuilders, syncChain, SyncError, validateSchema,
  type Schema,
} from '../receipt-v1.js';
import type {
  Accepted, Challenge, Checkpoint, CommitHeader, ContinuityProof, EraseRequest, ErrorCode, GenesisHeader, Header,
  HeadResponse, Install, JournalHeader, Kit, LedgerItem, LinkClear, LinkConsume, LinkGrantHeader, LinkRequest,
  LinkTranscript, LocalReceipt, Operation, PageRequest, Payload, Pin, Projection, Protocol, Receipt, RecoveryProof, Roster,
  RosterHeader, Scope, Suite, SnapshotHeader, TransitionHeader, WrapperClear, WrapperHeader,
} from './types.js';

// The canonical JSON, base64url, error and schema helpers live with the v1 receipt rule (receipt-v1.ts).
export {
  as64, encode, field, from64, isRecord, SyncError, syncKinds, type Fields, type Schema,
} from '../receipt-v1.js';

export const check: (condition: unknown, code: ErrorCode, detail?: unknown) => asserts condition = checkRule;

export const protocol: Protocol = 'bleib-sync/1';
export const suite: Suite = 'bleib-sync-suite/1';
export const limits = {
  header: 8192, commit: 1048576, note: 131072, operations: 64,
  page: 32, pageBytes: 4194304, roster: 12, snapshot: 33554432,
  wrapper: 4096, link: 12288, kit: 8192, proof: 20225, depth: canonicalDepth,
  ingressReserveBytes: 16 * 1024, ingressReserveCommits: 256,
} as const;

export function decode(text: string): unknown {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new SyncError('CANONICAL');
  }
  check(encode(value) === text, 'CANONICAL');
  return value;
}

export function decodeBytes(bytes: Uint8Array, code: ErrorCode = 'CANONICAL') {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new SyncError(code);
  }
}

export function version(wire: unknown) {
  check(field(wire, 'v') === protocol, 'UPDATE_REQUIRED');
  check(field(wire, 'suite') === suite, 'UNKNOWN_SUITE');
}

export function pack(header: Header, body: Uint8Array = new Uint8Array()) {
  const bytes = utf8(encode(header));
  check(bytes.length <= limits.header, 'HEADER_LIMIT');
  const buffer = new Uint8Array(4 + bytes.length + body.length);
  new DataView(buffer.buffer).setUint32(0, bytes.length);
  buffer.set(bytes, 4);
  buffer.set(body, 4 + bytes.length);
  return buffer;
}

const bodyCaps = {
  genesis: limits.commit, commit: limits.commit, roster: 0, transition: 0,
  snapshot: limits.snapshot, wrapper: limits.wrapper, 'link-grant': limits.link,
} as const;
const isFrameType = (type: unknown): type is Header['type'] => typeof type === 'string' && Object.hasOwn(bodyCaps, type);

export function unpack(bytes: Uint8Array): { header: Header; body: Uint8Array } {
  check(bytes.length >= 4, 'FRAME');
  const count = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
  check(count <= limits.header, 'HEADER_LIMIT');
  check(count > 0 && count <= bytes.length - 4, 'FRAME');
  const header = decode(decodeBytes(bytes.subarray(4, 4 + count)));
  version(header);
  const type = field(header, 'type');
  check(isFrameType(type), 'SHAPE');
  const body = bytes.subarray(4 + count);
  check(body.length <= bodyCaps[type] &&
    (type !== 'snapshot' || bytes.length <= limits.snapshot) &&
    (type !== 'link-grant' || bytes.length <= limits.link), 'PAYLOAD_LIMIT');
  shape(type, header);
  return { header, body };
}

const { ref, obj, arr, choice, literal, str, num, enums, nil, bool, pattern, b64, sorted } = schemaBuilders;
const id = ref('uuid');
const h = ref('hash');
const account = ref('account');
const pin = ref('pin');
const install = ref('install');
const epoch = num(1);
const sortedIds = sorted(arr(id));
const kind = ref('kind');
const kinds = sorted(arr(kind, 13));
const recipient = ref('recipient');
const signature = ref('signature');
const scope = { account, vault: id };
const consent = pattern('^[A-Za-z0-9._-]{1,32}$');
const versionFields = { v: literal(protocol), suite: literal(suite) };
const framed = (type: string) => ({ ...versionFields, type: literal(type), ...scope });
const journal = (type: string) => ({ ...framed(type), epoch, seq: num(1), parent: choice(h, nil), author: id });
const digested = { bodyHash: h };
const op = (type: string) => ({ type: literal(type), id });
const mem = (type: string) => ({ ...op(type), memory: id });

// schemaDocument is the protocol's JSON Schema. The written protocol specification is published with the next protocol revision.
export const schemas = {
  uuid: receiptSchemas.uuid,
  hash: receiptSchemas.hash, account: b64(32), signature: b64(64), publicKey: b64(32),
  recipient: pattern('^age1pq1[a-z0-9]{1952}$'),
  identity: pattern('^AGE-SECRET-KEY-PQ-1[02-9AC-HJ-NP-Z]{58}$'),
  kind: receiptSchemas.kind,
  localReceiptKind: receiptSchemas.localReceiptKind,
  scope: obj(scope),
  pin: obj({ epoch, seq: num(1), head: h }),
  install: obj({ id, sign: ref('publicKey'), wrap: recipient, status: enums('active', 'revoked') }),
  rosterState: obj({ installs: arr(install, limits.roster), recovery: ref('publicKey'), epochRecipient: recipient }),
  rosterAdd: obj({ action: literal('add'), target: install, grant: h, receiverAck: signature }),
  rosterRemove: obj({ action: literal('revoke'), target: id }),
  genesis: obj({ ...journal('genesis'), initial: ref('rosterState'), op: num(1), ...digested, sig: signature }),
  commit: obj({ ...journal('commit'), op: num(1), ...digested, sig: signature }),
  roster: obj({ ...journal('roster'), change: choice(ref('rosterAdd'), ref('rosterRemove')), sig: signature }),
  wrapperRef: obj({ install: id, digest: h }),
  transition: obj({
    ...journal('transition'), rotation: id, mode: enums('survivor', 'recovery'),
    frozen: pin, rosterHash: h, nextRecipient: recipient, nextRecovery: ref('publicKey'),
    replacement: choice(install, nil), challenge: choice(h, nil), snapshot: h,
    wrappers: arr(ref('wrapperRef'), limits.roster), sig: signature,
  }),
  journalHeader: choice(...['genesis', 'commit', 'roster', 'transition'].map(ref)),
  payload: obj({ context: h, ops: arr(ref('operation'), limits.operations), mac: h }),
  revision: obj({ ...mem('revision'), revision: id, parents: sortedIds, generation: sortedIds, privacy: sortedIds,
    title: { ...str(), 'x-utf8-max': 4096 }, text: { ...str(), 'x-utf8-max': limits.note }, kind, time: num(0),
    withdrawals: sortedIds }, ['withdrawals']),
  label: obj({ sensitive: bool, ownerOnly: bool, providers: choice(nil, sorted(arr(str(128), 16))) }),
  'label-restrict': obj({ ...mem('label-restrict'), parents: sortedIds, revisions: sortedIds, label: ref('label') }),
  'label-loosen': obj({ ...mem('label-loosen'), parents: sortedIds, revisions: sortedIds, label: ref('label') }),
  'private-kinds': obj({ ...op('private-kinds'), parents: sortedIds, kinds }),
  'private-sync': obj({ ...op('private-sync'), parents: sortedIds, enabled: bool, consent: choice(nil, consent) }),
  withdraw: obj({ ...mem('withdraw'), heads: sortedIds }),
  delete: obj({ ...mem('delete'), tombstone: id, revisions: sortedIds, undoUntil: num(0) }),
  restore: obj({ ...mem('restore'), tombstones: sortedIds, revision: id, source: id, previous: sortedIds, privacy: sortedIds }),
  purge: obj({ ...mem('purge'), tombstones: sortedIds, time: num(0) }, ['time']),
  entryRef: receiptSchemas.entryRef,
  receiptDecision: receiptSchemas.receiptDecision,
  localReceiptDecision: receiptSchemas.localReceiptDecision,
  skipped: receiptSchemas.skipped,
  receipt: receiptSchemas.receipt,
  workingRules: receiptSchemas.workingRules,
  localReceipt: receiptSchemas.localReceipt,
  'receipt-append': obj({ ...op('receipt-append'), receipt: ref('receipt'), privateSync: id }, ['privateSync']),
  'receipt-redact': obj({ ...op('receipt-redact'), receipts: sortedIds, time: num(0) }, ['time']),
  insert: obj({ ...op('insert'), receipt: id, privateSync: id }, ['privateSync']),
  send: obj({ ...op('send'), receipt: id, insertion: id, kept: choice(nil, sorted(arr(num(0), 256))),
    privateSync: id }, ['privateSync']),
  operation: choice(...['revision', 'label-restrict', 'label-loosen', 'private-kinds', 'delete', 'restore',
    'purge', 'private-sync', 'withdraw', 'receipt-append', 'receipt-redact', 'insert', 'send'].map(ref)),
  scrubbedRevision: obj({ ...mem('revision'), revision: id, parents: sortedIds, generation: sortedIds,
    privacy: sortedIds, withdrawals: sortedIds }, ['withdrawals']),
  scrubbedLabel: obj({ type: enums('label-restrict', 'label-loosen'), id, memory: id, parents: sortedIds, revisions: sortedIds }),
  ledgerItem: obj({ op: choice(ref('operation'), ref('scrubbedRevision'), ref('scrubbedLabel')), digest: h, author: id }),
  accepted: obj({ install: id, op: num(1), request: h, result: pin }),
  projectedRevision: obj({ id, title: str(), text: str(), kind, time: num(0) }),
  memoryProjection: obj({ memory: id, status: enums('active', 'conflict', 'deleted', 'purged', 'review', 'withdrawn'),
    heads: sortedIds, suppressed: sortedIds, tombstones: sortedIds, activeTombstones: sortedIds, label: ref('label'),
    history: arr(ref('projectedRevision')), withdrawals: sortedIds, withdrawnHeads: sortedIds }),
  redaction: obj({ reason: enums('purge', 'owner'), time: choice(nil, num(0)) }),
  activity: obj({ receipt: ref('receipt'), insertion: choice(nil, enums('unconfirmed', 'unsent', 'sent')),
    kept: choice(nil, arr(num(0), 256)), redaction: choice(nil, ref('redaction')) }),
  receiptHead: obj({ install: id, chain: syncChain, index: num(1), hash: h }),
  privateSyncState: obj({ enabled: bool, consent: choice(nil, consent), heads: sortedIds }),
  projection: obj({ memories: arr(ref('memoryProjection')), privateKinds: kinds, privateSync: ref('privateSyncState'),
    activity: arr(ref('activity')), receiptHeads: arr(ref('receiptHead')) }),
  checkpoint: obj({ context: h, ledger: arr(ref('ledgerItem')),
    projection: ref('projection'), accepted: arr(ref('accepted'), limits.proof), mac: h }),
  snapshot: obj({ ...framed('snapshot'), epoch, anchor: pin, author: id, recipient, ...digested, sig: signature }),
  continuity: obj({ start: pin, end: pin, headers: arr(ref('journalHeader'), limits.proof) }),
  wrapper: obj({ ...framed('wrapper'), epoch, install: id, recipient, ...digested }),
  wrapperClear: obj({ context: h, identity: ref('identity') }),
  linkCode: pattern('^(?:[A-Za-z0-9*~$=]{27}|(?:[A-Za-z0-9*~$=]{5}-){4}[A-Za-z0-9*~$=]{7})$'),
  linkRequest: obj({ ...versionFields, ...scope, locator: h, receiver: install, expires: num(1),
    receiverName: ref('linkNameBox'), consumeVerifier: h, requestMac: h }),
  linkNameBox: obj({ nonce: b64(12), box: pattern('^[A-Za-z0-9_-]{23,192}$') }),
  linkTranscript: obj({ request: ref('linkRequest'), anchor: pin, rosterHash: h, author: id, approverKey: ref('publicKey'), recipient }),
  'link-grant': obj({ ...framed('link-grant'), transcript: ref('linkTranscript'), ...digested, grantMac: h, sig: signature }),
  deviceName: { ...str(), 'x-utf8-max': 128 },
  linkClear: obj({ context: h, identity: ref('identity'), approverName: ref('deviceName') }),
  linkConsume: obj({ locator: h, grant: h, consumeMac: h, proof: signature }),
  kit: obj({ ...versionFields, ...scope, anchor: pin, recipient, recovery: ref('publicKey'), seed: account }),
  challenge: obj({ ...versionFields, ...scope, epoch, nonce: account, anchor: pin, replacement: install, expires: num(1) }),
  recoveryProof: obj({ challenge: ref('challenge'), sig: signature }),
  eraseRequest: obj({ ...versionFields, ...scope, type: literal('erase'), anchor: pin, author: id, sig: signature }),
  headResponse: obj({ ...versionFields, ...scope, pin, minimum: literal(protocol),
    snapshot: choice(h, nil), frozen: bool }),
  pageRequest: obj({ after: num(0), limit: { ...num(1), maximum: limits.page } }),
} satisfies Record<string, Schema>;
export const schemaDocument = { $schema: 'https://json-schema.org/draft/2020-12/schema', $defs: schemas };
export type SchemaName = keyof typeof schemas;

// The value each named definition admits once validated.
export type Shaped = {
  uuid: string; hash: string; account: string; signature: string; publicKey: string; recipient: string;
  identity: string; linkCode: string; deviceName: string; scope: Scope; pin: Pin; install: Install;
  rosterState: Roster; genesis: GenesisHeader; commit: CommitHeader; roster: RosterHeader; transition: TransitionHeader;
  journalHeader: JournalHeader; payload: Payload; operation: Operation; receipt: Receipt; localReceipt: LocalReceipt;
  ledgerItem: LedgerItem; accepted: Accepted; projection: Projection; checkpoint: Checkpoint; snapshot: SnapshotHeader;
  continuity: ContinuityProof; wrapper: WrapperHeader; wrapperClear: WrapperClear; linkRequest: LinkRequest;
  linkTranscript: LinkTranscript; 'link-grant': LinkGrantHeader; linkClear: LinkClear; linkConsume: LinkConsume;
  kit: Kit; challenge: Challenge; recoveryProof: RecoveryProof; eraseRequest: EraseRequest; headResponse: HeadResponse;
  pageRequest: PageRequest;
};
type ShapedAs<K extends SchemaName> = K extends keyof Shaped ? Shaped[K] : unknown;

// Validates a value against a named schema definition and narrows it to the matching wire type.
export function shape<K extends SchemaName>(name: K, value: unknown, code: ErrorCode = 'SHAPE'): asserts value is ShapedAs<K> {
  validateSchema(schemas, schemas[name], value, code);
}
