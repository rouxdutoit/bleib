import { canonical, sha256 } from './primitives.js';
import {
  receiptValue, SyncError, verifyReceiptCommitment, verifyReceiptLink, type LocalReceiptKind, type ReceiptDraft,
  type V1Chain, type V1Receipt as V1Record,
} from './receipt-v1.js';
import type { ChoiceHistory, MemoryCategory, SharingChoice } from './memory-assistance.js';
import type { BrowserSite } from './browser-memory.js';
import type { RuleMeta } from './working-rules.js';
export { canonical, equal, secret, sha256 } from './primitives.js';
import type { Ask, Proposed } from './request-schema.js';
export type { Ask, Proposed } from './request-schema.js';

export const kinds = [
  'identity', 'contact', 'preferences', 'work', 'education', 'location', 'schedule',
  'activities', 'health', 'finances', 'relationships', 'credentials', 'private', 'working-rules',
] as const;
export type Kind = (typeof kinds)[number];
// Private by default: these kinds always ask before an AI sees them. A home city or a job is an everyday fact;
// the person can still mark any memory Private. Identity is Private by its words, not its kind: a
// birthday, an ID or pronouns are (memory-topics.ts), "My name is Mika." isn't.
export const sensitiveKind = (kind: Kind) =>
  ['health', 'finances', 'relationships', 'contact', 'credentials', 'private'].includes(kind);

export type ProxyProtocol = 'openai' | 'anthropic';
export type Destination = {
  value: string; provider: string | null; model: string | null;
  proxy?: { protocol: ProxyProtocol; origin: string };
};
export interface ObservedDestination {
  protocol: ProxyProtocol; origin: string; provider: string; model: string; hosted: boolean;
}

export function destination(value: string, model?: string): Destination {
  if (model !== undefined && (!model.trim() || model.length > 100 || /[\p{Cc}\p{Cf}]/u.test(model))) {
    throw new UserError('Enter a model name of 1 to 100 characters.');
  }
  if (value === 'local') return { value, provider: null, model: model?.trim() ?? null };
  const match = /^(provider|third-party):([^\p{Cc}\p{Cf}]{1,100})$/u.exec(value);
  const provider = match?.[2]?.trim();
  if (!provider) throw new UserError('Use local, provider:<name> or third-party:<name>.');
  return { value: `${match?.[1]}:${provider}`, provider, model: model?.trim() ?? null };
}

export const captureSlots = ['seat', 'tea', 'residence'] as const;
export type CaptureSlot = (typeof captureSlots)[number];

interface EntryRef { id: string; version: number }
export interface Entry extends EntryRef {
  ownerOnly?: boolean;
  sharing?: Record<string, SharingChoice>;
  category?: 'food' | 'travel';
  reviewedAt?: number;
  addedAt?: number;
  alwaysAdd?: true;
  file: string;
  digest: string;
  title: string;
  kind: Kind;
  sensitive: boolean;
  sourceId?: string;
  slot?: string;
  captureSlot?: CaptureSlot;
  supersededBy?: string;
  automaticCapture?: true;
  captureAgentId?: string;
  providerScope?: BrowserSite;
  workingRule?: RuleMeta;
  // The stable logical memory ID. A local memory needs none: its ID is the first saved entry's (logicalMemoryIds).
  // A memory applied from sync carries the ID it has in the vault.
  syncWithdrawn?: boolean;
  memoryId?: string;
}

export interface Pairing {
  id: string;
  name: string;
  destination: Destination;
  codeHash: string;
  expires: number;
  used: boolean;
  browser?: true;
}
export interface Agent {
  id: string;
  name: string;
  destination: Destination;
  credentialHash: string;
  revoked: boolean;
  browserSite?: BrowserSite;
  browserCredentialVersion?: 2;
  mcpKey?: string;
  mcpRuleHook?: true;
  mcpFileSync?: string;
  browserConsentWithdrawn?: true;
  browserRecipientUnknown?: true;
  memoryChoices?: Partial<Record<MemoryCategory, ChoiceHistory>>;
  memoryDefaults?: Partial<Record<MemoryCategory, SharingChoice>>;
  introduced?: { destination: string; time: string };
  // Categories bleib has offered to add by itself in this AI account after the third Add: offered once, ever.
  alwaysOffered?: MemoryCategory[];
}
export interface Scope { agentId: string; kind: Kind; destination: string; purpose?: string }
export interface Grant extends Scope {
  id: string;
  duration: 'once' | 'always' | 'automatic' | 'denied';
  sensitive: boolean;
  lastUsed: number;
  decidedAt?: string;
  revoked: boolean;
  withdrawn?: true;
  consumePreview?: { request: string; fingerprint: string; expires: number };
}
export type SkippedFact = { entry: EntryRef; reason: 'unsafe_fact' | 'fact_limit' };
export interface Preview {
  skipped?: SkippedFact[];
  content: string;
  // A browser draft line's memories, one stored sentence each, in `entries` order (browser-memory.ts).
  facts?: string[];
  entries: EntryRef[];
  sensitiveKinds: Kind[];
  releasedKinds: Kind[];
}
export interface Approval extends Preview {
  id: string;
  agentId: string;
  agentName: string;
  destination: Destination;
  ask: Ask;
  ownerTask?: string;
  browserSuggestion?: true;
  browserScoped?: true;
  mcp?: true;
  workingRules?: { projects: string[]; project?: string; mode: 'session' | 'sync' | 'remove' };
  needed: Kind[];
  request: string;
  fingerprint: string;
  expires: number;
  decided: boolean;
}
export interface Proposal extends Proposed {
  id: string; agent: string; agentId?: string; time: string;
  pastedFrom?: 'ChatGPT' | 'Claude' | 'Gemini';
  exportSource?: 'memory' | 'chat';
  importId?: string;
  observedAt?: number;
  importHistory?: { content: string; source: 'memory' | 'chat'; observedAt?: number }[];
  browserCapture?: true;
  status?: 'saved' | 'dismissed';
}
interface ReceiptFields {
  receipt_id: string;
  time: string;
  agent: string;
  agent_id: string;
  destination: string;
  destination_basis: 'declared' | 'observed';
  browser_site?: BrowserSite;
  browser_account_hint?: string;
  // 'tap': a Private detail the person shared with their own tap on the chat's ask.
  browser_share_mode?: 'automatic' | 'tap';
  browser_write?: 'acknowledge';
  destination_host?: string;
  decisions?: { kind: Kind; grant_id: string; mode: 'once' | 'always' | 'automatic'; decided_at?: string }[];
  provider: string | null;
  model: string | null;
  kinds: Kind[];
  grant_id: string;
  grant_ids: string[];
  sensitive_kinds?: Kind[];
  not_shared_kinds?: Kind[];
  skipped?: SkippedFact[];
  entries: EntryRef[];
  prev_hash: string | null;
  hash: string;
}
// A receipt on a release chain: device (or legacy, with no chain) and server. Its hash covers the text.
export interface ReleaseReceipt extends ReceiptFields {
  chain?: 'device' | 'server';
  working_rules?: { tool: string; project?: string; count: number };
  outbound_digest?: string;
  purpose: string;
  content: string;
  content_digest: string;
}
// A bleib-sync/1 v1 receipt in the wallet's field names. origin is the creating install, index its position on the
// (origin, chain) chain, and every free-text digest is salted with the record's one salt. A purge or owner redaction
// removes salt, content, purpose and the working-rules project; the digests and the hash stay. Entry IDs are stable
// logical memory IDs.
export interface V1Receipt extends ReceiptFields {
  chain: V1Chain;
  origin: string;
  index: number;
  salt?: string;
  working_rules?: { tool: string; count: number; project?: string; project_digest?: string };
  outbound_digest?: string;
  purpose?: string;
  purpose_digest: string;
  content?: string;
  content_digest: string;
}
export type Receipt = ReleaseReceipt | V1Receipt;
export type ReceiptChain = 'legacy' | 'device' | 'server' | V1Chain;
export type { V1Chain } from './receipt-v1.js';
export type V1Head = { index: number; hash: string };

export const v1Chains: readonly V1Chain[] = ['everyday', 'private', 'local'];
export const isV1Receipt = (receipt: Receipt): receipt is V1Receipt => v1Chains.includes(receipt.chain as V1Chain);

export function receiptChain(receipt: Receipt): ReceiptChain {
  return receipt.chain ?? 'legacy';
}

// Every wallet field a v1 receipt may carry. Anything else would sit outside the record hash, so it fails.
const v1Fields = new Set(['receipt_id', 'chain', 'origin', 'index', 'time', 'agent', 'agent_id', 'destination',
  'destination_basis', 'browser_site', 'browser_account_hint', 'browser_share_mode', 'browser_write', 'working_rules',
  'destination_host', 'outbound_digest', 'decisions', 'provider', 'model', 'purpose', 'purpose_digest', 'kinds',
  'grant_id', 'grant_ids', 'content', 'salt', 'content_digest', 'sensitive_kinds', 'not_shared_kinds', 'skipped',
  'entries', 'prev_hash', 'hash']);
const v1RuleFields = new Set(['tool', 'count', 'project', 'project_digest']);

const given = <K extends string, T>(key: K, value: T | undefined) =>
  (value === undefined ? {} : { [key]: value }) as Partial<Record<K, T>>;
const isoTime = (ms: number) => new Date(ms).toISOString();

// The bleib-sync/1 record for a wallet v1 receipt: the fields the record hash and the sync schema cover.
export function v1Record(receipt: V1Receipt): V1Record {
  if (Object.keys(receipt).some(key => !v1Fields.has(key)) ||
      Object.keys(receipt.working_rules ?? {}).some(key => !v1RuleFields.has(key))) throw new SyncError('DECODED_SHAPE');
  const time = Date.parse(receipt.time);
  if (!Number.isSafeInteger(time) || time < 0 || isoTime(time) !== receipt.time) throw new SyncError('DECODED_SHAPE');
  const rules = receipt.working_rules;
  return {
    origin: receipt.origin, chain: receipt.chain, receiptId: receipt.receipt_id, previous: receipt.prev_hash,
    index: receipt.index, time, agent: receipt.agent, agentId: receipt.agent_id, destination: receipt.destination,
    destinationBasis: receipt.destination_basis, ...given('browserSite', receipt.browser_site),
    ...given('browserAccountHint', receipt.browser_account_hint), ...given('browserShareMode', receipt.browser_share_mode),
    ...given('browserWrite', receipt.browser_write), ...given('destinationHost', receipt.destination_host),
    ...given('outboundDigest', receipt.outbound_digest), ...given('decisions', receipt.decisions),
    provider: receipt.provider, model: receipt.model, ...given('purpose', receipt.purpose), kinds: receipt.kinds,
    grantId: receipt.grant_id, grantIds: receipt.grant_ids, ...given('content', receipt.content),
    ...given('salt', receipt.salt), contentDigest: receipt.content_digest, purposeDigest: receipt.purpose_digest,
    ...given('sensitiveKinds', receipt.sensitive_kinds), ...given('notSharedKinds', receipt.not_shared_kinds),
    ...given('skipped', receipt.skipped), entries: receipt.entries, hash: receipt.hash,
    ...(rules === undefined ? {} : { workingRules: { tool: rules.tool, count: rules.count,
      ...given('project', rules.project), ...given('projectDigest', rules.project_digest) } }),
  } as V1Record;
}

// The wallet form of a bleib-sync/1 v1 record, for a receipt created here or applied from sync.
export function walletV1Receipt(record: V1Record): V1Receipt {
  const rules = record.workingRules;
  return {
    receipt_id: record.receiptId, chain: record.chain, origin: record.origin, index: record.index,
    time: isoTime(record.time), agent: record.agent, agent_id: record.agentId, destination: record.destination,
    destination_basis: record.destinationBasis, ...given('browser_site', record.browserSite as BrowserSite | undefined),
    ...given('browser_account_hint', record.browserAccountHint), ...given('browser_share_mode', record.browserShareMode),
    ...given('browser_write', record.browserWrite),
    ...(rules === undefined ? {} : { working_rules: { tool: rules.tool, count: rules.count,
      ...given('project', rules.project), ...given('project_digest', rules.projectDigest) } }),
    ...given('destination_host', record.destinationHost), ...given('outbound_digest', record.outboundDigest),
    ...given('decisions', record.decisions as ReceiptFields['decisions']), provider: record.provider, model: record.model,
    ...given('purpose', record.purpose), purpose_digest: record.purposeDigest, kinds: record.kinds as Kind[],
    grant_id: record.grantId, grant_ids: record.grantIds, ...given('content', record.content), ...given('salt', record.salt),
    content_digest: record.contentDigest, ...given('sensitive_kinds', record.sensitiveKinds as Kind[] | undefined),
    ...given('not_shared_kinds', record.notSharedKinds as Kind[] | undefined), ...given('skipped', record.skipped),
    entries: record.entries, prev_hash: record.previous, hash: record.hash,
  };
}

export type ChainInput = {
  working_rules?: unknown; kinds: readonly Kind[]; sensitive_kinds?: readonly Kind[];
  browser_share_mode?: 'automatic' | 'tap'; includesPrivate: boolean; privateKinds: ReadonlySet<Kind>;
};
// The chain is chosen once, at creation: local for working rules, then private for a Private entry, a sensitive or
// Private kind or a tap, then everyday (bleib-sync/1, Receipt chains and redaction).
export function chooseReceiptChain(input: ChainInput): V1Chain {
  if (input.working_rules !== undefined || input.kinds.includes('working-rules')) return 'local';
  return input.includesPrivate || input.browser_share_mode === 'tap' ||
    [...input.kinds, ...(input.sensitive_kinds ?? [])].some(kind => sensitiveKind(kind) || input.privateKinds.has(kind))
    ? 'private' : 'everyday';
}

export type V1ReceiptInput = Omit<ReleaseReceipt, 'chain' | 'working_rules' | 'outbound_digest' | 'content_digest' |
  'prev_hash' | 'hash'> & {
  chain: V1Chain; origin: string; previous: V1Head | null;
  working_rules?: { tool: string; count: number; project?: string };
  // The observing path's lowercase SHA-256 hex of the sent payload; only its salted digest is stored.
  observed_outbound_hex?: string;
};

// A v1 set of kinds: sorted by UTF-16 code units without repeats, and without working rules off the local chain.
const kindSet = (values: readonly Kind[] | undefined, chain: V1Chain) => values &&
  [...new Set(values)].filter(kind => chain === 'local' || kind !== 'working-rules').sort();

// Creates a v1 receipt with one fresh salt for every free-text digest. No unsalted digest of free text remains.
export function createV1Receipt(input: V1ReceiptInput, salt?: string): V1Receipt {
  const { chain, previous } = input;
  const time = Date.parse(input.time);
  const decisions = input.decisions?.map(({ decided_at, ...decision }) => ({ ...decision, ...given('decided_at', decided_at) }));
  const draft = {
    origin: input.origin, chain, receiptId: input.receipt_id, previous: previous?.hash ?? null,
    index: (previous?.index ?? 0) + 1, time, agent: input.agent, agentId: input.agent_id, destination: input.destination,
    destinationBasis: input.destination_basis, ...given('browserSite', input.browser_site),
    ...given('browserAccountHint', input.browser_account_hint), ...given('browserShareMode', input.browser_share_mode),
    ...given('browserWrite', input.browser_write), ...given('destinationHost', input.destination_host),
    ...given('observedOutboundHex', input.observed_outbound_hex), ...given('decisions', decisions),
    provider: input.provider, model: input.model, purpose: input.purpose, kinds: kindSet(input.kinds, chain),
    grantId: input.grant_id, grantIds: input.grant_ids, content: input.content,
    ...given('sensitiveKinds', kindSet(input.sensitive_kinds, chain)),
    ...given('notSharedKinds', kindSet(input.not_shared_kinds, chain)), ...given('skipped', input.skipped),
    entries: input.entries, ...given('workingRules', input.working_rules),
  } as ReceiptDraft;
  const receipt = walletV1Receipt(salt === undefined ? receiptValue(draft) : receiptValue(draft, salt));
  if (receipt.time !== input.time) throw new UserError('A receipt time must be a UTC ISO time.');
  return receipt;
}

export type { LocalReceiptKind };

// Whether a receipt released text. A redacted v1 receipt no longer holds its text, so its released kinds answer.
export const releasedText = (receipt: Receipt) =>
  receipt.content !== undefined ? receipt.content.length > 0 : receipt.grant_id !== 'nothing-released';

// Resolves each wallet entry ID to its stable logical memory ID: an entry's own memoryId, else the ID of the first
// saved entry of its edit history. Merged histories follow the predecessor with the lowest ID.
export function logicalMemoryIds(entries: ReadonlyMap<string, Entry>) {
  const predecessors = new Map<string, string>();
  for (const { id, supersededBy } of [...entries.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    if (supersededBy && !predecessors.has(supersededBy)) predecessors.set(supersededBy, id);
  }
  return (id: string) => {
    const seen = new Set<string>();
    let current = id;
    for (;;) {
      const memoryId = entries.get(current)?.memoryId;
      if (memoryId) return memoryId;
      const previous = predecessors.get(current);
      if (previous === undefined || seen.has(previous)) return current;
      seen.add(current);
      current = previous;
    }
  };
}

type Known = ReadonlyMap<string, Receipt>;
export function validReceiptChain(receipts: readonly Receipt[], chain: 'legacy' | 'device' | 'server', previous?: string | null,
  known?: Known): boolean;
export function validReceiptChain(receipts: readonly Receipt[], chain: V1Chain, previous?: V1Head | null, known?: Known,
  origin?: string): boolean;
// Picks the rule per chain: release chains (device, legacy as device, server) verify byte for byte under the release
// rule; one v1 (origin, chain) verifies under the bleib-sync/1 v1 rule, continuing from its head.
export function validReceiptChain(receipts: readonly Receipt[], chain: ReceiptChain,
  previous: string | V1Head | null = null, known?: Known, origin = receipts[0] && isV1Receipt(receipts[0]) ? receipts[0].origin : undefined) {
  if (v1Chains.includes(chain as V1Chain)) {
    let position = previous !== null && typeof previous === 'object' ? previous : undefined;
    if (typeof previous === 'string') return false;
    const seen = new Set<string>();
    for (const receipt of receipts) {
      if (!isV1Receipt(receipt) || receipt.chain !== chain || receipt.origin !== origin ||
          known?.has(receipt.receipt_id) || seen.has(receipt.receipt_id)) return false;
      try {
        const record = v1Record(receipt);
        verifyReceiptCommitment(record);
        verifyReceiptLink(record, position);
      } catch (error) {
        if (error instanceof SyncError) return false;
        throw error;
      }
      seen.add(receipt.receipt_id);
      position = { index: receipt.index, hash: receipt.hash };
    }
    return true;
  }
  if (typeof previous === 'object' && previous !== null) return false;
  const seen = new Set<string>();
  for (const receipt of receipts) {
    if (isV1Receipt(receipt)) return false;
    const { hash, ...body } = receipt;
    const matchesChain = receiptChain(receipt) === chain || (chain === 'device' && body.chain === undefined);
    if (!matchesChain || known?.has(body.receipt_id) || seen.has(body.receipt_id) || body.prev_hash !== previous ||
        sha256(canonical(body)) !== hash || sha256(body.content) !== body.content_digest) return false;
    seen.add(body.receipt_id);
    previous = hash;
  }
  return true;
}

// A composer receipt is unconfirmed until bleib's text is in the draft, then unsent until the message is seen to go;
// `sent_entries` lists the entries still in a message from which some were removed.
export type ReceiptActivity = Receipt & {
  insertion?: 'unconfirmed' | 'unsent' | 'sent'; sent_entries?: number[];
  // Local display information; only known v1 entry kinds have a value at their position.
  entry_kinds?: (Kind | null)[];
  // A v1 receipt whose text was removed is "redacted", not a failure; a pre-sync receipt carries the purge notice.
  redaction?: { status: 'redacted'; reason?: 'purge' | 'owner'; at: string | null }; notice?: string;
};
// Extension display surfaces consume strings. Redacted placeholders are added only to their display rows.
export type ActivityReceipt = ReceiptActivity & { content: string; purpose: string };
export function displayActivityReceipt(receipt: ReceiptActivity): ActivityReceipt {
  return { ...receipt, content: receipt.content ?? '', purpose: receipt.purpose ?? '' };
}

export function activityEntryKind(receipt: ReceiptActivity, index: number): Kind | undefined {
  return isV1Receipt(receipt)
    ? receipt.entry_kinds?.[index] ?? (receipt.kinds.length === 1 ? receipt.kinds[0] : undefined)
    : receipt.kinds[index];
}

export function activityKinds(receipt: ReceiptActivity): readonly Kind[] {
  return receipt.sent_entries
    ? [...new Set(receipt.sent_entries.flatMap(index => activityEntryKind(receipt, index) ?? []))]
    : receipt.kinds;
}

export type ToolReply =
  | { state: 'locked' | 'denied' | 'unavailable' }
  | { state: 'no_match'; constraints?: string[]; ruleOffer?: true }
  | { state: 'ready'; agent: string; destination: string; kinds: readonly Kind[] }
  | { state: 'approval_required'; grant_request_id: string; fresh?: boolean }
  | { state: 'released'; receipt_id: string; content: string; constraints?: string[]; skill?: string }
  | { state: 'proxy_ready'; reference: string; constraints?: string[] }
  | { state: 'proposal_pending'; proposal_id: string };

export class UserError extends Error {}
export const credentialPattern = /^[A-Za-z0-9_-]{43}$/;
export const normalize = (s: string) => s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

export interface MemoryChange {
  id: string;
  time: string;
  action: 'saved' | 'superseded' | 'undo';
  entry: { id: string; version: number };
  previous?: { id: string; version: number };
}
