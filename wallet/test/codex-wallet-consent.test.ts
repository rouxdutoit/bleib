import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { secret, type Ask, type ToolReply } from '../src/domain.js';
import { mcpRequest } from '../src/mcp-protocol.js';
import { askSchema } from '../src/request-schema.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// Codex may call bleib's tools without its own prompt. These tests pin that the wallet still decides every release.
const fixture = (name: string) => fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
const generation = 'test-extension-generation';
const tea: Ask = { purpose: 'Choose tea', kinds: ['preferences'], question: 'Which tea?' };
const dentist: Ask = { purpose: 'Find a visit date', kinds: ['private'], question: 'When is the dentist visit?' };

let root: string;
let wallet: Wallet;
let key: string;
const ask = (input: Ask) => wallet.ask(key, input, generation);

function pending(reply: ToolReply) {
  expect(reply.state).toBe('approval_required');
  if (reply.state !== 'approval_required') throw new Error('Expected an approval request.');
  return reply;
}

function released(reply: ToolReply) {
  expect(reply.state).toBe('released');
  if (reply.state !== 'released') throw new Error('Expected a release.');
  return reply;
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-codex-consent-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const passphrase = 'synthetic codex consent wallet';
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 });
  await wallet.unlock(passphrase);
  await wallet.importWorkspace(fixture('openclaw'), 'openclaw');
  key = secret();
  await wallet.connectMcp('bleib:codex:' + key, () => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

it('shares everyday context with a paired app automatically and records every disclosure', async () => {
  const ordinary = released(await ask(tea));
  expect(ordinary.content).toBe('My preferred tea is jasmine.');
  expect((await wallet.receipts())[0]).toMatchObject({
    receipt_id: ordinary.receipt_id, agent: 'Codex CLI', content: ordinary.content,
    decisions: [{ mode: 'automatic' }],
  });
  const second = released(await ask(tea));
  expect(second.receipt_id).not.toBe(ordinary.receipt_id);
  expect(await wallet.receipts()).toHaveLength(2);
  const agent = (await wallet.grants()).agents.find(item => item.name === 'Codex CLI')!;
  await wallet.revoke(agent.id);
  expect(await ask(tea)).toEqual({ state: 'denied' });
  expect(await wallet.receipts()).toHaveLength(2);
});

it('keeps asking for private details and writes a receipt for every release', async () => {
  released(await ask(tea));
  const sensitive = pending(await ask(dentist));
  expect(JSON.stringify(sensitive)).not.toContain('dentist visit moved');
  await expect(wallet.approve(sensitive.grant_request_id, 'always', false)).rejects.toThrow(/Allow sensitive information once/);
  await wallet.approve(sensitive.grant_request_id, 'once', false);
  expect(released(await ask(dentist)).content).toBe('My dentist visit moved to Friday.');
  expect(await wallet.receipts()).toHaveLength(2);
  pending(await ask(dentist));
  expect(await wallet.receipts()).toHaveLength(2);
});

it('forwards only the ask fields, so no approval-like field reaches the wallet', () => {
  expect(mcpRequest.safeParse({ action: 'ask', input: tea }).success).toBe(true);
  expect(mcpRequest.safeParse({ action: 'ask', input: { ...tea, approval_mode: 'approve' } }).success).toBe(false);
  expect(mcpRequest.safeParse({ action: 'ask', input: { ...tea, approved: true } }).success).toBe(false);
  expect(mcpRequest.safeParse({ action: 'ask', input: tea, approved: true }).success).toBe(false);
  expect(mcpRequest.safeParse({ action: 'ask', input: tea, grant: 'always' }).success).toBe(false);

  expect(askSchema.safeParse({ purpose: 'Choose tea', kinds: ['preferences'] }).success).toBe(true);
  expect(askSchema.safeParse({ ...tea, language: 'de' }).success).toBe(true);
  expect(askSchema.safeParse({ ...tea, grant: 'always' }).success).toBe(false);
});
