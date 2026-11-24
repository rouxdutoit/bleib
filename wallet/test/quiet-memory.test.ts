import { mkdtemp, readFile, rm, mkdir, writeFile, symlink, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { startDaemon, callBrowser } from '../src/daemon.js';
import { prepareKit } from '../src/store.js';
import { kinds } from '../src/domain.js';
import { assessFact } from '../src/local-memory.js';
import { Keyring } from '../src/keyring.js';
import { installStartup } from '../src/desktop-startup.js';
import { installedClients, writeClientConnection } from '../src/client-connect.js';

const phrase = 'synthetic quiet wallet passphrase';
let root: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
let credential: string;
let now: number;
type Reply = { state: string; id: string; count: number; content: string; grant_request_id: string; request: string; url: string };
const ipc = (input: unknown) => callBrowser(join(root, 'wallet'), input as Parameters<typeof callBrowser>[1]) as Promise<Reply>;
const capture = (note: string) => ipc({ action: 'propose', credential, site: 'chatgpt', note });
const quiet = (request: string, site = 'claude') => ipc({ action: 'quiet', credential, site, request });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-quiet-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, phrase);
  now = Date.now();
  daemon = await startDaemon(home, { idleMs: 3_600_000, now: () => now,
    systemUnlock: async () => phrase, systemRecovery: () => readFile(kit, 'utf8') });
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
  await daemon.wallet.approve(pending.grant_request_id, 'once', false);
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
  }, body: new URLSearchParams({ csrf, action: 'approve-browser' }) });
  expect(connected.status).toBe(200);
  expect(await ipc({ action: 'connection', request: pending.request })).toMatchObject({ state: 'paired' });
  expect(await ipc({ action: 'connection', request: pending.request })).toMatchObject({ state: 'expired' });
});

it('stores secrets through stdin and verifies recovery storage before using it', async () => {
  const recorded: { args: string[]; input?: string }[] = [];
  const values = new Map<string, string>();
  const ring = new Keyring('/synthetic/wallet', 'linux', async (_exe, args, input) => {
    recorded.push({ args, input });
    if (input) values.set(args.at(-1)!, input);
    return values.get(args.at(-1)!) ?? '';
  });
  await ring.store('recovery', 'synthetic recovery');
  await ring.store('unlock', 'synthetic secret');
  expect(await ring.read('unlock')).toBe('synthetic secret');
  expect(recorded.every(call => !call.args.join(' ').includes('synthetic secret'))).toBe(true);
  const broken = new Keyring('/synthetic/wallet', 'linux', async () => '');
  await expect(broken.store('recovery', 'kit')).rejects.toThrow('did not retain');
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

it('uses an explicit system-unlock action and owner-only recovery download', async () => {
  const guest = await fetch(daemon.origin + '/recovery');
  const cookie = guest.headers.get('set-cookie')!.split(';')[0]!;
  const csrf = /name="csrf" value="([^"]+)"/.exec(await guest.text())![1]!;
  const post = (values: Record<string, string>, owner = cookie, origin = daemon.origin) =>
    fetch(daemon.origin + '/recovery', { method: 'POST', redirect: 'manual', headers: {
      Cookie: owner, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded',
    }, body: new URLSearchParams(values) });
  expect((await post({ csrf, action: 'export-recovery' })).status).toBe(403);
  const unlocked = await post({ csrf, action: 'system-unlock' });
  expect(unlocked.status).toBe(303);
  const owner = unlocked.headers.get('set-cookie')!.split(';')[0]!;
  const view = await fetch(daemon.origin + '/recovery', { headers: { Cookie: owner } });
  const token = /name="csrf" value="([^"]+)"/.exec(await view.text())![1]!;
  expect((await post({ csrf: token, action: 'export-recovery' }, owner, 'https://claude.ai')).status).toBe(403);
  const result = await post({ csrf: token, action: 'export-recovery' }, owner);
  expect(result.headers.get('content-disposition')).toContain('attachment');
  expect(await result.text()).toBe(await readFile(join(root, 'kit'), 'utf8'));
});
