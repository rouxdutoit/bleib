import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// Finding 31: one Delete takes out many memories, or one AI's whole import, and one Undo brings back exactly those.
// Finding 27: Search Your bleib at the composer finds memories by their words, Private ones by category only.
const passphrase = 'synthetic bulk delete wallet';
let root: string;
let wallet: Wallet;
let now: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-bulk-delete-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  now = Date.now();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60 * 60_000, now: () => now });
  await wallet.unlock(passphrase);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

const live = async () => (await wallet.entries()).map(({ id, version, title }) => ({ id, version, title }));

async function importFrom(source: 'ChatGPT' | 'Claude', facts: string[]) {
  const plan = await wallet.guidedImportPreview(facts);
  await wallet.saveGuidedImport(source, facts, facts.map((_, index) => ({ index })), plan.revision);
}

it('deletes many memories in one step and one Undo restores exactly those, as new versions', async () => {
  for (const body of ['I read before bed.', 'I prefer oat flat whites.', 'I cycle on weekends.', 'I work as an editor.']) {
    await wallet.newMemory(body, undefined, false, undefined);
  }
  const before = await live();
  const chosen = before.slice(0, 3);
  const { token, count } = await wallet.deleteEntries(chosen.map(({ id, version }) => ({ id, version })));
  expect(count).toBe(3);
  expect((await live()).map(item => item.id)).toEqual([before[3]!.id]);
  await expect(wallet.undoDeletion(token)).resolves.toEqual({ count: 3 });
  const after = await live();
  expect(after.map(item => item.id).sort()).toEqual(before.map(item => item.id).sort());
  for (const item of chosen) expect(after.find(entry => entry.id === item.id)?.version).toBe(item.version + 1);
  await expect(wallet.undoDeletion(token)).rejects.toThrow('no longer');
});

it('deletes nothing when one chosen memory changed since it was selected', async () => {
  await wallet.newMemory('I read before bed.', undefined, false, undefined);
  await wallet.newMemory('I cycle on weekends.', undefined, false, undefined);
  const [first, second] = await live();
  await expect(wallet.deleteEntries([{ id: first!.id, version: first!.version }, { id: second!.id, version: second!.version + 1 }]))
    .rejects.toThrow('changed');
  expect(await live()).toHaveLength(2);
});

it('keeps Undo for ten minutes, then the deleted memories are gone for good', async () => {
  await wallet.newMemory('I read before bed.', undefined, false, undefined);
  await wallet.newMemory('I cycle on weekends.', undefined, false, undefined);
  const { token } = await wallet.deleteEntries((await live()).map(({ id, version }) => ({ id, version })));
  now += 10 * 60_000 + 1;
  await expect(wallet.undoDeletion(token)).rejects.toThrow('no longer');
  expect(await live()).toEqual([]);
});

it('lists each AI’s import, so all of ChatGPT’s import goes in one Delete and comes back with one Undo', async () => {
  await importFrom('ChatGPT', ['I read before bed.', 'I prefer oat flat whites.', 'I cycle on weekends.']);
  await importFrom('Claude', ['I work as an editor.']);
  await wallet.newMemory('I take the train to work.', undefined, false, undefined);
  const sources = await wallet.importSources();
  expect(sources.map(item => [item.source, item.items.length]).sort()).toEqual([['ChatGPT', 3], ['Claude', 1]]);
  const chatgpt = sources.find(item => item.source === 'ChatGPT')!;
  const { token } = await wallet.deleteEntries(chatgpt.items);
  expect((await live()).map(item => item.title).sort()).toEqual(['I take the train to work.', 'I work as an editor.'].sort());
  expect((await wallet.importSources()).map(item => item.source)).toEqual(['Claude']);
  await wallet.undoDeletion(token);
  expect(await live()).toHaveLength(5);
});

it('searches what this AI may be offered by its words, folding case and accents, and names a Private one by category', async () => {
  await wallet.connectBrowser(() => true);
  const account = 'a'.repeat(32);
  const credential = browserCredential('search ' + account, 'claude');
  await expect(wallet.browserCredentialFor('claude', credential, account)).resolves.toEqual({ state: 'ready' });
  await wallet.newMemory('I have asthma.', 'health', true, undefined);
  await wallet.newMemory('I prefer aisle seats.', undefined, false, undefined);
  await wallet.newMemory('Ich trinke gern Café au lait.', undefined, false, undefined);
  const search = async (query: string) => {
    const result = await wallet.searchBrowser(credential, 'claude', query);
    if (result.state !== 'picks') throw new Error(`Expected picks, received ${result.state}`);
    return result.picks;
  };
  const [asthma, ...others] = await search('asthma');
  expect(others).toEqual([]);
  expect(asthma).toMatchObject({ category: 'health', private: true });
  expect(asthma).not.toHaveProperty('detail');
  expect((await search('AISLE seats')).map(pick => pick.detail)).toEqual([expect.stringMatching(/aisle/iu)]);
  expect(await search('cafe')).toHaveLength(1);
  expect(await search('window')).toEqual([]);
  // 0.9.11 P2: a Private memory that matches but can't be offered here is reported, so the sheet can say so.
  await wallet.newMemory('I had knee surgery last year and avoid running downhill.', 'health', true, undefined);
  const knee = await wallet.searchBrowser(credential, 'claude', 'knee');
  expect(knee).toEqual({ state: 'picks', picks: [], privateHidden: true });
  expect(await wallet.searchBrowser(credential, 'claude', 'window')).toMatchObject({ privateHidden: false });
  expect(await search('  ')).toHaveLength(3);
  await expect(wallet.searchBrowser(browserCredential('someone else', 'claude'), 'claude', 'asthma')).resolves.toEqual({ state: 'denied' });
});
