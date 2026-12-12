/* SPDX-License-Identifier: Apache-2.0 */
// Wire and state types for bleib-sync/1, from the reviewed protocol interfaces.

export type Protocol = 'bleib-sync/1';
export type Suite = 'bleib-sync-suite/1';
export type Id = string;
export type Hex = string;
export type Base64url = string;
export type AgeRecipient = string;
export type AgeIdentity = string;
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Scope = { account: Base64url; vault: Id };
export type Version = { v: Protocol; suite: Suite };
export type Pin = { epoch: number; seq: number; head: Hex };
export type Install = { id: Id; sign: Base64url; wrap: AgeRecipient; status: 'active' | 'revoked' };
export type Roster = { installs: Install[]; recovery: Base64url; epochRecipient: AgeRecipient };
export type RosterChange = { action: 'add'; target: Install; grant: Hex; receiverAck: Base64url } | { action: 'revoke'; target: Id };

type FrameFields<T extends string> = Scope & Version & { type: T };
type JournalFields<T extends string> = FrameFields<T> & {
  epoch: number; seq: number; parent: Hex | null; author: Id;
};
type Signature = { sig: Base64url };
type BodyDigest = { bodyHash: Hex };
export type GenesisHeader = JournalFields<'genesis'> & BodyDigest & Signature & {
  initial: Roster; op: number;
};
export type CommitHeader = JournalFields<'commit'> & BodyDigest & Signature & { op: number };
export type RosterHeader = JournalFields<'roster'> & Signature & { change: RosterChange };
export type WrapperReference = { install: Id; digest: Hex };
export type TransitionHeader = JournalFields<'transition'> & Signature & {
  rotation: Id; mode: 'survivor' | 'recovery'; frozen: Pin; rosterHash: Hex;
  nextRecipient: AgeRecipient; nextRecovery: Base64url; replacement: Install | null;
  challenge: Hex | null; snapshot: Hex; wrappers: WrapperReference[];
};
export type SnapshotHeader = FrameFields<'snapshot'> & BodyDigest & Signature & {
  epoch: number; anchor: Pin; recipient: AgeRecipient; author: Id;
};
export type WrapperHeader = FrameFields<'wrapper'> & BodyDigest & {
  epoch: number; install: Id; recipient: AgeRecipient;
};
export type LinkGrantHeader = FrameFields<'link-grant'> & BodyDigest & Signature & { transcript: LinkTranscript; grantMac: Hex };
export type JournalHeader = GenesisHeader | CommitHeader | RosterHeader | TransitionHeader;
export type Header = JournalHeader | SnapshotHeader | WrapperHeader | LinkGrantHeader;
export type Envelope<T extends Header = Header> = { header: T; body: Uint8Array };

export type Kind = 'identity' | 'contact' | 'preferences' | 'work' | 'education' | 'location' |
  'schedule' | 'activities' | 'health' | 'finances' | 'relationships' | 'credentials' | 'private';
export type Label = { sensitive: boolean; ownerOnly: boolean; providers: string[] | null };
type Op<T extends string> = { type: T; id: Id };
type MemoryOp<T extends string> = Op<T> & { memory: Id };
export type Revision = MemoryOp<'revision'> & {
  revision: Id; parents: Id[]; generation: Id[]; privacy: Id[]; withdrawals?: Id[]; title: string; text: string; kind: Kind; time: number;
};
export type LabelChange = (MemoryOp<'label-restrict'> | MemoryOp<'label-loosen'>) & {
  parents: Id[]; revisions: Id[]; label: Label;
};
export type PrivateKinds = Op<'private-kinds'> & { parents: Id[]; kinds: Kind[] };
export type PrivateSync = Op<'private-sync'> & { parents: Id[]; enabled: boolean; consent: string | null };
export type PrivateSyncState = { enabled: boolean; consent: string | null; heads: Id[] };
export type Withdraw = MemoryOp<'withdraw'> & { heads: Id[] };
// UTC milliseconds for Undo display and purge planning only.
export type Delete = MemoryOp<'delete'> & { tombstone: Id; revisions: Id[]; undoUntil: number };
export type Restore = MemoryOp<'restore'> & {
  tombstones: Id[]; revision: Id; source: Id; previous: Id[]; privacy: Id[];
};
export type Purge = MemoryOp<'purge'> & { tombstones: Id[]; time?: number };
// id is the stable logical memory UUID sealed at receipt creation.
export type ReceiptEntryRef = { id: Id; version: number };
export type ReceiptChain = 'everyday' | 'private' | 'local';
export type WalletReceiptChain = ReceiptChain | 'device' | 'server' | undefined;
export type LocalReceiptKind = Kind | 'working-rules';
export type ReceiptDecision<K extends LocalReceiptKind = Kind> = { kind: K; grant_id: string;
  mode: 'once' | 'always' | 'automatic'; decided_at?: string };
export type SkippedFact = { entry: ReceiptEntryRef; reason: 'unsafe_fact' | 'fact_limit' };
type ReceiptFields<K extends LocalReceiptKind = Kind> = {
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
export type Receipt = ReceiptFields & (ReceiptText | RedactedReceiptText) & {
  chain: Exclude<ReceiptChain, 'local'>; workingRules?: never;
};
export type LocalReceipt = ReceiptFields<LocalReceiptKind> & { chain: 'local' } & (
  (ReceiptText & { workingRules?: UnredactedWorkingRules }) |
  (RedactedReceiptText & { workingRules?: RedactedWorkingRules }));
type ReceiptDraftFields<K extends LocalReceiptKind> =
  Omit<ReceiptFields<K>, 'hash' | 'contentDigest' | 'purposeDigest' | 'outboundDigest'> &
  Pick<ReceiptText, 'content' | 'purpose'> & { observedOutboundHex?: Hex };
export type ReceiptDraft = (ReceiptDraftFields<Kind> & { chain: Receipt['chain']; workingRules?: never }) |
  (ReceiptDraftFields<LocalReceiptKind> & { chain: 'local'; workingRules?: WorkingRulesInput });
export type ReceiptAppend = Op<'receipt-append'> & { receipt: Receipt; privateSync?: Id };
export type ReceiptRedact = Op<'receipt-redact'> & { receipts: Id[]; time?: number };
export type Insert = Op<'insert'> & { receipt: Id; privateSync?: Id };
export type Send = Op<'send'> & { receipt: Id; insertion: Id; kept: number[] | null; privateSync?: Id };
export type Operation = Revision | LabelChange | PrivateKinds | PrivateSync | Withdraw |
  Delete | Restore | Purge | ReceiptAppend | ReceiptRedact | Insert | Send;
export type Payload = { context: Hex; ops: Operation[]; mac: Hex };
export type ScrubbedRevision = Omit<Revision, 'title' | 'text' | 'kind' | 'time'>;
export type ScrubbedLabel = Omit<LabelChange, 'label'>;
export type LedgerItem = { op: Operation | ScrubbedRevision | ScrubbedLabel; author: Id; digest: Hex };
export type Accepted = { install: Id; op: number; request: Hex; result: Pin };
export type Counter = Omit<Accepted, 'request'>;
export type ProjectedRevision = { id: Id; title: string; text: string; kind: Kind; time: number };
export type MemoryStatus = 'active' | 'conflict' | 'deleted' | 'purged' | 'review' | 'withdrawn';
export type MemoryProjection = {
  memory: Id; status: MemoryStatus; heads: Id[];
  suppressed: Id[]; tombstones: Id[]; activeTombstones: Id[]; label: Label; history: ProjectedRevision[]; withdrawals: Id[]; withdrawnHeads: Id[];
};
export type Redaction = { reason: 'purge' | 'owner'; time: number | null };
export type Activity = {
  receipt: Receipt; insertion: 'unconfirmed' | 'unsent' | 'sent' | null; kept: number[] | null; redaction: Redaction | null;
};
export type PreSyncPurgeNotice = 'from before sync; the text stays on this device';
export type ReceiptHead = { install: Id; chain: Exclude<ReceiptChain, 'local'>; index: number; hash: Hex };
export type Projection = { memories: MemoryProjection[]; privateKinds: Kind[]; privateSync: PrivateSyncState; activity: Activity[]; receiptHeads: ReceiptHead[] };
export type Checkpoint = { context: Hex; ledger: LedgerItem[]; projection: Projection; accepted: Accepted[]; mac: Hex };
export type ContinuityProof = { start: Pin; end: Pin; headers: JournalHeader[] };
export type WrapperClear = { context: Hex; identity: AgeIdentity };
export type LinkNameBox = { nonce: Base64url; box: Base64url };
export type LinkRequest = Scope & Version & {
  locator: Hex; receiver: Install; expires: number; receiverName: LinkNameBox; consumeVerifier: Hex; requestMac: Hex;
};
// Canonical user display is grouped Crockford base32 with a modulo-37 check symbol.
export type LinkCode = string;
export type LinkTranscript = {
  request: LinkRequest; anchor: Pin; rosterHash: Hex; author: Id; approverKey: Base64url; recipient: AgeRecipient;
};
export type LinkClear = WrapperClear & { approverName: string };
export type LinkConsume = { locator: Hex; grant: Hex; consumeMac: Hex; proof: Base64url };
export type Kit = Scope & Version & { anchor: Pin; recipient: AgeRecipient; recovery: Base64url; seed: Base64url };
export type Challenge = Scope & Version & {
  epoch: number; nonce: Base64url; anchor: Pin; replacement: Install; expires: number;
};
export type RecoveryProof = { challenge: Challenge; sig: Base64url };
export type EraseRequest = FrameFields<'erase'> & Signature & { anchor: Pin; author: Id };
export type RelayCredential = { install: Id; epoch: number };
export type HeadResponse = Scope & Version & { pin: Pin; minimum: Protocol; snapshot: Hex | null; frozen: boolean };
export type PageRequest = { after: number; limit: number };
export type JournalState = {
  scope: Scope; genesisKey: Base64url; pin: Pin | null; roster: Roster | null; frozen: boolean;
  seen: Id[]; seenSign: Base64url[]; seenWrap: AgeRecipient[]; seenRecovery: Base64url[];
  seenRecipient: AgeRecipient[]; ledger: LedgerItem[]; accepted: Accepted[]; counters: Counter[]; complete: boolean;
};
export type Repair = 'LOWER_HEAD' | 'FORK' | 'CONTINUITY' | 'UNAUTH_EPOCH' | 'PERSISTENT_GAP';
export type ErrorCode = Repair | 'ACCOUNT' | 'BASE64' | 'CANONICAL' | 'CAUSAL' | 'CHECKPOINT' | 'COUNTER' |
  'COUNTER_REUSED' | 'DECODED_SHAPE' | 'DECRYPT' | 'DIGEST' | 'EPOCH' | 'ERASED' | 'FRAME' | 'FROZEN' |
  'GENERATION' | 'GENESIS' | 'HEADER_LIMIT' | 'HYBRID' | 'IDENTITY' | 'INSTALL_REUSE' | 'KEY_REUSE' | 'KIT' |
  'LABEL_DIRECTION' | 'LINK_CODE' | 'LINK_CONSUMED' | 'LINK_EXPIRED' | 'LINK_MISMATCH' | 'LINK_UNKNOWN' | 'MAC' | 'MEMBER' | 'OP_COLLISION' |
  'OPS_LIMIT' | 'OWNER_AUTH' | 'PAGE_LIMIT' | 'PARENT' | 'PAYLOAD_LIMIT' | 'PRIVATE_SYNC_OFF' | 'PRUNED' | 'RECEIPT_ACK' | 'RECEIPT_CHAIN' |
  'PURGE_EARLY' | 'RECIPIENT' | 'RECIPIENT_MISMATCH' | 'RECOVERY_ANCHOR' | 'RECOVERY_CHALLENGE' | 'RECOVERY_EXPIRED' | 'RECOVERY_KEY' |
  'REVOKED' | 'ROSTER_DIGEST' | 'ROSTER_LIMIT' | 'ROTATION_REUSED' | 'ROTATION_STAGE' | 'SEQ_GAP' |
  'SHAPE' | 'SIGNATURE' | 'SNAPSHOT_UNCONFIRMED' | 'STALE_HEAD' | 'TRANSITION' | 'UNKNOWN_SUITE' |
  'UPDATE_REQUIRED' | 'VAULT' | 'WRAPPER_SET' | 'WRAPPER_TARGET';
