import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { browserCredential, type BrowserCommand } from '../src/browser-memory.js';
import { callBrowser, callOwner, startDaemon } from '../src/daemon.js';
import { prepareKit } from '../src/store.js';

const pass = 'offline browser fixture passphrase';
const caller = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/';
const entry = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

let root: string;
let home: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
let failReceipt: boolean;
let now: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bl-browser-'));
  home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, pass);
  failReceipt = false;
  now = Date.now();
  daemon = await startDaemon(home, { ephemeralPort: true, idleMs: 60 * 60_000, now: () => now, beforeCommit(change) {
    if (failReceipt && change.receipts?.length) throw new Error('Simulated storage failure');
  } });
  await daemon.wallet.unlock(pass);
});

afterEach(async () => {
  await daemon?.close();
  await rm(root, { recursive: true, force: true });
});

type Result = { state: string; credential: string; content: string; ticket: string; grant_request_id: string };
const ipc = (input: BrowserCommand) => callBrowser(home, 'credential' in input
  ? { ...input, credential: browserCredential(input.credential, 'site' in input ? input.site : 'chatgpt') } : input) as Promise<Result>;
const pair = () => daemon.wallet.connectBrowser(() => true);
const preview = (credential: string, site: 'claude' | 'gemini' = 'claude') =>
  ipc({ action: 'preview', site, credential, ask: { question: 'Plan a flight and find a window seat' } });
const release = (credential: string, ticket: string, site: 'claude' | 'gemini' = 'claude') =>
  ipc({ action: 'release', site, credential, ticket });

async function shareable(credential: string, note = 'I prefer aisle seats.') {
  const result = await ipc({ action: 'propose', site: 'chatgpt', credential, note });
  if (result.state === 'queued') {
    const [item] = await daemon.wallet.proposals();
    await daemon.wallet.decideProposal(item!.id, 'save', { title: 'Provided text', content: note, kind: 'preferences' });
    const entry = (await daemon.wallet.entries())[0]!;
    await daemon.wallet.edit(entry.id, entry.version, { title: entry.title, kind: 'preferences', body: note, sensitive: true, ownerOnly: false });
  } else expect(result.state).toBe('saved');
}
async function allowed(credential: string, choice: 'once' | 'always' = 'once') {
  const pending = await preview(credential);
  expect(pending.state).toBe('approval_required');
  expect(pending.content).toBeUndefined();
  await daemon.wallet.approve(pending.grant_request_id, choice, false);
  return preview(credential);
}

function runHost(data: unknown, callers = [caller, caller], frameLength?: number) {
  return new Promise<{ stdout: Buffer; code: number | null }>((resolve, reject) => {
    const child = spawn(process.execPath, [entry, '--home', home, 'browser-host', ...callers]);
    const payload = Buffer.from(JSON.stringify(data));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(frameLength ?? payload.length);
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on('data', chunk => output.push(chunk));
    child.stderr.on('data', chunk => errors.push(chunk));
    child.on('error', reject);
    child.on('close', code => {
      // A host that dies without answering says why, so a failure under load can be read from the log.
      const reason = Buffer.concat(errors).toString();
      if (code !== 0 && !output.length && !/connection is blocked/u.test(reason)) process.stderr.write('browser-host exited ' + code + ': ' + reason + '\n');
      resolve({ code, stdout: Buffer.concat(output) });
    });
    child.stdin.on('error', reject);
    child.stdin.end(Buffer.concat([header, payload]));
  });
}
const framed = (stdout: Buffer) => JSON.parse(stdout.subarray(4).toString()) as Result;

describe('local extension boundary', () => {
  it('uses only native framing and the private socket, with no public extension route', async () => {
    const command = { action: 'wallet' };
    const real = await runHost(command);
    expect(real.code).toBe(0);
    expect(real.stdout.readUInt32LE()).toBe(real.stdout.length - 4);
    expect(framed(real.stdout)).toMatchObject({ state: 'online' });
    expect((await runHost(command, [caller, 'chrome-extension://pppppppppppppppppppppppppppppppp/'])).stdout).toHaveLength(0);
    expect(framed((await runHost(command, [caller, caller], 0xffffffff)).stdout)).toMatchObject({ state: 'invalid' });
    const firefox = ['bleib@bleib.dev', '/example/dev.bleib.wallet.json', 'bleib@bleib.dev'];
    expect(framed((await runHost(command, firefox)).stdout)).toMatchObject({ state: 'online' });
    expect((await runHost(command, [...firefox.slice(0, 2), 'other@invalid.example'])).stdout).toHaveLength(0);
    expect(framed((await runHost({ action: 'unlock', passphrase: pass })).stdout)).toMatchObject({ state: 'invalid' });
    const response = await fetch(`${daemon.origin}/extension`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    });
    expect(response.status).toBe(404);
  });

  it('rejects retired browser codes while preserving one-use tool credentials', async () => {
    const tool = await daemon.wallet.pair('Tool', 'local');
    expect(framed((await runHost({ action: 'pair', code: tool.code })).stdout)).toMatchObject({ state: 'invalid' });
    expect(await callOwner(home, { action: 'redeem', code: tool.code })).toMatchObject({ credential: expect.any(String) });
    await expect(callOwner(home, { action: 'redeem', code: tool.code })).rejects.toThrow('pairing code doesn’t work');
  });

  it('requires owner consent for each destination, receipts exact text and consumes a preview once', async () => {
    const credential = await pair();
    await shareable(credential, 'I prefer aisle seats.');
    const shown = await allowed(credential);
    expect(shown.content).toBe('About me: I prefer aisle seats.');
    expect(await daemon.wallet.receipts()).toHaveLength(0);
    expect(await release(credential, shown.ticket, 'gemini')).toMatchObject({ state: 'stale' });
    expect(await daemon.wallet.status(browserCredential(credential, 'claude'))).toEqual({ state: 'denied' });
    expect(await release(credential, shown.ticket)).toMatchObject({ state: 'released', content: shown.content });
    expect(await release(credential, shown.ticket)).toMatchObject({ state: 'stale' });
    const [receipt] = await daemon.wallet.receipts();
    expect(receipt).toMatchObject({ content: shown.content, destination: 'provider:Claude', agent: 'Claude', browser_site: 'claude' });
    expect(await daemon.wallet.verifyReceipts()).toMatchObject({ count: 1 });
    expect((await preview(credential, 'gemini')).state).toBe('approval_required');
  });

  it('blocks a changed rule, revoked grant, lock and failed receipt write before release', async () => {
    const credential = await pair();
    await shareable(credential);
    const shown = await allowed(credential, 'always');
    const rule = await daemon.wallet.previewRule('Never share preferences with hosted models');
    await daemon.wallet.saveRule(rule.text, rule.fingerprint);
    expect(await release(credential, shown.ticket)).toMatchObject({ state: 'stale' });
    await daemon.wallet.removeRule((await daemon.wallet.rules())[0]!.id);
    const staleGrant = await preview(credential);
    await daemon.wallet.revoke((await daemon.wallet.grants()).grants[0]!.id);
    expect(await release(credential, staleGrant.ticket)).toMatchObject({ state: 'stale' });
    const next = await allowed(credential, 'always');
    await daemon.wallet.lock();
    expect(await release(credential, next.ticket)).toMatchObject({ state: 'locked' });
    await daemon.wallet.unlock(pass);
    expect(await release(credential, next.ticket)).toMatchObject({ state: 'stale' });
    const failing = await preview(credential);
    failReceipt = true;
    await expect(release(credential, failing.ticket)).rejects.toThrow('could not complete');
    await daemon.wallet.unlock(pass);
    expect(await daemon.wallet.receipts()).toHaveLength(0);
    await daemon.wallet.revoke('Claude');
    expect(await preview(credential)).toMatchObject({ state: 'denied' });
    expect(await preview(credential, 'gemini')).toMatchObject({ state: 'approval_required' });
  });

  it('accepts imports only through the owner route and keeps sensitive memories for explicit review', async () => {
    const credential = await pair();
    const oldRoute = { action: 'import', credential, site: 'gemini', entries: ['I prefer aisle seats.'] };
    expect(await runHost(oldRoute).then(result => framed(result.stdout))).toMatchObject({ state: 'invalid' });
    const entry = { content: 'I prefer aisle seats.', source: 'chat' } as const;
    const sensitive = { content: 'I have asthma.', source: 'chat' } as const;
    const upload = { action: 'import-provider-export' as const, provider: 'Gemini' as const, entries: [entry, entry, sensitive] };
    const summary = await callOwner(daemon.wallet.home, upload) as { id: string };
    expect(summary).toMatchObject({ found: 3, kept: 1, merged: 1, sensitive: 1, canUndo: true });
    expect(await callOwner(daemon.wallet.home, upload)).toMatchObject({ found: 3, kept: 0, merged: 3, sensitive: 0, canUndo: false });
    expect(await callOwner(daemon.wallet.home, { action: 'import-review', id: summary.id })).toMatchObject({
      items: [{ content: sensitive.content, kind: 'health', exportSource: 'chat' }],
    });
    expect(await daemon.wallet.proposals()).toEqual([]);
    expect(await daemon.wallet.entries()).toHaveLength(1);
    await callOwner(daemon.wallet.home, { action: 'decide-import', id: summary.id, choice: 'keep' });
    expect(await daemon.wallet.entries()).toContainEqual(expect.objectContaining({ kind: 'health', sensitive: true }));
    await callOwner(daemon.wallet.home, { action: 'undo-import', id: summary.id });
    expect(await daemon.wallet.entries()).toHaveLength(0);
    expect(await preview(credential)).toMatchObject({ state: 'no_match' });
  });

  it('issues owner sessions via native framing and never accepts provider credentials as owner proof', async () => {
    const credential = await pair();
    const owner = (command: unknown, session?: string, browsers?: string[]) =>
      runHost({ action: 'owner', command, session }, browsers).then(result => framed(result.stdout));
    expect(await owner({ action: 'entries' })).toMatchObject({ state: 'owner_locked' });
    expect(await owner({ action: 'entries' }, browserCredential(credential, 'claude'))).toMatchObject({ state: 'owner_locked' });
    const opened = await owner({ action: 'unlock', passphrase: pass });
    expect(opened).toMatchObject({ state: 'owner_ok', value: { session: expect.any(String) } });
    const { session } = (opened as unknown as { value: { session: string } }).value;
    expect(await owner({ action: 'entries' }, session)).toMatchObject({ state: 'owner_ok', value: { items: [] } });
    expect(await owner({ action: 'entries' }, session,
      ['bleib@bleib.dev', '/tmp/example.json', 'bleib@bleib.dev'])).toMatchObject({ state: 'owner_locked' });
    expect(await owner({ action: 'backup', path: '/tmp/untrusted-file.age', passphrase: pass }, session)).toMatchObject({ state: 'denied' });
    expect(framed((await runHost({ action: 'owner-restore', language: 'en' })).stdout)).toMatchObject({ state: 'restore_new' });
    await callOwner(home, { action: 'lock' });
    await callOwner(home, { action: 'unlock', passphrase: pass });
    expect(await owner({ action: 'entries' }, session)).toMatchObject({ state: 'owner_locked' });
  });
});
