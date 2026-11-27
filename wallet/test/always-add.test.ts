import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { LocalPicker, type Picker } from '../src/picker.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// Founder decision 9: Always add is offered after TWO confirmed one-time additions of the same kind,
// in the same account and workspace. These run with the extension's own wallet options.
const passphrase = 'synthetic always add wallet';
const draft = 'Plan a flight to Lisbon';
const account = 'a'.repeat(32);
const otherWorkspace = 'b'.repeat(32);
const model: Picker = { needs: async () => [{ slot: 'travel.seat', score: 0.99 }], memory: async () => [] };
let root: string;
let wallet: Wallet;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-always-add-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => model);
  await picker.load();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000, picker, acknowledgeBrowserWrites: true, kindScopedBrowserAutomatic: true });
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

const canAlwaysAdd = (shown: Awaited<ReturnType<typeof suggest>>) => shown.pills.every(pill => 'canAlwaysAdd' in pill && pill.canAlwaysAdd);

it('offers Always add after two confirmed one-time additions, not three', async () => {
  const credential = await session(account);
  expect(canAlwaysAdd(await addOnce(credential))).toBe(false);
  expect(canAlwaysAdd(await addOnce(credential))).toBe(false);
  const third = await suggest(credential);
  expect(canAlwaysAdd(third)).toBe(true);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: third.ticket, include: [0], mode: 'introduce' }))
    .resolves.toMatchObject({ state: 'released' });
  expect(await suggest(credential)).toMatchObject({ automaticIndices: [0] });
});

it('counts only confirmed insertions in the same account and workspace', async () => {
  const credential = await session(account);
  await addOnce(credential);
  await addOnce(credential, false);
  // The receipt stays even when the write is never confirmed; Activity marks it Insertion not confirmed.
  expect((await wallet.activityReceipts(undefined, () => true)).map(item => 'insertion' in item && item.insertion))
    .toEqual(['unconfirmed', 'confirmed']);
  const unconfirmed = await suggest(credential);
  expect(canAlwaysAdd(unconfirmed)).toBe(false);
  await expect(wallet.pickBrowser({ action: 'pick', site: 'claude', credential, ticket: unconfirmed.ticket, include: [0], mode: 'introduce' }))
    .resolves.toEqual({ state: 'stale' });
  await addOnce(credential);
  expect(canAlwaysAdd(await suggest(credential))).toBe(true);
  expect(canAlwaysAdd(await suggest(await session(otherWorkspace)))).toBe(false);
});
