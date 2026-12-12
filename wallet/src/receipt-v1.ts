/* SPDX-License-Identifier: Apache-2.0 */
// The bleib-sync/1 v1 receipt rule: the record hash, salted text digests, chain and commitment checks, and redaction,
// with the few protocol helpers it needs. It lives outside src/sync so that the CLI, the MCP entry points and the
// Native Messaging host can verify v1 chains without reaching sync code. It imports nothing from src/sync, uses no
// Node built-in, Buffer or process, and stays browser-safe. src/sync re-exports it.
import { byteLength, canonical, sha256, utf8 } from './primitives.js';

type Id = string;
type Hex = string;
type Base64url = string;

export class SyncError extends Error {
  readonly code: string;
  readonly detail: unknown;
  constructor(code: string, detail?: unknown) {
    super(code);
    this.name = 'SyncError';
    this.code = code;
    this.detail = detail;
  }
}

export function check(condition: unknown, code: string, detail?: unknown): asserts condition {
  if (!condition) throw new SyncError(code, detail);
}

export type Fields = Record<string, unknown>;
export const isRecord = (value: unknown): value is Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const field = (value: unknown, key: string): unknown => isRecord(value) ? value[key] : undefined;

export function as64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

// Decode, re-encode and compare, so trailing bits and alternative spellings fail.
export function from64(value: string) {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]*$/u.test(value) && value.length % 4 !== 1, 'BASE64');
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  check(as64(bytes) === value, 'BASE64');
  return bytes;
}

export const canonicalDepth = 32;

function scalar(value: string) {
  check(!/[\uD800-\uDFFF]/u.test(value), 'CANONICAL');
}

function json(value: unknown, depth: number): void {
  check(depth <= canonicalDepth, 'CANONICAL');
  if (typeof value === 'string') return scalar(value);
  if (value === null || typeof value === 'boolean' || Number.isSafeInteger(value)) return;
  check(typeof value === 'object' && value !== null, 'CANONICAL');
  if (Array.isArray(value)) {
    check(Reflect.ownKeys(value).length === value.length + 1, 'CANONICAL');
    for (let index = 0; index < value.length; index++) {
      const item = Object.getOwnPropertyDescriptor(value, index);
      check(item && 'value' in item, 'CANONICAL');
      json(item.value, depth + 1);
    }
    return;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  check(prototype === Object.prototype || prototype === null, 'CANONICAL');
  for (const key of Reflect.ownKeys(value)) {
    check(typeof key === 'string', 'CANONICAL');
    scalar(key);
    const item = Object.getOwnPropertyDescriptor(value, key);
    check(item?.enumerable && 'value' in item, 'CANONICAL');
    json(item.value, depth + 1);
  }
}

// The restricted RFC 8785 domain: the wallet's canonical() after validating the value.
export function encode(value: unknown) {
  json(value, 0);
  return canonical(value);
}

// Every protocol hash, MAC, signature and KDF input starts with this purpose label.
export const prefix = (purpose: string) => 'bleib-sync/1 ' + purpose + '\n';
export const structured = (purpose: string, value: unknown) => prefix(purpose) + encode(value);
export const hash = (purpose: string, value: unknown): Hex => sha256(structured(purpose, value));
export function bytesHash(purpose: string, bytes: Uint8Array): Hex {
  const label = utf8(prefix(purpose));
  const input = new Uint8Array(label.length + bytes.length);
  input.set(label);
  input.set(bytes, label.length);
  return sha256(input);
}

export interface Schema {
  $ref?: string;
  oneOf?: Schema[];
  const?: string | null;
  enum?: string[];
  type?: 'object' | 'array' | 'string' | 'integer' | 'boolean';
  additionalProperties?: false;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  maxItems?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  'x-sorted-set'?: true;
  'x-utf8-max'?: number;
  'x-base64url-bytes'?: number;
}

const ref = (name: string): Schema => ({ $ref: '#/$defs/' + name });
const obj = (properties: Record<string, Schema>, optional: string[] = []): Schema => ({
  type: 'object', additionalProperties: false,
  required: Object.keys(properties).filter(key => !optional.includes(key)), properties,
});
const arr = (items: Schema, maxItems?: number): Schema => ({
  type: 'array', items, ...(maxItems === undefined ? {} : { maxItems }),
});
const choice = (...choices: Schema[]): Schema => ({ oneOf: choices });
const literal = (value: string | null): Schema => ({ const: value });
const str = (maxLength?: number): Schema => ({ type: 'string', ...(maxLength === undefined ? {} : { maxLength }) });
const num = (minimum: number): Schema => ({ type: 'integer', minimum, maximum: Number.MAX_SAFE_INTEGER });
const enums = (...values: string[]): Schema => ({ enum: values });
const nil = literal(null);
const bool: Schema = { type: 'boolean' };
const pattern = (expression: string): Schema => ({ type: 'string', pattern: expression });
const b64 = (bytes: number): Schema => ({ type: 'string', 'x-base64url-bytes': bytes });
const sorted = (schema: Schema): Schema => ({ ...schema, 'x-sorted-set': true });
// The schema builders, shared with the full protocol schema in src/sync/codec.ts.
export const schemaBuilders = { ref, obj, arr, choice, literal, str, num, enums, nil, bool, pattern, b64, sorted };

export const syncKinds = ['identity', 'contact', 'preferences', 'work', 'education', 'location', 'schedule',
  'activities', 'health', 'finances', 'relationships', 'credentials', 'private'] as const;
const id = ref('uuid');
const h = ref('hash');
const kind = ref('kind');
const kinds = sorted(arr(kind, 13));
const localKind = ref('localReceiptKind');
const localKinds = sorted(arr(localKind, 14));
export const syncChain = enums('everyday', 'private');
const receiptOptional = ['browserSite', 'browserAccountHint', 'browserShareMode', 'browserWrite', 'destinationHost',
  'outboundDigest', 'decisions', 'sensitiveKinds', 'notSharedKinds', 'skipped', 'content', 'purpose', 'salt'];
const receiptDecision = { kind, grant_id: str(512), mode: enums('once', 'always', 'automatic'), decided_at: str(128) };
const receipt = {
  origin: id, chain: syncChain, receiptId: id, previous: choice(h, nil), index: num(1), time: num(0),
  agent: str(512), agentId: str(512), destination: str(512), destinationBasis: enums('declared', 'observed'),
  browserSite: str(128), browserAccountHint: str(512), browserShareMode: enums('automatic', 'tap'),
  browserWrite: literal('acknowledge'), destinationHost: str(512), outboundDigest: h,
  decisions: arr(ref('receiptDecision'), 128), provider: choice(str(128), nil), model: choice(str(512), nil),
  purpose: str(2048), kinds, grantId: str(512), grantIds: arr(str(512), 128), content: str(), salt: b64(32),
  contentDigest: h, purposeDigest: h, sensitiveKinds: kinds, notSharedKinds: kinds, skipped: arr(ref('skipped'), 128),
  entries: arr(ref('entryRef'), 256), hash: h,
};

// The definitions a v1 receipt record reaches. They are part of the published bleib-sync/1 schema document.
export const receiptSchemas = {
  uuid: pattern('^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
  hash: pattern('^[0-9a-f]{64}$'),
  kind: enums(...syncKinds),
  localReceiptKind: enums(...syncKinds, 'working-rules'),
  entryRef: obj({ id, version: num(1) }),
  receiptDecision: obj(receiptDecision, ['decided_at']),
  localReceiptDecision: obj({ ...receiptDecision, kind: localKind }, ['decided_at']),
  skipped: obj({ entry: ref('entryRef'), reason: enums('unsafe_fact', 'fact_limit') }),
  receipt: obj(receipt, receiptOptional),
  workingRules: obj({ tool: str(), count: num(0), project: str(), projectDigest: h }, ['project', 'projectDigest']),
  localReceipt: obj({ ...receipt, chain: literal('local'), kinds: localKinds, sensitiveKinds: localKinds,
    notSharedKinds: localKinds, decisions: arr(ref('localReceiptDecision'), 128),
    workingRules: ref('workingRules') }, [...receiptOptional, 'workingRules']),
} satisfies Record<string, Schema>;

const expressions = new Map<string, RegExp>();
function matches(expression: string, value: string) {
  let compiled = expressions.get(expression);
  if (!compiled) {
    compiled = new RegExp(expression, 'u');
    expressions.set(expression, compiled);
  }
  return compiled.exec(value)?.[0] === value;
}
const before = (left: unknown, right: unknown) =>
  (typeof left === 'string' && typeof right === 'string') || (typeof left === 'number' && typeof right === 'number')
    ? left < right : false;

// Validates a value against a schema whose references resolve in defs.
export function validateSchema(defs: Readonly<Record<string, Schema>>, schema: Schema, value: unknown, code: string): void {
  const definition = (name: string): Schema => {
    check(Object.hasOwn(defs, name), 'SHAPE');
    return defs[name]!;
  };
  const validate = (schema: Schema, value: unknown): void => {
    if (schema.$ref) return validate(definition(schema.$ref.split('/').at(-1) ?? ''), value);
    if (schema.oneOf) {
      let count = 0;
      for (const candidate of schema.oneOf) {
        try {
          validate(candidate, value);
          count++;
        } catch (error) {
          if (!(error instanceof SyncError)) throw error;
        }
      }
      return check(count === 1, code);
    }
    if ('const' in schema) return check(value === schema.const, code);
    if (schema.enum) return check(typeof value === 'string' && schema.enum.includes(value), code);
    if (schema.type === 'object') {
      check(isRecord(value), code);
      for (const key of schema.required ?? []) check(Object.hasOwn(value, key), code);
      const properties = schema.properties ?? {};
      for (const key of Object.keys(value)) {
        const property = Object.hasOwn(properties, key) ? properties[key] : undefined;
        check(property, code);
        validate(property, value[key]);
      }
    } else if (schema.type === 'array') {
      check(Array.isArray(value) && (schema.maxItems === undefined || value.length <= schema.maxItems), code);
      for (const [index, item] of value.entries()) {
        if (schema['x-sorted-set'] && index > 0) check(before(value[index - 1], item), code);
        if (schema.items) validate(schema.items, item);
      }
    } else if (schema.type === 'string') {
      check(typeof value === 'string' && (schema.maxLength === undefined || value.length <= schema.maxLength), code);
      if (schema.pattern) check(matches(schema.pattern, value), code);
      if (schema['x-utf8-max']) check(utf8(value).length <= schema['x-utf8-max'], code);
      if (schema['x-base64url-bytes']) check(from64(value).length === schema['x-base64url-bytes'], code);
    } else if (schema.type === 'integer') {
      check(typeof value === 'number' && Number.isSafeInteger(value) &&
        value >= (schema.minimum ?? 0) && value <= (schema.maximum ?? Number.MAX_SAFE_INTEGER), code);
    } else if (schema.type === 'boolean') check(typeof value === 'boolean', code);
  };
  validate(schema, value);
}

export type SyncKind = (typeof syncKinds)[number];
// id is the stable logical memory UUID sealed at receipt creation.
export type ReceiptEntryRef = { id: Id; version: number };
export type V1Chain = 'everyday' | 'private' | 'local';
export type LocalReceiptKind = SyncKind | 'working-rules';
export type ReceiptDecision<K extends LocalReceiptKind = SyncKind> = { kind: K; grant_id: string;
  mode: 'once' | 'always' | 'automatic'; decided_at?: string };
export type SkippedFact = { entry: ReceiptEntryRef; reason: 'unsafe_fact' | 'fact_limit' };
type ReceiptFields<K extends LocalReceiptKind = SyncKind> = {
  origin: Id; receiptId: Id; previous: Hex | null; index: number; time: number; agent: string;
  agentId: string; destination: string; destinationBasis: 'declared' | 'observed';
  browserSite?: string; browserAccountHint?: string; browserShareMode?: 'automatic' | 'tap'; browserWrite?: 'acknowledge';
  destinationHost?: string; outboundDigest?: Hex; decisions?: ReceiptDecision<K>[];
  provider: string | null; model: string | null; kinds: K[];
  grantId: string; grantIds: string[]; contentDigest: Hex; purposeDigest: Hex; sensitiveKinds?: K[];
  notSharedKinds?: K[]; skipped?: SkippedFact[]; entries: ReceiptEntryRef[]; hash: Hex;
};
type WorkingRulesFields = { tool: string; count: number };
export type WorkingRulesInput = WorkingRulesFields & { project?: string };
type UnredactedWorkingRules = WorkingRulesFields & (
  { project: string; projectDigest: Hex } | { project?: never; projectDigest?: never });
type RedactedWorkingRules = WorkingRulesFields & { project?: never; projectDigest?: Hex };
export type WorkingRules = UnredactedWorkingRules | RedactedWorkingRules;
export type ReceiptText = { content: string; purpose: string; salt: Base64url };
type RedactedReceiptText = { content?: never; purpose?: never; salt?: never };
export type SyncReceipt = ReceiptFields & (ReceiptText | RedactedReceiptText) & {
  chain: Exclude<V1Chain, 'local'>; workingRules?: never;
};
export type SyncLocalReceipt = ReceiptFields<LocalReceiptKind> & { chain: 'local' } & (
  (ReceiptText & { workingRules?: UnredactedWorkingRules }) |
  (RedactedReceiptText & { workingRules?: RedactedWorkingRules }));
type ReceiptDraftFields<K extends LocalReceiptKind> =
  Omit<ReceiptFields<K>, 'hash' | 'contentDigest' | 'purposeDigest' | 'outboundDigest'> &
  Pick<ReceiptText, 'content' | 'purpose'> & { observedOutboundHex?: Hex };
export type ReceiptDraft = (ReceiptDraftFields<SyncKind> & { chain: SyncReceipt['chain']; workingRules?: never }) |
  (ReceiptDraftFields<LocalReceiptKind> & { chain: 'local'; workingRules?: WorkingRulesInput });
export type Redaction = { reason: 'purge' | 'owner'; time: number | null };
export type SyncReceiptHead = { install: Id; chain: Exclude<V1Chain, 'local'>; index: number; hash: Hex };
export type V1Receipt = SyncReceipt | SyncLocalReceipt;
type TextField = 'content' | 'purpose' | 'outbound' | 'project';

// Validates a v1 receipt record against its published definition and narrows it.
export function shapeReceipt<K extends 'receipt' | 'localReceipt'>(name: K, value: unknown, code: string = 'SHAPE'):
  asserts value is K extends 'receipt' ? SyncReceipt : SyncLocalReceipt {
  validateSchema(receiptSchemas, receiptSchemas[name], value, code);
}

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

const freshSalt = () => as64(crypto.getRandomValues(new Uint8Array(32)));

// Creates a v1 receipt with one fresh salt shared by its content, purpose, outbound and project digests.
export function receiptValue(input: ReceiptDraft, salt = freshSalt()): V1Receipt {
  const { observedOutboundHex, workingRules, ...fields } = input;
  check(!Object.hasOwn(fields, 'outboundDigest'), 'SHAPE');
  if (observedOutboundHex !== undefined) validateSchema(receiptSchemas, receiptSchemas.hash, observedOutboundHex, 'SHAPE');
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
  shapeReceipt(data.chain === 'local' ? 'localReceipt' : 'receipt', record);
  return record;
}

export function verifyReceiptCommitment(item: V1Receipt) {
  shapeReceipt(field(item, 'chain') === 'local' ? 'localReceipt' : 'receipt', item, 'DECODED_SHAPE');
  verifyReceiptText(item);
  check(item.hash === receiptHash(item), 'RECEIPT_CHAIN');
}

type ReceiptPosition = Pick<V1Receipt, 'hash' | 'index'>;
export function verifyReceiptLink(item: Pick<V1Receipt, 'index' | 'previous'>, previous?: ReceiptPosition) {
  check(item.index === (previous?.index ?? 0) + 1 && item.previous === (previous?.hash ?? null), 'RECEIPT_CHAIN');
}

// Verifies one (origin, chain) from index 1 and a null predecessor.
export function verifyReceiptChain(origin: Id, chain: V1Chain, records: readonly V1Receipt[]):
  (Omit<SyncReceiptHead, 'chain'> & { chain: V1Chain }) | null {
  let previous: ReceiptPosition | undefined;
  for (const receipt of records) {
    check(receipt.origin === origin && receipt.chain === chain, 'RECEIPT_CHAIN');
    verifyReceiptCommitment(receipt);
    verifyReceiptLink(receipt, previous);
    previous = receipt;
  }
  return previous ? { install: origin, chain, index: previous.index, hash: previous.hash } : null;
}

// Any bleib-sync/1 operation: only purge and receipt-redact carry redactions.
type RedactionSource = { type: string; memory?: Id; receipts?: Id[]; time?: number; [field: string]: unknown };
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

// Verifies each v1 commitment and applies owner redaction or purge, including on the local chain.
export function projectLocalV1Receipts(receipts: readonly V1Receipt[], ops: readonly RedactionSource[]) {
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
