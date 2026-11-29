import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { runOwnerCore } from '../src/owner-core.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// Journey loop 4 P0-1: Disconnect is a door that opens both ways. A disconnected browser AI keeps its row, says so,
// and Reconnect (from Settings, Chat Access or the chat itself) makes the same account ready again.
const passphrase = 'synthetic reconnect wallet';
const account = 'c'.repeat(32);
let root: string;
let wallet: Wallet;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-reconnect-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 });
  await wallet.unlock(passphrase);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

const credential = browserCredential('account ' + account, 'chatgpt');
const owner = (command: Parameters<typeof runOwnerCore>[1]) => runOwnerCore(wallet, command, { allowed: () => true });

async function connected() {
  await expect(wallet.browserCredentialFor('chatgpt', credential, account)).resolves.toEqual({ state: 'ready' });
  const { agents } = await wallet.grants();
  const agent = agents.find(item => item.browserSite === 'chatgpt')!;
  expect(agent).toMatchObject({ name: 'ChatGPT', disconnected: false });
  return agent;
}

it('keeps a disconnected AI listed once and makes it ready again on Reconnect', async () => {
  const agent = await connected();
  await expect(wallet.browserDisconnected('chatgpt', credential)).resolves.toBe(false);
  await owner({ action: 'revoke', target: agent.id });
  await expect(wallet.browserCredentialFor('chatgpt', credential, account)).resolves.toEqual({ state: 'denied' });
  await expect(wallet.browserDisconnected('chatgpt', credential)).resolves.toBe(true);
  await expect(wallet.browserDisconnected('claude', credential)).resolves.toBe(false);
  const listed = (await wallet.grants()).agents.filter(item => item.browserSite === 'chatgpt');
  expect(listed).toEqual([expect.objectContaining({ id: agent.id, disconnected: true })]);
  await expect(wallet.disconnectedSites()).resolves.toEqual(['chatgpt']);

  await owner({ action: 'reconnect', id: agent.id });
  await expect(wallet.browserCredentialFor('chatgpt', credential, account)).resolves.toEqual({ state: 'ready' });
  expect((await wallet.grants()).agents.filter(item => item.browserSite === 'chatgpt'))
    .toEqual([expect.objectContaining({ id: agent.id, disconnected: false })]);
  await expect(wallet.disconnectedSites()).resolves.toEqual([]);
  await expect(wallet.browserDisconnected('chatgpt', credential)).resolves.toBe(false);
  await expect(owner({ action: 'reconnect', id: agent.id })).rejects.toThrow('already connected');
});

it('turns a chat back on for its own account only, and chat access for the whole AI', async () => {
  const agent = await connected();
  const other = browserCredential('account other', 'chatgpt');
  await wallet.browserCredentialFor('chatgpt', other, 'd'.repeat(32));
  const second = (await wallet.grants()).agents.find(item => item.browserSite === 'chatgpt' && item.id !== agent.id)!;
  await owner({ action: 'revoke', target: agent.id });
  await owner({ action: 'revoke', target: second.id });

  await expect(wallet.reconnectBrowser('claude', credential)).resolves.toEqual({ state: 'unchanged' });
  await expect(wallet.reconnectBrowser('chatgpt', credential)).resolves.toEqual({ state: 'reconnected' });
  await expect(wallet.browserCredentialFor('chatgpt', credential, account)).resolves.toEqual({ state: 'ready' });
  await expect(wallet.browserCredentialFor('chatgpt', other, 'd'.repeat(32))).resolves.toEqual({ state: 'denied' });

  await expect(wallet.reconnectBrowser('chatgpt')).resolves.toEqual({ state: 'reconnected' });
  await expect(wallet.browserCredentialFor('chatgpt', other, 'd'.repeat(32))).resolves.toEqual({ state: 'ready' });
});

it('never reconnects a withdrawn chat consent or a coding tool', async () => {
  const agent = await connected();
  await owner({ action: 'revoke', target: agent.id });
  await wallet.withdrawBrowserConsent(() => {});
  expect((await wallet.grants()).agents).toEqual([]);
  await expect(wallet.reconnectBrowser('chatgpt')).resolves.toEqual({ state: 'unchanged' });
  await expect(owner({ action: 'reconnect', id: agent.id })).rejects.toThrow('already connected');
  await expect(wallet.disconnectedSites()).resolves.toEqual([]);
});
