import { sha256 } from './primitives.js';
import type { ChoiceHistory, MemoryCategory, SharingChoice } from './memory-assistance.js';
import type { BrowserSite } from './browser-memory.js';
import type { RuleMeta } from './working-rules.js';
export { equal, secret, sha256 } from './primitives.js';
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
  browserAutomatic?: boolean;
  // Account Resume checkpoint. Older wallets also advanced it on each confirmed send.
  browserSendCheckpoint?: string;
  // Receipt chain head when the owner last resumed automatic additions for a paused site.
  browserAutomaticResume?: string;
  memoryChoices?: Partial<Record<MemoryCategory, ChoiceHistory>>;
  memoryDefaults?: Partial<Record<MemoryCategory, SharingChoice>>;
  introduced?: { destination: string; time: string };
  // Categories bleib has offered to add by itself in this AI account after the third Add: offered once, ever.
  /** @deprecated Retained for wallets and backups created before chat offers were removed. */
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
type SkippedFact = { entry: EntryRef; reason: 'unsafe_fact' | 'fact_limit' };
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
export interface Receipt {
  receipt_id: string;
  chain?: 'device' | 'server';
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
  working_rules?: { tool: string; project?: string; count: number };
  destination_host?: string;
  outbound_digest?: string;
  decisions?: { kind: Kind; grant_id: string; mode: 'once' | 'always' | 'automatic'; decided_at?: string }[];
  provider: string | null;
  model: string | null;
  purpose: string;
  kinds: Kind[];
  grant_id: string;
  grant_ids: string[];
  content: string;
  content_digest: string;
  sensitive_kinds?: Kind[];
  not_shared_kinds?: Kind[];
  skipped?: SkippedFact[];
  entries: EntryRef[];
  prev_hash: string | null;
  hash: string;
}
export type ReceiptChain = 'legacy' | 'device' | 'server';

export function receiptChain(receipt: Receipt): ReceiptChain {
  return receipt.chain ?? 'legacy';
}

export function validReceiptChain(receipts: readonly Receipt[], chain: NonNullable<Receipt['chain']>,
  previous: string | null = null, known?: ReadonlyMap<string, Receipt>) {
  const seen = new Set<string>();
  for (const { hash, ...body } of receipts) {
    const matchesChain = body.chain === chain || (chain === 'device' && body.chain === undefined);
    if (!matchesChain || known?.has(body.receipt_id) || seen.has(body.receipt_id) || body.prev_hash !== previous ||
        sha256(canonical(body)) !== hash || sha256(body.content) !== body.content_digest) return false;
    seen.add(body.receipt_id);
    previous = hash;
  }
  return true;
}

// A composer receipt is unconfirmed until bleib's text is in the draft, then unsent until the message is seen to go;
// `sent_entries` lists the entries still in a message from which some were removed.
export type ActivityReceipt = Receipt & { insertion?: 'unconfirmed' | 'unsent' | 'sent' | 'removed'; sent_entries?: number[]; removed_entries?: number[] };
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

export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter(key => record[key] !== undefined)
    .map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
}

export interface MemoryChange {
  id: string;
  time: string;
  action: 'saved' | 'superseded' | 'undo';
  entry: { id: string; version: number };
  previous?: { id: string; version: number };
  review?: true;
}
