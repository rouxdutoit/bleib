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
const pick = (ticket: string, include: number[], mode: 'add' | 'once' | 'private' | 'automatic' | 'remove' | 'dismiss' = 'add', site: BrowserSite = 'claude') =>
  wallet.pickBrowser({ action: 'pick', site, credential: credential(site), ticket, include, mode });

async function ticket(request = draft) {
  const shown = await offer(request);
  if (shown.state !== 'suggested') throw new Error(`Expected a suggestion, received ${shown.state}`);
  return shown.ticket;
}

it('suggests before asking and binds approval and the receipt to the kept pill', async () => {
  const shown = await offer();
  expect(shown).toMatchObject({ state: 'suggested', automatic: false,
    pills: [{ detail: 'I prefer aisle seats' }, { detail: en.diet }] });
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
  await expect(pick(token, [0])).resolves.toMatchObject({ state: 'released', content: 'About me: I prefer aisle seats.' });
  expect((await wallet.receipts())[0]).toMatchObject({ content: 'About me: I prefer aisle seats.' });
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

it('turns Automatic on only with first-share consent, writes the receipt and learns from chip removal', async () => {
  scores = [{ slot: 'travel.seat', score: 0.99 }];
  const ground = 'Plan a flight';
  const first = await offer(ground);
  if (first.state !== 'suggested') throw new Error('Expected first-use card.');
  expect(first).toMatchObject({ first: true, automaticIndices: [] });
  await expect(pick(first.ticket, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  await expect(pick(first.ticket, [0], 'once')).resolves.toMatchObject({ state: 'released' });
  const ai = (await wallet.grants()).agents.find(agent => agent.browserSite === 'claude')!;
  expect(ai.automatic).toBe(false);
  await wallet.automatic(ai.id, true);
  const shown = await offer(ground);
  if (shown.state !== 'suggested') throw new Error('Expected automatic release.');
  expect(shown).toMatchObject({ first: false, automaticIndices: [0] });
  const released = await pick(shown.ticket, [0], 'automatic');
  if (released.state !== 'released' || !('undo' in released)) throw new Error('Expected automatic release.');
  expect((await wallet.receipts())[0]).toMatchObject({ content: released.content, decisions: [{ mode: 'automatic' }] });
  const preview = { action: 'preview', site: 'claude', credential: credential('claude'), ask: { question: ground, language: 'en' } } as const;
  const manual = await wallet.previewBrowser(preview);
  if (manual.state !== 'approval_required') throw new Error('Expected manual preview approval.');
  await wallet.approve(manual.grant_request_id, 'once', false);
  expect(await wallet.previewBrowser(preview)).toMatchObject({ state: 'preview' });
  const undo = { action: 'undo-add', site: 'claude', credential: credential('claude'), ticket: released.undo } as const;
  await expect(wallet.undoBrowserAdd({ ...undo, site: 'gemini', credential: credential('gemini') })).resolves.toMatchObject({ state: 'stale' });
  await expect(wallet.undoBrowserAdd(undo)).resolves.toMatchObject({ state: 'removed' });
  await expect(wallet.undoBrowserAdd(undo)).resolves.toMatchObject({ state: 'stale' });
  const again = await offer(ground);
  if (again.state !== 'suggested') throw new Error('Expected a suggestion.');
  await pick(again.ticket, [0], 'remove');
  expect(await offer(ground)).toMatchObject({ automaticIndices: [] });
  expect(await offer(ground, 'gemini')).toMatchObject({ first: true, automaticIndices: [] });
});

it('keeps pins automatic and lower scores manual, and revalidates settings and kind privacy at release', async () => {
  const { id, version } = (await wallet.entries()).find(item => item.slot === 'food.diet')!;
  await wallet.setAlwaysAdd(id, version, true);
  scores = [{ slot: 'travel.seat', score: 0.92 }];
  const request = 'Plan a flight';
  const first = await offer(request);
  if (first.state !== 'suggested') throw new Error('Expected pinned detail.');
  expect(first.pills).toMatchObject([{ detail: en.diet }, { detail: 'I prefer aisle seats' }]);
  await expect(pick(first.ticket, [0], 'once')).resolves.toMatchObject({ state: 'released' });
  const ai = (await wallet.grants()).agents.find(agent => agent.browserSite === 'claude')!;
  expect(ai.automatic).toBe(false);
  await wallet.automatic(ai.id, true);
  const mixed = await offer(request);
  if (mixed.state !== 'suggested') throw new Error('Expected automatic and manual details.');
  expect(mixed.automaticIndices).toEqual([0]);
  await expect(pick(mixed.ticket, [0, 1], 'automatic')).resolves.toEqual({ state: 'stale' });
  await expect(pick(mixed.ticket, [0], 'automatic')).resolves.toMatchObject({ state: 'released', content: 'About me: I am vegetarian.' });
  await expect(pick(mixed.ticket, [1], 'once')).resolves.toMatchObject({ state: 'released', content: 'About me: I prefer aisle seats.' });
  expect(await offer('Explain the tides')).toMatchObject({ automaticIndices: [0] });
  expect(await offer('No personal information')).toMatchObject({ state: 'no_match' });
  const stale = await ticket(request);
  await wallet.automatic(ai.id, false);
  await expect(pick(stale, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  await wallet.automatic(ai.id, true);
  const changed = await ticket(request);
  await wallet.markPrivateKinds(['preferences']);
  await expect(pick(changed, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  const hidden = await offer(request);
  expect(hidden).toMatchObject({ automaticIndices: [], pills: [{ privateDetail: true }] });
  expect(JSON.stringify(hidden)).not.toContain('aisle');
});

it('does not enable automatic or hand back text if the first receipt fails', async () => {
  const first = await ticket();
  failReceipt = true;
  await expect(pick(first, [0], 'once')).rejects.toThrow('Receipt failure');
  failReceipt = false;
  await wallet.unlock(passphrase);
  expect(await wallet.receipts()).toEqual([]);
  expect((await wallet.grants()).agents.find(agent => agent.browserSite === 'claude')?.automatic).toBe(false);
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

// Founder, 30 Nov: a Private detail in a chat is shared by the person's own tap on the ask, with no passkey or
// passphrase. The tap is its own mode: it releases only an ask holding a Private detail, decides once, records the
// tap on the receipt and never turns Always Add on; the everyday Add still can't release a Private detail.
it('shares a Private detail on the ask\'s own tap, once, and records the tap', async () => {
  const everyday = await ticket();
  await expect(pick(everyday, [0], 'private')).resolves.toEqual({ state: 'stale' });
  await wallet.pasteMemory('Claude', en.health);
  const item = (await wallet.proposals())[0]!;
  await wallet.decideProposal(item.id, 'save', { kind: 'health', title: en.health, content: en.health });
  const health = (await wallet.entries()).find(entry => entry.kind === 'health')!;
  await wallet.edit(health.id, health.version, { kind: 'health', title: en.health, body: en.health, sensitive: true, ownerOnly: false });
  scores = [{ slot: 'health.condition', score: 1 }];
  const shown = await offer('Plan a run for my asthma');
  if (shown.state !== 'suggested') throw new Error('Expected an ask-first pill.');
  expect(shown).toHaveProperty('pills', [{ index: 0, privateDetail: true }]);
  // bleib's own frame shows the exact words (they never ride on the pill); a stale ticket or another AI gets none.
  const words = (ticket: string) => wallet.askWordsBrowser({ action: 'ask-words', site: 'claude', credential: credential('claude'), ticket });
  expect(await words(shown.ticket)).toEqual({ state: 'words', words: [{ index: 0, kind: 'health', slot: expect.anything(), private: true, text: expect.stringMatching(/asthma/u) }] });
  expect(await words('x'.repeat(43))).toMatchObject({ state: 'stale' });
  expect(await wallet.askWordsBrowser({ action: 'ask-words', site: 'chatgpt', credential: credential('chatgpt'), ticket: shown.ticket })).toMatchObject({ state: 'stale' });
  expect(JSON.stringify(shown)).not.toMatch(/health|asthma/iu);
  await expect(pick(shown.ticket, [0], 'automatic')).resolves.toEqual({ state: 'stale' });
  expect(await pick(shown.ticket, [0], 'once')).toMatchObject({ state: 'approval_required' });
  const again = await offer('Plan a run for my asthma for this weekend');
  if (again.state !== 'suggested') throw new Error('Expected an ask-first pill.');
  const shared = await pick(again.ticket, [0], 'private');
  expect(shared).toMatchObject({ state: 'released', content: expect.stringMatching(/asthma/u) });
  const [receipt] = await wallet.receipts();
  expect(receipt).toMatchObject({ browser_share_mode: 'tap', sensitive_kinds: ['health'], decisions: [{ kind: 'health', mode: 'once' }] });
  // Once means once: the next ask for the same detail asks again.
  expect(await offer('Plan a run for my asthma next week')).toMatchObject({ state: 'suggested', pills: [{ privateDetail: true }] });
});

it('uses the keyword fallback while the model is loading and after it fails', async () => {
  await wallet.lock();
  let fail!: (error: Error) => void;
  const picker = new LocalPicker(() => new Promise((_resolve, reject) => { fail = reject; }));
  wallet = localWallet(picker);
  await wallet.unlock(passphrase);
  expect((await wallet.entries()).find(entry => entry.title === en.seat)?.slot).toBe('travel.seat');
  const request = 'Plan a flight';
  expect(await offer(request)).toMatchObject({ automatic: false, pills: [{ detail: 'I prefer aisle seats' }] });
  fail(new Error('Missing model'));
  await picker.load();
  expect(await offer(request)).toMatchObject({ automatic: false, pills: [{ detail: 'I prefer aisle seats' }] });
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

it('restricts alternative imported preferences to their own provider during preview and suggestion', async () => {
  const first = ['I prefer short answers.'];
  const second = ['I prefer long answers.'];
  const initial = await wallet.guidedImportPreview(first);
  await wallet.saveGuidedImport('ChatGPT', first, [{ index: 0 }], initial.revision);
  const next = await wallet.guidedImportPreview(second);
  const saved = await wallet.saveGuidedImport('Claude', second, [{ index: 0 }], next.revision);
  scores = [{ slot: 'format.length', score: 0.95 }];
  const query = 'How long should your answers be?';
  const ask = { action: 'preview' as const, ask: { question: query, language: 'en' as const } };
  const chat = await offer(query, 'chatgpt');
  expect(chat).toMatchObject({ state: 'suggested', pills: [expect.objectContaining({ detail: expect.stringMatching(/short/u) })] });
  const claude = await offer(query, 'claude');
  expect(claude).toMatchObject({ state: 'suggested', pills: [expect.objectContaining({ detail: expect.stringMatching(/long/u) })] });
  expect(await offer(query, 'gemini')).toMatchObject({ state: 'no_match' });
  expect(await wallet.previewBrowser({ ...ask, site: 'gemini', credential: credential('gemini') })).toMatchObject({ state: 'no_match' });
  await wallet.undoProviderImport(saved.id);
  const after = await offer(query, 'gemini');
  expect(after).toMatchObject({ state: 'suggested', pills: [expect.objectContaining({ detail: expect.stringMatching(/short/u) })] });
});

it('keeps deterministic-only suggestions behind consent and explains only what was released', async () => {
  scores = [];
  const first = await offer('Plan a weekend in London.');
  if (first.state !== 'suggested') throw new Error('Expected trip suggestions.');
  expect(first.pills).toHaveLength(2);
  expect(first.automaticIndices).toEqual([]);
  await expect(pick(first.ticket, [0], 'automatic')).resolves.toMatchObject({ state: 'stale' });
  expect(await wallet.receipts()).toEqual([]);
  await expect(pick(first.ticket, [0], 'once')).resolves.toMatchObject({ state: 'released' });
  const [receipt] = await wallet.receipts();
  expect(receipt?.purpose).toMatch(/^Trip planning → seat on a plane/u);
  expect(receipt?.purpose).not.toMatch(/food|London/u);
  const next = await offer('Plan a weekend in London.');
  expect(next).toMatchObject({ state: 'suggested', first: false, automaticIndices: [] });
});

it('uses an observed browser identity only as a hint, even if its old grant was Automatic', async () => {
  scores = [{ slot: 'travel.seat', score: 0.99 }];
  const first = await offer('Plan a flight');
  if (first.state !== 'suggested') throw new Error('Expected a suggestion.');
  await expect(pick(first.ticket, [0], 'once')).resolves.toMatchObject({ state: 'released' });
  const ai = (await wallet.grants()).agents.find(agent => agent.browserSite === 'claude')!;
  await wallet.automatic(ai.id, true);
  const confirmed = await wallet.quietBrowser({ action: 'quiet', credential: credential('claude'), site: 'claude',
    request: 'Plan a flight', language: 'en', confirmedOnly: true });
  if (confirmed.state !== 'suggested') throw new Error('Expected a suggestion.');
  expect(confirmed.automaticIndices).toEqual([]);
  for (const mode of ['automatic', 'add'] as const) {
    await expect(pick(confirmed.ticket, [0], mode)).resolves.toMatchObject({ state: 'stale' });
  }
  await expect(pick(confirmed.ticket, [0], 'once')).resolves.toMatchObject({ state: 'released' });
});

// Tell bleib, as the person does from the bleib window: a Private fact is saved on its confirmation.
async function tell(note: string) {
  const first = await wallet.captureOwner(note);
  if (first.state === 'confirm_save') return wallet.captureOwner(note, first.ticket);
  return first;
}
const quiet = (request: string, language: 'en' | 'de') =>
  wallet.quietBrowser({ action: 'quiet', credential: credential('claude'), site: 'claude', request, language });

it('offers every memory a needed slot holds, Private ones as Private pills (journey loop 4 P1-3)', async () => {
  scores = [];
  await tell('I have asthma.');
  expect(await quiet('Help me plan a hike in the Alps', 'en')).toMatchObject({ state: 'suggested', pills: [{ privateDetail: true }] });
  await tell('I have hay fever.');
  const hike = await quiet('Help me plan a hike in the Alps', 'en');
  expect(hike).toMatchObject({ state: 'suggested', pills: [{ index: 0, privateDetail: true }, { index: 1, privateDetail: true }] });
  await tell('Ich habe Heuschnupfen.');
  await tell('Ich habe Asthma.');
  const wandern = await quiet('Hilf mir, eine Wanderung in den Alpen zu planen', 'de');
  expect(wandern).toMatchObject({ state: 'suggested' });
  // The ask shows at most three details (LOOPFIX 6 P0-1).
  expect(wandern.state === 'suggested' && wandern.pills.length).toBe(3);
  expect(wandern.state === 'suggested' && wandern.pills.every(pill => pill.privateDetail)).toBe(true);
});

it('offers both languages someone learns for practice, in English and German (journey loop 4 P1-3)', async () => {
  scores = [];
  await tell('I am learning Spanish.');
  await tell('I am learning French.');
  const practice = await quiet('Help me practise my Spanish', 'en');
  expect(practice).toMatchObject({ state: 'suggested', pills: [{ detail: 'I am learning Spanish' }, { detail: 'I am learning French' }] });
  const üben = await quiet('Hilf mir, mein Spanisch zu üben.', 'de');
  expect(üben).toMatchObject({ state: 'suggested', pills: [{ detail: 'I am learning Spanish' }, { detail: 'I am learning French' }] });
});

it.each([['I live in Berlin.', 'I just moved to Hamburg'], ['Ich wohne in Berlin.', 'Ich bin gerade nach Hamburg gezogen'],
  ['I live in Berlin.', 'I now live in Hamburg.'], ['Ich wohne in Berlin.', 'Ich wohne jetzt in Hamburg.']])(
  'offers to update the home city %s when a chat says %s, and Undo brings it back (journey loop 4 P1-5)', async (home, moved) => {
  const preview = await wallet.guidedImportPreview([home]);
  await wallet.saveGuidedImport('ChatGPT', [home], [{ index: 0 }], preview.revision);
  const before = (await wallet.entries()).find(entry => entry.title === home)!;
  const offered = await capture(moved);
  expect(offered).toMatchObject({ state: 'confirm_save', kind: 'location', replaces: home });
  if (offered.state !== 'confirm_save') throw new Error('Expected an offer.');
  const saved = await wallet.proposeBrowser({ action: 'propose', site: 'chatgpt', credential: credential('chatgpt'), note: moved, capture: 'offer', ticket: offered.ticket });
  expect(saved).toMatchObject({ state: 'saved', kind: 'location' });
  if (saved.state !== 'saved') throw new Error('Expected a save.');
  const entries = await wallet.entries();
  expect(entries.map(entry => entry.title)).not.toContain(home);
  // A move is kept as the home it names, a full sentence (loop 5 journey P2-14).
  const kept = /^Ich/u.test(moved) ? 'Ich wohne' : 'I live';
  expect(entries.find(entry => entry.id === saved.id)).toMatchObject({ slot: 'location.home', sensitive: false,
    title: moved.includes('jetzt') || moved.includes('now') ? moved : `${kept} in Hamburg.` });
  expect(await wallet.undoCapture({ action: 'undo-save', site: 'chatgpt', credential: credential('chatgpt'), id: saved.id })).toEqual({ state: 'undone' });
  expect((await wallet.entries()).find(entry => entry.id === before.id)).toMatchObject({ title: home });
});

it('never names a Private home on the page', async () => {
  const told = await capture('I live in Berlin.');
  if (told.state !== 'confirm_save') throw new Error('Expected an offer.');
  await wallet.proposeBrowser({ action: 'propose', site: 'chatgpt', credential: credential('chatgpt'), note: 'I live in Berlin.', capture: 'offer', ticket: told.ticket });
  const moved = await capture('I just moved to Hamburg');
  expect(moved).toMatchObject({ state: 'confirm_save' });
  expect(moved).not.toHaveProperty('replaces');
});
