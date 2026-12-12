import { randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, isAbsolute, resolve, sep } from 'node:path';
import { z } from 'zod';
import { generateHybridIdentity, HybridFormatError, identityToRecipient, recoveryText, seal, unseal } from './age.js';
import { parseEnvelope, unwrapIdentity, wrapIdentity } from './crypto.js';
import { canonical, equal, secret, sha256, UserError } from './domain.js';
import type { Entry } from './domain.js';
import { JournalStore, receiptHeadSchema, type Change, type Transaction } from './journal.js';
import { shownPath } from './shown-path.js';

export const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const exists = (error: unknown) => (error as NodeJS.ErrnoException).code === 'EEXIST';
const walletFile = (home: string) => join(home, 'identity.json');
const readEnvelope = async (home: string) => parseEnvelope(await readFile(walletFile(home), 'utf8'));
const dataName = /^data-[0-9a-f-]{36}$/;
const journalName = /^journal-[0-9a-f-]{36}$/u;
const entryFileName = /^[0-9a-f-]{36}\.[1-9]\d*\.[0-9a-f-]{36}\.md\.age$/u;
const entryFileId = (file: string) => file.replace(/^\./u, '').split('.')[0]!;
const journalStateFile = 'journal-state.age';
const originalData = (name: string) =>
  ['entries', 'journal', 'receipt-head.age', journalStateFile].includes(name) || journalName.test(name);

function storagePath(home: string, storage?: string) {
  return storage ? join(home, storage) : home;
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
    name !== storage && (dataName.test(name) || originalData(name)));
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

export async function recoveryKit(home: string, passphrase: string, language: 'en' | 'de' = 'en') {
  const envelope = await readEnvelope(home);
  return recoveryText(await unwrapIdentity(envelope, passphrase), undefined, language);
}

export const hasWallet = initialized;

export async function prepareRecovery(home: string, language: 'en' | 'de' = 'en') {
  if (await initialized(home)) throw new UserError('A wallet already exists here.');
  const identity = await generateHybridIdentity();
  const word = `bleib-${secret(9)}`;
  const contents = recoveryText(identity, word, language);
  return { contents, word,
    async confirm(response: string, passphrase: string) {
      if (!equal(word, response.trim())) throw new UserError('The confirmation word did not match. Wallet setup stopped.');
      const envelope = await wrapIdentity(identity, passphrase);
      await mkdir(home, { mode: 0o700, recursive: true });
      await requirePrivateHome(home);
      await syncDirectory(dirname(home));
      await mkdir(join(home, 'entries'), { mode: 0o700, recursive: true });
      await mkdir(join(home, 'journal'), { mode: 0o700, recursive: true });
      await publish(walletFile(home), JSON.stringify(envelope));
      await Store.initialize(home, identity, envelope.recipient);
    },
  };
}

function outside(path: string, folder: string) {
  const separation = relative(resolve(folder), path);
  return separation === '..' || separation.startsWith('..' + sep) || isAbsolute(separation);
}

export async function prepareKit(home: string, kitPath: string) {
  const inside = () => new UserError(`Save the recovery kit outside ${shownPath(resolve(home))}, so a copy of your bleib never includes it.`);
  // Checked on the plain path too, so a kit inside a bleib folder that doesn't exist yet gets the same answer.
  if (!outside(resolve(kitPath), home)) throw inside();
  const folder = dirname(resolve(kitPath));
  const kitDirectory = await realpath(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw new UserError(`The folder ${shownPath(folder)} doesn’t exist, so create it or choose another one.`);
    }
    throw error;
  });
  const kitTarget = join(kitDirectory, basename(kitPath));
  if (!outside(kitTarget, home)) throw inside();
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
  await readEnvelope(home);
}

export async function requirePrivateHome(home: string) {
  const details = await stat(home);
  if (process.getuid && (details.uid !== process.getuid() || (details.mode & 0o077) !== 0)) {
    throw new UserError('The wallet directory must be owned by your account and accessible only to you.');
  }
}

export async function recover(home: string, identity: string, passphrase: string) {
  const previous = await readEnvelope(home);
  if (await identityToRecipient(identity) !== previous.recipient) {
    throw new UserError('This recovery kit does not belong to the wallet.');
  }
  const envelope = await wrapIdentity(identity, passphrase, previous.storage);
  await publish(walletFile(home), JSON.stringify(envelope), true);
}

const journalStateSchema = z.strictObject({ directory: z.string().regex(journalName), remove: z.array(z.uuid()),
  removeFiles: z.array(z.string().regex(entryFileName)).optional() });
type BeforeCommit = (change: Readonly<Change>) => void;

export class Store extends JournalStore {
  #journal = 'journal';
  private constructor(
    private readonly home: string,
    identity: string,
    recipient: string,
    private readonly beforeCommit?: BeforeCommit,
  ) {
    super(identity, recipient);
  }

  static async initialize(home: string, identity: string, recipient: string) {
    const store = new Store(home, identity, recipient);
    try {
      await store.replay();
      await store.ensureInstallId();
    } finally {
      store.close();
    }
  }

  static async unlock(home: string, passphrase: string, beforeCommit?: BeforeCommit) {
    const envelope = await readEnvelope(home);
    const identity = await unwrapIdentity(envelope, passphrase);
    const data = storagePath(home, envelope.storage);
    const store = new Store(data, identity, envelope.recipient, beforeCommit);
    try {
      const checkpoint = await store.replay();
      if (checkpoint?.count !== store.receipts.size || checkpoint.authorization !== store.authorizationHead()) await store.writeReceiptHead();
      // Finish any interrupted file cleanup before publishing another replacement journal.
      await store.cleanRetiredJournal(await store.readJournalState());
      // A new wallet gets its install ID at its first open, and an older wallet at its first open after the receipt seam.
      await store.ensureInstallId();
      // Undo cannot survive a reopen. Settle this install's pending deletions before exposing the wallet.
      await store.purgeDeletions(Date.now(), false, true);
      if (envelope.storage?.startsWith('data-')) await eraseOldGenerations(home, envelope.storage);
      return store;
    } catch (error) {
      store.close();
      if (error instanceof HybridFormatError) throw error;
      throw new UserError('The wallet history could not be verified.');
    }
  }

  static async restoreBackup(home: string, identity: string, passphrase: string, ciphertext: Uint8Array) {
    if (await initialized(home)) throw new UserError('Restore your backup in a new bleib.');
    const storage = `data-${randomUUID()}`;
    const envelope = await wrapIdentity(identity, passphrase, storage);
    const directory = await stageData(home, storage);
    const target = new Store(directory, identity, envelope.recipient);
    try {
      await target.restoreContents(ciphertext);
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
    const envelope = await wrapIdentity(this.identity, passphrase, storage);
    const directory = await stageData(home, storage);
    const target = new Store(directory, this.identity, this.recipient);
    try {
      await target.ensureInstallId();
      await target.writeReceiptHead();
      await publish(walletFile(home), JSON.stringify(envelope), true);
      await eraseOldGenerations(home, storage);
    } finally {
      target.close();
    }
  }

  static async rotate(home: string, oldPassphrase: string, identity: string, newPassphrase: string) {
    const previous = await readEnvelope(home);
    const storage = `data-${randomUUID()}`;
    const envelope = await wrapIdentity(identity, newPassphrase, storage);
    if (previous.recipient === envelope.recipient) throw new UserError('Choose a new recovery key for this wallet.');
    const oldIdentity = await unwrapIdentity(previous, oldPassphrase);
    const data = await stageData(home, storage);
    const source = new Store(storagePath(home, previous.storage), oldIdentity, previous.recipient);
    const target = new Store(data, identity, envelope.recipient);
    try {
      await source.copyHistory(target);
      await target.ensureInstallId();
      await target.verifyReceipts();
      await publish(walletFile(home), JSON.stringify(envelope), true);
    } catch (error) {
      // A failure after the rename may leave the new generation active.
      const active = await readEnvelope(home).catch(() => undefined);
      if (active && active.storage !== storage) await rm(data, { recursive: true, force: true }).catch(() => {});
      throw error;
    } finally {
      source.close();
      target.close();
    }
  }

  static async eraseSupersededData(home: string) {
    const { storage } = await readEnvelope(home);
    if (!storage) throw new UserError('Finish replacing the recovery key first.');
    await eraseOldGenerations(home, storage);
  }

  private get receiptHeadPath() {
    return join(this.home, 'receipt-head.age');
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

  private authorizationHead() {
    const ordered = <T>(records: ReadonlyMap<string, T>) => [...records.entries()].sort(([a], [b]) => a.localeCompare(b, 'en'));
    return sha256(canonical({
      agents: ordered(this.agents), grants: ordered(this.grants), rules: ordered(this.rules),
      pairings: ordered(this.pairings), destinationBlocks: ordered(this.destinationBlocks),
      privateKinds: [...this.privateKinds].sort(),
    }));
  }

  private async writeReceiptHead() {
    const head = { count: this.receipts.size, hash: this.lastReceipt, authorization: this.authorizationHead() };
    const bytes = await seal(this.recipient, JSON.stringify({ head, mac: this.headMac(head) }));
    await publish(this.receiptHeadPath, bytes, true);
  }

  private async copyHistory(target: Store) {
    const copied = new Map<string, Pick<Entry, 'digest' | 'file'>>();
    await this.replay(async change => {
      if (!change.entries) return target.commit(change, true, true);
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
      await target.commit({ ...change, entries }, true, true);
    });
    await target.writeReceiptHead();
  }

  private async replay(onChange?: (change: Change) => Promise<void>) {
    this.#journal = (await this.readJournalState())?.directory ?? 'journal';
    const checkpoint = await this.readReceiptHead();
    let checkpointMatched = !checkpoint || checkpoint.count === 0 && !checkpoint.hash;
    let authorizationMatched = !checkpoint?.authorization || checkpoint.authorization === this.authorizationHead();
    const dir = join(this.home, this.#journal);
    const files = (await readdir(dir)).filter(name => !name.startsWith('.')).sort();
    for (const file of files) {
      if (file !== this.segment(this.sequence + 1)) throw new Error('Journal gap');
      const raw = await unseal(this.identity, await readFile(join(dir, file)));
      const { transaction, mac } = JSON.parse(raw) as { transaction: Transaction; mac: string };
      if (!checkpoint?.authorization && transaction.authorizationCheckpoint) throw new Error('Authorization checkpoint is missing');
      if (!checkpoint && transaction.receiptCheckpoint) throw new Error('Receipt checkpoint is missing');
      this.accept(transaction, mac);
      if (!authorizationMatched && checkpoint?.authorization === this.authorizationHead()) authorizationMatched = true;
      await onChange?.(transaction.change);
      if (checkpoint?.count === this.receipts.size && checkpoint.hash === this.lastReceipt) checkpointMatched = true;
    }
    if (!checkpointMatched) throw new Error('Receipt history differs from its checkpoint');
    if (!authorizationMatched) throw new Error('Authorization history differs from its checkpoint');
    return checkpoint;
  }

  async verifyReceipts() {
    const copy = new Store(this.home, this.identity, this.recipient);
    try {
      const checkpoint = await copy.replay();
      if (!checkpoint || checkpoint.count !== this.receipts.size || checkpoint.hash !== this.lastReceipt ||
          copy.receipts.size !== this.receipts.size || copy.lastReceipt !== this.lastReceipt ||
          copy.lastServerReceipt !== this.lastServerReceipt || copy.serverReceipts.size !== this.serverReceipts.size ||
          copy.authorizationHead() !== this.authorizationHead()) {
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

  async commit(change: Change, updateReceiptHead = true, replaying = false) {
    const changesAuthorization = Boolean(change.agents?.length || change.grants?.length || change.rules?.length ||
      change.removedRules?.length || change.destinationBlocks?.length || change.clearedDestinationBlocks?.length ||
      change.pairings?.length || change.privateKinds !== undefined);
    const transaction = this.transaction(change, replaying);
    if (changesAuthorization) transaction.authorizationCheckpoint = true;
    const mac = this.mac(transaction);
    const ciphertext = await seal(this.recipient, JSON.stringify({ transaction, mac }) + '\n');
    await publish(join(this.home, this.#journal, this.segment(transaction.sequence)), ciphertext, false,
      () => this.beforeCommit?.(change));
    this.apply(transaction, mac);
    if (updateReceiptHead && (changesAuthorization || change.receipts?.length)) await this.writeReceiptHead();
  }

  private journalStateMac(state: z.infer<typeof journalStateSchema>) {
    return this.authenticate('bleib journal state\0' + canonical(state));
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

  private async obsoleteEntryFiles(entries: Entry[], remove: Set<string>) {
    // Pending proposals store their own text. The snapshot holds all the file references needed to resume.
    const keep = new Set(entries.map(entry => entry.file));
    return (await readdir(join(this.home, 'entries'))).filter(file =>
      entryFileName.test(file) && !keep.has(file) && !remove.has(entryFileId(file)));
  }

  async purgeDeletions(now: number, compact = false, settleUndo = false) {
    await this.purgeRestoredTombstones(now);
    const remove = this.deletionsDue(now, settleUndo);
    const change = this.snapshot(remove);
    const removeFiles = await this.obsoleteEntryFiles(change.entries, remove);
    if (!compact && !remove.size && !removeFiles.length && !this.compactionNeeded) return;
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
      this.adoptCompaction(target, remove);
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
