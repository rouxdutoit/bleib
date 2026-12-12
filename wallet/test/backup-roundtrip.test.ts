import { parseRecoveryKit } from '../src/age.js';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openBackup, unverifiedBackup } from '../src/backup.js';
import { parseBackup } from '../src/backup-records.js';
import { browserCredential } from '../src/browser-memory.js';
import { LocalPicker, type Picker } from '../src/picker.js';
import { prepareKit, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';
import type { Entry } from '../src/domain.js';

// Promise audit P46/X07: a backup and recovery kit from the same bleib restore everything it holds in a new bleib,
// whichever way each memory was written, and a backup that would not restore is never called verified.
const passphrase = 'synthetic backup round trip wallet';
const options = { idleMs: 60_000, acknowledgeBrowserWrites: true, kindScopedBrowserAutomatic: true } as const;
const model: Picker = { needs: async () => [{ slot: 'travel.seat', score: 0.99 }], memory: async () => [] };
let root: string;
let wallet: Wallet;
let restored: Wallet | undefined;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-backup-roundtrip-'));
  const setup = await prepareKit(join(root, 'wallet'), join(root, 'kit'));
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(join(root, 'kit'), 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => model);
  await picker.load();
  wallet = new Wallet(join(root, 'wallet'), 'http://127.0.0.1', { ...options, picker });
  await wallet.unlock(passphrase);
});
afterEach(async () => {
  await wallet?.lock();
  await restored?.lock();
  restored = undefined;
  await rm(root, { recursive: true, force: true });
});

const recoveryKey = async () => parseRecoveryKit(await readFile(join(root, 'kit'), 'utf8'))!;

async function backupBytes(source = wallet) {
  let bytes: Uint8Array | undefined;
  await source.backup(() => true, async value => { bytes = value; });
  return bytes!;
}

// What a restored memory must keep: everything but the file it lives in and the per-app sharing choices.
const shape = (entry: Entry) => ({ ...entry, file: undefined, digest: undefined, sharing: undefined });

async function fill() {
  // A quiet save from a chat, by the browser's own agent.
  const owner = await wallet.connectBrowser(() => true);
  const credential = browserCredential(owner, 'chatgpt');
  await wallet.proposeBrowser({ action: 'propose', site: 'chatgpt', credential, note: 'I prefer aisle seats', capture: 'offer' });
  // Tell bleib, saved at once, everyday and Private alike; one more is saved and undone.
  expect(await wallet.captureOwner('I prefer green tea.')).toMatchObject({ state: 'saved' });
  expect(await wallet.captureOwner('I have asthma.')).toMatchObject({ state: 'saved', private: true });
  const undone = await wallet.captureOwner('I prefer window seats.');
  if (undone.state !== 'saved') throw new Error(undone.state);
  await wallet.undoOwnerCapture(undone.id);
  // A private memory, a kind kept private, an edit, Always add, a delete undone.
  const { id: salary } = await wallet.newMemory('My salary is confidential.', 'finances', true, undefined);
  await wallet.markPrivateKinds(['relationships']);
  const { id: work } = await wallet.newMemory('I work as an editor.', 'work', false, undefined);
  await wallet.edit(work, 1, { title: 'Editor', body: 'I work as a senior editor.', kind: 'work', sensitive: false });
  const { id: food } = await wallet.newMemory('I am vegetarian.', 'preferences', false, 'food');
  await wallet.setAlwaysAdd(food, 1, true);
  const removed = await wallet.deleteEntry(salary, 1);
  await wallet.undoDeletion(removed.token);
  // Imports: a provider export, alternatives kept per AI, and pasted memories left for review.
  await wallet.importProviderExport('Gemini', [{ content: 'I live in Lisbon.', source: 'memory' }]);
  const first = await wallet.guidedImportPreview(['I prefer short answers.']);
  await wallet.saveGuidedImport('ChatGPT', ['I prefer short answers.'], [{ index: 0 }], first.revision);
  const second = await wallet.guidedImportPreview(['I prefer long answers.']);
  await wallet.saveGuidedImport('Claude', ['I prefer long answers.'], [{ index: 0 }], second.revision);
  await wallet.pasteMemory('ChatGPT', '- I like jazz\n- I have two cats');
  // Working rules: one of mine, switched off, and a rule pack; a sharing rule; a learned instruction.
  const rule = await wallet.saveWorkingRule('Design: Keep controls compact.', { target: 'all' });
  await wallet.enableWorkingRule(rule.id, 1, false);
  const pack = { format: 'bleib-rules', version: 1, name: 'Product style', publisher: 'Example', revision: 1,
    rules: [{ text: 'Copy: Use simple words.' }, { text: 'Design: Follow the team style.' }] };
  const plan = await wallet.prepareWorkingImport('bleib-rules.json', JSON.stringify(pack), undefined);
  await wallet.saveWorkingImport(plan.token, [0, 1]);
  const policy = await wallet.previewRule('never share finances');
  await wallet.saveRule(policy.text, policy.fingerprint);
  await wallet.observeBrowserRule('Always write concise replies', 'backup-roundtrip', 'scope');
  // A chat add whose message was sent: its receipt and its sent state.
  const shown = await wallet.quietBrowser({ action: 'quiet', credential, site: 'chatgpt', request: 'Plan a flight to Lisbon', language: 'en' });
  if (shown.state !== 'suggested') throw new Error(shown.state);
  const released = await wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: shown.ticket, include: [0], mode: 'once' });
  if (released.state !== 'released') throw new Error(released.state);
  await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  expect(await wallet.acknowledgeBrowserSend(released.receipt_id, undefined, () => true)).toBe(true);
  const previous = parseBackup(await openBackup(await recoveryKey(), await backupBytes()));
  expect(previous.formatVersion).toBe(2);
  expect(previous.sentBrowserReceipts).toHaveLength(1);
  expect(previous.removedBrowserReceipts).toBeUndefined();
  const next = await wallet.quietBrowser({ action: 'quiet', credential, site: 'chatgpt', request: 'Plan a flight to Lisbon', language: 'en' });
  if (next.state !== 'suggested') throw new Error(next.state);
  const removedDraft = await wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: next.ticket, include: [0], mode: 'once' });
  if (removedDraft.state !== 'released') throw new Error(removedDraft.state);
  await wallet.acknowledgeBrowserWrite(removedDraft.receipt_id, () => true);
  expect(await wallet.acknowledgeBrowserRemoval(removedDraft.receipt_id, [0], false, () => true)).toBe(true);
}

it('restores every kind of memory, its privacy, the receipts and their sent state in a new bleib', async () => {
  await fill();
  const bytes = await backupBytes();
  const contents = parseBackup(await openBackup(await recoveryKey(), bytes));
  const entries = contents.entries.map(item => item.entry);
  // The shapes this run must cover, so the round trip below means something.
  expect(entries.some(entry => entry.captureAgentId === 'owner' && entry.automaticCapture)).toBe(true);
  expect(entries.some(entry => entry.captureAgentId === 'owner' && entry.sensitive && !entry.automaticCapture)).toBe(true);
  expect(entries.some(entry => entry.automaticCapture && entry.captureAgentId !== 'owner')).toBe(true);
  expect(entries.filter(entry => entry.providerScope).map(entry => entry.providerScope).sort()).toEqual(['chatgpt', 'claude']);
  expect(entries.some(entry => entry.workingRule?.pack)).toBe(true);
  expect(entries.some(entry => entry.workingRule?.disabled)).toBe(true);
  expect(entries.some(entry => entry.version === 2)).toBe(true);
  expect(entries.some(entry => entry.alwaysAdd)).toBe(true);
  expect(contents.formatVersion).toBe(3);
  expect(contents.sentBrowserReceipts).toHaveLength(1);
  expect(contents.removedBrowserReceipts).toEqual([{ id: expect.any(String), indices: [0] }]);
  expect(contents.ruleLearning).toHaveLength(1);
  expect(contents.proposals.length).toBeGreaterThanOrEqual(2);

  const home = join(root, 'restored');
  await mkdir(home, { mode: 0o700 });
  await Store.restoreBackup(home, await recoveryKey(), passphrase, bytes);
  restored = new Wallet(home, 'http://127.0.0.1', options);
  await restored.unlock(passphrase);
  const byId = (items: Entry[]) => items.map(shape).sort((a, b) => a.id.localeCompare(b.id));
  expect(byId(await restored.entries())).toEqual(byId(await wallet.entries()));
  expect(await restored.receipts()).toEqual(await wallet.receipts());
  expect((await restored.activityReceipts(undefined, () => true)).map(item => 'insertion' in item && item.insertion))
    .toEqual((await wallet.activityReceipts(undefined, () => true)).map(item => 'insertion' in item && item.insertion));
  expect(await restored.privateKinds()).toEqual(await wallet.privateKinds());
  expect(await restored.rules()).toEqual(await wallet.rules());
  expect((await restored.proposals()).map(item => item.content)).toEqual((await wallet.proposals()).map(item => item.content));
  // And the restored bleib backs up and verifies in turn.
  await expect(backupBytes(restored)).resolves.toBeInstanceOf(Uint8Array);
});

it('never calls a backup verified that would not restore', async () => {
  await wallet.newMemory('I prefer mint tea.', 'preferences', false, 'food');
  await wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const [entry] = store.entries.values();
    // A record the restore rejects, as a memory told to bleib once was: the backup is refused before anyone saves it.
    store.entries.set(entry!.id, { ...entry!, captureAgentId: 'someone' });
    await expect(store.backup()).rejects.toThrow(unverifiedBackup);
    store.entries.set(entry!.id, entry!);
    await expect(store.backup()).resolves.toBeInstanceOf(Uint8Array);
  } finally {
    store.close();
  }
});

it('keeps a restored memory Private when the backup kept it Private, whatever its words say', async () => {
  const facts = ['I prefer quiet hotels.', 'I prefer green tea.'];
  const plan = await wallet.guidedImportPreview(facts, undefined, [0]);
  expect(plan.rows.map(row => row.sensitive)).toEqual([true, false]);
  await expect(wallet.saveGuidedImport('bleib', facts, [{ index: 0 }, { index: 1 }], plan.revision)).rejects.toThrow('review_changed');
  await wallet.saveGuidedImport('bleib', facts, [{ index: 0 }, { index: 1 }], plan.revision, undefined, [0]);
  const saved = await wallet.memoryIndex();
  expect(Object.fromEntries(saved.map(item => [item.title, item.privateEntry]))).toEqual({ 'I prefer quiet hotels.': true, 'I prefer green tea.': false });
});

it('keeps companion entry metadata unchanged in a portable backup by default', async () => {
  const source = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const markdown = 'Synthetic note about a moon map.';
    const entry = await source.putEntry({ id: crypto.randomUUID(), version: 1, title: 'Moon map',
      kind: 'preferences', sensitive: false, sourceId: 'a'.repeat(64) }, markdown);
    await source.commit({ entries: [entry] });
    const contents = parseBackup(await openBackup(await recoveryKey(), await source.backup()));
    expect(contents.entries).toEqual([{ entry, markdown }]);
  } finally {
    source.close();
  }
});
