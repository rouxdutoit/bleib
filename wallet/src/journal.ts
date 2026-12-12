import { backupEntryRestrictions } from './backup-merge.js';
import * as z from 'zod';
import { createBackup, openBackup, unverifiedBackup } from './backup.js';
import { backupVersion, parseBackup, validKept, type BackupContents, type SentBrowserReceipt } from './backup-records.js';
import {
  canonical, equal, isV1Receipt, logicalMemoryIds, sha256, UserError, v1Record, validReceiptChain, walletV1Receipt,
  type V1Chain, type V1Head, type V1Receipt,
} from './domain.js';
import { authenticate, base64url, journalKey, macHex, randomUUID } from './primitives.js';
import { verifyReceiptCommitment, withoutReceiptText } from './receipt-v1.js';
import type { Rule } from './policy.js';
import type { PickerLearning } from './picker-learning.js';
import type { LearningRecord } from './rule-learning.js';
import type { Agent, Approval, Entry, Grant, Pairing, Proposal, Receipt, MemoryChange, Kind } from './domain.js';

export interface Change {
  rules?: Rule[];
  removedRules?: string[];
  destinationBlocks?: { agentId: string; time: string }[];
  clearedDestinationBlocks?: string[];
  agents?: Agent[];
  pairings?: Pairing[];
  entries?: Entry[];
  removedEntries?: string[];
  // A timed Undo record. Since the receipt seam each one names its durable D5 tombstone.
  deletions?: { id: string; expires: number; tombstone?: string }[];
  grants?: Grant[];
  approvals?: Approval[];
  proposals?: Proposal[];
  removedProposals?: string[];
  proposalEntries?: { proposalId: string; entryId: string }[];
  receipts?: Receipt[];
  serverReceipts?: Receipt[];
  insertedBrowserReceipts?: string[];
  // A composer receipt whose message was seen to go; `kept` lists the receipt's entries still in it when some were removed.
  sentBrowserReceipts?: SentBrowserReceipt[];
  memoryChanges?: MemoryChange[];
  reviewShownAt?: number;
  privateKinds?: Kind[];
  pickerLearning?: PickerLearning;
  templateRulesVersion?: number;
  ruleLearning?: LearningRecord[];
  // The local install ID, written once: at the first open, or with the first record that needs it.
  installId?: string;
  // Durable D5 tombstones, the explicit restores that name them, and purges, which dominate restores. A purge names
  // the memory (as a bleib-sync/1 purge does); a compaction keeps purged tombstones only in their scrubbed form.
  tombstones?: Tombstone[];
  restores?: string[];
  restoredBackupTombstones?: string[];
  purges?: Purge[];
  purged?: PurgedTombstone[];
  uploadedPurges?: string[];
  receiptRedactions?: ReceiptRedaction[];
  // A remote apply: the verified bleib-sync/1 pin, written in the same transaction as the change it brings.
  syncPin?: SyncPin;
  syncLeft?: true;
  remote?: true;
  remoteBase?: SyncPin | null;
  ignoredRemote?: IgnoredRemote;
  // Opaque bleib-sync/1 operations waiting for upload, and the ones the relay accepted.
  outbox?: OutboxItem[];
  outboxDone?: string[];
}
export interface Tombstone {
  id: string; memory: string; entries: string[];
  // UTC milliseconds: the deleting install's Undo deadline, for display and purge planning only.
  undoUntil: number; author: string;
}
export type Purge = { memory: string; tombstones: string[]; time: number | null };
export type ReceiptRedaction = { id: string; reason: 'purge' | 'owner'; time: number | null };
export type SyncPin = { epoch: number; seq: number; head: string };
export type VerifiedCatchUpHead = { pin: SyncPin; signedTime: number | null };
type IgnoredRemote = { pin: SyncPin; entries: number; restores: number };
export type RemoteMemory = { memory: string; status: string; withdrawals: readonly string[]; history: readonly unknown[] };
const remoteFields = new Set([
  'entries', 'deletions', 'removedEntries', 'tombstones', 'restores', 'purges', 'receiptRedactions', 'privateKinds',
  'receipts', 'insertedBrowserReceipts', 'sentBrowserReceipts', 'memoryChanges',
]);
export type OutboxItem = { id: string; op: unknown };
export type TombstoneState = Tombstone & { restored: boolean };
// A purged tombstone keeps no wallet or memory ID: only digests that match a reference to it, its Undo deadline, author
// and purge time. A purged memory leaves no ID or title in the journal.
export type PurgedTombstone = Omit<Tombstone, 'memory' | 'entries'> & { memory: string; entries: string[]; time: number | null };
export const purgedDigest = (id: string) => sha256('bleib purged reference\0' + id);
export interface Transaction { sequence: number; previous: string | null; change: Change; receiptCheckpoint?: true; authorizationCheckpoint?: true }

function withPredecessors(entries: Iterable<Entry>, ids: string[]) {
  const predecessors = new Map<string, string[]>();
  for (const { id, supersededBy } of entries) {
    if (!supersededBy) continue;
    const linked = predecessors.get(supersededBy) ?? [];
    linked.push(id);
    predecessors.set(supersededBy, linked);
  }
  const chain = new Set(ids);
  for (const id of chain) {
    for (const previous of predecessors.get(id) ?? []) chain.add(previous);
  }
  return chain;
}

// Start with the purged logical memory, then walk backward through its revision history.
function purgeHistory(entries: ReadonlyMap<string, Entry>, memory: string, ids: Iterable<string>) {
  const memoryOf = logicalMemoryIds(entries);
  const own = [...entries.keys()].filter(id => memoryOf(id) === memory);
  const revisions = withPredecessors(entries.values(), own);
  // A predecessor's logical ID also fences receipt text. It cannot seed a walk to another revision.
  const references = new Set([memory, ...revisions, ...[...revisions].map(memoryOf)]);
  for (const id of ids) if (!entries.has(id)) references.add(id);
  return { revisions, references };
}

export const purgeGrace = 24 * 60 * 60 * 1000;

// bleib-sync/1 purge planning (ops.ts#planAppend): the deleting install may purge once its Undo deadline passes,
// any other install only after a further 24 hours, and never while a restore names the tombstone.
export function purgeDue(tombstone: TombstoneState, install: string | null, now: number) {
  const elapsed = now - tombstone.undoUntil;
  return !tombstone.restored && Number.isSafeInteger(now) &&
    (tombstone.author === install ? elapsed >= 0 : elapsed > purgeGrace);
}

const headKey = (origin: string, chain: V1Chain) => origin + ' ' + chain;
const redactV1 = (receipt: V1Receipt) => walletV1Receipt(withoutReceiptText(v1Record(receipt)));
const earliest = (left: number | null | undefined, right: number | null | undefined) =>
  left == null ? right ?? null : right == null ? left : Math.min(left, right);

export const receiptHeadSchema = z.object({
  count: z.number().int().nonnegative(), hash: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  authorization: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();
export type ReceiptHead = z.infer<typeof receiptHeadSchema>;

export abstract class JournalStore {
  readonly rules = new Map<string, Rule>();
  readonly destinationBlocks = new Map<string, string>();
  readonly agents = new Map<string, Agent>();
  readonly pairings = new Map<string, Pairing>();
  readonly entries = new Map<string, Entry>();
  readonly grants = new Map<string, Grant>();
  readonly approvals = new Map<string, Approval>();
  readonly proposals = new Map<string, Proposal>();
  readonly receipts = new Map<string, Receipt>();
  readonly serverReceipts = new Map<string, Receipt>();
  readonly insertedBrowserReceipts = new Set<string>();
  readonly sentBrowserReceipts = new Map<string, number[] | undefined>();
  readonly memoryChanges = new Map<string, MemoryChange>();
  reviewShownAt = 0;
  privateKinds = new Set<Kind>();
  pickerLearning: PickerLearning = {};
  templateRulesVersion = 0;
  ruleLearning: LearningRecord[] = [];
  // The hash of the last receipt recorded on any chain, which the receipt checkpoints anchor.
  lastReceipt: string | null = null;
  lastServerReceipt: string | null = null;
  installId: string | null = null;
  syncPin: SyncPin | null = null;
  readonly tombstones = new Map<string, TombstoneState>();
  lastIgnoredRemote: IgnoredRemote | undefined;
  readonly outbox = new Map<string, unknown>();
  #pendingInstall?: string;
  #syncLeft = false;
  #deviceHead: string | null = null;
  #v1Heads = new Map<string, V1Head>();
  #redactions = new Map<string, Omit<ReceiptRedaction, 'id'>>();
  #restoredBackupTombstones = new Set<string>();
  #purged = new Map<string, PurgedTombstone>();
  #uploadedPurges = new Set<string>();
  #purgedRefs = new Map<string, number | null>();
  #redactedSinceCompaction = false;
  #purgeClock?: number;
  #settleUndo = false;
  #proposalEntries = new Map<string, string>();
  #deleted = new Map<string, { entries: Entry[]; expires: number; tombstone?: string }>();
  protected sequence = 0;
  protected head: string | null = null;
  #journalKey: Uint8Array;


  protected constructor(protected identity: string, protected readonly recipient: string) {
    this.#journalKey = journalKey(identity);
  }

  abstract commit(change: Change): Promise<void>;
  abstract putEntry(entry: Omit<Entry, 'file' | 'digest'>, markdown: string): Promise<Entry>;
  abstract readEntry(entry: Entry): Promise<string>;
  abstract verifyReceipts(): Promise<{count: number; head: string | null}>;
  abstract purgeDeletions(now: number, compact?: boolean, settleUndo?: boolean): Promise<void>;
  abstract erase(home: string, passphrase: string): Promise<void>;

  protected authenticate(text: string) {
    return macHex(this.#journalKey, text);
  }

  protected transaction(change: Change, replaying = false): Transaction {
    if (!replaying) change = this.prepare(change);
    this.validateChange(change);
    return { sequence: this.sequence + 1, previous: this.head, change,
      ...(change.receipts?.length ? { receiptCheckpoint: true } : {}) };
  }

  /** The local install ID. A store without one gets one, written with the first receipt that uses it. */
  get localInstall() {
    return this.installId ?? (this.#pendingInstall ??= randomUUID());
  }

  /** Writes the local install ID if this store has none yet: at wallet creation and on an older wallet's first open. */
  async ensureInstallId() {
    if (!this.installId) await this.commit({ installId: this.localInstall });
    const unmapped = [...this.entries.values()].filter(entry => entry.memoryId === undefined);
    if (unmapped.length) await this.commit({ entries: unmapped });
    return this.installId!;
  }

  // Legacy histories resolve to their first entry ID. Persist the mapping on the next save, before a later
  // compaction can remove the predecessor that established it.
  private mappedEntries(entries: Entry[]) {
    const combined = this.revisionsIncludingDeleted();
    for (const entry of entries) {
      const known = combined.get(entry.id);
      if (known?.memoryId && entry.memoryId && known.memoryId !== entry.memoryId) {
        throw new Error('The logical memory ID cannot change');
      }
      combined.set(entry.id, { ...entry, memoryId: entry.memoryId ?? known?.memoryId });
    }
    const resolve = logicalMemoryIds(combined);
    return entries.map(entry => ({ ...entry, memoryId: resolve(entry.id) }));
  }

  private prepare(change: Change): Change {
    let prepared = change;
    if (!this.installId && change.installId === undefined && !change.remote &&
        (change.templateRulesVersion !== undefined || change.deletions?.length || change.receipts?.length || change.serverReceipts?.length)) {
      prepared = { ...prepared, installId: this.localInstall };
    }
    if (change.entries?.length) prepared = { ...prepared, entries: this.mappedEntries(change.entries) };
    if (change.remote || !change.deletions?.some(item => item.tombstone === undefined && this.entries.has(item.id))) return prepared;
    const resolve = logicalMemoryIds(this.entries);
    const tombstones: Tombstone[] = [];
    const deletions = change.deletions.map(item => {
      if (item.tombstone !== undefined || !this.entries.has(item.id)) return item;
      const tombstone = { id: randomUUID(), memory: resolve(item.id), undoUntil: item.expires, author: this.localInstall,
        entries: [...withPredecessors(this.entries.values(), [item.id])].sort() };
      tombstones.push(tombstone);
      return { ...item, tombstone: tombstone.id };
    });
    return { ...prepared, deletions, tombstones: [...prepared.tombstones ?? [], ...tombstones] };
  }

  /** IDs for the explicit restore written by Undo. An ordinary save does not restore a D5 deletion. */
  undoTombstones(entries: readonly Entry[]) {
    return [...new Set(entries.flatMap(({ id }) => {
      const tombstone = this.#deleted.get(id)?.tombstone;
      return tombstone && this.tombstones.has(tombstone) ? [tombstone] : [];
    }))];
  }

  /**
   * Commits the result of verified remote apply against the same prior pin used by the verifier. A withdrawal
   * with no history retains the stored revisions and fences disclosure, like overlayMemory in the reducer.
   */
  async applyRemote(change: Change, pin: SyncPin, base: SyncPin | null, projection: readonly RemoteMemory[] = []) {
    if (change.outbox?.length || change.outboxDone?.length) throw new Error('A remote apply writes no outbox echo');
    if (Object.keys(change).some(field => !remoteFields.has(field))) throw new Error('A remote change carries local records');
    const receipts = (change.receipts ?? []).filter(receipt => {
      if (!isV1Receipt(receipt) || receipt.chain === 'local') throw new Error('Receipt chain verification failed');
      const known = this.receipts.get(receipt.receipt_id);
      if (known) {
        try {
          if (known.hash !== receipt.hash) throw new Error('Receipt hash mismatch');
          verifyReceiptCommitment(v1Record(receipt));
        } catch {
          throw new Error('Receipt chain verification failed');
        }
      }
      return !known;
    });
    const overlay = new Map(projection.map(memory => [memory.memory, memory]));
    const memoryOf = logicalMemoryIds(this.entries);
    const entries = new Map((change.entries ?? []).map(entry => [entry.id, entry]));
    const ignored = new Set<string>();
    for (const [id, entry] of entries) {
      if (!this.purgedAt(id) && !this.purgedAt(entry.memoryId ?? memoryOf(id))) continue;
      entries.delete(id);
      ignored.add(id);
    }
    const restores = change.restores?.filter(id => !this.#purged.has(id));
    const note = { pin, entries: ignored.size, restores: (change.restores?.length ?? 0) - (restores?.length ?? 0) };
    if (overlay.size) {
      for (const entry of this.entries.values()) {
        const memory = overlay.get(memoryOf(entry.id));
        if (ignored.has(entry.id) || !memory || memory.status === 'purged') continue;
        const withdrawn = memory.withdrawals.length > 0 && memory.history.length === 0;
        const incoming = entries.get(entry.id);
        if (incoming || withdrawn !== Boolean(entry.syncWithdrawn)) {
          entries.set(entry.id, { ...(incoming ?? entry), syncWithdrawn: withdrawn });
        }
      }
      for (const [id, entry] of entries) {
        const memory = overlay.get(entry.memoryId ?? memoryOf(id));
        if (memory) entries.set(id, { ...entry, syncWithdrawn: memory.withdrawals.length > 0 && memory.history.length === 0 });
      }
    }
    const deletions = (change.deletions ?? []).filter(({ id, tombstone }) =>
      !ignored.has(id) && !this.purgedAt(id) && (tombstone === undefined || !this.#purged.has(tombstone)));
    const deleting = new Set(deletions.map(item => item.id));
    const restored = new Set(restores);
    const tombstones = change.tombstones?.filter(item => !this.#purged.has(item.id));
    for (const tombstone of tombstones ?? []) {
      if (restored.has(tombstone.id) || overlay.get(tombstone.memory)?.status !== 'deleted') continue;
      for (const entry of this.entries.values()) {
        if (entry.supersededBy || deleting.has(entry.id) || memoryOf(entry.id) !== tombstone.memory) continue;
        deletions.push({ id: entry.id, expires: tombstone.undoUntil, tombstone: tombstone.id });
        deleting.add(entry.id);
      }
    }
    const memoryChanges = change.memoryChanges?.filter(({ entry, previous }) =>
      !ignored.has(entry.id) && !this.purgedAt(entry.id) &&
      (!previous || !ignored.has(previous.id) && !this.purgedAt(previous.id)));
    await this.commit({ ...change, entries: [...entries.values()], receipts, deletions, tombstones, restores, memoryChanges,
      ...(note.entries || note.restores ? { ignoredRemote: note } : {}),
      uploadedPurges: change.purges?.flatMap(purge => purge.tombstones), syncPin: pin, remote: true, remoteBase: base });
  }

  /** The sync adapter supplies the verified head, its authenticated timestamp, and the complete projection. */
  async completeRemoteCatchUp({ pin, signedTime }: VerifiedCatchUpHead, projection: readonly RemoteMemory[]) {
    this.validateRemoteBase(pin);
    if (signedTime === null || !Number.isSafeInteger(signedTime) || signedTime <= 0) return;
    const deleted = new Set(projection.filter(item => item.status === 'deleted').map(item => item.memory));
    const purges = this.tombstonePurges(signedTime, tombstone => tombstone.author !== this.installId &&
      deleted.has(tombstone.memory) && purgeDue(tombstone, this.installId, signedTime));
    if (purges.length) await this.commit({ purges, remote: true, remoteBase: pin });
  }

  /** Persist an explicit opt-out or verified removal before the adapter stops receiving changes. */
  async leaveSync() {
    if (!this.#syncLeft) await this.commit({ syncLeft: true });
  }

  protected async settleUnlock(now: number) {
    if (this.#syncLeft) {
      const purges = this.tombstonePurges(now, tombstone => tombstone.author !== this.installId && !tombstone.restored);
      if (purges.length) await this.commit({ purges });
    }
    // Unlock starts without the previous session's local Undo tokens.
    await this.purgeDeletions(now, false, true);
  }

  /** The head of every v1 (origin, chain) this store holds, and of its release device chain. */
  receiptHeads() {
    const v1 = [...this.#v1Heads].map(([key, head]) => {
      const [origin, chain] = key.split(' ') as [string, V1Chain];
      return { origin, chain, ...head };
    }).sort((a, b) => a.origin < b.origin ? -1 : a.origin > b.origin ? 1 : a.chain < b.chain ? -1 : a.chain > b.chain ? 1 : 0);
    return { device: this.#deviceHead, v1 };
  }

  v1Head(chain: V1Chain, origin = this.localInstall): V1Head | null {
    return this.#v1Heads.get(headKey(origin, chain)) ?? null;
  }

  /** How a v1 receipt's text was removed, if it was: purge takes priority, with the earliest known time. */
  redaction(id: string) {
    return this.#redactions.get(id);
  }

  /** Whether a logical memory ID, or a wallet entry ID a purged tombstone covered, was purged here, and when. */
  purgedAt(id: string): { time: number | null } | undefined {
    const digest = purgedDigest(id);
    return this.#purgedRefs.has(digest) ? { time: this.#purgedRefs.get(digest)! } : undefined;
  }

  purgedTombstones(): readonly PurgedTombstone[] {
    return [...this.#purged.values()];
  }

  /**
   * Tombstones whose bleib-sync/1 purge this install may plan now, including ones already purged here when the session
   * ended first. A purged one keeps no memory ID: the sync ledger names its memory.
   */
  purgePlan(now: number) {
    if (this.#syncLeft) return [];
    return [...this.tombstones.values(), ...[...this.#purged.values()].map(item => ({ ...item, restored: false }))]
      .filter(item => !this.#uploadedPurges.has(item.id) && purgeDue(item, this.installId, now)).map(item => item.id);
  }

  /** Acknowledge a purge after the relay accepts it. Retries and verified relay echoes are idempotent. */
  async markPurgesUploaded(tombstones: readonly string[]) {
    const uploadedPurges = [...new Set(tombstones)].filter(id => !this.#uploadedPurges.has(id));
    if (uploadedPurges.length) await this.commit({ uploadedPurges });
  }

  /** v1 receipts this install may append to sync: its own, on a chain that syncs. Pre-sync and local receipts never do. */
  syncEligibleReceipts(privateEnabled = false) {
    if (this.#syncLeft) return [];
    return [...this.receipts.values()].filter((receipt): receipt is V1Receipt =>
      isV1Receipt(receipt) && (receipt.chain === 'everyday' || (privateEnabled && receipt.chain === 'private')) &&
      this.installId !== null && receipt.origin === this.installId);
  }

  /** Whether a redaction removed receipt text that older journal segments still hold until the next compaction. */
  get compactionNeeded() {
    return this.#redactedSinceCompaction;
  }

  protected accept(transaction: Transaction, mac: string) {
    if (transaction.sequence !== this.sequence + 1 || transaction.previous !== this.head ||
        !equal(this.mac(transaction), mac)) throw new Error('Journal authentication failed');
    this.apply(transaction, mac);
  }

  protected async restoreContents(ciphertext: Uint8Array) {
    const { entries, receipts, serverReceipts, proposals, privateKinds, rules, insertedBrowserReceipts, sentBrowserReceipts, ruleLearning,
      receiptRedactions, tombstones, restores, purged } = parseBackup(await openBackup(this.identity, ciphertext));
    const restored = [];
    for (const { entry, markdown } of entries) {
      // A restored backup cannot grant authority to a connected app.
      restored.push(await this.putEntry(backupEntryRestrictions(entry), markdown));
    }
    // A restore is a new install: restored v1 chains keep their origin and stay closed, and v2 receipts stay the local
    // pre-sync chain. Neither is ever eligible to sync from here.
    await this.commit({ installId: this.localInstall, entries: restored, receipts, serverReceipts, proposals, privateKinds,
      rules, insertedBrowserReceipts, sentBrowserReceipts, ruleLearning, tombstones, restores,
      ...(tombstones?.length && { restoredBackupTombstones: tombstones.map(item => item.id) }),
      ...(purged?.length ? { purged } : {}), ...(receiptRedactions?.length ? { receiptRedactions } : {}) });
  }

  /**
   * Shapes a stored entry for a portable backup. A store that names its files differently overrides this. The
   * restore rehearsal and the backup both see the result, and the stored entry stays as it is.
   */
  protected projectBackupEntry(entry: Entry): Entry {
    return entry;
  }

  async backup() {
    await this.verifyReceipts();
    const active = [...this.entries.values()].filter(entry => !entry.supersededBy).map(entry => entry.id);
    const history = withPredecessors(this.entries.values(), active);
    const entries = await Promise.all([...history].map(async id => {
      const entry = this.entries.get(id)!;
      const markdown = await this.readEntry(entry);
      return { entry: this.projectBackupEntry(entry), markdown };
    }));
    // Every chain goes into the backup, the local one too. RestoreRehearsal refuses any record it cannot restore.
    const data: BackupContents = { formatVersion: backupVersion, entries, receipts: [...this.receipts.values()], rules: [...this.rules.values()],
      proposals: [...this.proposals.values()].filter(proposal => !proposal.status), privateKinds: [...this.privateKinds] };
    if (this.serverReceipts.size) data.serverReceipts = [...this.serverReceipts.values()] as NonNullable<BackupContents['serverReceipts']>;
    if (this.insertedBrowserReceipts.size) data.insertedBrowserReceipts = [...this.insertedBrowserReceipts];
    if (this.sentBrowserReceipts.size) data.sentBrowserReceipts = this.sentList();
    if (this.ruleLearning.length) data.ruleLearning = this.ruleLearning;
    if (this.#redactions.size) data.receiptRedactions = [...this.#redactions].map(([id, redaction]) => ({ id, ...redaction }));
    if (this.tombstones.size) {
      data.tombstones = [...this.tombstones.values()].map(({ id, memory, entries, undoUntil, author }) =>
        ({ id, memory, entries, undoUntil, author }));
      data.restores = [...this.tombstones.values()].filter(item => item.restored).map(item => item.id);
    }
    if (this.#purged.size) data.purged = [...this.#purged.values()];
    const ciphertext = await createBackup(this.identity, this.recipient, JSON.stringify(data));
    await RestoreRehearsal.verify(this.identity, this.recipient, ciphertext, data);
    return ciphertext;
  }

  close() {
    this.identity = '';
    this.#journalKey.fill(0);
  }

  projectionProof(agentId: string, nonce: string) {
    return base64url(authenticate(this.#journalKey, `bleib projection reference\0${agentId}\0${nonce}`));
  }

  protected mac(transaction: Transaction) {
    return this.authenticate(canonical(transaction));
  }

  protected headMac(head: ReceiptHead) {
    return this.authenticate('bleib receipt checkpoint\0' + canonical(head));
  }

  /**
   * Checks that a change's receipts extend this store's receipt chains. apply() runs it on every transaction. A store
   * that persists a remote change before accepting it calls it first, so both paths use one rule.
   */
  protected validateReceipts({ receipts, serverReceipts, remote }: Change) {
    if (!receipts?.length && !serverReceipts?.length) return;
    const failed = () => new Error('Receipt chain verification failed');
    if (serverReceipts?.length && !validReceiptChain(serverReceipts, 'server', this.lastServerReceipt, this.serverReceipts)) throw failed();
    // The first v1 receipt closes the release device (or legacy) chain: it stays as the local pre-sync chain.
    let closed = this.#v1Heads.size > 0;
    const ids = new Set(this.serverReceipts.keys());
    for (const receipt of serverReceipts ?? []) {
      if (this.receipts.has(receipt.receipt_id)) throw failed();
      ids.add(receipt.receipt_id);
    }
    const release = [];
    const chains = new Map<string, V1Receipt[]>();
    for (const receipt of receipts ?? []) {
      if (ids.has(receipt.receipt_id)) throw failed();
      ids.add(receipt.receipt_id);
      if (!isV1Receipt(receipt)) {
        if (closed || remote) throw failed();
        release.push(receipt);
        continue;
      }
      closed = true;
      // Only an install itself appends to its chains, and local working-rule receipts never sync.
      if (remote && (receipt.chain === 'local' || receipt.origin === this.installId)) throw failed();
      const key = headKey(receipt.origin, receipt.chain);
      const items = chains.get(key);
      if (items) items.push(receipt);
      else chains.set(key, [receipt]);
    }
    if (release.length && !validReceiptChain(release, 'device', this.#deviceHead, this.receipts)) throw failed();
    for (const [key, items] of chains) {
      const [first] = items;
      if (!first || !validReceiptChain(items, first.chain, this.#v1Heads.get(key) ?? null, this.receipts, first.origin)) throw failed();
    }
  }

  private recordReceipts({ receipts, serverReceipts }: Change) {
    for (const receipt of receipts ?? []) {
      if (isV1Receipt(receipt)) this.#v1Heads.set(headKey(receipt.origin, receipt.chain), { index: receipt.index, hash: receipt.hash });
      else this.#deviceHead = receipt.hash;
      this.receipts.set(receipt.receipt_id, receipt);
      this.applyRedaction(receipt.receipt_id);
    }
    for (const receipt of serverReceipts ?? []) this.serverReceipts.set(receipt.receipt_id, receipt);
    this.lastReceipt = receipts?.at(-1)?.hash ?? this.lastReceipt;
    this.lastServerReceipt = serverReceipts?.at(-1)?.hash ?? this.lastServerReceipt;
  }

  // Records a redaction and removes the receipt's text if it is held here. Release receipts keep their text: their hash
  // covers it, so a purge leaves them on this device as the stated pre-sync limitation.
  private redact(id: string, reason: ReceiptRedaction['reason'], time: number | null) {
    const known = this.#redactions.get(id);
    this.#redactions.set(id, known ? { reason: known.reason === 'purge' || reason === 'purge' ? 'purge' : 'owner',
      time: earliest(known.time, time) } : { reason, time });
    this.applyRedaction(id);
  }

  private applyRedaction(id: string) {
    const receipt = this.receipts.get(id);
    if (!receipt || !isV1Receipt(receipt)) return;
    for (const { id: memory } of [...receipt.entries, ...(receipt.skipped ?? []).map(item => item.entry)]) {
      const purged = this.purgedAt(memory);
      if (!purged) continue;
      const known = this.#redactions.get(id);
      this.#redactions.set(id, { reason: 'purge', time: earliest(known?.time, purged.time) });
    }
    if (!this.#redactions.has(id) || receipt.salt === undefined) return;
    this.receipts.set(id, redactV1(receipt));
    this.#redactedSinceCompaction = true;
  }

  private revisionsIncludingDeleted() {
    const revisions = new Map(this.entries);
    for (const { entries } of this.#deleted.values()) for (const entry of entries) revisions.set(entry.id, entry);
    return revisions;
  }

  // The scrubbed form of a tombstone, for a purge at the given time.
  private scrubbed(tombstone: Tombstone, time: number | null, entries: string[]): PurgedTombstone {
    return { id: tombstone.id, memory: purgedDigest(tombstone.memory), entries,
      undoUntil: tombstone.undoUntil, author: tombstone.author, time };
  }

  private recordPurged(item: PurgedTombstone) {
    const known = this.#purged.get(item.id);
    const purged = known ? { ...known, time: earliest(known.time, item.time) } : item;
    this.#purged.set(item.id, purged);
    this.tombstones.delete(item.id);
    this.#restoredBackupTombstones.delete(item.id);
    for (const digest of [purged.memory, ...purged.entries]) {
      this.#purgedRefs.set(digest, this.#purgedRefs.has(digest) ? earliest(this.#purgedRefs.get(digest), purged.time) : purged.time);
    }
  }

  private applyTombstones(change: Change) {
    for (const tombstone of change.tombstones ?? []) {
      const known = this.tombstones.get(tombstone.id);
      if (!known && !this.#purged.has(tombstone.id)) this.tombstones.set(tombstone.id, { ...tombstone, restored: false });
    }
    for (const id of change.restoredBackupTombstones ?? []) this.#restoredBackupTombstones.add(id);
    for (const id of change.restores ?? []) {
      this.#restoredBackupTombstones.delete(id);
      // A purge dominates every restore, including one that races it.
      const tombstone = this.tombstones.get(id);
      if (tombstone) tombstone.restored = true;
    }
    for (const item of change.purged ?? []) this.recordPurged(item);
    for (const { memory, tombstones, time } of change.purges ?? []) {
      const ids = new Set(tombstones);
      const revisions = this.revisionsIncludingDeleted();
      const named = [...ids].flatMap(id => this.tombstones.get(id)?.entries ?? []);
      const history = purgeHistory(revisions, memory, named);
      const references = [...history.references].map(purgedDigest).sort();
      for (const id of history.revisions) this.markDeleted(id, 0);
      for (const tombstone of [...this.tombstones.values()]) {
        if (!history.references.has(tombstone.memory) && !ids.has(tombstone.id)) continue;
        const unknown = tombstone.entries.filter(id => !revisions.has(id)).map(purgedDigest);
        this.recordPurged(this.scrubbed(tombstone, time, [...new Set([...references, ...unknown])].sort()));
      }
      for (const id of ids) {
        const known = this.#purged.get(id);
        if (known) this.recordPurged({ ...known, time });
      }
      this.#redactedSinceCompaction = true;
    }
    if (change.purged?.length || change.purges?.length) for (const id of this.receipts.keys()) this.applyRedaction(id);
    for (const { id, reason, time } of change.receiptRedactions ?? []) this.redact(id, reason, time);
  }

  private validateRemoteBase(base: SyncPin | null | undefined) {
    if (this.#syncLeft) throw new Error('This wallet has left sync');
    if (base === undefined || canonical(base) !== canonical(this.syncPin)) throw new Error('The verified sync base has changed');
  }

  /**
   * Checks a change against this store before it is applied: its receipt chains, install ID, sync pin and tombstone
   * references. apply() runs it; a store that persists a change before applying it runs it first.
   */
  protected validateChange(change: Change) {
    this.validateReceipts(change);
    if (change.installId !== undefined && (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(change.installId) ||
        (this.installId !== null && this.installId !== change.installId))) {
      throw new Error('The install ID cannot change');
    }
    if (change.syncPin) {
      const { epoch, seq, head } = change.syncPin;
      if (!Number.isSafeInteger(epoch) || epoch < 1 || !Number.isSafeInteger(seq) || seq < 1 || typeof head !== 'string' || !/^[0-9a-f]{64}$/u.test(head) ||
          (this.syncPin && (epoch < this.syncPin.epoch || seq <= this.syncPin.seq))) throw new Error('The sync pin cannot move back');
    }
    if (change.remote) this.validateRemoteBase(change.remoteBase);
    if (this.#syncLeft && change.outbox?.length) throw new Error('This wallet has left sync');
    const named = new Map<string, Tombstone>();
    for (const tombstone of change.tombstones ?? []) {
      const known = named.get(tombstone.id) ?? this.tombstones.get(tombstone.id);
      if (known && canonical({ ...known, restored: undefined }) !== canonical(tombstone)) throw new Error('Tombstone changed');
      named.set(tombstone.id, tombstone);
    }
    const restoring = new Set(change.restores);
    const entries = new Map((change.entries ?? []).map(entry => [entry.id, entry]));
    for (const entry of entries.values()) {
      if (this.purgedAt(entry.memoryId ?? entry.id) || this.purgedAt(entry.id)) throw new Error('A purged memory cannot be restored');
      const deleted = this.#deleted.get(entry.id)?.tombstone;
      if (deleted && !restoring.has(deleted)) throw new Error('Undo must name its tombstone');
    }
    for (const id of restoring) {
      if (!named.has(id) && !this.tombstones.has(id)) throw new Error('Unknown restore tombstone');
    }
    const scrubbed = new Set(change.purged?.map(item => item.id));
    for (const id of change.uploadedPurges ?? []) {
      if (!named.has(id) && !this.tombstones.has(id) && !this.#purged.has(id) && !scrubbed.has(id)) {
        throw new Error('Unknown uploaded purge tombstone');
      }
    }
    for (const { id, expires, tombstone } of change.deletions ?? []) {
      if (tombstone === undefined) continue;
      const state = named.get(tombstone) ?? this.tombstones.get(tombstone);
      const entry = entries.get(id) ?? this.entries.get(id);
      if (!state || !entry || state.undoUntil !== expires || state.memory !== (entry.memoryId ?? logicalMemoryIds(this.entries)(id))) {
        throw new Error('Deletion does not match its tombstone');
      }
    }
    const receipts = new Map((change.receipts ?? []).map(receipt => [receipt.receipt_id, receipt]));
    for (const id of change.insertedBrowserReceipts ?? []) {
      if (!(receipts.get(id) ?? this.receipts.get(id))?.browser_write) throw new Error('Unknown composer receipt');
    }
    for (const { id, kept } of change.sentBrowserReceipts ?? []) {
      const receipt = receipts.get(id) ?? this.receipts.get(id);
      if (!receipt?.browser_write || kept && !validKept(kept, receipt.entries.length)) throw new Error('Unknown composer receipt');
    }
    for (const { memory, tombstones } of change.purges ?? []) {
      if (!tombstones.length || tombstones.some(id => this.#purged.has(id) ? this.#purged.get(id)!.memory !== purgedDigest(memory)
        : (named.get(id) ?? this.tombstones.get(id))?.memory !== memory)) throw new Error('Unknown tombstone');
    }
  }

  protected apply(transaction: Transaction, mac: string) {
    const { change } = transaction;
    this.validateChange(change);
    for (const rule of change.rules ?? []) this.rules.set(rule.id, rule);
    for (const id of change.removedRules ?? []) this.rules.delete(id);
    for (const item of change.destinationBlocks ?? []) this.destinationBlocks.set(item.agentId, item.time);
    for (const id of change.clearedDestinationBlocks ?? []) this.destinationBlocks.delete(id);
    for (const agent of change.agents ?? []) this.agents.set(agent.id, agent);
    for (const pairing of change.pairings ?? []) this.pairings.set(pairing.id, pairing);
    for (const entry of change.entries ?? []) {
      // Undo writes a new version of the head and reinstates its predecessors as they were.
      for (const previous of this.#deleted.get(entry.id)?.entries.slice(1) ?? []) this.entries.set(previous.id, previous);
      this.entries.set(entry.id, entry);
      this.#deleted.delete(entry.id);
    }
    if (change.installId !== undefined) this.installId = change.installId;
    if (change.syncPin) this.syncPin = change.syncPin;
    if (change.ignoredRemote) {
      this.lastIgnoredRemote = change.ignoredRemote;
      if (change.remote && change.ignoredRemote.entries) this.#redactedSinceCompaction = true;
    }
    for (const id of change.removedEntries ?? []) this.markDeleted(id, 0);
    for (const { id, expires, tombstone } of change.deletions ?? []) this.markDeleted(id, expires, tombstone);
    for (const item of change.outbox ?? []) this.outbox.set(item.id, item.op);
    for (const id of change.outboxDone ?? []) this.outbox.delete(id);
    if (change.syncLeft) {
      this.#syncLeft = true;
      if (this.outbox.size) this.#redactedSinceCompaction = true;
      this.outbox.clear();
    }
    for (const grant of change.grants ?? []) this.grants.set(grant.id, grant);
    for (const approval of change.approvals ?? []) this.approvals.set(approval.id, approval);
    for (const event of change.memoryChanges ?? []) this.memoryChanges.set(event.id, event);
    if (change.privateKinds) this.privateKinds = new Set(change.privateKinds);
    if (change.pickerLearning) this.pickerLearning = change.pickerLearning;
    if (change.templateRulesVersion !== undefined) this.templateRulesVersion = change.templateRulesVersion;
    if (change.ruleLearning) this.ruleLearning = change.ruleLearning;
    if (change.reviewShownAt !== undefined) this.reviewShownAt = change.reviewShownAt;
    for (const id of change.removedProposals ?? []) {
      this.proposals.delete(id);
      this.#proposalEntries.delete(id);
    }
    for (const proposal of change.proposals ?? []) {
      this.proposals.set(proposal.id, proposal);
      // Older save transactions put the new entry first and any superseded entry after it.
      if (!change.proposalEntries && proposal.status === 'saved' && change.entries?.[0]) {
        this.#proposalEntries.set(proposal.id, change.entries[0].id);
      }
    }
    for (const { proposalId, entryId } of change.proposalEntries ?? []) this.#proposalEntries.set(proposalId, entryId);
    this.recordReceipts(change);
    this.applyTombstones(change);
    for (const id of change.uploadedPurges ?? []) this.#uploadedPurges.add(id);
    for (const id of change.insertedBrowserReceipts ?? []) {
      if (!this.receipts.get(id)?.browser_write) throw new Error('Unknown composer receipt');
      this.insertedBrowserReceipts.add(id);
    }
    for (const { id, kept } of change.sentBrowserReceipts ?? []) {
      const receipt = this.receipts.get(id);
      if (!receipt?.browser_write || kept && !validKept(kept, receipt.entries.length)) throw new Error('Unknown composer receipt');
      this.sentBrowserReceipts.set(id, kept);
    }
    this.sequence = transaction.sequence;
    this.head = mac;
  }

  private sentList(): SentBrowserReceipt[] {
    return [...this.sentBrowserReceipts].map(([id, kept]) => kept ? { id, kept } : { id });
  }

  private markDeleted(id: string, expires: number, tombstone?: string) {
    if (!this.entries.has(id)) return;
    const entries = [];
    for (const member of withPredecessors(this.entries.values(), [id])) {
      entries.push(this.entries.get(member)!);
      this.entries.delete(member);
    }
    this.#deleted.set(id, { entries, expires, ...(tombstone === undefined ? {} : { tombstone }) });
  }

  protected snapshot(remove: Set<string>) {
    // Deletions purged by this compaction purge their tombstones, and every tombstone of a purged memory is kept only in
    // its scrubbed form. The snapshot holds the redacted v1 receipts, so their text leaves the disk with the old journal.
    const time = this.#purgeClock ?? Date.now();
    const purged = new Map(this.#purged);
    const refs = new Map(this.#purgedRefs);
    const revisions = this.revisionsIncludingDeleted();
    const purgeMemory = (memory: string, at: number | null, ids: string[] = []) => {
      const history = purgeHistory(revisions, memory, ids);
      const digests = [...history.references].map(purgedDigest).sort();
      for (const id of history.revisions) remove.add(id);
      for (const tombstone of this.tombstones.values()) {
        if (!history.references.has(tombstone.memory) || purged.has(tombstone.id)) continue;
        const unknown = tombstone.entries.filter(id => !revisions.has(id)).map(purgedDigest);
        const item = this.scrubbed(tombstone, at, [...new Set([...digests, ...unknown])].sort());
        purged.set(item.id, item);
        for (const digest of [item.memory, ...item.entries]) refs.set(digest, refs.has(digest) ? earliest(refs.get(digest), at) : at);
      }
    };
    for (const [id, item] of this.#deleted) {
      const tombstone = item.tombstone === undefined ? undefined : this.tombstones.get(item.tombstone);
      if (remove.has(id) && tombstone) {
        const at = this.#settleUndo && tombstone.author === this.installId ? Math.max(time, tombstone.undoUntil) : time;
        purgeMemory(tombstone.memory, at, tombstone.entries);
      }
    }
    for (const tombstone of [...this.tombstones.values()]) {
      if (refs.has(purgedDigest(tombstone.memory))) purgeMemory(tombstone.memory, refs.get(purgedDigest(tombstone.memory)) ?? null);
    }
    const pending = [...this.#deleted].filter(([id]) => !remove.has(id));
    const proposals = [...this.proposals.values()].filter(item => {
      const source = this.#proposalEntries.get(item.id);
      return item.status !== 'saved' || (source !== undefined && !remove.has(source));
    });
    const redactions = new Map(this.#redactions);
    const receipts = [...this.receipts.values()].map(receipt => {
      if (!isV1Receipt(receipt)) return receipt;
      for (const { id } of [...receipt.entries, ...(receipt.skipped ?? []).map(ref => ref.entry)]) {
        const digest = purgedDigest(id);
        if (!refs.has(digest)) continue;
        const known = redactions.get(receipt.receipt_id);
        redactions.set(receipt.receipt_id, { reason: 'purge', time: earliest(known?.time, refs.get(digest)) });
      }
      return redactions.has(receipt.receipt_id) && receipt.salt !== undefined ? redactV1(receipt) : receipt;
    });
    const tombstones = [...this.tombstones.values()].filter(item => !purged.has(item.id));
    return {
      rules: [...this.rules.values()], destinationBlocks: [...this.destinationBlocks].map(([agentId, time]) => ({ agentId, time })),
      entries: [...this.entries.values()].filter(entry => !remove.has(entry.id))
        .concat(pending.flatMap(([, item]) => item.entries.filter(entry => !remove.has(entry.id)))),
      deletions: pending.map(([id, { expires, tombstone }]) => ({ id, expires, ...(tombstone === undefined ? {} : { tombstone }) })),
      agents: [...this.agents.values()], pairings: [...this.pairings.values()], grants: [...this.grants.values()],
      approvals: [...this.approvals.values()].filter(item =>
        !item.entries.some(ref => remove.has(ref.id)) && !item.skipped?.some(ref => remove.has(ref.entry.id))),
      proposals, proposalEntries: [...this.#proposalEntries].filter(([, entryId]) => !remove.has(entryId))
        .map(([proposalId, entryId]) => ({ proposalId, entryId })),
      memoryChanges: [...this.memoryChanges.values()].filter(event => !remove.has(event.entry.id) && !remove.has(event.previous?.id ?? '')),
      receipts, serverReceipts: [...this.serverReceipts.values()], insertedBrowserReceipts: [...this.insertedBrowserReceipts], sentBrowserReceipts: this.sentList(),
      pickerLearning: this.pickerLearning, templateRulesVersion: this.templateRulesVersion,
      ruleLearning: this.ruleLearning, reviewShownAt: this.reviewShownAt, privateKinds: [...this.privateKinds],
      ...(this.installId === null ? {} : { installId: this.installId }),
      tombstones: tombstones.map(({ id, memory, entries, undoUntil, author }) => ({ id, memory, entries, undoUntil, author })),
      restores: tombstones.filter(item => item.restored).map(item => item.id),
      restoredBackupTombstones: tombstones.filter(item => this.#restoredBackupTombstones.has(item.id)).map(item => item.id),
      purged: [...purged.values()], uploadedPurges: [...this.#uploadedPurges], receiptRedactions: [...redactions].map(([id, redaction]) => ({ id, ...redaction })),
      ...(this.syncPin === null ? {} : { syncPin: this.syncPin }),
      ...(this.#syncLeft ? { syncLeft: true as const } : {}),
      ...(this.lastIgnoredRemote && { ignoredRemote: this.lastIgnoredRemote }),
      outbox: [...this.outbox].map(([id, op]) => ({ id, op })),
    } satisfies Change;
  }

  /** Next time an unlocked store may compact a D5 deletion, even if its Undo token was lost on lock. */
  nextPurgeAt() {
    let next = Infinity;
    for (const { tombstone } of this.#deleted.values()) {
      if (tombstone === undefined) continue;
      const state = this.tombstones.get(tombstone);
      if (!state || state.restored || state.author !== this.installId) continue;
      next = Math.min(next, state.undoUntil);
    }
    for (const id of this.#restoredBackupTombstones) {
      const tombstone = this.tombstones.get(id);
      if (tombstone) next = Math.min(next, tombstone.undoUntil);
    }
    return next;
  }

  private tombstonePurges(time: number, include: (tombstone: TombstoneState) => boolean): Purge[] {
    const byMemory = new Map<string, string[]>();
    for (const tombstone of this.tombstones.values()) {
      if (!include(tombstone)) continue;
      const ids = byMemory.get(tombstone.memory) ?? [];
      ids.push(tombstone.id);
      byMemory.set(tombstone.memory, ids);
    }
    return [...byMemory].map(([memory, tombstones]) => ({ memory, tombstones, time }));
  }

  // A restored backup is a new install with its own local copy and no Undo session. Its pending tombstones
  // still need to redact receipts at their original deadlines, even when the deleted entries were left out.
  protected async purgeRestoredTombstones(now: number) {
    if (!Number.isSafeInteger(now) || !this.#restoredBackupTombstones.size) return;
    const purges = this.tombstonePurges(now, tombstone => this.#restoredBackupTombstones.has(tombstone.id) && tombstone.undoUntil <= now);
    if (purges.length) await this.commit({ purges });
  }

  // Closing an Undo session settles this install's deletes and legacy local deletes.
  protected deletionsDue(now: number, settleUndo: boolean) {
    this.#purgeClock = now;
    this.#settleUndo = settleUndo;
    // Old compactions could leave predecessors pointing to a head that had already been purged.
    const orphaned = [...this.entries.values()].filter(({ supersededBy }) =>
      supersededBy && supersededBy !== 'undone' && !this.entries.has(supersededBy)).map(({ id }) => id);
    const remove = withPredecessors(this.entries.values(), orphaned);
    for (const { entries, expires, tombstone } of this.#deleted.values()) {
      const state = tombstone === undefined ? undefined : this.tombstones.get(tombstone);
      const settled = tombstone !== undefined && this.#purged.has(tombstone);
      const due = state ? state.author === this.installId && !state.restored && (settleUndo || state.undoUntil <= now)
        : settleUndo || expires <= now;
      for (const entry of entries) if (settled || due || this.purgedAt(entry.id)) remove.add(entry.id);
    }
    return remove;
  }


  protected adoptCompaction(target: JournalStore, remove: Set<string>) {
    this.sequence = target.sequence;
    this.head = target.head;
    for (const [id, receipt] of target.receipts) this.receipts.set(id, receipt);
    for (const [id, entry] of target.entries) this.entries.set(id, entry);
    this.#redactions = new Map(target.#redactions);
    this.#restoredBackupTombstones = new Set(target.#restoredBackupTombstones);
    this.#purged = new Map(target.#purged);
    this.#purgedRefs = new Map(target.#purgedRefs);
    this.tombstones.clear();
    for (const [id, tombstone] of target.tombstones) this.tombstones.set(id, { ...tombstone });
    this.#redactedSinceCompaction = false;
    this.#deleted = new Map(target.#deleted);
    for (const id of remove) this.entries.delete(id);
    for (const id of this.approvals.keys()) if (!target.approvals.has(id)) this.approvals.delete(id);
    for (const id of this.proposals.keys()) {
      if (target.proposals.has(id)) continue;
      this.proposals.delete(id);
      this.#proposalEntries.delete(id);
    }
    for (const id of this.memoryChanges.keys()) if (!target.memoryChanges.has(id)) this.memoryChanges.delete(id);
  }
}

// Runs the restore a new browser or profile runs, on the exact bytes just written and with the identity the recovery kit
// holds, on a store that keeps nothing. A backup is only called verified when it restores everything it holds.
class RestoreRehearsal extends JournalStore {
  static async verify(identity: string, recipient: string, ciphertext: Uint8Array, data: BackupContents) {
    const rehearsal = new RestoreRehearsal(identity, recipient);
    try {
      await rehearsal.restoreContents(ciphertext);
      if (rehearsal.entries.size !== data.entries.length || rehearsal.receipts.size !== data.receipts.length ||
          rehearsal.serverReceipts.size !== (data.serverReceipts?.length ?? 0) ||
          rehearsal.sentBrowserReceipts.size !== (data.sentBrowserReceipts?.length ?? 0) ||
          rehearsal.proposals.size !== data.proposals.length || rehearsal.rules.size !== data.rules.length ||
          rehearsal.privateKinds.size !== data.privateKinds.length ||
          (data.receiptRedactions ?? []).some(item => !rehearsal.redaction(item.id)) ||
          rehearsal.tombstones.size !== (data.tombstones?.length ?? 0) ||
          rehearsal.purgedTombstones().length !== (data.purged?.length ?? 0)) throw new Error('Restore rehearsal lost records');
    } catch {
      throw new UserError(unverifiedBackup);
    } finally {
      rehearsal.close();
    }
  }

  async commit(change: Change) {
    const transaction = this.transaction(change);
    this.accept(transaction, this.mac(transaction));
  }

  async putEntry(entry: Omit<Entry, 'file' | 'digest'>, markdown: string): Promise<Entry> {
    return { ...entry, file: `${entry.id}.${entry.version}.${randomUUID()}.md.age`, digest: sha256(markdown) };
  }

  async readEntry(): Promise<string> { throw new Error('A rehearsal keeps no memories'); }
  async verifyReceipts() { return { count: this.receipts.size, head: this.lastReceipt }; }
  async purgeDeletions() {}
  async erase(): Promise<void> { throw new Error('A rehearsal keeps no memories'); }
}
