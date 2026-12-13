import { HybridFormatError, generateHybridIdentity, identityToRecipient, isHybridIdentity, seal, unseal } from '../../wallet/src/age';
import { canonical, equal, sha256, UserError, type Entry } from '../../wallet/src/domain';
import { templateRulesVersion } from '../../wallet/src/picker';
import { JournalStore, receiptHeadSchema, type Change, type Transaction } from '../../wallet/src/journal';
import { phraseBytes, unwrap, wrap, type RegisteredPasskey, type Wrappers } from './vault-crypto';
import { equalsRoot, readFile, readHistory, readRoot, rootVersion, writeVault, type VaultHistory, type VaultRoot } from './vault-db';

const vaultLimit = 16 * 1024 ** 2;
const receiptReserve = 2 * 1024 ** 2;
export type WrapAccess = (identity: string, recipient: string, vaultId: string) => Promise<Wrappers>;
export const passphraseAccess = (passphrase: string): WrapAccess => async (identity, recipient, vaultId) =>
  ({ passphrase: await wrap(identity, recipient, vaultId, phraseBytes(passphrase)) });
export const passkeyAccess = (passkey: RegisteredPasskey, prf: Uint8Array<ArrayBuffer>): WrapAccess =>
  async (identity, recipient, vaultId) => ({
    passkey: { ...passkey, envelope: await wrap(identity, recipient, vaultId, prf, passkey) },
  });

// The window whose request is being handled, so it can tell its own writes from saves made elsewhere.
let writer: string | undefined;
let claim = 0;
// Marks whose write this is and answers the release. A task the queue's watchdog let go may still finish later; its
// release then leaves the tag of the task running now alone.
export function vaultWriter(client?: string) {
  writer = client;
  const mine = ++claim;
  return () => { if (claim === mine) writer = undefined; };
}

export class BrowserStore extends JournalStore {
  private files = new Map<string, Uint8Array>();
  private bytes = 0;

  private constructor(identity: string, private root: VaultRoot, private published = true) {
    super(identity, root.recipient);
  }

  get vaultRecipient() { return this.root.recipient; }

  static async setup(access: WrapAccess, backup?: { identity: string; bytes: Uint8Array }) {
    if (await readRoot()) throw new UserError('vault_exists');
    const identity = backup?.identity ?? await generateHybridIdentity();
    if (!isHybridIdentity(identity)) throw new UserError('recovery_kit_format');
    const recipient = await identityToRecipient(identity);
    const id = crypto.randomUUID();
    const wrappers = await access(identity, recipient, id);
    const store = new BrowserStore(identity, { version: rootVersion, id, revision: 0, recipient, wrappers, checkpoint: new Uint8Array() }, false);
    try {
      if (backup) await store.restoreContents(backup.bytes);
      else await store.commit({ templateRulesVersion });
      return { id, identity };
    } finally {
      store.close();
    }
  }

  static async verify(passphrase: string) {
    const root = await readRoot();
    if (!root) throw new UserError('storage_lost');
    if (!root.wrappers.passphrase) throw new UserError('proof_failed');
    // A passphrase too short or too long to be anyone's is simply not this bleib's: someone confirming it is told to
    // check it, never the rules for choosing a new one.
    const bytes = (() => { try { return phraseBytes(passphrase); } catch { throw new UserError('proof_failed'); } })();
    const identity = await unwrap(root.recipient, root.id, root.wrappers.passphrase, bytes);
    return { root, identity };
  }

  static async resume(identity: string, id: string) {
    if (!isHybridIdentity(identity)) throw new UserError('wallet_format');
    const history = await readHistory();
    const root = history.root;
    if (!root || root.id !== id || await identityToRecipient(identity) !== root.recipient) throw new UserError('storage_lost');
    const store = new BrowserStore(identity, root);
    try {
      await store.replay(history);
      await store.purgeDeletions(Infinity);
      return store;
    } catch (error) {
      store.close();
      if (error instanceof HybridFormatError) throw new UserError('wallet_format');
      if (error instanceof UserError) throw error;
      throw new UserError('storage_lost');
    }
  }

  private async replay({ segments, files }: VaultHistory) {
    if (!segments.length || segments.length > 32768 || files.length > 32768) throw new Error('Invalid vault history');
    for (const bytes of segments) {
      if (this.bytes + bytes.byteLength > vaultLimit) throw new Error('Invalid vault size');
      const { transaction, mac } = JSON.parse(await unseal(this.identity, bytes)) as { transaction: Transaction; mac: string };
      this.accept(transaction, mac);
      this.bytes += bytes.byteLength;
    }
    const { data, mac } = JSON.parse(await unseal(this.identity, this.root.checkpoint));
    const { count, hash } = receiptHeadSchema.parse({ count: data.count, hash: data.hash });
    if (data.sequence !== this.sequence || data.previous !== this.head || data.revision !== this.root.revision ||
        data.id !== this.root.id || !equal(this.checkpointMac(data), mac) || count !== this.receipts.size ||
        hash !== this.lastReceipt || !Number.isSafeInteger(data.bytes) || data.bytes < this.bytes || data.bytes > vaultLimit) {
      throw new Error('Vault checkpoint failed');
    }
    this.bytes = data.bytes;
    const current = new Set(files);
    if (this.snapshot(new Set()).entries.some(entry => !current.has(entry.file))) throw new Error('Vault entry missing');
  }

  private checkpointMac(data: unknown) {
    return this.authenticate('bleib browser checkpoint v1\0' + canonical(data));
  }

  async verifyReceipts() {
    const history = await readHistory();
    if (!equalsRoot(history.root, this.root)) throw new Error('Vault generation changed');
    const copy = new BrowserStore(this.identity, history.root!);
    try {
      await copy.replay(history);
      if (this.lastReceipt !== copy.lastReceipt || this.receipts.size !== copy.receipts.size ||
          this.lastServerReceipt !== copy.lastServerReceipt || this.serverReceipts.size !== copy.serverReceipts.size) throw new Error('Vault receipts changed');
      return { count: copy.receipts.size, head: copy.lastReceipt };
    } finally {
      copy.close();
    }
  }

  override close() {
    super.close();
    this.files.clear();
  }

  async putEntry(entry: Omit<Entry, 'file' | 'digest'>, markdown: string): Promise<Entry> {
    const file = `${entry.id}.${entry.version}.${crypto.randomUUID()}.md.age`;
    const encrypted = await seal(this.recipient, markdown);
    this.files.set(file, encrypted);
    return { ...entry, file, digest: sha256(encrypted) };
  }

  async readEntry(entry: Entry) {
    const encrypted = this.files.get(entry.file) ?? await readFile(entry.file);
    if (!encrypted || !equal(sha256(encrypted), entry.digest)) throw new UserError('storage_lost');
    return unseal(this.identity, encrypted);
  }

  async commit(change: Change) {
    const files = new Map((change.entries ?? []).flatMap(entry => {
      const bytes = this.files.get(entry.file);
      return bytes ? [[entry.file, bytes] as const] : [];
    }));
    try {
      await this.publish(this, change, files);
    } finally {
      this.files.clear();
    }
  }

  private async publish(target: BrowserStore, change: Change, files: Map<string, Uint8Array>, trim?: string[], erase = false, wrappers?: Wrappers) {
    const transaction = target.transaction(change);
    const mac = target.mac(transaction);
    const segment = await seal(target.recipient, JSON.stringify({ transaction, mac }));
    const bytes = target.bytes + segment.byteLength + [...files.values()].reduce((size, file) => size + file.byteLength, 0);
    // Receipt writes have separate application headroom. The browser can still reject a full disk.
    const limit = change.receipts?.length || change.insertedBrowserReceipts?.length || trim ? vaultLimit : vaultLimit - receiptReserve;
    if (bytes > limit || transaction.sequence > 32768) throw new UserError('storage_full');
    const last = change.receipts?.at(-1);
    const data = { id: target.root.id, revision: this.root.revision + 1, sequence: transaction.sequence,
      bytes, previous: mac, count: target.receipts.size + (change.receipts?.length ?? 0), hash: last?.hash ?? target.lastReceipt };
    const checkpoint = await seal(target.recipient, JSON.stringify({ data, mac: target.checkpointMac(data) }));
    const next = { ...target.root, revision: data.revision, checkpoint, wrappers: wrappers ?? target.root.wrappers };
    await writeVault(this.published ? this.root : undefined, next, { sequence: transaction.sequence, segment, files, trim, clear: erase });
    target.accept(transaction, mac);
    this.root = next;
    target.bytes = bytes;
    this.published = true;
    // Open bleib windows hear that the vault changed, so a library never shows an older state than the vault.
    void chrome.storage?.session?.set({ vaultRevision: { revision: next.revision, writer } }).catch(() => {});
  }

  async purgeDeletions(now: number, compact = false) {
    const remove = this.deletionsDue(now);
    if (!compact && !remove.size) return;
    await this.verifyReceipts();
    const change = this.snapshot(remove);
    const names = new Set(change.entries.map(entry => entry.file));
    const trim = (await readHistory()).files.filter(file => !names.has(file));
    const target = new BrowserStore(this.identity, this.root);
    try {
      for (const entry of change.entries) {
        const file = await readFile(entry.file);
        if (!file || !equal(sha256(file), entry.digest)) throw new UserError('storage_lost');
        target.bytes += file.byteLength;
      }
      await this.publish(target, change, new Map(), trim);
      this.adoptCompaction(target, remove);
      this.bytes = target.bytes;
    } finally {
      target.close();
    }
  }

  async erase(_home: string, passphrase: string) {
    await this.eraseWith(passphraseAccess(passphrase));
  }

  async eraseWith(access: WrapAccess) {
    const identity = await generateHybridIdentity();
    const recipient = await identityToRecipient(identity);
    const wrappers = await access(identity, recipient, this.root.id);
    const target = new BrowserStore(identity, { ...this.root, recipient, wrappers });
    try {
      await this.publish(target, {}, new Map(), undefined, true, wrappers);
    } finally {
      target.close();
    }
  }

  static async updateWrappers(root: VaultRoot, identity: string, update: (root: VaultRoot) => Promise<Wrappers>) {
    const store = await BrowserStore.resume(identity, root.id);
    try {
      const wrappers = await update(store.root);
      if (!wrappers.passphrase && !wrappers.passkey) throw new UserError('last_unlock_method');
      await store.publish(store, {}, new Map(), undefined, false, wrappers);
    } finally {
      store.close();
    }
  }
}
