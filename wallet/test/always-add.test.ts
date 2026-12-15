import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { LocalPicker, type Picker } from '../src/picker.js';
import { formatMemory } from '../src/memory.js';
import { sensitiveMemory } from '../src/memory-assistance.js';
import { prepareKit, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';
import { validKept } from '../src/backup-records.js';

// These tests use the extension wallet options and synthetic accounts.
const passphrase = 'synthetic always add wallet';
const draft = 'Plan a flight to Lisbon';
const account = 'a'.repeat(32);
const otherWorkspace = 'b'.repeat(32);
const model: Picker = { needs: async () => [{ slot: 'travel.seat', score: 0.99 }], memory: async () => [] };
let root: string;
let wallet: Wallet;
let now: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-always-add-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => model);
  await picker.load();
  now = Date.now();
  wallet = new Wallet(home, 'http://127.0.0.1', { now: () => now, idleMs: 60 * 60_000, picker, acknowledgeBrowserWrites: true, kindScopedBrowserAutomatic: true, browserAutomaticDefault: true });
  await wallet.unlock(passphrase);
  const owner = await wallet.connectBrowser(() => true);
  await wallet.proposeBrowser({ action: 'propose', site: 'chatgpt', credential: browserCredential(owner, 'chatgpt'),
    note: 'I prefer aisle seats', capture: 'offer' });
  expect((await wallet.entries()).map(entry => entry.slot)).toEqual(['travel.seat']);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

async function session(workspace: string) {
  const credential = browserCredential('workspace ' + workspace, 'claude');
  await expect(wallet.browserCredentialFor('claude', credential, workspace)).resolves.toEqual({ state: 'ready' });
  return credential;
}

async function suggest(credential: string) {
  const shown = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: draft, language: 'en' });
  if (shown.state !== 'suggested') throw new Error(`Expected a suggestion, received ${shown.state}`);
  return shown;
}

async function addOnce(credential: string, confirm = true) {
  const shown = await suggest(credential);
  const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: shown.ticket, include: [0], mode: 'once' });
  if (released.state !== 'released') throw new Error(`Expected a release, received ${released.state}`);
  if (confirm) await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  return shown;
}

it('counts only confirmed browser insertions', async () => {
  const credential = await session(account);
  await addOnce(credential);
  await addOnce(credential, false);
  expect((await wallet.activityReceipts(undefined, () => true)).map(item => 'insertion' in item && item.insertion))
    .toEqual(['unconfirmed', 'unsent']);
});

it('records unconfirmed, unsent and sent browser shares in memory history', async () => {
  const credential = await session(account);
  const shown = await suggest(credential);
  const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: shown.ticket, include: [0], mode: 'once' });
  if (released.state !== 'released') throw new Error('Expected a release');
  const seat = (await wallet.entries())[0]!;
  const usedOf = async () => (await wallet.memoryIndex(() => true)).find(item => item.id === seat.id)?.lastUsed;
  const history = async () => (await wallet.memoryDetail(seat.id, () => true)).history;
  expect(await history()).toMatchObject([{ id: released.receipt_id, insertion: 'unconfirmed' }]);
  expect(await usedOf()).toBe((await history())[0]?.time);
  await expect(wallet.acknowledgeBrowserSend(released.receipt_id, undefined, () => true)).resolves.toBe(false);
  await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  expect(await wallet.summary(() => true)).toMatchObject({ agents: 0, facts: 0 });
  expect(await wallet.browserOverview()).toMatchObject({ week: { agents: 0, facts: 0 } });
  expect(await history()).toMatchObject([{ id: released.receipt_id, insertion: 'unsent' }]);
  expect(await usedOf()).toBe((await history())[0]?.time);
  expect((await wallet.activityReceipts(undefined, () => true))[0]).toMatchObject({ insertion: 'unsent' });
  await expect(wallet.acknowledgeBrowserSend(released.receipt_id, [0], () => true)).resolves.toBe(false);
  await expect(wallet.acknowledgeBrowserSend(released.receipt_id, undefined, () => true)).resolves.toBe(true);
  await expect(wallet.acknowledgeBrowserSend(released.receipt_id, undefined, () => true)).resolves.toBe(false);
  expect(await wallet.summary(() => true)).toMatchObject({ agents: 1, facts: 1 });
  expect(await wallet.browserOverview()).toMatchObject({ week: { agents: 1, facts: 1 } });
  expect(await history()).toMatchObject([{ id: released.receipt_id, insertion: 'sent' }]);
  expect(await usedOf()).toBe((await history())[0]?.time);
  expect((await wallet.activityReceipts(undefined, () => true))[0]).toMatchObject({ insertion: 'sent' });
  // The sent state survives a lock and reopen.
  await wallet.lock();
  await wallet.unlock(passphrase);
  expect((await wallet.activityReceipts(undefined, () => true))[0]).toMatchObject({ insertion: 'sent' });
});

it('keeps draft exposure for a memory removed before a partial Send', async () => {
  await wallet.newMemory('I am vegetarian.', 'preferences', false, 'food', () => true);
  const credential = await session(account);
  const offered = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude',
    request: 'Plan a weekend in Lisbon', language: 'en' });
  if (offered.state !== 'suggested') throw new Error('Expected a suggestion');
  const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: offered.ticket, include: [0, 1], mode: 'once' });
  if (released.state !== 'released') throw new Error('Expected a release');
  const [receipt] = await wallet.receipts(released.receipt_id, () => true);
  expect(receipt?.entries).toHaveLength(2);
  const [sent, omitted] = receipt!.entries;
  await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  await expect(wallet.acknowledgeBrowserSend(released.receipt_id, [0], () => true)).resolves.toBe(true);
  expect((await wallet.memoryDetail(sent!.id, () => true)).history).toMatchObject([{ id: released.receipt_id, insertion: 'sent' }]);
  expect((await wallet.memoryDetail(omitted!.id, () => true)).history).toMatchObject([{ id: released.receipt_id, insertion: 'unsent' }]);
  expect((await wallet.memoryIndex(() => true)).find(entry => entry.id === omitted!.id)?.lastUsed).toBe(receipt!.time);
});

it('records the details still in a sent message as a strict, ordered subset', () => {
  expect(validKept([0, 2], 3)).toBe(true);
  expect(validKept([1], 2)).toBe(true);
  for (const kept of [[], [0, 1], [1, 0], [0, 0], [2], [-1], [0.5]]) expect(validKept(kept, 2)).toBe(false);
});

// Promise audit P61: Always Add adds a memory by itself only to a draft whose task needs its category, only in the
// account and workspace that chose it, and the receipt names that task. The picker here scores the seat high for every
// draft, so a request without that task still only offers it.
async function alwaysAdded(credential: string) {
  await addOnce(credential);
  await restoreLegacySharing();
}

async function restoreLegacySharing() {
  await wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const agent = [...store.agents.values()].find(item => item.browserSite === 'claude' && item.destination.value.endsWith(account))!;
    const seat = [...store.entries.values()][0]!;
    const time = new Date(now).toISOString();
    await store.commit({
      agents: [{ ...agent, introduced: { destination: agent.destination.value, time } }],
      entries: [{ ...seat, sharing: { [agent.id]: 'always' } }],
      grants: [{ id: `automatic:${agent.id}:preferences`, agentId: agent.id, destination: agent.destination.value,
        kind: 'preferences', duration: 'automatic', sensitive: false, revoked: false, lastUsed: now, decidedAt: time }],
    });
  } finally { store.close(); }
  await wallet.unlock(passphrase);
}

async function quiet(credential: string, request: string) {
  return wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request, language: 'en' });
}

it('adds by itself only where the task needs the category, in this account, naming the task', async () => {
  const credential = await session(account);
  await alwaysAdded(credential);
  for (const request of ['Explain how photosynthesis works', 'Write a haiku about autumn', 'Make me a running plan for next month']) {
    const shown = await quiet(credential, request);
    expect(shown.state === 'suggested' ? shown.automaticIndices : [], request).toEqual([]);
  }
  const travel = await suggest(credential);
  expect(travel.automaticIndices).toEqual([0]);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: travel.ticket, include: [0], mode: 'automatic' }))
    .resolves.toMatchObject({ state: 'released' });
  const [receipt] = await wallet.receipts(undefined, () => true);
  expect(receipt).toMatchObject({ browser_share_mode: 'automatic' });
  expect(receipt!.purpose).toMatch(/^Trip planning → /u);
  expect((await suggest(await session(otherWorkspace))).automaticIndices).toEqual([]);
});

// Promise audit X04: the memory shows Always Add while bleib adds it, and switching it off on the memory or for its
// category holds from the next draft.
it('switches Always Add off on the memory and for its category', async () => {
  const credential = await session(account);
  await alwaysAdded(credential);
  const [seat] = await wallet.entries();
  const choice = async () => (await wallet.memoryDetail(seat!.id, () => true)).choices.find(item => item.override !== undefined || item.choice === 'always');
  const ai = (await choice())!;
  expect(ai).toMatchObject({ choice: 'always', allowed: true });
  await wallet.memorySharing(seat!.id, seat!.version, ai.id, 'ask', () => true);
  expect((await wallet.memoryDetail(seat!.id, () => true)).choices.find(item => item.id === ai.id)).toMatchObject({ choice: 'ask' });
  expect((await suggest(credential)).automaticIndices).toEqual([]);
  await wallet.memorySharing(seat!.id, seat!.version, ai.id, 'always', () => true);
  expect((await suggest(credential)).automaticIndices).toEqual([0]);
  expect(await wallet.sharingDefaults(() => true)).toContainEqual(expect.objectContaining({ id: ai.id, kind: 'travel', active: 'always', allowed: true }));
  await wallet.sharingDefault(ai.id, 'travel', 'ask', () => true);
  expect((await suggest(credential)).automaticIndices).toEqual([]);
  expect((await wallet.memoryDetail(seat!.id, () => true)).choices.find(item => item.id === ai.id)).toMatchObject({ choice: 'ask' });
  expect(await wallet.sharingDefaults(() => true)).toContainEqual(expect.objectContaining({ id: ai.id, kind: 'travel', active: 'ask' }));
  await wallet.sharingDefault(ai.id, 'travel', 'always', () => true);
  expect((await suggest(credential)).automaticIndices).toEqual([0]);
});

// A home city can join a relevant first draft in default mode. Manual mode still needs Add.
it.each([false, true])('offers a home city with default automatic set to %s', async defaultAutomatic => {
  const home = 'I live in Porto.';
  const preview = await wallet.guidedImportPreview([home]);
  await wallet.saveGuidedImport('ChatGPT', [home], [{ index: 0 }], preview.revision);
  const entry = (await wallet.entries()).find(item => item.title === home)!;
  expect(entry).toMatchObject({ kind: 'location', slot: 'location.home', sensitive: false });
  const credential = await session(account);
  const request = {
    action: 'quiet', credential, site: 'claude', request: 'Plan my weekend', language: 'en',
    ...(defaultAutomatic && { defaultAutomatic: true as const }),
  } as const;
  const shown = await wallet.quietBrowser(request);
  if (shown.state !== 'suggested') throw new Error(`Expected a suggestion, received ${shown.state}`);
  const pill = shown.pills.find(pill => 'detail' in pill && /Porto/u.test(pill.detail ?? ''));
  expect(pill, 'the weekend draft is offered the home city').toBeDefined();
  const index = pill!.index;
  expect(shown.automaticIndices).toEqual(defaultAutomatic ? [index] : []);
  const pick = { action: 'pick' as const, site: 'claude' as const, credential, ticket: shown.ticket, include: [index] };
  if (!defaultAutomatic) await expect(wallet.pickBrowser({ ...pick, mode: 'automatic' })).resolves.toEqual({ state: 'stale' });
  // A stale release consumes the ticket. Take a fresh offer for the manual Add.
  const offer = defaultAutomatic ? shown : await wallet.quietBrowser(request);
  if (offer.state !== 'suggested') throw new Error(offer.state);
  await expect(wallet.pickBrowser({ ...pick, ticket: offer.ticket, mode: defaultAutomatic ? 'automatic' : 'once' }))
    .resolves.toMatchObject({ state: 'released', content: expect.stringContaining(home) });
});

it.each([false, true])('three manual Adds never return a chat offer (default automatic: %s)', async defaultAutomatic => {
  const credential = await session(account);
  for (let index = 0; index < 4; index++) {
    const shown = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: draft, language: 'en',
      ...(defaultAutomatic ? { defaultAutomatic: true as const } : {}) });
    if (shown.state !== 'suggested') throw new Error(`Expected a suggestion, received ${shown.state}`);
    expect(shown.pills.every(pill => !('canAlwaysAdd' in pill))).toBe(true);
    const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: shown.ticket, include: [0], mode: 'once' });
    if (released.state !== 'released') throw new Error(`Expected a release, received ${released.state}`);
    expect(released).not.toHaveProperty('alwaysOffer');
    await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  }
  await wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const agent = [...store.agents.values()].find(item => item.browserSite === 'claude' && item.destination.value.endsWith(account));
    expect(agent).toBeDefined();
    expect(agent).not.toHaveProperty('alwaysOffered');
  } finally { store.close(); }
});

it('loads a stored agent with the deprecated alwaysOffered field', async () => {
  const credential = await session(account);
  await wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const agent = [...store.agents.values()].find(item => item.browserSite === 'claude' && item.destination.value.endsWith(account))!;
    await store.commit({ agents: [{ ...agent, alwaysOffered: ['travel'] }] });
    await expect(store.backup()).resolves.toBeInstanceOf(Uint8Array);
  } finally { store.close(); }
  await wallet.unlock(passphrase);
  expect((await suggest(credential)).state).toBe('suggested');
  await wallet.lock();
  const reopened = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    expect([...reopened.agents.values()].find(item => item.browserSite === 'claude' && item.destination.value.endsWith(account)))
      .toMatchObject({ alwaysOffered: ['travel'] });
  } finally { reopened.close(); }
});

it('keeps the owner per-memory choice available without a chat offer', async () => {
  const credential = await session(account);
  await addOnce(credential);
  const seat = (await wallet.entries())[0]!;
  const agent = (await wallet.grants()).agents.find(item => item.browserSite === 'claude' && item.destination.value.endsWith(account))!;
  expect((await wallet.memoryDetail(seat.id)).choices.find(item => item.id === agent.id)).toMatchObject({ allowed: true });
  await wallet.memorySharing(seat.id, seat.version, agent.id, 'always');
  expect((await wallet.memoryDetail(seat.id)).choices.find(item => item.id === agent.id)).toMatchObject({ choice: 'always' });
  await expect(wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: draft, language: 'en', defaultAutomatic: true }))
    .resolves.toMatchObject({ state: 'suggested', automaticIndices: [0] });
  await expect(wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: draft, language: 'en', confirmedOnly: true }))
    .resolves.toMatchObject({ state: 'suggested', automaticIndices: [] });
});

it('loads a legacy pin and automatic grant and keeps manual asks manual', async () => {
  const credential = await session(account);
  await addOnce(credential);
  await restoreLegacySharing();
  expect((await suggest(credential)).automaticIndices).toEqual([0]);
  await expect(wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: draft, language: 'en', confirmedOnly: true }))
    .resolves.toMatchObject({ state: 'suggested', automaticIndices: [] });
});

it('never offers to add a Private category by itself', async () => {
  const credential = await session(account);
  const seat = (await wallet.entries())[0]!;
  await wallet.edit(seat.id, seat.version, { kind: 'preferences', title: 'I prefer aisle seats', body: 'I prefer aisle seats', sensitive: true, ownerOnly: false });
  for (let index = 0; index < 4; index++) {
    const shown = await suggest(credential);
    const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: shown.ticket, include: [0], mode: 'private' });
    if (released.state !== 'released') throw new Error(`Expected a release, received ${released.state}`);
    expect(released).not.toHaveProperty('alwaysOffer');
    await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  }
});

it('defaults to the same scoped automatic grant on a first high-confidence draft', async () => {
  const credential = await session(account);
  const suggestDefault = (request = draft) => wallet.quietBrowser({
    action: 'quiet', credential, site: 'claude', request, language: 'en', defaultAutomatic: true,
  });
  const ai = (await wallet.grants(() => true)).agents.find(agent => agent.browserSite === 'claude' && agent.destination.value.endsWith(account))!;
  expect(ai.automatic).toBe(true);
  await expect(suggestDefault('Explain how photosynthesis works')).resolves.toEqual({ state: 'no_match' });
  const suggested = await suggestDefault();
  if (suggested.state !== 'suggested') throw new Error('Expected a first-draft suggestion');
  expect(suggested.automaticIndices).toEqual([0]);
  const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: suggested.ticket, include: [0], mode: 'automatic' });
  if (released.state !== 'released') throw new Error('Expected an automatic release');
  const [receipt] = await wallet.activityReceipts(released.receipt_id, () => true);
  expect(receipt).toMatchObject({ browser_share_mode: 'automatic', insertion: 'unconfirmed',
    decisions: [{ mode: 'automatic', grant_id: `automatic:${ai.id}:preferences` }] });
  await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
  expect((await suggest(credential)).automaticIndices).toEqual([]);
  await wallet.automatic(ai.id, false, () => true);
  expect(await suggestDefault()).toMatchObject({ state: 'suggested', automaticIndices: [] });
});

it('learns from two distinct automatic draft removals on one provider and can restore the detail', async () => {
  const credential = await session(account);
  const suggestDefault = () => wallet.quietBrowser({
    action: 'quiet', site: 'claude', credential, request: draft, language: 'en', defaultAutomatic: true,
  });
  const remove = async (learn = true) => {
    const suggested = await suggestDefault();
    if (suggested.state !== 'suggested') throw new Error('Expected an automatic suggestion');
    const released = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: suggested.ticket, include: [0], mode: 'automatic' });
    if (released.state !== 'released') throw new Error('Expected an automatic release');
    const acknowledge = () => wallet.acknowledgeBrowserRemoval(released.receipt_id, [0], learn, () => true);
    await expect(acknowledge()).resolves.toBe(false);
    await wallet.acknowledgeBrowserWrite(released.receipt_id, () => true);
    await expect(acknowledge()).resolves.toBe(true);
    await expect(acknowledge()).resolves.toBe(true);
    expect((await wallet.activityReceipts(released.receipt_id, () => true))[0]).toMatchObject({ insertion: 'removed', removed_entries: [0] });
  };
  await remove(false);
  await remove(false);
  await remove();
  expect(await wallet.browserSuggestionExclusions(() => true)).toEqual([]);
  await remove();
  await wallet.lock();
  await wallet.unlock(passphrase);
  const [excluded] = await wallet.browserSuggestionExclusions(() => true);
  expect(excluded).toMatchObject({ site: 'claude', title: 'I prefer aisle seats' });
  await expect(suggestDefault()).resolves.toEqual({ state: 'no_match' });
  const other = browserCredential('separate ChatGPT account', 'chatgpt');
  await wallet.browserCredentialFor('chatgpt', other, otherWorkspace);
  await expect(wallet.quietBrowser({
    action: 'quiet', credential: other, site: 'chatgpt', request: draft, language: 'en', defaultAutomatic: true,
  })).resolves.toMatchObject({ automaticIndices: [0] });
  const entry = (await wallet.entries()).find(item => item.id === excluded!.entry)!;
  await wallet.setAlwaysAdd(entry.id, entry.version, true, () => true);
  await expect(suggestDefault()).resolves.toMatchObject({ automaticIndices: [0] });
  await wallet.setAlwaysAdd(entry.id, entry.version, false, () => true);
  await wallet.edit(entry.id, entry.version, { title: 'Edited seat preference', kind: 'preferences', body: 'I prefer window seats.', sensitive: false });
  expect(await wallet.browserSuggestionExclusions(() => true)).toEqual([
    expect.objectContaining({ entry: excluded!.entry, title: 'Edited seat preference' }),
  ]);
  await expect(suggestDefault()).resolves.toEqual({ state: 'no_match' });
  await wallet.restoreBrowserSuggestion('claude', excluded!.entry, () => true);
  await expect(suggestDefault()).resolves.toMatchObject({ automaticIndices: [0] });
});

it.each([
  ['I am vegetarian because of my IBS.', 'food.diet', 'What should I cook tonight?', 'en'],
  ['I prefer aisle seats because of my bladder condition.', 'travel.seat', draft, 'en'],
  ['Ich esse wegen meines Reizdarms vegetarisch.', 'food.diet', 'Was soll ich heute kochen?', 'de'],
  ['Ich bevorzuge Gangplätze wegen meiner Blasenbeschwerden.', 'travel.seat', 'Plane einen Flug nach Porto', 'de'],
] as const)('keeps a legacy everyday memory with Private wording out of automatic Add (%s)', async (body, slot, request, language) => {
  expect(sensitiveMemory(body)).toBe(true);
  await wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), passphrase);
  try {
    const [entry] = store.entries.values();
    const legacy = { ...entry!, title: body, kind: 'preferences' as const, sensitive: false, slot };
    const saved = await store.putEntry(legacy, formatMemory(body, {}, {
      ...legacy, updated: new Date().toISOString(), created: new Date().toISOString(),
    }));
    await store.commit({ entries: [saved] });
  } finally { store.close(); }
  await wallet.unlock(passphrase);
  const credential = await session(account);
  const query = { action: 'quiet', credential, site: 'claude', request, language } as const;
  expect(await wallet.quietBrowser(query)).toMatchObject({ state: 'suggested' });
  const result = await wallet.quietBrowser({ ...query, defaultAutomatic: true });
  expect(result.state === 'no_match' || result.state === 'suggested' && !result.automaticIndices.length).toBe(true);
  expect(await wallet.activityReceipts(undefined, () => true)).toEqual([]);
});

it('does not re-create a revoked automatic grant in default mode', async () => {
  const credential = await session(account);
  const suggestDefault = () => wallet.quietBrowser({
    action: 'quiet', credential, site: 'claude', request: draft, language: 'en', defaultAutomatic: true,
  });
  const ai = (await wallet.grants()).agents.find(agent => agent.browserSite === 'claude' && agent.destination.value.endsWith(account))!;
  const grant = `automatic:${ai.id}:preferences`;
  const offer = await suggestDefault();
  if (offer.state !== 'suggested') throw new Error(offer.state);
  const choose = (ticket: string, mode: 'automatic' | 'once') =>
    wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket, include: [0], mode });
  await expect(choose(offer.ticket, 'automatic')).resolves.toMatchObject({ state: 'released' });
  const before = await suggestDefault();
  if (before.state !== 'suggested') throw new Error(before.state);
  await wallet.revoke(grant);
  await expect(choose(before.ticket, 'automatic')).resolves.toEqual({ state: 'stale' });
  const manual = await suggestDefault();
  expect(manual).toMatchObject({ state: 'suggested', automaticIndices: [], pills: [{ index: 0 }] });
  if (manual.state !== 'suggested') throw new Error(manual.state);
  await expect(choose(manual.ticket, 'once')).resolves.toMatchObject({ state: 'released' });
  expect((await wallet.grants()).grants.some(item => item.id === grant)).toBe(false);
});

it('resets the account after each send and caps ten kept automatic sends per site in ten minutes', async () => {
  const credential = await session(account);
  const suggestDefault = (which = credential) => wallet.quietBrowser({
    action: 'quiet', credential: which, site: 'claude', request: draft, language: 'en', defaultAutomatic: true,
  });
  const choose = async (offer: Awaited<ReturnType<typeof suggestDefault>>, mode: 'automatic' | 'once' = 'automatic', which = credential) => {
    if (offer.state !== 'suggested') throw new Error(offer.state);
    return wallet.pickBrowser({ action: 'pick', site: 'claude', credential: which, ticket: offer.ticket, include: [0], mode });
  };
  const send = async (which = credential) => {
    const offer = await suggestDefault(which);
    expect(offer).toMatchObject({ automaticIndices: [0] });
    const result = await choose(offer, 'automatic', which);
    expect(result).toMatchObject({ state: 'released' });
    if (result.state !== 'released') throw new Error(result.state);
    await wallet.acknowledgeBrowserWrite(result.receipt_id, () => true);
    expect(await wallet.acknowledgeBrowserSend(result.receipt_id, undefined, () => true)).toBe(true);
  };
  await send();
  now += 10 * 60 * 1000 + 1; // One older release does not consume any of the current window.
  const beforeCap = await suggestDefault();
  const first = await choose(await suggestDefault());
  if (first.state !== 'released') throw new Error(first.state);
  const firstReceipt = first.receipt_id;
  for (let index = 0; index < 16; index++) {
    const offer = await suggestDefault();
    expect(offer).toMatchObject({ automaticIndices: [0] });
    const result = await choose(offer);
    if (result.state !== 'released') throw new Error(result.state);
    await wallet.acknowledgeBrowserWrite(result.receipt_id, () => true);
    if (index >= 8) {
      expect(await wallet.acknowledgeBrowserRemoval(result.receipt_id, [0], false, () => true)).toBe(true);
      // A late send acknowledgment cannot turn a removed detail into a kept one.
      expect(await wallet.acknowledgeBrowserSend(result.receipt_id, undefined, () => true)).toBe(true);
    }
  }
  for (let index = 0; index < 8; index++) await send();
  const other = await session(otherWorkspace);
  await expect(suggestDefault(other)).resolves.toMatchObject({ automaticIndices: [0] });
  await send(other);
  await send();
  await expect(choose(beforeCap)).resolves.toEqual({ state: 'ask_required' });
  const manual = await suggestDefault();
  expect(manual).toMatchObject({ state: 'suggested', automaticIndices: [], pills: [{ index: 0 }] });
  await expect(choose(manual, 'once')).resolves.toMatchObject({ state: 'released' });
  await expect(suggestDefault(other)).resolves.toMatchObject({ automaticIndices: [] });
  await expect(wallet.acknowledgeBrowserSend(firstReceipt, undefined, () => true)).resolves.toBe(false);
  await wallet.acknowledgeBrowserWrite(firstReceipt, () => true);
  await wallet.lock();
  await wallet.unlock(passphrase);
  expect(await suggestDefault()).toMatchObject({ automaticIndices: [] });
  await expect(wallet.acknowledgeBrowserSend(firstReceipt, undefined, () => true)).resolves.toBe(true);
  expect(await suggestDefault()).toMatchObject({ automaticIndices: [] });
  await wallet.resumeBrowserAutomatic();
  await expect(suggestDefault()).resolves.toMatchObject({ automaticIndices: [0] });
  for (let index = 0; index < 10; index++) await send(other);
  const rotated = await session('c'.repeat(32));
  await expect(suggestDefault(rotated)).resolves.toMatchObject({ state: 'suggested', automaticIndices: [] });
  await expect(wallet.browserAutomaticPause()).resolves.toBe(now + 600_000);
  await wallet.resumeBrowserAutomatic();
  await expect(wallet.browserAutomaticPause()).resolves.toBe(0);
  await expect(suggestDefault(rotated)).resolves.toMatchObject({ automaticIndices: [0] });
  for (let index = 0; index < 10; index++) await send(rotated);
  now += 599_999;
  await expect(suggestDefault(rotated)).resolves.toMatchObject({ automaticIndices: [] });
  now += 1;
  await expect(wallet.browserAutomaticPause()).resolves.toBe(0);
  await expect(suggestDefault(rotated)).resolves.toMatchObject({ automaticIndices: [0] });
});

it('charges partial sends only for automatic details both kept and still present', async () => {
  await wallet.newMemory('I am vegetarian.', 'preferences', false, 'food', () => true);
  const credential = await session(account);
  const ask = { action: 'quiet', credential, site: 'claude', request: 'Plan a weekend in Lisbon',
    language: 'en', defaultAutomatic: true } as const;
  // The first acknowledgement lists only a removed detail. The next ten keep the other detail.
  for (let index = 0; index <= 10; index++) {
    const offer = await wallet.quietBrowser(ask);
    expect(offer).toMatchObject({ automaticIndices: [0, 1] });
    if (offer.state !== 'suggested') throw new Error(offer.state);
    const release = await wallet.pickBrowser({ action: 'pick', site: 'claude', credential,
      ticket: offer.ticket, include: [0, 1], mode: 'automatic' });
    if (release.state !== 'released') throw new Error(release.state);
    const id = release.receipt_id;
    await wallet.acknowledgeBrowserWrite(id, () => true);
    expect(await wallet.acknowledgeBrowserRemoval(id, [0], false, () => true)).toBe(true);
    expect(await wallet.acknowledgeBrowserSend(id, [index ? 1 : 0], () => true)).toBe(true);
  }
  expect(await wallet.quietBrowser(ask)).toMatchObject({ automaticIndices: [] });
});

it('uses only high Granite scores for an eligible automatic addition and rechecks permission at release', async () => {
  const credential = await session(account);
  const request = 'Which plane seat would suit me?';
  const ask = { action: 'quiet', credential, site: 'claude', request, language: 'en', defaultAutomatic: true } as const;
  const pick = (ticket: string) => wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket, include: [0], mode: 'automatic' });
  // The static picker also returns 0.99 for this slot. Its scores have no Granite calibration.
  expect(await wallet.quietBrowser(ask)).toMatchObject({ state: 'suggested', automaticIndices: [] });
  let score = 0.939;
  model.suggestions = async () => ({ scores: [{ slot: 'travel.seat', score }], floors: [0.82, 0.94] });
  try {
    expect(await wallet.quietBrowser(ask)).toMatchObject({ state: 'suggested', automaticIndices: [] });
    score = 0.94;
    expect(await wallet.quietBrowser({ ...ask, confirmedOnly: true })).toMatchObject({ automaticIndices: [] });
    expect(await wallet.quietBrowser({ ...ask, request: 'Translate this plane seat description.' })).toMatchObject({ automaticIndices: [] });
    const offer = await wallet.quietBrowser(ask);
    expect(offer).toMatchObject({ state: 'suggested', automaticIndices: [0] });
    if (offer.state !== 'suggested') throw new Error(offer.state);
    expect(await pick(offer.ticket)).toMatchObject({ state: 'released', facts: ['I prefer aisle seats.'] });
    const again = await wallet.quietBrowser(ask);
    if (again.state !== 'suggested') throw new Error(again.state);
    const grant = (await wallet.grants()).grants.find(item => item.duration === 'automatic')!;
    await wallet.revoke(grant.id);
    expect(await pick(again.ticket)).toMatchObject({ state: 'stale' });
    expect(await wallet.quietBrowser(ask)).toMatchObject({ automaticIndices: [] });
  } finally { delete model.suggestions; }
});

it('requires a fresh Private ask even at the maximum Granite score', async () => {
  const credential = await session(account);
  const seat = (await wallet.entries())[0]!;
  await wallet.edit(seat.id, seat.version, { kind: 'preferences', title: 'I prefer aisle seats',
    body: 'I prefer aisle seats', sensitive: true, ownerOnly: false });
  model.suggestions = async () => ({ scores: [{ slot: 'travel.seat', score: 1 }], floors: [0.82, 0.94] });
  try {
    const offer = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude',
      request: 'Which plane seat would suit me?', language: 'en', defaultAutomatic: true });
    expect(offer).toMatchObject({ state: 'suggested', automaticIndices: [], pills: [{ privateDetail: true }] });
    if (offer.state !== 'suggested') throw new Error(offer.state);
    expect(await wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: offer.ticket,
      include: [0], mode: 'automatic' })).not.toMatchObject({ state: 'released' });
    expect(await wallet.activityReceipts(undefined, () => true)).toEqual([]);
  } finally { delete model.suggestions; }
});
