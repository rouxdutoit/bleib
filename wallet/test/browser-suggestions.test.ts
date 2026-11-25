import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential, type BrowserSite } from '../src/browser-memory.js';
import { LocalPicker, type Picker, type SlotScore } from '../src/picker.js';
import { provenNeed } from '../src/picker-learning.js';
import { formatMemory } from '../src/memory.js';
import { randomUUID } from 'node:crypto';
import { prepareKit, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

const passphrase = 'synthetic local learning wallet';
const draft = 'Plan a flight and a vegetarian meal';
const en = { seat: 'I prefer aisle seats', diet: 'I am vegetarian', health: 'I have asthma' };
let root: string;
let home: string;
let wallet: Wallet;
let browser: string;
let scores: SlotScore[];
let failReceipt: boolean;
const model: Picker = { needs: async () => scores, memory: async () => [{ slot: 'health.condition', score: 0.95 }] };

function localWallet(picker: LocalPicker) {
  return new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000, picker, beforeCommit(change) {
    if (failReceipt && change.receipts?.length) throw new Error('Receipt failure');
  } });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-suggestion-'));
  home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  scores = [{ slot: 'travel.seat', score: 0.99 }, { slot: 'food.diet', score: 0.98 }];
  failReceipt = false;
  const picker = new LocalPicker(async () => model);
  await picker.load();
  wallet = localWallet(picker);
  await wallet.unlock(passphrase);
  browser = await wallet.connectBrowser(() => true);
  await capture(en.seat);
  await capture(en.diet);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

const credential = (site: BrowserSite) => browserCredential(browser, site);
const capture = (note: string) => wallet.proposeBrowser({ action: 'propose', site: 'chatgpt', credential: credential('chatgpt'), note, capture: 'offer' });
const offer = (request = draft, site: BrowserSite = 'claude') =>
  wallet.quietBrowser({ action: 'quiet', credential: credential(site), site, request, language: 'en' });
const pick = (ticket: string, include: number[], mode: 'add' | 'automatic' | 'remove' | 'dismiss' = 'add', site: BrowserSite = 'claude') =>
  wallet.pickBrowser({ action: 'pick', site, credential: credential(site), ticket, include, mode });

async function ticket(request = draft) {
  const shown = await offer(request);
  if (shown.state !== 'suggested') throw new Error(`Expected a suggestion, received ${shown.state}`);
  return shown.ticket;
}

it('suggests before asking and binds approval and the receipt to the kept pill', async () => {
  const shown = await offer();
  expect(shown).toMatchObject({ state: 'suggested', automatic: false,
    pills: [{ detail: 'aisle seats' }, { detail: en.diet }] });
  const token = await ticket();
  expect(await wallet.receipts()).toEqual([]);
  await expect(pick(token, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  await expect(pick(token, [1], 'remove')).resolves.toEqual({ state: 'removed' });
  await expect(pick(token, [1])).resolves.toEqual({ state: 'invalid' });
  await expect(pick(token, [0], 'add', 'gemini')).resolves.toEqual({ state: 'stale' });
  const pending = await pick(token, [0]);
  if (pending.state !== 'approval_required') throw new Error('Expected first-use consent.');
  expect(JSON.stringify(await wallet.approvals())).not.toContain(en.diet);
  await wallet.approve(pending.grant_request_id, 'introduce', false);
  const parallel = await ticket();
  await expect(pick(parallel, [0])).resolves.toMatchObject({ state: 'approval_required' });
  await expect(pick(parallel, [], 'dismiss')).resolves.toMatchObject({ state: 'dismissed' });
  await expect(pick(token, [0])).resolves.toMatchObject({ state: 'released', content: 'About me: aisle seats' });
  expect((await wallet.receipts())[0]).toMatchObject({ content: 'About me: aisle seats' });
  await expect(pick(token, [0])).resolves.toEqual({ state: 'stale' });
  const declined = await ticket();
  await expect(pick(declined, [], 'dismiss')).resolves.toEqual({ state: 'dismissed' });
  expect(await wallet.verifyReceipts()).toMatchObject({ count: 1 });
  await wallet.lock();
  const state = await Store.unlock(home, passphrase);
  expect(state.pickerLearning).toMatchObject({ 'travel.seat': { 0.98: { added: 1, dismissed: 2 } },
    'food.diet': { 0.98: { added: 0, removed: 1, dismissed: 2 } } });
  state.close();
});

it('keeps Automatic off at launch despite explicit legacy approval and Add feedback', async () => {
  scores = [{ slot: 'travel.seat', score: 0.99 }];
  const request = 'Plan a flight';
  const first = await ticket(request);
  const pending = await pick(first, [0]);
  if (pending.state !== 'approval_required') throw new Error('Expected first-use consent.');
  await wallet.approve(pending.grant_request_id, 'introduce', false);
  await expect(pick(first, [0])).resolves.toMatchObject({ state: 'released' });
  const ai = (await wallet.grants()).agents.find(agent => agent.browserSite === 'claude')!;
  expect(ai.automatic).toBe(false);
  await expect(wallet.automatic(ai.id, true)).rejects.toThrow('unavailable');
  await wallet.lock();
  const store = await Store.unlock(home, passphrase);
  await store.commit({ agents: [{ ...store.agents.get(ai.id)!, introduced: {
    destination: ai.destination.value, time: new Date().toISOString(),
  } }], pickerLearning: { 'travel.seat': { 0.98: { added: 1000, dismissed: 0, removed: 0 } } } });
  store.close();
  await wallet.unlock(passphrase);
  const shown = await offer(request);
  expect(shown).toMatchObject({ automatic: false });
  if (shown.state !== 'suggested') throw new Error('Expected a manual offer.');
  await expect(pick(shown.ticket, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  await expect(pick(shown.ticket, [0])).resolves.toMatchObject({ state: 'approval_required' });
  expect(await offer(request, 'gemini')).toMatchObject({ automatic: false });

  await wallet.markPrivateKinds(['preferences']);
  const hidden = await offer(request);
  expect(hidden).toMatchObject({ automatic: false, pills: [{ privateDetail: true }] });
  expect(JSON.stringify(hidden)).not.toContain('aisle');
  if (hidden.state !== 'suggested') throw new Error('Expected a private suggestion.');
  await expect(pick(hidden.ticket, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  await expect(pick(hidden.ticket, [0])).resolves.toMatchObject({ state: 'approval_required' });
  await wallet.resetPicker();
  await wallet.markPrivateKinds([]);
  expect(await offer(request)).toMatchObject({ automatic: false });
});

it('requires a predeclared confidence bound above 90% for the exact need and language', () => {
  const need = { slot: 'travel.seat', score: 0.99 } as const;
  const evidence = { 'travel.seat': { en: { correct: 25, total: 25 } } };
  expect(provenNeed(evidence, need, 'en')).toBe(true);
  expect(provenNeed({ 'travel.seat': { en: { correct: 24, total: 24 } } }, need, 'en')).toBe(false);
  expect(provenNeed({ 'travel.seat': { en: { correct: 90, total: 100 } } }, need, 'en')).toBe(false);
  expect(provenNeed(evidence, need, 'de')).toBe(false);
  expect(provenNeed(evidence, { ...need, slot: 'food.diet' }, 'en')).toBe(false);
  expect(provenNeed(evidence, { ...need, score: 0.89 }, 'en')).toBe(false);
});

it('rejects a changed entry, suppresses exact private content and fails closed on receipt failure', async () => {
  const token = await ticket();
  const seat = (await wallet.entries()).find(entry => entry.slot === 'travel.seat')!;
  await wallet.edit(seat.id, seat.version, { kind: 'preferences', title: 'A seat', body: 'I prefer window seats', sensitive: false });
  await expect(pick(token, [0])).resolves.toEqual({ state: 'stale' });
  await wallet.pasteMemory('Claude', en.health);
  const item = (await wallet.proposals())[0]!;
  await wallet.decideProposal(item.id, 'save', { kind: 'health', title: en.health, content: en.health });
  const health = (await wallet.entries()).find(entry => entry.kind === 'health')!;
  await wallet.edit(health.id, health.version, { kind: 'health', title: en.health, body: en.health, sensitive: true, ownerOnly: false });
  scores = [{ slot: 'health.condition', score: 1 }];
  const shown = await offer('Plan a run for my asthma');
  expect(shown).toMatchObject({ automatic: false });
  expect(shown).not.toHaveProperty('privateKinds');
  expect(shown).toHaveProperty('pills', [{ index: 0, privateDetail: true }]);
  expect(JSON.stringify(shown)).not.toMatch(/health|asthma/iu);
  if (shown.state !== 'suggested') throw new Error('Expected an ask-first pill.');
  const pending = await pick(shown.ticket, [0]);
  if (pending.state !== 'approval_required') throw new Error('Expected a private approval.');
  await expect(wallet.approve(pending.grant_request_id, 'introduce', false)).rejects.toThrow('once');
  await wallet.approve(pending.grant_request_id, 'once', false);
  failReceipt = true;
  await expect(pick(shown.ticket, [0])).rejects.toThrow('Receipt failure');
  failReceipt = false;
  await wallet.unlock(passphrase);
  expect(await wallet.receipts()).toEqual([]);
  expect(await offer('Plan a run for my asthma')).toMatchObject({ automatic: false });
});

it('uses the keyword fallback while the model is loading and after it fails', async () => {
  await wallet.lock();
  let fail!: (error: Error) => void;
  const picker = new LocalPicker(() => new Promise((_resolve, reject) => { fail = reject; }));
  wallet = localWallet(picker);
  await wallet.unlock(passphrase);
  expect((await wallet.entries()).find(entry => entry.title === en.seat)?.slot).toBe('travel.seat');
  const request = 'Plan a flight';
  expect(await offer(request)).toMatchObject({ automatic: false, pills: [{ detail: 'aisle seats' }] });
  fail(new Error('Missing model'));
  await picker.load();
  expect(await offer(request)).toMatchObject({ automatic: false, pills: [{ detail: 'aisle seats' }] });
});

it('assigns older memories using the same templates and labels as a new save', async () => {
  await wallet.lock();
  const store = await Store.unlock(home, passphrase);
  const id = randomUUID();
  const time = new Date().toISOString();
  const title = 'I like green tea';
  const entry = await store.putEntry({ id, title, kind: 'preferences', version: 1, sensitive: false, slot: 'tea' },
    formatMemory(title, {}, { id, title, kind: 'preferences', sensitive: false, updated: time, created: time }));
  await store.commit({ entries: [entry] });
  store.close();
  await wallet.unlock(passphrase);
  expect((await wallet.entries()).find(entry => entry.id === id)).toMatchObject({ slot: 'food.drink', captureSlot: 'tea', version: 1 });
  await wallet.lock();
  const reopened = await Store.unlock(home, passphrase);
  expect(reopened.entries.get(id)?.slot).toBe('food.drink');
  reopened.close();
});

it('keeps model categorization separate from automatic memory replacement', async () => {
  await wallet.pasteMemory('Claude', 'I like green tea');
  const item = (await wallet.proposals())[0]!;
  await wallet.decideProposal(item.id, 'save');
  const first = (await wallet.entries()).find(entry => entry.slot === 'food.drink');
  expect(first?.captureSlot).toBeUndefined();
  await expect(capture('I prefer cold tea')).resolves.toMatchObject({ state: 'saved' });
  expect((await wallet.entries()).filter(entry => entry.slot === 'food.drink')).toHaveLength(2);
});
