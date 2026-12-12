import { backupEntryRestrictions } from './backup-merge.js';
import * as z from 'zod';
import { createBackup, openBackup, unverifiedBackup } from './backup.js';
import { backupVersion, parseBackup, validKept, validRemoved, type BackupContents, type SentBrowserReceipt } from './backup-records.js';
import { canonical, equal, sha256, UserError, validReceiptChain } from './domain.js';
import { authenticate, base64url, journalKey, macHex, randomUUID } from './primitives.js';
import type { BrowserSite } from './browser-memory.js';
import type { Rule } from './policy.js';
import type { PickerLearning } from './picker-learning.js';
import type { LearningRecord } from './rule-learning.js';
import type { Agent, Approval, Entry, Grant, Pairing, Proposal, Receipt, MemoryChange, Kind } from './domain.js';

export type BrowserSuggestionRemoval = { site: BrowserSite; entry: string; count: number; at: number };

export interface Change {
  rules?: Rule[];
  removedRules?: string[];
  destinationBlocks?: { agentId: string; time: string }[];
  clearedDestinationBlocks?: string[];
  agents?: Agent[];
  pairings?: Pairing[];
  entries?: Entry[];
  removedEntries?: string[];
  deletions?: { id: string; expires: number }[];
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
  removedBrowserReceipts?: BackupContents['removedBrowserReceipts'];
  browserSuggestionRemovals?: BrowserSuggestionRemoval[];
  memoryChanges?: MemoryChange[];
  reviewShownAt?: number;
  privateKinds?: Kind[];
  pickerLearning?: PickerLearning;
  templateRulesVersion?: number;
  ruleLearning?: LearningRecord[];
}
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
  readonly removedBrowserReceipts = new Map<string, number[]>();
  readonly browserSuggestionRemovals = new Map<string, BrowserSuggestionRemoval>();
  readonly memoryChanges = new Map<string, MemoryChange>();
  reviewShownAt = 0;
  privateKinds = new Set<Kind>();
  pickerLearning: PickerLearning = {};
  templateRulesVersion = 0;
  ruleLearning: LearningRecord[] = [];
  lastReceipt: string | null = null;
  lastServerReceipt: string | null = null;
  #proposalEntries = new Map<string, string>();
  #deleted = new Map<string, { entries: Entry[]; expires: number }>();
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
  abstract purgeDeletions(now: number, compact?: boolean): Promise<void>;
  abstract erase(home: string, passphrase: string): Promise<void>;

  protected authenticate(text: string) {
    return macHex(this.#journalKey, text);
  }

  protected transaction(change: Change): Transaction {
    return { sequence: this.sequence + 1, previous: this.head, change,
      ...(change.receipts?.length ? { receiptCheckpoint: true } : {}) };
  }

  protected accept(transaction: Transaction, mac: string) {
    if (transaction.sequence !== this.sequence + 1 || transaction.previous !== this.head ||
        !equal(this.mac(transaction), mac)) throw new Error('Journal authentication failed');
    this.apply(transaction, mac);
  }

  protected async restoreContents(ciphertext: Uint8Array) {
    const { entries, receipts, serverReceipts, proposals, privateKinds, rules, insertedBrowserReceipts, sentBrowserReceipts, removedBrowserReceipts, ruleLearning } = parseBackup(await openBackup(this.identity, ciphertext));
    const restored = [];
    for (const { entry, markdown } of entries) {
      // A restored backup cannot grant authority to a connected app.
      restored.push(await this.putEntry(backupEntryRestrictions(entry), markdown));
    }
    await this.commit({ entries: restored, receipts, serverReceipts, proposals, privateKinds, rules, insertedBrowserReceipts, sentBrowserReceipts, removedBrowserReceipts, ruleLearning });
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
    const data: BackupContents = { formatVersion: this.removedBrowserReceipts.size ? backupVersion : 2, entries, receipts: [...this.receipts.values()], rules: [...this.rules.values()],
      proposals: [...this.proposals.values()].filter(proposal => !proposal.status), privateKinds: [...this.privateKinds] };
    if (this.serverReceipts.size) data.serverReceipts = [...this.serverReceipts.values()];
    if (this.insertedBrowserReceipts.size) data.insertedBrowserReceipts = [...this.insertedBrowserReceipts];
    if (this.sentBrowserReceipts.size) data.sentBrowserReceipts = this.sentList();
    if (this.removedBrowserReceipts.size) data.removedBrowserReceipts = this.removedList();
    if (this.ruleLearning.length) data.ruleLearning = this.ruleLearning;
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
  protected validateReceipts({ receipts, serverReceipts }: Change) {
    if ((receipts?.length && !validReceiptChain(receipts, 'device', this.lastReceipt, this.receipts)) ||
        (serverReceipts?.length && !validReceiptChain(serverReceipts, 'server', this.lastServerReceipt, this.serverReceipts))) {
      throw new Error('Receipt chain verification failed');
    }
  }

  private recordReceipts({ receipts, serverReceipts }: Change) {
    for (const receipt of receipts ?? []) this.receipts.set(receipt.receipt_id, receipt);
    for (const receipt of serverReceipts ?? []) this.serverReceipts.set(receipt.receipt_id, receipt);
    this.lastReceipt = receipts?.at(-1)?.hash ?? this.lastReceipt;
    this.lastServerReceipt = serverReceipts?.at(-1)?.hash ?? this.lastServerReceipt;
  }

  protected apply(transaction: Transaction, mac: string) {
    const { change } = transaction;
    this.validateReceipts(change);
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
    for (const id of change.removedEntries ?? []) this.markDeleted(id, 0);
    for (const { id, expires } of change.deletions ?? []) this.markDeleted(id, expires);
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
    for (const id of change.insertedBrowserReceipts ?? []) {
      if (!this.receipts.get(id)?.browser_write) throw new Error('Unknown composer receipt');
      this.insertedBrowserReceipts.add(id);
    }
    for (const { id, kept } of change.sentBrowserReceipts ?? []) {
      const receipt = this.receipts.get(id);
      if (!receipt?.browser_write || kept && !validKept(kept, receipt.entries.length)) throw new Error('Unknown composer receipt');
      this.sentBrowserReceipts.set(id, kept);
    }
    for (const { id, indices } of change.removedBrowserReceipts ?? []) {
      const receipt = this.receipts.get(id);
      if (!receipt || !this.insertedBrowserReceipts.has(id) || !validRemoved(indices, receipt.entries.length)) throw new Error('Unknown composer receipt');
      this.removedBrowserReceipts.set(id, indices);
    }
    for (const removal of change.browserSuggestionRemovals ?? []) {
      const key = removal.site + ':' + removal.entry;
      if (removal.count) this.browserSuggestionRemovals.set(key, removal);
      else this.browserSuggestionRemovals.delete(key);
    }
    this.sequence = transaction.sequence;
    this.head = mac;
  }

  private removedList() {
    return [...this.removedBrowserReceipts].map(([id, indices]) => ({ id, indices }));
  }

  private sentList(): SentBrowserReceipt[] {
    return [...this.sentBrowserReceipts].map(([id, kept]) => kept ? { id, kept } : { id });
  }

  private markDeleted(id: string, expires: number) {
    if (!this.entries.has(id)) return;
    const entries = [];
    for (const member of withPredecessors(this.entries.values(), [id])) {
      entries.push(this.entries.get(member)!);
      this.entries.delete(member);
    }
    this.#deleted.set(id, { entries, expires });
  }

  protected snapshot(remove: Set<string>) {
    const pending = [...this.#deleted].filter(([id]) => !remove.has(id));
    const proposals = [...this.proposals.values()].filter(item => {
      const source = this.#proposalEntries.get(item.id);
      return item.status !== 'saved' || (source !== undefined && !remove.has(source));
    });
    return {
      rules: [...this.rules.values()], destinationBlocks: [...this.destinationBlocks].map(([agentId, time]) => ({ agentId, time })),
      entries: [...this.entries.values()].filter(entry => !remove.has(entry.id))
        .concat(pending.flatMap(([, item]) => item.entries)),
      deletions: pending.map(([id, { expires }]) => ({ id, expires })),
      agents: [...this.agents.values()], pairings: [...this.pairings.values()], grants: [...this.grants.values()],
      approvals: [...this.approvals.values()].filter(item =>
        !item.entries.some(ref => remove.has(ref.id)) && !item.skipped?.some(ref => remove.has(ref.entry.id))),
      proposals, proposalEntries: [...this.#proposalEntries].filter(([, entryId]) => !remove.has(entryId))
        .map(([proposalId, entryId]) => ({ proposalId, entryId })),
      memoryChanges: [...this.memoryChanges.values()].filter(event => !remove.has(event.entry.id) && !remove.has(event.previous?.id ?? '')),
      receipts: [...this.receipts.values()], serverReceipts: [...this.serverReceipts.values()], insertedBrowserReceipts: [...this.insertedBrowserReceipts], sentBrowserReceipts: this.sentList(),
      removedBrowserReceipts: this.removedList(),
      browserSuggestionRemovals: [...this.browserSuggestionRemovals.values()].filter(item => !remove.has(item.entry)),
      pickerLearning: this.pickerLearning, templateRulesVersion: this.templateRulesVersion,
      ruleLearning: this.ruleLearning, reviewShownAt: this.reviewShownAt, privateKinds: [...this.privateKinds],
    } satisfies Change;
  }

  protected deletionsDue(now: number) {
    // Old compactions could leave predecessors pointing to a head that had already been purged.
    const orphaned = [...this.entries.values()].filter(({ supersededBy }) =>
      supersededBy && supersededBy !== 'undone' && !this.entries.has(supersededBy)).map(({ id }) => id);
    const remove = withPredecessors(this.entries.values(), orphaned);
    for (const { entries, expires } of this.#deleted.values()) {
      if (expires > now) continue;
      for (const entry of entries) remove.add(entry.id);
    }
    return remove;
  }


  protected adoptCompaction(target: JournalStore, remove: Set<string>) {
    this.sequence = target.sequence;
    this.head = target.head;
    for (const [id, { entries }] of this.#deleted) if (entries.some(entry => remove.has(entry.id))) this.#deleted.delete(id);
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
          rehearsal.removedBrowserReceipts.size !== (data.removedBrowserReceipts?.length ?? 0) ||
          rehearsal.sentBrowserReceipts.size !== (data.sentBrowserReceipts?.length ?? 0) ||
          rehearsal.proposals.size !== data.proposals.length || rehearsal.rules.size !== data.rules.length ||
          rehearsal.privateKinds.size !== data.privateKinds.length) throw new Error('Restore rehearsal lost records');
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
