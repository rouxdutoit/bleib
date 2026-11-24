import { mkdtemp, readFile, rm, mkdir, writeFile, symlink, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startDaemon, callBrowser, callOwner } from '../src/daemon.js';
import { prepareKit, Store } from '../src/store.js';
import { kinds } from '../src/domain.js';
import { assessFact } from '../src/local-memory.js';
import { browserCredential } from '../src/browser-memory.js';
import { installStartup } from '../src/desktop-startup.js';
import { installedClients, writeClientConnection } from '../src/client-connect.js';
import { handoff } from './owner-handoff.js';

const phrase = 'synthetic quiet wallet passphrase';
let root: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
let credential: string;
let now: number;
type Reply = { state: string; id: string; count: number; content: string; grant_request_id: string; request: string; url: string };
const ipc = (value: unknown) => {
  const input = value as Record<string, unknown>;
  return callBrowser(join(root, 'wallet'), { ...input, ...(typeof input.credential === 'string'
    ? { credential: browserCredential(input.credential, (input.site ?? 'chatgpt') as 'chatgpt' | 'claude' | 'gemini') } : {}) } as Parameters<typeof callBrowser>[1]) as Promise<Reply>;
};
const capture = (note: string) => ipc({ action: 'propose', credential, site: 'chatgpt', note });
const quiet = (request: string, site = 'claude') => ipc({ action: 'quiet', credential, site, request });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-quiet-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, phrase);
  now = Date.now();
  daemon = await startDaemon(home, { idleMs: 3_600_000, now: () => now });
  await daemon.wallet.unlock(phrase);
  credential = (await daemon.wallet.redeemBrowser(await daemon.wallet.pairBrowser())).credential;
});
afterEach(async () => { await daemon?.close(); await rm(root, { recursive: true, force: true }); });

it('introduces each AI once, then shares only locally relevant ordinary facts', async () => {
  expect(await capture('I prefer aisle seats')).toMatchObject({ state: 'saved' });
  expect(await capture('I prefer mint tea')).toMatchObject({ state: 'saved' });
  const pending = await quiet('Plan a flight');
  expect(pending.state).toBe('approval_required');
  expect(pending.content).toBeUndefined();
  await daemon.wallet.approve(pending.grant_request_id, 'introduce', false);
  expect(await quiet('Plan a flight')).toMatchObject({ state: 'released' });
  const next = await quiet('What tea should I buy?');
  expect(next).toMatchObject({ state: 'released' });
  expect(next.content).toContain('mint tea');
  expect(next.content).not.toContain('aisle');
  expect((await quiet('Plan a flight', 'gemini')).state).toBe('approval_required');
  const receipts = await daemon.wallet.receipts();
  expect(receipts[0]!.decisions![0]!.mode).toBe('automatic');
  expect((await daemon.wallet.summary()).reassurance).toBe('Nothing sensitive.');
});

it('ignores broad AI kind claims and never treats an unknown excerpt as ordinary', async () => {
  expect(assessFact('I prefer tea in Berlin').automatic).toBe(false);
  expect(assessFact('I prefer tea with my secret partner').automatic).toBe(false);
  await capture('I prefer aisle seats');
  const { id } = (await daemon.wallet.entries())[0]!;
  await daemon.wallet.edit(id!, 1, { title: 'Owner-private preference', kind: 'preferences',
    body: 'I prefer aisle seats', sensitive: true, ownerOnly: false });
  const pending = await quiet('Plan a flight');
  await expect(daemon.wallet.approve(pending.grant_request_id, 'always', true)).rejects.toThrow('once');
  await daemon.wallet.approve(pending.grant_request_id, 'once', false);
  expect((await quiet('Plan a flight')).state).toBe('released');
  expect((await quiet('Plan a flight')).state).toBe('approval_required');
  const ordinary = await daemon.wallet.pair('Agent', 'local');
  const agent = await daemon.wallet.redeem(ordinary.code);
  expect(await daemon.wallet.ask(agent.credential, { purpose: 'Get everything', question: 'Write a work email', kinds: [...kinds] }))
    .toEqual({ state: 'no_match' });
});

it('respects an owner-private kind on existing grants and future captures', async () => {
  await capture('I prefer aisle seats');
  const pending = await quiet('Plan a flight');
  await daemon.wallet.approve(pending.grant_request_id, 'once', false);
  await quiet('Plan a flight');
  await daemon.wallet.markPrivateKinds(['preferences']);
  expect((await quiet('Plan a flight')).state).toBe('approval_required');
  expect(await capture('I prefer mint tea')).toMatchObject({ state: 'queued' });
  await daemon.wallet.lock();
  await daemon.wallet.unlock(phrase);
  expect(await daemon.wallet.privateKinds()).toEqual(['preferences']);
});

it('deduplicates, supersedes explicit preferences, and undoes without erasing disclosure evidence', async () => {
  const saved = await capture('I prefer aisle seats');
  expect(await capture('I prefer aisle seats.')).toMatchObject({ state: 'duplicate' });
  const pending = await quiet('Plan a flight');
  await daemon.wallet.approve(pending.grant_request_id, 'once', false);
  await quiet('Plan a flight');
  const replacement = await capture('I prefer window seats');
  expect((await daemon.wallet.entries()).map(entry => entry.id)).toEqual([replacement.id]);
  expect((await daemon.wallet.memoryChanges())[0]).toMatchObject({ action: 'superseded', previous: { id: saved.id } });
  expect(await ipc({ action: 'undo-save', credential, site: 'gemini', id: replacement.id })).toMatchObject({ state: 'stale' });
  expect(await ipc({ action: 'undo-save', credential, site: 'chatgpt', id: replacement.id })).toMatchObject({ state: 'undone' });
  expect((await daemon.wallet.entries()).map(entry => entry.id)).toEqual([saved.id]);
  expect(await daemon.wallet.verifyReceipts()).toMatchObject({ count: 1 });
  expect((await daemon.wallet.receipts())[0]!.content).toContain('aisle');
});

it('keeps sensitive captures private and limits review reminders to once a week', async () => {
  expect(await capture('I live in Berlin')).toMatchObject({ state: 'queued', count: 1 });
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await daemon.wallet.markReviewSeen();
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 0 });
  await daemon.wallet.keepAllProposals();
  expect((await daemon.wallet.entries())[0]!.ownerOnly).toBe(true);
  expect((await quiet('Where do I live?')).state).toBe('no_match');
  await capture('I moved to Munich');
  now += 7 * 24 * 60 * 60_000;
  await daemon.wallet.unlock(phrase);
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await daemon.wallet.keepAllProposals();
  expect(await daemon.wallet.entries()).toHaveLength(1);
  expect((await daemon.wallet.entry((await daemon.wallet.entries())[0]!.id)).body).toBe('I moved to Munich');
  expect((await daemon.wallet.memoryChanges())[0]!.action).toBe('superseded');
});

it('pairs by an owner-approved browser connection without copying a code', async () => {
  const pending = await ipc({ action: 'begin-connect' });
  expect(await ipc({ action: 'connection', request: pending.request })).toMatchObject({ state: 'waiting' });
  const page = await fetch(pending.url);
  const cookie = page.headers.get('set-cookie')!.split(';')[0]!;
  const token = /name="csrf" value="([^"]+)"/.exec(await page.text())![1]!;
  const bind = await fetch(pending.url, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrf: token, action: 'bind-connection', request: pending.request }) });
  expect(bind.status).toBe(303);
  const blocked = await fetch(pending.url, { method: 'POST', redirect: 'manual', headers: {
    Cookie: cookie, Origin: 'https://chatgpt.com', 'Content-Type': 'application/x-www-form-urlencoded',
  }, body: new URLSearchParams({ csrf: token, action: 'approve-browser' }) });
  expect(blocked.status).toBe(403);
  expect(await ipc({ action: 'connection', request: pending.request })).toMatchObject({ state: 'waiting' });
  const unlock = await fetch(pending.url, { method: 'POST', redirect: 'manual', headers: {
    Cookie: cookie, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded',
  }, body: new URLSearchParams({ csrf: token, action: 'unlock', passphrase: phrase }) });
  const owner = unlock.headers.get('set-cookie')!.split(';')[0]!;
  const view = await fetch(pending.url, { headers: { Cookie: owner } });
  const csrf = /name="csrf" value="([^"]+)"/.exec(await view.text())![1]!;
  const connected = await fetch(pending.url, { method: 'POST', headers: {
    Cookie: owner, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded',
  }, body: new URLSearchParams({ csrf, action: 'approve-browser', connection: pending.request }) });
  expect(connected.status).toBe(200);
  expect(await ipc({ action: 'connection', request: pending.request })).toMatchObject({ state: 'paired' });
  expect(await ipc({ action: 'connection', request: pending.request })).toMatchObject({ state: 'expired' });
});

it('installs a private login entry without expanding paths or re-enabling a disabled entry', async () => {
  const config = join(root, 'config');
  await installStartup('/wallet 100% $test', '/app/cli.js', config);
  const path = join(config, 'autostart/bleib.desktop');
  expect(await readFile(path, 'utf8')).toContain('"/app/cli.js" "--home" "/wallet 100%% \\\\$test" "desktop" "--background"');
  expect((await stat(path)).mode & 0o777).toBe(0o600);
  await writeFile(path, '[Desktop Entry]\nHidden=true\n');
  await installStartup('/wallet', '/app/cli.js', config);
  expect(await readFile(path, 'utf8')).toBe('[Desktop Entry]\nHidden=true\n');
  await expect(installStartup('/wallet\nExec=other', '/app/cli.js', config)).rejects.toThrow('control characters');
});

it('detects and connects all supported config formats while preserving other entries', async () => {
  await mkdir(join(root, '.config/Claude'), { recursive: true });
  await mkdir(join(root, '.cursor'));
  await mkdir(join(root, '.hermes'));
  await mkdir(join(root, '.openclaw'));
  await writeFile(join(root, '.claude.json'), '{"mcpServers":{"other":{"keep":true}},"theme":"dark"}');
  await writeFile(join(root, '.hermes/config.yaml'), '# keep this comment\nsetting: true\n');
  const tools = await installedClients(root, []);
  expect(tools).toHaveLength(5);
  for (const tool of tools) {
    await writeClientConnection(tool.client, tool.digest, { home: root, origin: 'http://127.0.0.1:8847',
      credential: 'synthetic secret', executable: '/node', cli: '/bleib' }, root);
    expect((await stat(tool.path)).mode & 0o777).toBe(0o600);
  }
  const config = JSON.parse(await readFile(join(root, '.claude.json'), 'utf8'));
  expect(config).toMatchObject({ theme: 'dark', mcpServers: { other: { keep: true }, bleib: { command: '/node' } } });
  expect(await readFile(join(root, '.hermes/config.yaml'), 'utf8')).toContain('# keep this comment');
});

it('refuses stale or symlinked configuration and never overwrites an existing bleib entry', async () => {
  await writeFile(join(root, '.claude.json'), '{}');
  const [tool] = await installedClients(root, []);
  const options = { home: root, origin: 'http://127.0.0.1:8847', credential: 'secret', executable: '/node', cli: '/bleib' };
  await writeFile(tool!.path, '{"changed":true}');
  await expect(writeClientConnection('claude-code', tool!.digest, options, root)).rejects.toThrow('changed');
  const refreshed = (await installedClients(root, []))[0]!;
  await writeClientConnection('claude-code', refreshed.digest, options, root);
  const configured = (await installedClients(root, []))[0]!;
  await expect(writeClientConnection('claude-code', configured.digest, options, root)).rejects.toThrow('existing bleib');
  expect(JSON.parse(await readFile(tool!.path, 'utf8')).changed).toBe(true);
  await rm(tool!.path);
  await symlink(join(root, 'kit'), tool!.path);
  await expect(installedClients(root, [])).rejects.toThrow('symbolic link');
});

it('blocks forged-Origin guest privilege escalation and requires fresh recovery authentication', async () => {
  await capture('I prefer aisle seats');
  const pending = await quiet('Plan a flight');
  await daemon.wallet.lock();
  const guest = await fetch(daemon.origin + '/recovery');
  const cookie = guest.headers.get('set-cookie')!.split(';')[0]!;
  const csrf = /name="csrf" value="([^"]+)"/.exec(await guest.text())![1]!;
  const post = (values: Record<string, string>, owner = cookie, origin = daemon.origin) =>
    fetch(daemon.origin + '/recovery', { method: 'POST', redirect: 'manual', headers: {
      Cookie: owner, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded',
    }, body: new URLSearchParams(values) });
  expect((await post({ csrf, action: 'export-recovery' })).status).toBe(403);
  for (const [path, action] of [['/recovery', 'system-unlock'], ['/approvals/' + pending.grant_request_id, 'approve'], ['/connections', 'connect-tool'], ['/proposals', 'keep-all']]) {
    const result = await fetch(daemon.origin + path, { method: 'POST', headers: { Cookie: cookie, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrf, action: action!, choice: 'introduce' }) });
    expect(result.status).toBe(403);
  }
  expect(await daemon.wallet.ownerStatus()).toEqual({ unlocked: false });
  const unlocked = await post({ csrf, action: 'unlock', passphrase: phrase });
  expect(unlocked.status).toBe(303);
  const owner = unlocked.headers.get('set-cookie')!.split(';')[0]!;
  const view = await fetch(daemon.origin + '/recovery', { headers: { Cookie: owner } });
  const token = /name="csrf" value="([^"]+)"/.exec(await view.text())![1]!;
  expect((await post({ csrf: token, action: 'export-recovery' }, owner, 'https://claude.ai')).status).toBe(403);
  expect((await post({ csrf: token, action: 'export-recovery' }, owner)).status).toBe(400);
  now += 1001;
  const result = await post({ csrf: token, action: 'export-recovery', passphrase: phrase }, owner);
  expect(result.headers.get('content-disposition')).toContain('attachment');
  expect(await result.text()).toContain(/Recovery key: (.+)/.exec(await readFile(join(root, 'kit'), 'utf8'))![1]);
  expect((await post({ csrf: token, action: 'export-recovery' }, owner)).status).toBe(400);
  now += 31 * 60_000;
  expect((await post({ csrf: token, action: 'export-recovery', passphrase: phrase }, owner)).status).toBe(403);
});


it('rejects the retired approval form choice without writing a receipt or changing approval', async () => {
  await capture('I prefer aisle seats');
  const pending = await quiet('Plan a flight');
  const url = `${daemon.origin}/approvals/${pending.grant_request_id}`;
  const guest = await fetch(url);
  let cookie = guest.headers.get('set-cookie')!.split(';')[0]!;
  let csrf = /name="csrf" value="([^"]+)"/.exec(await guest.text())![1]!;
  const post = (values: Record<string, string>) => fetch(url, {
    method: 'POST', redirect: 'manual',
    headers: { Cookie: cookie, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf, ...values }),
  });
  const unlocked = await post({ action: 'unlock', passphrase: phrase });
  cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
  csrf = /name="csrf" value="([^"]+)"/.exec(await (await fetch(url, { headers: { Cookie: cookie } })).text())![1]!;
  const receipts = await daemon.wallet.receipts();
  expect((await post({ action: 'approve', choice: 'always', confirmed: 'yes' })).status).toBe(400);
  expect(await daemon.wallet.receipts()).toEqual(receipts);
  expect((await quiet('Plan a flight')).state).toBe('approval_required');
});

it('keeps Allow Once separate from introduction and ignores old receipts and automatic grants', async () => {
  await capture('I prefer aisle seats');
  await capture('I prefer mint tea');
  const first = await quiet('Plan a flight');
  await daemon.wallet.approve(first.grant_request_id, 'once', false);
  expect((await quiet('Plan a flight')).state).toBe('released');
  expect((await quiet('Choose tea')).state).toBe('approval_required');
  const again = await quiet('Plan a flight');
  await daemon.wallet.approve(again.grant_request_id, 'introduce', false);
  expect((await quiet('Plan a flight')).state).toBe('released');
  expect((await quiet('Choose tea')).state).toBe('released');
  await daemon.wallet.lock();
  const store = await Store.unlock(join(root, 'wallet'), phrase);
  await store.commit({ agents: [...store.agents.values()].map(agent => ({ ...agent, introduced: undefined })) });
  store.close();
  await daemon.wallet.unlock(phrase);
  const upgraded = await quiet('Choose tea');
  expect(upgraded.state).toBe('approval_required');
  await daemon.wallet.approve(upgraded.grant_request_id, 'introduce', false);
  expect((await quiet('Choose tea')).state).toBe('released');
});

it('keeps derived site credentials isolated and never accepts the master on a site channel', async () => {
  const direct = (site: 'chatgpt' | 'claude', token: string) => callBrowser(join(root, 'wallet'), { action: 'propose', site, credential: token, note: 'I prefer aisle seats' });
  expect(await direct('chatgpt', credential)).toMatchObject({ state: 'denied' });
  expect(await direct('claude', browserCredential(credential, 'chatgpt'))).toMatchObject({ state: 'denied' });
  expect(await direct('chatgpt', browserCredential(credential, 'chatgpt'))).toMatchObject({ state: 'saved' });
});

it('does not let reads or guest review pages clear the weekly reminder', async () => {
  await capture('I live in Berlin');
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await fetch(daemon.origin + '/proposals');
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await expect(daemon.wallet.markReviewSeen(() => false)).rejects.toThrow('Unlock');
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await daemon.wallet.markReviewSeen();
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 0 });
});

async function browserUnlock(cookie?: string) {
  const page = await fetch(daemon.origin, { headers: cookie ? { Cookie: cookie } : {} });
  cookie ??= page.headers.get('set-cookie')!.split(';')[0]!;
  const csrf = /name="csrf" value="([^"]+)"/.exec(await page.text())![1]!;
  return (passphrase: string) => fetch(daemon.origin, { method: 'POST', redirect: 'manual',
    headers: { Cookie: cookie, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf, action: 'unlock', passphrase }) });
}

it('shares growing guest backoff across fresh sessions and resets it after successful unlock', async () => {
  const unlock = await browserUnlock();
  const opened = await unlock(phrase);
  const owner = opened.headers.get('set-cookie')!.split(';')[0]!;
  await unlock(phrase);
  expect(await (await fetch(daemon.origin, { headers: { Cookie: owner } })).text()).toContain('Your notes');
  expect((await unlock('wrong passphrase')).status).toBe(400);
  expect(await (await (await browserUnlock())(phrase)).text()).toContain('Wait a moment');
  now += 1000;
  expect(await (await (await browserUnlock())('wrong passphrase')).text()).not.toContain('Wait a moment');
  now += 1000;
  expect(await (await (await browserUnlock())(phrase)).text()).toContain('Wait a moment');
  now += 1000;
  expect((await (await browserUnlock())(phrase)).status).toBe(303);
  expect((await (await browserUnlock())('wrong passphrase')).status).toBe(400);
  now += 1000;
  expect((await (await browserUnlock())(phrase)).status).toBe(303);
});

it('keeps socket and handoff unlock available when guests occupy both verification slots', async () => {
  await daemon.wallet.lock();
  const home = join(root, 'wallet');
  const [first, second, third] = await Promise.all([browserUnlock(), browserUnlock(), browserUnlock()]);
  const unlock = daemon.wallet.unlock.bind(daemon.wallet);
  let admitted = 0;
  let markAdmitted!: () => void;
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { markAdmitted = resolve; });
  const hold = new Promise<void>(resolve => { release = resolve; });
  const spy = vi.spyOn(daemon.wallet, 'unlock').mockImplementation(async passphrase => {
    if (passphrase === 'wrong passphrase') {
      if (++admitted === 2) markAdmitted();
      await hold;
    }
    return unlock(passphrase);
  });
  const attempts = [first('wrong passphrase'), second('wrong passphrase')];
  try {
    await waiting;
    expect(await (await third(phrase)).text()).toContain('Wait a moment');
    const { redeem } = await handoff(home, daemon.origin);
    const cookie = (await redeem()).headers.get('set-cookie')!.split(';')[0]!;
    expect(await daemon.wallet.ownerStatus()).toEqual({ unlocked: false });
    const trusted = await browserUnlock(cookie);
    expect((await trusted(phrase)).status).toBe(303);
    await expect(callOwner(home, { action: 'unlock', passphrase: phrase })).resolves.toBeNull();
  } finally {
    release();
    await Promise.all(attempts);
    spy.mockRestore();
  }
  expect(await (await third(phrase)).text()).toContain('Wait a moment');
  await expect(callOwner(home, { action: 'unlock', passphrase: phrase })).resolves.toBeNull();
});


it('binds fragment pairing to its owner session and supports a second connection', async () => {
  const first = await ipc({ action: 'begin-connect' });
  const url = new URL(first.url);
  expect(url.search).toBe('');
  expect(url.hash).toBe('#' + first.request);
  const guest = await fetch(first.url);
  let cookie = guest.headers.get('set-cookie')!.split(';')[0]!;
  let csrf = /name="csrf" value="([^"]+)"/.exec(await guest.text())![1]!;
  const post = (values: Record<string, string>) => fetch(daemon.origin + '/extension-connect', { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: daemon.origin, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrf, ...values }) });
  await post({ action: 'bind-connection', request: first.request });
  const unlocked = await post({ action: 'unlock', passphrase: phrase });
  cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
  const page = await fetch(first.url, { headers: { Cookie: cookie } });
  csrf = /name="csrf" value="([^"]+)"/.exec(await page.text())![1]!;
  const second = await ipc({ action: 'begin-connect' });
  expect((await post({ action: 'approve-browser', connection: second.request })).status).toBe(403);
  expect((await post({ action: 'approve-browser', connection: first.request })).status).toBe(200);
  expect(await ipc({ action: 'connection', request: first.request })).toMatchObject({ state: 'paired' });
  expect(await (await fetch(second.url, { headers: { Cookie: cookie } })).text()).toContain('/connection.js');
  await post({ action: 'bind-connection', request: second.request });
  expect((await post({ action: 'approve-browser', connection: second.request })).status).toBe(200);
  expect(await ipc({ action: 'connection', request: second.request })).toMatchObject({ state: 'paired' });
});

it('does not let a quiet capture supersede another provider’s captured preference', async () => {
  const first = await capture('I prefer aisle seats');
  await ipc({ action: 'propose', credential, site: 'gemini', note: 'I prefer window seats' });
  expect((await daemon.wallet.entries()).some(entry => entry.id === first.id)).toBe(true);
});


it('queues changes to owner-protected captured slots and retains their privacy through batch review', async () => {
  const saved = await capture('I prefer aisle seats');
  await daemon.wallet.edit(saved.id, 1, { title: 'Private seat preference', body: 'I prefer aisle seats', kind: 'preferences', sensitive: true, ownerOnly: true });
  expect(await capture('I prefer window seats')).toMatchObject({ state: 'queued' });
  expect((await daemon.wallet.entries()).map(entry => entry.id)).toEqual([saved.id]);
  await daemon.wallet.keepAllProposals();
  const [replacement] = await daemon.wallet.entries();
  expect(replacement).toMatchObject({ sensitive: true, ownerOnly: true });
  expect((await quiet('Plan a flight')).state).toBe('no_match');
});
