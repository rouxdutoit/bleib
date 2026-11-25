import { createHmac, randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';
import { createBackup, openBackup } from './backup.js';
import { parseBackup, type BackupContents } from './backup-records.js';
import { generateIdentity, identityToRecipient, journalKey, parseEnvelope, seal, unseal, unwrapIdentity, wrapIdentity } from './crypto.js';
import { canonical, equal, secret, sha256, UserError } from './domain.js';
import type { Rule } from './policy.js';
import type { PickerLearning } from './picker-learning.js';
import type { Agent, Approval, Entry, Grant, Pairing, Proposal, Receipt, MemoryChange, Kind } from './domain.js';

export const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const exists = (error: unknown) => (error as NodeJS.ErrnoException).code === 'EEXIST';
const walletFile = (home: string) => join(home, 'identity.json');
const rotatedData = (home: string) => join(home, 'rotated-data');
const readEnvelope = async (home: string) => parseEnvelope(await readFile(walletFile(home), 'utf8'));
const dataName = /^data-[0-9a-f-]{36}$/;
const journalName = /^journal-[0-9a-f-]{36}$/u;
const entryFileName = /^[0-9a-f-]{36}\.[1-9]\d*\.[0-9a-f-]{36}\.md\.age$/u;
const entryFileId = (file: string) => file.replace(/^\./u, '').split('.')[0]!;
const journalStateFile = 'journal-state.age';
const originalData = (name: string) =>
  ['entries', 'journal', 'receipt-head.age', journalStateFile].includes(name) || journalName.test(name);

function storagePath(home: string, storage?: string) {
  return storage === 'rotated' ? rotatedData(home) : storage ? join(home, storage) : home;
}

async function stageData(home: string, storage: string) {
  const path = storagePath(home, storage);
  await mkdir(path, { mode: 0o700 });
  await mkdir(join(path, 'entries'), { mode: 0o700 });
  await mkdir(join(path, 'journal'), { mode: 0o700 });
  await syncDirectory(path);
  await syncDirectory(home);
  return path;
}

async function eraseOldGenerations(home: string, storage: string) {
  const names = (await readdir(home)).filter(name =>
    name !== storage && (dataName.test(name) || name === 'rotated-data' || originalData(name)));
  for (const name of names) await rm(join(home, name), { recursive: true, force: true });
  if (names.length) await syncDirectory(home);
}

export async function verifyPassphrase(home: string, passphrase: string) {
  await unwrapIdentity(await readEnvelope(home), passphrase);
}

async function syncDirectory(directory: string) {
  const handle = await open(directory, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function writeNew(path: string, bytes: Uint8Array | string) {
  const handle = await open(path, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function publish(path: string, bytes: Uint8Array | string, replace = false, beforePublish?: () => void) {
  const temp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    await writeNew(temp, bytes);
    beforePublish?.();
    if (replace) await rename(temp, path);
    else await link(temp, path);
    await syncDirectory(dirname(path));
  } finally {
    await rm(temp, { force: true }).catch(() => {});
  }
}

async function initialized(home: string) {
  try {
    await stat(walletFile(home));
    return true;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

function recoveryText(identity: string, word = '') {
  return ['bleib recovery kit', '',
    'Keep this private and save it outside this device with a backup of your encrypted wallet.',
    `Recovery key: ${identity}`, ...(word ? [`Confirmation word: ${word}`] : []), '',
  ].join('\n');
}

export async function recoveryKit(home: string, passphrase: string) {
  const envelope = await readEnvelope(home);
  return recoveryText(await unwrapIdentity(envelope, passphrase));
}

export async function replacementRecovery() {
  const identity = await generateIdentity();
  return { identity, contents: recoveryText(identity) };
}

export const hasRotatedIdentity = async (home: string) => (await readEnvelope(home)).storage === 'rotated';
export const hasLocalKeyOrigin = async (home: string) => (await readEnvelope(home)).keyOrigin === 'local';
export const hasWallet = initialized;

export async function prepareRecovery(home: string) {
  if (await initialized(home)) throw new UserError('A wallet already exists here.');
  const identity = await generateIdentity();
  const word = `bleib-${secret(9)}`;
  const contents = recoveryText(identity, word);
  return { contents,
    async confirm(response: string, passphrase: string) {
      if (!equal(word, response.trim())) throw new UserError('The confirmation word did not match. Wallet setup stopped.');
      const envelope = await wrapIdentity(identity, passphrase, undefined, 'local');
      await mkdir(home, { mode: 0o700, recursive: true });
      await requirePrivateHome(home);
      await syncDirectory(dirname(home));
      await mkdir(join(home, 'entries'), { mode: 0o700, recursive: true });
      await mkdir(join(home, 'journal'), { mode: 0o700, recursive: true });
      await publish(walletFile(home), JSON.stringify(envelope));
    },
  };
}

export async function prepareKit(home: string, kitPath: string) {
  const kitDirectory = await realpath(dirname(kitPath));
  const kitTarget = join(kitDirectory, basename(kitPath));
  const separation = relative(resolve(home), kitTarget);
  if (separation !== '..' && !separation.startsWith('../') && !isAbsolute(separation)) {
    throw new UserError('Save the recovery kit outside the wallet directory.');
  }
  const setup = await prepareRecovery(home);
  try { await publish(kitTarget, setup.contents); }
  catch (error) {
    if (exists(error)) throw new UserError('The recovery kit path already exists. Choose another file.');
    throw error;
  }
  return setup;
}

export async function verifyHome(home: string) {
  if (!await initialized(home)) throw new UserError('Create a wallet first with bleib init.');
  await requirePrivateHome(home);
}

export async function requirePrivateHome(home: string) {
  const details = await stat(home);
  if (process.getuid && (details.uid !== process.getuid() || (details.mode & 0o077) !== 0)) {
    throw new UserError('The wallet directory must be owned by your account and accessible only to you.');
  }
}

export async function recover(home: string, identity: string, passphrase: string) {
  const previous = await readEnvelope(home);
  if (!/^AGE-SECRET-KEY-1[A-Z0-9]{58}$/.test(identity) ||
      await identityToRecipient(identity).catch(() => '') !== previous.recipient) {
    throw new UserError('This recovery kit does not belong to the wallet.');
  }
  const envelope = await wrapIdentity(identity, passphrase, previous.storage, previous.keyOrigin);
  await publish(walletFile(home), JSON.stringify(envelope), true);
}

interface Change {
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
  memoryChanges?: MemoryChange[];
  reviewShownAt?: number;
  privateKinds?: Kind[];
  pickerLearning?: PickerLearning;
}
interface Transaction { sequence: number; previous: string | null; change: Change; receiptCheckpoint?: true }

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

const receiptHeadSchema = z.object({
  count: z.number().int().nonnegative(), hash: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
}).strict();
type ReceiptHead = z.infer<typeof receiptHeadSchema>;
const journalStateSchema = z.strictObject({ directory: z.string().regex(journalName), remove: z.array(z.uuid()),
  removeFiles: z.array(z.string().regex(entryFileName)).optional() });
type BeforeCommit = (change: Readonly<Change>) => void;

export class Store {
  readonly rules = new Map<string, Rule>();
  readonly destinationBlocks = new Map<string, string>();
  readonly agents = new Map<string, Agent>();
  readonly pairings = new Map<string, Pairing>();
  readonly entries = new Map<string, Entry>();
  readonly grants = new Map<string, Grant>();
  readonly approvals = new Map<string, Approval>();
  readonly proposals = new Map<string, Proposal>();
  readonly receipts = new Map<string, Receipt>();
  readonly memoryChanges = new Map<string, MemoryChange>();
  reviewShownAt = 0;
  privateKinds = new Set<Kind>();
  pickerLearning: PickerLearning = {};
  lastReceipt: string | null = null;
  #proposalEntries = new Map<string, string>();
  #deleted = new Map<string, { entries: Entry[]; expires: number }>();
  #journal = 'journal';
  #sequence = 0;
  #head: string | null = null;
  #journalKey: Buffer;

  private constructor(
    private readonly home: string,
    private identity: string,
    private readonly recipient: string,
    private readonly beforeCommit?: BeforeCommit,
  ) {
    this.#journalKey = journalKey(identity);
  }

  static async unlock(home: string, passphrase: string, beforeCommit?: BeforeCommit) {
    const envelope = await readEnvelope(home);
    const identity = await unwrapIdentity(envelope, passphrase);
    const data = storagePath(home, envelope.storage);
    const store = new Store(data, identity, envelope.recipient, beforeCommit);
    try {
      const checkpoint = await store.replay();
      if (checkpoint?.count !== store.receipts.size) await store.writeReceiptHead();
      // Finish any interrupted file cleanup before publishing another replacement journal.
      await store.cleanRetiredJournal(await store.readJournalState());
      // Undo is kept only for the unlocked session that made the deletion.
      await store.purgeDeletions(Infinity);
      if (envelope.storage?.startsWith('data-')) await eraseOldGenerations(home, envelope.storage);
      return store;
    } catch {
      store.close();
      throw new UserError('The wallet history could not be verified.');
    }
  }

  async backup() {
    await this.verifyReceipts();
    const active = [...this.entries.values()].filter(entry => !entry.supersededBy).map(entry => entry.id);
    const history = withPredecessors(this.entries.values(), active);
    const entries = await Promise.all([...history].map(async id => {
      const entry = this.entries.get(id)!;
      return { entry, markdown: await this.readEntry(entry) };
    }));
    const data: BackupContents = { entries, receipts: [...this.receipts.values()], rules: [...this.rules.values()],
      proposals: [...this.proposals.values()].filter(proposal => !proposal.status), privateKinds: [...this.privateKinds] };
    return createBackup(this.identity, this.recipient, JSON.stringify(data));
  }

  static async restoreBackup(home: string, identity: string, passphrase: string, ciphertext: Uint8Array) {
    if (await initialized(home)) throw new UserError('Restore your backup in a new bleib.');
    const { entries, receipts, proposals, privateKinds, rules } = parseBackup(await openBackup(identity, ciphertext));
    const storage = `data-${randomUUID()}`;
    const envelope = await wrapIdentity(identity, passphrase, storage);
    const directory = await stageData(home, storage);
    const target = new Store(directory, identity, envelope.recipient);
    try {
      for (const { entry, markdown } of entries) {
        const { sourceId, kind, title, sensitive, ownerOnly, alwaysAdd, slot, captureSlot, supersededBy } = entry;
        const restored = await target.putEntry({ sourceId, kind, title, sensitive, ownerOnly, alwaysAdd, slot, captureSlot, supersededBy,
          id: entry.id, version: entry.version }, markdown);
        await target.commit({ entries: [restored] });
      }
      await target.commit({ receipts, proposals, privateKinds, rules });
      await target.writeReceiptHead();
      await target.verifyReceipts();
      await publish(walletFile(home), JSON.stringify(envelope));
    } finally {
      target.close();
      // Publishing the envelope activates the staged generation, even if the final sync fails.
      if (!await initialized(home)) await rm(directory, { recursive: true, force: true });
    }
  }

  async erase(home: string, passphrase: string) {
    const storage = `data-${randomUUID()}`;
    const envelope = await wrapIdentity(this.identity, passphrase, storage, (await readEnvelope(home)).keyOrigin);
    const directory = await stageData(home, storage);
    const target = new Store(directory, this.identity, this.recipient);
    try {
      await target.writeReceiptHead();
      await publish(walletFile(home), JSON.stringify(envelope), true);
      await eraseOldGenerations(home, storage);
    } finally {
      target.close();
    }
  }

  static async rotate(home: string, oldPassphrase: string, identity: string, newPassphrase: string) {
    const previous = await readEnvelope(home);
    if (previous.storage) throw new UserError('The wallet already has a replacement recovery key.');
    const oldIdentity = await unwrapIdentity(previous, oldPassphrase);
    const envelope = await wrapIdentity(identity, newPassphrase, 'rotated', 'local');
    if (previous.recipient === envelope.recipient) throw new UserError('Choose a new recovery key for this wallet.');
    const data = rotatedData(home);
    // Only the envelope selects live data, so an interrupted staging directory can be rebuilt.
    await rm(data, { recursive: true, force: true });
    await mkdir(data, { mode: 0o700 });
    await mkdir(join(data, 'entries'), { mode: 0o700 });
    await mkdir(join(data, 'journal'), { mode: 0o700 });
    await syncDirectory(home);
    const source = new Store(home, oldIdentity, previous.recipient);
    const target = new Store(data, identity, envelope.recipient);
    try {
      await source.copyHistory(target);
      await target.verifyReceipts();
      await publish(walletFile(home), JSON.stringify(envelope), true);
    } finally {
      source.close();
      target.close();
    }
  }

  static async eraseSupersededData(home: string) {
    if (!await hasRotatedIdentity(home)) throw new UserError('Finish replacing the recovery key first.');
    for (const name of (await readdir(home)).filter(originalData)) {
      await rm(join(home, name), { recursive: true, force: true });
    }
    await syncDirectory(home);
  }

  close() {
    this.identity = '';
    this.#journalKey.fill(0);
  }

  projectionProof(agentId: string, nonce: string) {
    return createHmac('sha256', this.#journalKey).update(`bleib projection reference\0${agentId}\0${nonce}`).digest('base64url');
  }

  private mac(transaction: Transaction) {
    return createHmac('sha256', this.#journalKey).update(canonical(transaction)).digest('hex');
  }

  private get receiptHeadPath() {
    return join(this.home, 'receipt-head.age');
  }

  private headMac(head: ReceiptHead) {
    return createHmac('sha256', this.#journalKey).update('bleib receipt checkpoint\0').update(canonical(head)).digest('hex');
  }

  private async readReceiptHead() {
    const bytes = await readFile(this.receiptHeadPath).catch(error => {
      if (missing(error)) return undefined;
      throw error;
    });
    if (!bytes) return undefined;
    const data = JSON.parse(await unseal(this.identity, bytes)) as { head: unknown; mac: string };
    const head = receiptHeadSchema.parse(data.head);
    if (!equal(this.headMac(head), data.mac) || (head.count === 0 && head.hash !== null)) {
      throw new Error('Receipt checkpoint authentication failed');
    }
    return head;
  }

  private async writeReceiptHead() {
    const head = { count: this.receipts.size, hash: this.lastReceipt };
    const bytes = await seal(this.recipient, JSON.stringify({ head, mac: this.headMac(head) }));
    await publish(this.receiptHeadPath, bytes, true);
  }

  private async copyHistory(target: Store) {
    const copied = new Map<string, Pick<Entry, 'digest' | 'file'>>();
    await this.replay(async change => {
      if (!change.entries) return target.commit(change);
      const entries = [];
      for (const entry of change.entries) {
        let replacement = copied.get(entry.file);
        if (!replacement) {
          const { digest, file } = await target.putEntry(entry, await this.readEntry(entry));
          replacement = { digest, file };
          copied.set(entry.file, replacement);
        }
        entries.push({ ...entry, ...replacement });
      }
      await target.commit({ ...change, entries });
    });
    await target.writeReceiptHead();
  }

  private async replay(onChange?: (change: Change) => Promise<void>) {
    this.#journal = (await this.readJournalState())?.directory ?? 'journal';
    const checkpoint = await this.readReceiptHead();
    let checkpointMatched = !checkpoint || checkpoint.count === 0;
    const dir = join(this.home, this.#journal);
    const files = (await readdir(dir)).filter(name => !name.startsWith('.')).sort();
    for (const file of files) {
      if (file !== this.segment(this.#sequence + 1)) throw new Error('Journal gap');
      const raw = await unseal(this.identity, await readFile(join(dir, file)));
      const { transaction, mac } = JSON.parse(raw) as { transaction: Transaction; mac: string };
      if (transaction.sequence !== this.#sequence + 1 || transaction.previous !== this.#head ||
          !equal(this.mac(transaction), mac)) throw new Error('Journal authentication failed');
      if (!checkpoint && transaction.receiptCheckpoint) throw new Error('Receipt checkpoint is missing');
      this.apply(transaction, mac);
      await onChange?.(transaction.change);
      if (checkpoint?.count === this.receipts.size && checkpoint.hash === this.lastReceipt) checkpointMatched = true;
    }
    if (!checkpointMatched) throw new Error('Receipt history differs from its checkpoint');
    return checkpoint;
  }

  async verifyReceipts() {
    const copy = new Store(this.home, this.identity, this.recipient);
    try {
      const checkpoint = await copy.replay();
      if (!checkpoint || checkpoint.count !== this.receipts.size || checkpoint.hash !== this.lastReceipt ||
          copy.receipts.size !== this.receipts.size || copy.lastReceipt !== this.lastReceipt) {
        throw new Error('Receipt history changed on disk');
      }
      return { count: copy.receipts.size, head: copy.lastReceipt };
    } finally {
      copy.close();
    }
  }

  private segment(sequence: number) {
    return `${String(sequence).padStart(16, '0')}.jsonl.age`;
  }

  private apply(transaction: Transaction, mac: string) {
    const { change } = transaction;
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
    for (const receipt of change.receipts ?? []) {
      const { hash, ...body } = receipt;
      if (this.receipts.has(receipt.receipt_id) || body.prev_hash !== this.lastReceipt || sha256(canonical(body)) !== hash ||
          sha256(body.content) !== body.content_digest) throw new Error('Receipt chain verification failed');
      this.receipts.set(receipt.receipt_id, receipt);
      this.lastReceipt = hash;
    }
    this.#sequence = transaction.sequence;
    this.#head = mac;
  }

  async commit(change: Change, updateReceiptHead = true) {
    const hasReceipts = Boolean(change.receipts?.length);
    const transaction: Transaction = {
      sequence: this.#sequence + 1, previous: this.#head, change, ...(hasReceipts ? { receiptCheckpoint: true } : {}),
    };
    const mac = this.mac(transaction);
    const ciphertext = await seal(this.recipient, JSON.stringify({ transaction, mac }) + '\n');
    await publish(join(this.home, this.#journal, this.segment(transaction.sequence)), ciphertext, false,
      () => this.beforeCommit?.(change));
    this.apply(transaction, mac);
    if (hasReceipts && updateReceiptHead) await this.writeReceiptHead();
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

  private journalStateMac(state: z.infer<typeof journalStateSchema>) {
    return createHmac('sha256', this.#journalKey).update('bleib journal state\0').update(canonical(state)).digest('hex');
  }

  private async readJournalState() {
    const path = join(this.home, journalStateFile);
    const data = await readFile(path).catch(error => {
      if (!missing(error)) throw error;
    });
    if (!data) return;
    const { state, mac } = JSON.parse(await unseal(this.identity, data)) as { state: unknown; mac: string };
    const parsed = journalStateSchema.parse(state);
    if (!equal(this.journalStateMac(parsed), mac)) throw new Error('Journal state authentication failed');
    return parsed;
  }

  private async publishJournalState(state: z.infer<typeof journalStateSchema>) {
    const bytes = await seal(this.recipient, JSON.stringify({ state, mac: this.journalStateMac(state) }));
    await publish(join(this.home, journalStateFile), bytes, true);
  }

  private async cleanRetiredJournal(state: Awaited<ReturnType<Store['readJournalState']>>) {
    const retired = (await readdir(this.home)).filter(name =>
      name !== this.#journal && (name === 'journal' || journalName.test(name)));
    for (const name of retired) await rm(join(this.home, name), { recursive: true, force: true });
    if (retired.length) await syncDirectory(this.home);
    if (!state || (!state.remove.length && !state.removeFiles?.length)) return;
    const ids = new Set(state.remove);
    const obsolete = new Set(state.removeFiles);
    const folder = join(this.home, 'entries');
    for (const file of await readdir(folder)) {
      if (ids.has(entryFileId(file)) || obsolete.has(file)) await rm(join(folder, file), { force: true });
    }
    await syncDirectory(folder);
    await this.publishJournalState({ directory: state.directory, remove: [] });
  }

  private snapshot(remove: Set<string>) {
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
      receipts: [...this.receipts.values()], pickerLearning: this.pickerLearning, reviewShownAt: this.reviewShownAt, privateKinds: [...this.privateKinds],
    } satisfies Change;
  }

  private deletionsDue(now: number) {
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

  private async obsoleteEntryFiles(entries: Entry[], remove: Set<string>) {
    // Pending proposals store their own text. The snapshot holds all the file references needed to resume.
    const keep = new Set(entries.map(entry => entry.file));
    return (await readdir(join(this.home, 'entries'))).filter(file =>
      entryFileName.test(file) && !keep.has(file) && !remove.has(entryFileId(file)));
  }

  async purgeDeletions(now: number, compact = false) {
    const remove = this.deletionsDue(now);
    const change = this.snapshot(remove);
    const removeFiles = await this.obsoleteEntryFiles(change.entries, remove);
    if (!compact && !remove.size && !removeFiles.length) return;
    await this.verifyReceipts();
    const state = { directory: `journal-${randomUUID()}`, remove: [...remove], removeFiles };
    const target = new Store(this.home, this.identity, this.recipient);
    target.#journal = state.directory;
    try {
      await mkdir(join(this.home, state.directory), { mode: 0o700 });
      await target.commit(change, false);
      // The checkpoint still anchors the same receipts. Publish the new journal before deleting old data.
      await this.publishJournalState(state);
      this.#journal = state.directory;
      this.#sequence = target.#sequence;
      this.#head = target.#head;
      for (const id of remove) {
        this.entries.delete(id);
        this.#deleted.delete(id);
      }
      for (const id of this.approvals.keys()) if (!target.approvals.has(id)) this.approvals.delete(id);
      for (const id of this.proposals.keys()) {
        if (target.proposals.has(id)) continue;
        this.proposals.delete(id);
        this.#proposalEntries.delete(id);
      }
      for (const id of this.memoryChanges.keys()) if (!target.memoryChanges.has(id)) this.memoryChanges.delete(id);
      await this.cleanRetiredJournal(state);
    } finally {
      target.close();
    }
  }

  async putEntry(entry: Omit<Entry, 'file' | 'digest'>, markdown: string): Promise<Entry> {
    const file = `${entry.id}.${entry.version}.${randomUUID()}.md.age`;
    const ciphertext = await seal(this.recipient, markdown);
    await publish(join(this.home, 'entries', file), ciphertext);
    return { ...entry, file, digest: sha256(ciphertext) };
  }

  async readEntry(entry: Entry) {
    const ciphertext = await readFile(join(this.home, 'entries', entry.file));
    if (!equal(sha256(ciphertext), entry.digest)) throw new Error('Entry integrity check failed');
    return unseal(this.identity, ciphertext);
  }
}
