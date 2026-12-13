import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential, type BrowserSite } from '../src/browser-memory.js';
import { LocalPicker, type Picker, type SlotScore } from '../src/picker.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// LOOPFIX 6 P1-3 (real-site finding 16): in a chat the person's Add tap is the consent for an everyday detail, the
// first time per AI and whether or not bleib can read the chat's account. Only Private details open the approval
// window, every time. These run with the extension's own wallet options.
const passphrase = 'synthetic sharing defaults wallet';
const seat = 'I prefer aisle seats';
const health = 'I have asthma';
const account = 'c'.repeat(32);
let scores: SlotScore[];
const model: Picker = { needs: async () => scores, memory: async () => [] };
let root: string;
let wallet: Wallet;
let owner: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-sharing-defaults-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  scores = [{ slot: 'travel.seat', score: 0.99 }];
  const picker = new LocalPicker(async () => model);
  await picker.load();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000, picker, acknowledgeBrowserWrites: true, kindScopedBrowserAutomatic: true });
  await wallet.unlock(passphrase);
  owner = await wallet.connectBrowser(() => true);
  await wallet.proposeBrowser({ action: 'propose', site: 'chatgpt', credential: browserCredential(owner, 'chatgpt'), note: seat, capture: 'offer' });
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

// A chat whose account bleib can't read, as on real ChatGPT today (its profile button carries no account id).
async function unknownAccount(site: BrowserSite = 'chatgpt') {
  const credential = browserCredential('unknown account ' + site, site);
  await expect(wallet.browserCredentialFor(site, credential)).resolves.toEqual({ state: 'ready' });
  return credential;
}

async function knownAccount(site: BrowserSite = 'claude') {
  const credential = browserCredential('known account ' + site, site);
  await expect(wallet.browserCredentialFor(site, credential, account)).resolves.toEqual({ state: 'ready' });
  return credential;
}

async function add(credential: string, site: BrowserSite, request: string) {
  const shown = await wallet.quietBrowser({ action: 'quiet', credential, site, request, language: 'en' });
  if (shown.state !== 'suggested') throw new Error(`Expected a suggestion, received ${shown.state}`);
  return { shown, picked: await wallet.pickBrowser({ action: 'pick', site, credential, ticket: shown.ticket, include: shown.pills.map(pill => pill.index), mode: 'once' }) };
}

async function privateHealth() {
  await wallet.pasteMemory('Claude', health);
  const item = (await wallet.proposals())[0]!;
  await wallet.decideProposal(item.id, 'save', { kind: 'health', title: health, content: health });
  const entry = (await wallet.entries()).find(item => item.kind === 'health')!;
  await wallet.edit(entry.id, entry.version, { kind: 'health', title: health, body: health, sensitive: true, ownerOnly: false });
  scores = [{ slot: 'health.condition', score: 1 }];
}

it('adds an everyday detail on the Add tap with no approval, the first time and every time, on an unknown account too', async () => {
  for (const [credential, site] of [[await unknownAccount(), 'chatgpt'], [await knownAccount(), 'claude']] as const) {
    for (const request of ['Plan a flight to Lisbon', 'Book a flight to Rome']) {
      const { shown, picked } = await add(credential, site, request);
      expect(shown.pills).toMatchObject([{ detail: seat }]);
      expect(picked).toMatchObject({ state: 'released', content: 'About me: I prefer aisle seats.' });
      expect(await wallet.approvals()).toEqual([]);
    }
  }
  // Receipts are still committed before each disclosure.
  expect((await wallet.receipts()).map(receipt => receipt.content)).toEqual(Array(4).fill('About me: I prefer aisle seats.'));
});

it('requires sealed Share for a Private detail every time, on known and unknown accounts', async () => {
  await privateHealth();
  for (const [credential, site] of [[await unknownAccount(), 'chatgpt'], [await knownAccount(), 'claude']] as const) {
    const first = await add(credential, site, 'Plan a run for my asthma');
    expect(first.shown.pills).toEqual([{ index: 0, privateDetail: true }]);
    expect(first.picked).toEqual({ state: 'private_required' });
    expect(await wallet.approvals()).toEqual([]);
    const exact = await wallet.askWordsBrowser({ action: 'ask-words', site, credential, ticket: first.shown.ticket });
    expect(exact).toMatchObject({ state: 'words', words: [{ index: 0, text: health + '.', private: true }] });
    await expect(wallet.pickBrowser({ action: 'pick', site, credential, ticket: first.shown.ticket, include: [0], mode: 'private' }))
      .resolves.toMatchObject({ state: 'released' });
    await expect(add(credential, site, 'Plan a run for my asthma')).resolves.toMatchObject({ picked: { state: 'private_required' } });
  }
});

it('lists each AI once under Sharing, however many accounts reached it, and Suggest applies to all of them', async () => {
  await unknownAccount('chatgpt');
  await knownAccount('gemini');
  await unknownAccount('gemini');
  const entry = (await wallet.entries())[0]!;
  const detail = await wallet.memoryDetail(entry.id, () => true);
  expect(detail.choices.map(row => row.name).sort()).toEqual(['ChatGPT', 'Claude', 'Gemini']);
  const gemini = detail.choices.find(row => row.name === 'Gemini')!;
  await wallet.memorySharing(entry.id, entry.version, gemini.id, 'ask', () => true);
  const agents = (await wallet.grants()).agents.filter(agent => agent.browserSite === 'gemini');
  const after = (await wallet.entries()).find(item => item.id === entry.id)!;
  expect(agents).toHaveLength(3);
  expect(agents.map(agent => after.sharing?.[agent.id])).toEqual(['ask', 'ask', 'ask']);
});
