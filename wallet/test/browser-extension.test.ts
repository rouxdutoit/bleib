import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { browserCredential, type BrowserCommand } from '../src/browser-memory.js';
import { callBrowser, callOwner, startDaemon } from '../src/daemon.js';
import { prepareKit } from '../src/store.js';
import { handoff } from './owner-handoff.js';
import type { BrowserCode } from '../src/owner-handoff.js';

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
  daemon = await startDaemon(home, { idleMs: 60 * 60_000, now: () => now, beforeCommit(change) {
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
const pair = async () => (await ipc({ action: 'pair', code: await daemon.wallet.pairBrowser() })).credential;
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
    child.stdout.on('data', chunk => output.push(chunk));
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout: Buffer.concat(output) }));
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
    expect(framed(real.stdout)).toMatchObject({ state: 'online', origin: daemon.origin });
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

  it('separates typed pairing codes, consumes them once and expires abandoned codes', async () => {
    const code = await daemon.wallet.pairBrowser();
    await expect(callOwner(home, { action: 'redeem', code })).rejects.toThrow('invalid');
    const attempts = await Promise.all([ipc({ action: 'pair', code }), ipc({ action: 'pair', code })]);
    expect(attempts.map(item => item.state).sort()).toEqual(['invalid_code', 'paired']);
    const ordinary = await daemon.wallet.pair('Agent', 'local');
    expect(await ipc({ action: 'pair', code: ordinary.code })).toMatchObject({ state: 'invalid_code' });
    const stale = await daemon.wallet.pairBrowser();
    now += 11 * 60_000;
    expect(await ipc({ action: 'pair', code: stale })).toMatchObject({ state: 'invalid_code' });
  });

  it('requires owner consent for each destination, receipts exact text and consumes a preview once', async () => {
    const credential = await pair();
    await shareable(credential, 'I prefer aisle seats.');
    const shown = await allowed(credential);
    expect(shown.content).toBe('About me: aisle seats');
    expect(await daemon.wallet.receipts()).toHaveLength(0);
    expect(await release(credential, shown.ticket, 'gemini')).toMatchObject({ state: 'stale' });
    expect(await daemon.wallet.status(browserCredential(credential, 'claude'))).toEqual({ state: 'denied' });
    expect(await release(credential, shown.ticket)).toMatchObject({ state: 'released', content: shown.content });
    expect(await release(credential, shown.ticket)).toMatchObject({ state: 'stale' });
    const [receipt] = await daemon.wallet.receipts();
    expect(receipt).toMatchObject({ content: shown.content, destination: 'provider:Claude', agent: 'Claude (browser)' });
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
    await daemon.wallet.revoke('Claude (browser)');
    expect(await preview(credential)).toMatchObject({ state: 'denied' });
    expect(await preview(credential, 'gemini')).toMatchObject({ state: 'approval_required' });
  });

  it('imports literal provider entries idempotently and keeps accepted imports private', async () => {
    const credential = await pair();
    const input = { action: 'import', credential, site: 'gemini', entries: ['I prefer aisle seats.', 'I prefer aisle seats.'] } as const;
    expect(await ipc({ ...input, entries: [...input.entries] })).toMatchObject({ state: 'queued', count: 1 });
    expect(await ipc({ ...input, entries: [...input.entries] })).toMatchObject({ state: 'queued', count: 0 });
    const [item] = await daemon.wallet.proposals();
    expect(item).toMatchObject({ pastedFrom: 'Gemini', reason: 'Provided by Gemini memory.' });
    await daemon.wallet.decideProposal(item!.id, 'save');
    expect(await preview(credential)).toMatchObject({ state: 'no_match' });
  });

  it('puts the browser ticket in a private one-use file and rejects cross-site redemption', async () => {
    const { file, token, redeem } = await handoff(home, daemon.origin);
    expect(file.protocol).toBe('file:');
    expect(file.href).not.toContain(token);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const blocked = await redeem({ 'Sec-Fetch-Site': 'cross-site' });
    expect(blocked.status).toBe(403);
    expect((await fetch(daemon.origin + '/open/' + token)).status).toBe(404);
    const direct = await redeem();
    expect(direct.status).toBe(303);
    expect(direct.headers.get('set-cookie')).toContain('HttpOnly');
    expect(direct.headers.get('referrer-policy')).toBe('no-referrer');
    await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' });
    expect((await redeem()).headers.get('set-cookie')).toBeNull();
  });

  it('expires pending browser handoffs and clears them on wallet lock', async () => {
    const expired = await handoff(home, daemon.origin);
    now += 60_001;
    expect((await expired.redeem()).headers.get('set-cookie')).toBeNull();
    const locked = await handoff(home, daemon.origin);
    await daemon.wallet.lock();
    await daemon.wallet.unlock(pass);
    expect((await locked.redeem()).headers.get('set-cookie')).toBeNull();
  });

  it('redeems a private browser code only once by same-origin POST and expires unused codes', async () => {
    const issue = () => callOwner(home, { action: 'ui', browserCode: true }) as Promise<BrowserCode>;
    const handoff = await issue();
    expect(handoff.url).toBe(daemon.origin + '/open');
    const page = await fetch(handoff.url);
    expect(page.headers.get('set-cookie')).toBeNull();
    expect(await page.text()).not.toContain(handoff.code);

    const redeem = ({ url, code }: BrowserCode, headers: Record<string, string> = {}) => fetch(url, {
      method: 'POST', redirect: 'manual',
      headers: { Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams({ code: code.toLowerCase().replaceAll('-', ' ') }),
    });
    expect((await redeem(handoff, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    const opened = await redeem(handoff);
    expect(opened.status).toBe(303);
    expect(opened.headers.get('set-cookie')).toContain('HttpOnly');
    expect((await redeem(handoff)).status).toBe(400);
    const expiring = await issue();
    now += 60_001;
    expect((await redeem(expiring)).status).toBe(400);
    const locked = await issue();
    await daemon.wallet.lock();
    expect((await redeem(locked)).headers.get('set-cookie')).toBeNull();
  });
});
