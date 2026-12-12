import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { generateHybridIdentity, identityToRecipient } from '../src/age.js';
import { openBackup, unverifiedBackup } from '../src/backup.js';
import { parseBackup } from '../src/backup-records.js';
import { sha256 } from '../src/primitives.js';
import { JournalStore, type Change } from '../src/journal.js';
import { createV1Receipt, type Entry } from '../src/domain.js';

// A store that names its files `<uuid>.md.age` and keeps `inbox:` source IDs, as a remote store may. A portable
// backup must carry wallet filenames and digest-shaped source IDs, and the restore rehearsal checks exactly that.
class OtherNamingStore extends JournalStore {
  readonly #files = new Map<string, string>();
  lastChange?: Change;

  private constructor(readonly key: string, recipient: string, private readonly project: boolean) {
    super(key, recipient);
  }

  static async create(project: boolean) {
    const identity = await generateHybridIdentity();
    return new OtherNamingStore(identity, await identityToRecipient(identity), project);
  }

  async commit(change: Change) {
    const transaction = this.transaction(change);
    this.accept(transaction, this.mac(transaction));
    this.lastChange = transaction.change;
  }

  async putEntry(entry: Omit<Entry, 'file' | 'digest'>, markdown: string): Promise<Entry> {
    const file = `${randomUUID()}.md.age`;
    this.#files.set(file, markdown);
    return { ...entry, file, digest: sha256(markdown) };
  }

  async readEntry(entry: Entry) {
    const markdown = this.#files.get(entry.file);
    if (markdown === undefined) throw new Error('Missing synthetic file');
    return markdown;
  }

  async verifyReceipts() { return { count: this.receipts.size, head: this.lastReceipt }; }
  async purgeDeletions() {}
  async erase() {}

  protected override projectBackupEntry(entry: Entry): Entry {
    if (!this.project) return entry;
    return { ...entry, file: `${entry.id}.${entry.version}.${entry.file}`,
      ...(entry.sourceId?.startsWith('inbox:') ? { sourceId: sha256(entry.sourceId) } : {}) };
  }
}

async function populated(project: boolean) {
  const store = await OtherNamingStore.create(project);
  const plain = await store.putEntry({ id: randomUUID(), version: 1, title: 'Moon map', kind: 'preferences',
    sensitive: false }, 'Synthetic note about a moon map.');
  const inbox = await store.putEntry({ id: randomUUID(), version: 2, title: 'Tide table', kind: 'preferences',
    sensitive: false, sourceId: `inbox:${randomUUID()}` }, 'Synthetic note about a tide table.');
  await store.commit({ entries: [plain, inbox] });
  return { store, plain, inbox };
}

it('refuses to call a backup verified when stored names are not portable and nothing projects them', async () => {
  const { store } = await populated(false);
  try {
    await expect(store.backup()).rejects.toThrow(unverifiedBackup);
  } finally {
    store.close();
  }
});

it('rehearses and writes the projected entries, and leaves the stored entries as they were', async () => {
  const { store, plain, inbox } = await populated(true);
  try {
    const contents = parseBackup(await openBackup(store.key, await store.backup()));
    const byId = new Map(contents.entries.map(item => [item.entry.id, item]));
    expect(byId.get(plain.id)).toEqual({ entry: { ...plain, memoryId: plain.id, file: `${plain.id}.1.${plain.file}` },
      markdown: 'Synthetic note about a moon map.' });
    expect(byId.get(inbox.id)).toEqual({ entry: { ...inbox, memoryId: inbox.id, file: `${inbox.id}.2.${inbox.file}`, sourceId: sha256(inbox.sourceId!) },
      markdown: 'Synthetic note about a tide table.' });
    expect(store.entries.get(plain.id)).toEqual({ ...plain, memoryId: plain.id });
    expect(store.entries.get(inbox.id)).toEqual({ ...inbox, memoryId: inbox.id });
  } finally {
    store.close();
  }
});

it.each([false, true])('persists the install ID with the first receipt when initialized first is %s', async initialized => {
  const store = await OtherNamingStore.create(true);
  try {
    if (initialized) await store.ensureInstallId();
    else expect(store.installId).toBeNull();
    const origin = store.localInstall;
    const receipt = createV1Receipt({ receipt_id: randomUUID(), chain: 'everyday', origin, previous: null, time: new Date().toISOString(),
      agent: 'Fictional Agent', agent_id: randomUUID(), destination: 'local', destination_basis: 'declared', provider: null, model: null,
      purpose: 'Fictional', kinds: [], grant_id: 'nothing-released', grant_ids: [], content: '', entries: [] });
    await store.commit({ receipts: [receipt] });
    expect(store.installId).toBe(origin);
    expect(store.lastChange?.installId).toBe(initialized ? undefined : origin);
    expect(store.syncEligibleReceipts()).toEqual([receipt]);
  } finally { store.close(); }
});
