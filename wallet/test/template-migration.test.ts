import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { UserError, type Entry } from '../src/domain.js';
import { formatMemory } from '../src/memory.js';
import { LocalPicker, templateRulesVersion } from '../src/picker.js';
import { prepareRecovery, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

const passphrase = 'synthetic template rules migration wallet';
const training = 'I am training for a 10k run in spring.';
const asthma = 'I have mild asthma.';
const units = 'I prefer distances in kilometres.';
const olderVersion = templateRulesVersion - 1;
let home: string;
let wallet: Wallet | undefined;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'bleib-template-'));
  const setup = await prepareRecovery(home);
  await setup.confirm(setup.word, passphrase);
});

afterEach(async () => {
  await wallet?.lock();
  wallet = undefined;
  vi.restoreAllMocks();
  await rm(home, { recursive: true, force: true });
});

function seed(store: Store, body: string, fields: Partial<Entry> = {}, metadata: Record<string, unknown> = {}) {
  const identity = { id: randomUUID(), title: body, kind: 'preferences' as const, sensitive: false, ...fields };
  const time = '2026-11-30T00:00:00.000Z';
  return store.putEntry({ ...identity, version: 1, slot: 'unclassified', ...fields },
    formatMemory(body, metadata, { ...identity, updated: time, created: time }));
}

it('rechecks legacy unmatched notes once and offers the training note with asthma in the Private ask', async () => {
  const store = await Store.unlock(home, passphrase);
  const rows = await Promise.all([
    seed(store, training, { kind: 'activities' }),
    seed(store, asthma, { kind: 'health', sensitive: true, slot: 'health.condition' }),
    seed(store, units),
    seed(store, 'I am training for a 5k run in spring.', { category: 'food' }),
    seed(store, 'I am training for a 5k run in summer.', { captureSlot: 'seat' }),
    seed(store, 'I am training for a 5k run in autumn.', {}, { x_classification_confirmed: true }),
    seed(store, 'I am training for a 5k run in winter.', { slot: 'education.course' }),
  ]);
  const superseded = await seed(store, 'I am training for a triathlon in spring.', { supersededBy: rows[0]!.id });
  await store.commit({ entries: [...rows, superseded], templateRulesVersion: olderVersion });
  const persisted = store.entries.get(rows[0]!.id)!;
  expect(persisted.memoryId).toBe(superseded.id);
  store.close();

  const loadModel = vi.fn(async () => ({ needs: async () => [] }));
  const commits = vi.fn();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 120_000, picker: new LocalPicker(loadModel), beforeCommit: commits });
  await wallet.unlock(passphrase);
  expect(commits).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(commits).toHaveBeenCalledWith({
    entries: [{ ...persisted, slot: 'activities.sport' }], templateRulesVersion,
  }));
  expect(loadModel).not.toHaveBeenCalled();
  const credential = browserCredential(await wallet.connectBrowser(() => true), 'claude');
  const offer = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', language: 'en',
    request: 'Any breathing tips for my long run on Sunday?' });
  if (offer.state !== 'suggested') throw new Error('Expected the protected offer.');
  expect(offer.automaticIndices).toEqual([]);
  expect(offer.pills.filter(pill => 'privateDetail' in pill)).toHaveLength(1);
  expect(JSON.stringify(offer)).not.toContain(asthma);
  const words = await wallet.askWordsBrowser({ action: 'ask-words', credential, site: 'claude', ticket: offer.ticket });
  expect(words).toMatchObject({ state: 'words', words: expect.arrayContaining([
    expect.objectContaining({ text: training.slice(0, -1) }),
    expect.objectContaining({ text: asthma, private: true }),
  ]) });

  await wallet.lock();
  const compact = await Store.unlock(home, passphrase);
  expect(compact.templateRulesVersion).toBe(templateRulesVersion);
  expect([...compact.entries.values()].map(({ slot }) => slot)).toEqual([
    'activities.sport', 'health.condition', 'unclassified', 'unclassified', 'unclassified', 'unclassified', 'education.course', 'unclassified',
  ]);
  await compact.purgeDeletions(Infinity, true);
  compact.close();

  const readEntry = vi.spyOn(Store.prototype, 'readEntry');
  commits.mockClear();
  await wallet.unlock(passphrase);
  await new Promise(resolve => setTimeout(resolve, 60));
  await wallet.ownerStatus();
  expect(readEntry).not.toHaveBeenCalled();
  expect(commits).not.toHaveBeenCalled();
});

it('leaves the old version recorded if the final batch cannot commit', async () => {
  const store = await Store.unlock(home, passphrase);
  const first = await seed(store, training);
  const unmatched = await Promise.all(Array.from({ length: 31 }, () => seed(store, units)));
  const last = await seed(store, 'I am training for a marathon in spring.');
  await store.commit({ entries: [first, ...unmatched, last], templateRulesVersion: olderVersion });
  store.close();

  const completed = vi.fn();
  let interrupted = false;
  wallet = new Wallet(home, 'http://127.0.0.1', {
    idleMs: 120_000, picker: new LocalPicker(async () => ({ needs: async () => [] })),
    beforeCommit(change) {
      if (change.templateRulesVersion !== templateRulesVersion) return;
      completed(change);
      if (!interrupted) {
        interrupted = true;
        throw new UserError('The fixture interrupted the final batch.');
      }
    },
  });
  await wallet.unlock(passphrase);
  await vi.waitFor(() => expect(completed).toHaveBeenCalledTimes(1));
  await wallet.lock();
  const partial = await Store.unlock(home, passphrase);
  expect(partial.templateRulesVersion).toBe(olderVersion);
  expect(partial.entries.get(first.id)?.slot).toBe('activities.sport');
  expect(partial.entries.get(last.id)?.slot).toBe('unclassified');
  partial.close();

  await wallet.unlock(passphrase);
  await vi.waitFor(() => expect(completed).toHaveBeenCalledTimes(2));
  await wallet.lock();
  const complete = await Store.unlock(home, passphrase);
  expect(complete.templateRulesVersion).toBe(templateRulesVersion);
  expect(complete.entries.get(last.id)?.slot).toBe('activities.sport');
  complete.close();
});
