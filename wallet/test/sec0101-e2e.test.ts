import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCommand, browserCredential } from '../src/browser-memory.js';
import { LocalPicker, type Picker } from '../src/picker.js';
import { prepareKit, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

const passphrase = 'synthetic sec0101 wallet';
const account = 'a'.repeat(32);
const other = 'b'.repeat(32);
const model: Picker = { needs: async () => [], memory: async () => [] };
let root: string;
let wallet: Wallet;
let now: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-sec0101-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => model);
  await picker.load();
  now = Date.now();
  wallet = new Wallet(home, 'http://127.0.0.1', { now: () => now, idleMs: 60 * 60_000, picker, acknowledgeBrowserWrites: true, kindScopedBrowserAutomatic: true, browserAutomaticDefault: true });
  await wallet.unlock(passphrase);
  await wallet.connectBrowser(() => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

async function keep(...sentences: string[]) {
  const preview = await wallet.guidedImportPreview(sentences);
  await wallet.saveGuidedImport('ChatGPT', sentences, sentences.map((_, index) => ({ index })), preview.revision);
  return wallet.entries();
}
async function session(site: 'claude' | 'chatgpt' | 'gemini', workspace?: string) {
  const credential = browserCredential('workspace ' + site + (workspace ?? 'unknown'), site);
  await expect(wallet.browserCredentialFor(site, credential, workspace)).resolves.toEqual({ state: 'ready' });
  return credential;
}
const quiet = (credential: string, site: 'claude' | 'chatgpt', request: string) =>
  wallet.quietBrowser({ action: 'quiet', credential, site, request, language: 'en', defaultAutomatic: true });

async function suggested(credential: string, site: 'chatgpt' | 'claude', request: string) {
  const result = await quiet(credential, site, request);
  if (result.state !== 'suggested') throw new Error(`Expected a suggestion, received ${result.state}`);
  return result;
}

it('adds a public city on first contact and offers family details for a tap', async () => {
  await keep('I live in Porto.', 'I have two kids aged 5 and 8.', 'My parents live in Vienna.');
  const credential = await session('chatgpt', account);
  const weekend = await suggested(credential, 'chatgpt', 'Plan my weekend');
  expect(weekend.pills).toMatchObject([{ detail: 'I live in Porto' }]);
  expect(weekend.automaticIndices).toEqual([0]);
  const gift = await suggested(credential, 'chatgpt', 'Gift ideas for my parents');
  expect(gift.pills).toMatchObject([{ detail: 'My parents live in Vienna' }]);
  expect(gift.automaticIndices).toEqual([]);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: gift.ticket,
    include: [0], mode: 'once' })).resolves.toMatchObject({ state: 'released', content: 'About me: My parents live in Vienna.' });
  await expect(wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: weekend.ticket,
    include: weekend.automaticIndices, mode: 'automatic' })).resolves.toMatchObject({ state: 'released', content: 'About me: I live in Porto.' });
});

it('keeps an unverified account on manual Add', async () => {
  await keep('I live in Porto.');
  const credential = await session('chatgpt');
  const shown = await suggested(credential, 'chatgpt', 'Plan my weekend');
  expect(shown.pills).toMatchObject([{ detail: 'I live in Porto' }]);
  expect(shown.automaticIndices).toEqual([]);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: shown.ticket,
    include: [0], mode: 'automatic' })).resolves.toEqual({ state: 'stale' });
});

it('binds each suggestion to its recipient and keeps Private details behind Share', async () => {
  await keep('I live in Porto.', 'I have asthma.');
  const credential = await session('chatgpt', account);
  const otherAccount = await session('chatgpt', other);
  const claude = await session('claude', account);
  const request = 'Plan a hike near me for my weekend';
  const shown = await suggested(credential, 'chatgpt', request);
  expect(shown.pills).toMatchObject([{ detail: 'I live in Porto' }, { privateDetail: true }]);
  expect(shown.automaticIndices).toEqual([0]);
  const pick = { action: 'pick', ticket: shown.ticket, include: shown.automaticIndices, mode: 'automatic' } as const;
  for (const [site, recipient] of [['chatgpt', otherAccount], ['claude', claude]] as const) {
    await expect(wallet.pickBrowser({ ...pick, site, credential: recipient })).resolves.toEqual({ state: 'stale' });
  }
  for (const [mode, state] of [['automatic', 'stale'], ['once', 'private_required'], ['add', 'private_required']] as const) {
    const offer = await suggested(credential, 'chatgpt', request);
    const detail = offer.pills.find(pill => 'privateDetail' in pill);
    expect(detail).toBeDefined();
    await expect(wallet.pickBrowser({ ...pick, site: 'chatgpt', credential, ticket: offer.ticket,
      include: [detail!.index], mode })).resolves.toMatchObject({ state });
  }
});

it.each([
  ['location', 'My parents live in Porto.', 'Gift ideas for my parents', 'people.parent'],
  ['relationships', 'My parents live in Porto.', 'Gift ideas for my parents', 'people.parent'],
  ['location', 'I have a brother in Berlin.', 'Gift ideas for my brother', 'people.sibling'],
  ['work', 'I work in Munich.', 'Find a lunch place near my office', 'location.office'],
  ['location', 'I live in Porto.', 'Plan a flight from home', 'location.home'],
] as const)('uses Always ask for %s on %s', async (category, sentence, request, slot) => {
  const [entry] = await keep(sentence);
  expect(entry).toMatchObject({ slot, sensitive: false });
  const credential = await session('chatgpt', account);
  const before = await suggested(credential, 'chatgpt', request);
  expect(before.automaticIndices).toEqual(slot.startsWith('people.') ? [] : [0]);
  await wallet.markPrivateKinds([category], () => true);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: before.ticket,
    include: [0], mode: 'automatic' })).resolves.toEqual({ state: 'stale' });
  const after = await suggested(credential, 'chatgpt', request);
  expect(after.automaticIndices).toEqual([]);
  expect(after.pills).toEqual([{ index: 0, privateDetail: true }]);
});

it('honours the owner’s Private flag on a city', async () => {
  const [entry] = await keep('I live in Porto.');
  await wallet.edit(entry!.id, entry!.version, { title: entry!.title, body: 'I live in Porto.', kind: 'location', sensitive: true, ownerOnly: false }, () => true);
  const credential = await session('chatgpt', account);
  const shown = await suggested(credential, 'chatgpt', 'Plan my weekend');
  expect(shown.pills).toEqual([{ index: 0, privateDetail: true }]);
  expect(shown.automaticIndices).toEqual([]);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'chatgpt', credential, ticket: shown.ticket,
    include: [0], mode: 'once' })).resolves.toMatchObject({ state: 'private_required' });
});

it('keeps an edited multiline memory outside the automatic path', async () => {
  const [entry] = await keep('I live in Porto.');
  await wallet.edit(entry!.id, entry!.version, { title: entry!.title, body: 'I live in Porto.\nI have asthma.',
    kind: 'location', sensitive: false, ownerOnly: false }, () => true);
  expect(await wallet.entries()).toMatchObject([{ slot: 'unclassified', sensitive: true }]);
  const credential = await session('chatgpt', account);
  await expect(quiet(credential, 'chatgpt', 'Plan my weekend')).resolves.toMatchObject({ state: 'no_match' });
});

it('rejects the retired browser choice while preserving the owner’s automatic setting', async () => {
  const [seat] = await keep('I prefer aisle seats.');
  const credential = await session('claude', account);
  const flight = 'Plan a flight to Lisbon';
  for (let count = 0; count < 2; count++) {
    const offer = await suggested(credential, 'claude', flight);
    const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: offer.ticket, include: [0], mode: 'once' });
    if (released.state !== 'released') throw new Error(released.state);
    await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  }
  const ai = (await wallet.grants(() => true)).agents.find(agent => agent.browserSite === 'claude' && agent.destination.value.endsWith(account))!;
  await wallet.automatic(ai.id, false, () => true);
  const off = await suggested(credential, 'claude', flight);
  const pick = { action: 'pick', site: 'claude', credential, ticket: off.ticket, include: [0] };
  expect(browserCommand.safeParse({ ...pick, mode: 'once' }).success).toBe(true);
  expect(browserCommand.safeParse({ ...pick, mode: 'introduce' }).success).toBe(false);
  expect(off.automaticIndices).toEqual([]);
  expect((await wallet.memoryDetail(seat!.id, () => true)).choices.find(item => item.id === ai.id)).toMatchObject({ choice: 'ask' });
  expect((await wallet.grants(() => true)).agents.find(item => item.id === ai.id)).toMatchObject({ automatic: false });
});

it('loads legacy category defaults without granting access to Private details', async () => {
  const credential = await session('claude', account);
  await wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const agent = [...store.agents.values()].find(item => item.browserSite === 'claude' && item.destination.value.endsWith(account))!;
    await store.commit({ agents: [{ ...agent, alwaysOffered: ['travel'], memoryDefaults: { health: 'always', relationships: 'always' } }] });
  } finally { store.close(); }
  await wallet.unlock(passphrase);
  await keep('I have asthma.', 'My sister is called Example.');
  const shown = await suggested(credential, 'claude', 'Plan a hike for this weekend and a gift for my sister');
  expect(shown.pills).toEqual([{ index: 0, privateDetail: true }, { index: 1, privateDetail: true }]);
  expect(shown.automaticIndices).toEqual([]);
});
