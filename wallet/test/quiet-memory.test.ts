import { parseRecoveryKit } from '../src/age.js';
import { mkdtemp, readFile, rm, mkdir, writeFile, symlink, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startDaemon, callBrowser, callBrowserOwner, callOwner } from '../src/daemon.js';
import { prepareKit, Store } from '../src/store.js';
import { kinds, sha256 } from '../src/domain.js';
import { assessFact } from '../src/local-memory.js';
import { browserCredential } from '../src/browser-memory.js';
import { installStartup } from '../src/desktop-startup.js';
import { installedClients, writeClientConnection } from '../src/client-connect.js';

const phrase = 'synthetic quiet wallet passphrase';
let root: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
let credential: string;
let now: number;
type Reply = { state: string; id: string; count: number; content: string; grant_request_id: string; request: string; code: string; url: string; ticket: string; undo: string };
const ipc = (value: unknown) => {
  const input = value as Record<string, unknown>;
  return callBrowser(join(root, 'wallet'), { ...input, ...(typeof input.credential === 'string'
    ? { credential: browserCredential(input.credential, (input.site ?? 'chatgpt') as 'chatgpt' | 'claude' | 'gemini') } : {}) } as Parameters<typeof callBrowser>[1]) as Promise<Reply>;
};
const capture = (note: string) => ipc({ action: 'propose', credential, site: 'chatgpt', note });
const quiet = async (request: string, site = 'claude') => {
  const preview = await ipc({ action: 'preview', credential, site, ask: { question: request } });
  return preview.state === 'preview' ? ipc({ action: 'release', credential, site, ticket: preview.ticket }) : preview;
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-quiet-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, phrase);
  now = Date.now();
  daemon = await startDaemon(home, { localOnly: true, idleMs: 3_600_000, now: () => now });
  await daemon.wallet.unlock(phrase);
  credential = await daemon.wallet.connectBrowser(() => true);
});
afterEach(async () => { vi.unstubAllEnvs(); await daemon?.close(); await rm(root, { recursive: true, force: true }); });

it('requires approval for each AI and releases only locally relevant ordinary facts', async () => {
  expect(await capture('I prefer aisle seats')).toMatchObject({ state: 'saved' });
  expect(await capture('I prefer mint tea')).toMatchObject({ state: 'saved' });
  const pending = await quiet('Plan a flight');
  expect(pending.state).toBe('approval_required');
  expect(pending.content).toBeUndefined();
  await daemon.wallet.approve(pending.grant_request_id, 'introduce', false);
  expect(await quiet('Plan a flight')).toMatchObject({ state: 'released' });
  const tea = await quiet('What tea should I buy?');
  expect(tea.state).toBe('approval_required');
  await daemon.wallet.approve(tea.grant_request_id, 'once', false);
  const next = await quiet('What tea should I buy?');
  expect(next).toMatchObject({ state: 'released' });
  expect(next.content).toContain('mint tea');
  expect(next.content).not.toContain('aisle');
  expect((await quiet('Plan a flight', 'gemini')).state).toBe('approval_required');
  const receipts = await daemon.wallet.receipts();
  expect(receipts[0]!.decisions![0]!.mode).toBe('once');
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
  expect(replacement).not.toHaveProperty('replaced');
  expect((await daemon.wallet.entries()).map(entry => entry.id)).toEqual([replacement.id]);
  expect((await daemon.wallet.memoryChanges())[0]).toMatchObject({ action: 'superseded', previous: { id: saved.id } });
  expect(await ipc({ action: 'undo-save', credential, site: 'gemini', id: replacement.id })).toMatchObject({ state: 'stale' });
  expect(await ipc({ action: 'undo-save', credential, site: 'chatgpt', id: replacement.id })).toMatchObject({ state: 'undone' });
  expect((await daemon.wallet.entries()).map(entry => entry.id)).toEqual([saved.id]);
  expect(await daemon.wallet.verifyReceipts()).toMatchObject({ count: 1 });
  expect((await daemon.wallet.receipts())[0]!.content).toContain('aisle');
});

it('saves everyday diet and drink choices quietly and asks first for alcohol and dietary health', async () => {
  for (const note of ["I'm vegetarian.", 'My favorite drink is oolong tea.', 'I only drink decaf.', 'Ich trinke meinen Kaffee schwarz.']) {
    expect(await capture(note), note).toMatchObject({ state: 'saved' });
  }
  expect(await capture('I don’t drink alcohol')).toMatchObject({ state: 'queued' });
  expect(await capture('I eat gluten-free')).toMatchObject({ state: 'queued' });
  expect(await daemon.wallet.entries()).toHaveLength(4);
});

it('keeps sensitive captures private and limits review reminders to once a week', async () => {
  expect(await capture('I live in Berlin')).toMatchObject({ state: 'queued', count: 1 });
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await daemon.wallet.markReviewSeen();
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 0 });
  await daemon.wallet.keepAllProposals();
  // Private, so it asks every time it would help, and is never kept from the AIs altogether (promise audit 2 N03).
  expect((await daemon.wallet.entries())[0]).toMatchObject({ sensitive: true, ownerOnly: false });
  expect((await quiet('Where do I live?')).state).toBe('approval_required');
  await capture('I moved to Munich');
  now += 7 * 24 * 60 * 60_000;
  await daemon.wallet.unlock(phrase);
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await daemon.wallet.keepAllProposals();
  expect(await daemon.wallet.entries()).toHaveLength(1);
  expect((await daemon.wallet.entry((await daemon.wallet.entries())[0]!.id)).body).toBe('I moved to Munich');
  expect((await daemon.wallet.memoryChanges())[0]!.action).toBe('superseded');
});

it('saves everyday likes quietly from the first sent chat, with Undo and a separate Private ask', async () => {
  const offer = (note: string) => ipc({ action: 'propose', credential, site: 'chatgpt', note, capture: 'offer' });
  const aisle = 'I prefer aisle seats on trains.';
  const saved = await offer(aisle);
  expect(saved).toMatchObject({ state: 'saved', kind: 'preferences' });
  expect(saved).not.toHaveProperty('private');
  expect((await daemon.wallet.entries())[0]).toMatchObject({ kind: 'preferences', automaticCapture: true });
  expect((await daemon.wallet.entries())[0]!.sensitive).toBeFalsy();
  const window = await offer('I prefer a table by the window in restaurants.');
  expect(window).toMatchObject({ state: 'saved', kind: 'preferences' });
  expect(await ipc({ action: 'undo-save', credential, site: 'chatgpt', id: window.id })).toEqual({ state: 'undone' });
  const health = await offer('I have asthma.');
  expect(health.state).toBe('confirm_save');
  expect(health).not.toHaveProperty('everyday');
});

it('saves and supersedes public home cities quietly, keeping history and Undo', async () => {
  const offer = (note: string) => ipc({ action: 'propose', credential, site: 'chatgpt', note, capture: 'offer' });
  const berlin = await offer('Ich wohne in Berlin.');
  expect(berlin).toMatchObject({ state: 'saved', kind: 'location' });
  const hamburg = await offer('Ich bin gerade nach Hamburg gezogen.');
  expect(hamburg).toMatchObject({ state: 'saved', kind: 'location' });
  expect(await daemon.wallet.entries()).toMatchObject([{ id: hamburg.id, title: 'Ich wohne in Hamburg.' }]);
  expect((await daemon.wallet.memoryChanges())[0]).toMatchObject({ action: 'superseded', previous: { id: berlin.id } });

  expect(await offer('Ich wohne in der Beispielstraße 12.')).toMatchObject({ state: 'confirm_save' });
  await daemon.wallet.markPrivateKinds(['location']);
  expect(await offer('Ich wohne in München.')).toMatchObject({ state: 'confirm_save' });
  expect(await ipc({ action: 'undo-save', credential, site: 'chatgpt', id: hamburg.id })).toEqual({ state: 'undone' });
  expect(await daemon.wallet.entries()).toMatchObject([{ id: berlin.id, title: 'Ich wohne in Berlin.' }]);
});

it('asks before saving a plain family fact when People is Private', async () => {
  const parent = { action: 'propose', credential, site: 'chatgpt', note: 'My parents live in Porto.', capture: 'offer' };
  const pending = await ipc(parent);
  expect(pending).toMatchObject({ state: 'confirm_save', kind: 'preferences' });

  await daemon.wallet.markPrivateKinds(['relationships']);
  const confirmed = await ipc({ ...parent, ticket: pending.ticket });
  expect(confirmed).toMatchObject({ state: 'saved', kind: 'preferences', private: true });
  expect(await capture('I prefer mint tea.')).toMatchObject({ state: 'saved' });

  const sibling = { ...parent, note: 'I have a brother.' };
  const offer = await ipc(sibling);
  expect(offer).toMatchObject({ state: 'confirm_save', kind: 'preferences' });
  expect(offer).not.toHaveProperty('everyday');
  expect((await daemon.wallet.entries()).map(entry => entry.title)).not.toContain(sibling.note);
});

it('never offers to save a fact the vault already holds, from another AI either (real-site run, 0.9.11)', async () => {
  const note = 'I am allergic to peanuts.';
  const fromClaude = { action: 'propose', credential, site: 'claude', note, capture: 'offer' };
  const offer = await ipc(fromClaude);
  expect(offer.state).toBe('confirm_save');
  expect(await ipc({ ...fromClaude, ticket: offer.ticket })).toMatchObject({ state: 'saved' });
  const again = await ipc({ action: 'propose', credential, site: 'chatgpt', note, capture: 'offer' });
  expect(again).toMatchObject({ state: 'duplicate', kind: 'health' });
  expect(again).not.toHaveProperty('ticket');
  expect(await daemon.wallet.entries()).toHaveLength(1);
});

it('only undoes an explicit private capture with its live bound ticket', async () => {
  const note = 'I have asthma.';
  const request = { action: 'propose', credential, site: 'chatgpt', note, capture: 'offer' };
  const offer = await ipc(request);
  expect(offer.state).toBe('confirm_save');
  expect(await daemon.wallet.entries()).toHaveLength(0);
  const saved = await ipc({ ...request, ticket: offer.ticket });
  expect(saved).toMatchObject({ state: 'saved', undo: expect.any(String) });
  const undo = { action: 'undo-save', credential, site: 'chatgpt', id: saved.id };
  expect(await ipc(undo)).toEqual({ state: 'stale' });
  expect(await ipc({ ...undo, ticket: offer.ticket })).toEqual({ state: 'stale' });
  expect(await ipc({ ...undo, ticket: saved.undo, site: 'claude' })).toEqual({ state: 'stale' });
  expect(await daemon.wallet.entries()).toMatchObject([{ id: saved.id, sensitive: true }]);
  expect((await daemon.wallet.entries())[0]!.ownerOnly).toBeFalsy();
  expect(await ipc({ ...undo, ticket: saved.undo })).toEqual({ state: 'undone' });
  expect(await ipc({ ...undo, ticket: saved.undo })).toEqual({ state: 'stale' });
  expect(await daemon.wallet.entries()).toHaveLength(0);
  const another = await ipc(request);
  const expiring = await ipc({ ...request, ticket: another.ticket });
  now += 600_001;
  expect(await ipc({ ...undo, id: expiring.id, ticket: expiring.undo })).toEqual({ state: 'stale' });
  expect(await daemon.wallet.entries()).toMatchObject([{ id: expiring.id, sensitive: true }]);
});

it('connects a browser once after independent owner approval and binds it to its caller', async () => {
  const home = join(root, 'wallet');
  const started = await ipc({ action: 'begin-connect' });
  expect(started).toMatchObject({ state: 'connect', request: expect.any(String), code: expect.stringMatching(/^\d{6}$/u) });
  expect(started).not.toHaveProperty('url');
  expect(await ipc({ action: 'connection', request: started.request })).toMatchObject({ state: 'waiting' });
  const [pending] = await callOwner(home, { action: 'connections' }) as { id: string; browser: string }[];
  expect(pending).toMatchObject({ browser: 'Firefox', code: started.code });
  expect(await ipc({ action: 'begin-connect', request: started.request })).toEqual(started);
  expect(pending).not.toHaveProperty('request');
  const caller = 'bleib@bleib.dev';
  const { session } = await callBrowserOwner(home, caller, { action: 'unlock', passphrase: phrase }) as { session: string };
  await expect(callBrowserOwner(home, caller, { action: 'approve-browser', id: pending!.id }, session)).rejects.toThrow('desktop');
  await callOwner(home, { action: 'approve-browser', id: pending!.id });
  const key = { action: 'connection', request: started.request } as const;
  expect(await callBrowser(home, key, 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/')).toMatchObject({ state: 'expired' });
  const attempts = await Promise.all([ipc(key), ipc(key)]);
  expect(attempts.map(item => item.state).sort()).toEqual(['expired', 'paired']);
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
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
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
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
  await writeFile(join(root, '.claude.json'), '{}');
  const [tool] = await installedClients(root, []);
  const options = { home: root, origin: 'http://127.0.0.1:8847', credential: 'secret', executable: '/node', cli: '/bleib' };
  await writeFile(tool!.path, '{"changed":true}');
  await expect(writeClientConnection('claude-code', tool!.digest, options, root)).rejects.toThrow('changed');
  const refreshed = (await installedClients(root, []))[0]!;
  await writeClientConnection('claude-code', refreshed.digest, options, root);
  const configured = (await installedClients(root, []))[0]!;
  // A working connection keeps its credential: only a moved Node.js lets bleib replace its entry.
  await expect(writeClientConnection('claude-code', configured.digest, { ...options, credential: 'another secret' }, root))
    .rejects.toThrow('~/.claude.json already has a “bleib” entry, so remove it and try again.');
  expect(JSON.parse(await readFile(tool!.path, 'utf8')).changed).toBe(true);
  await rm(tool!.path);
  await symlink(join(root, 'kit'), tool!.path);
  await expect(installedClients(root, [])).rejects.toThrow('symbolic link');
});

it('updates its own Hermes and JSON entries after a Node.js update and refuses one it or another wallet did not write', async () => {
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
  await mkdir(join(root, '.hermes'));
  await writeFile(join(root, '.hermes/config.yaml'), '# keep this comment\nsetting: true\n');
  await writeFile(join(root, '.claude.json'), '{"theme":"dark"}');
  const options = { home: root, origin: 'http://127.0.0.1:8847', credential: 'synthetic secret', executable: '/old/node', cli: '/bleib' };
  const connect = async (client: 'hermes' | 'claude-code', changes: Partial<typeof options>) => {
    const tool = (await installedClients(root, [])).find(item => item.client === client)!;
    return writeClientConnection(client, tool.digest, { ...options, ...changes }, root);
  };
  expect(await connect('hermes', {})).toEqual({ status: 'added', file: '~/.hermes/config.yaml' });
  // The update names the credential it took out, so the wallet can revoke that agent.
  expect(await connect('hermes', { executable: '/new/node', credential: 'new secret' }))
    .toEqual({ status: 'updated', file: '~/.hermes/config.yaml', replaced: sha256('synthetic secret') });
  const hermes = await readFile(join(root, '.hermes/config.yaml'), 'utf8');
  expect(hermes).toContain('# keep this comment');
  expect(hermes).toContain('command: /new/node');
  expect(hermes).toContain('BLEIB_AGENT_TOKEN: new secret');
  expect(hermes).not.toContain('/old/node');

  expect((await connect('claude-code', {})).status).toBe('added');
  const added = JSON.parse(await readFile(join(root, '.claude.json'), 'utf8'));
  added.mcpServers.bleib.env.DEBUG = '1';
  await writeFile(join(root, '.claude.json'), JSON.stringify(added));
  // An entry for another wallet isn't this wallet's to replace, whatever Node.js it names.
  await expect(connect('claude-code', { executable: '/new/node', home: join(root, 'other-wallet') }))
    .rejects.toThrow('~/.claude.json already has a “bleib” entry, so remove it and try again.');
  expect(JSON.parse(await readFile(join(root, '.claude.json'), 'utf8'))).toEqual(added);
  expect(await connect('claude-code', { executable: '/new/node', credential: 'new secret' }))
    .toEqual({ status: 'updated', file: '~/.claude.json', replaced: sha256('synthetic secret') });
  expect(JSON.parse(await readFile(join(root, '.claude.json'), 'utf8'))).toMatchObject({ theme: 'dark', mcpServers: { bleib: {
    command: '/new/node', env: { BLEIB_HOME: root, BLEIB_AGENT_TOKEN: 'new secret', DEBUG: '1' } } } });

  const foreign = '# keep this comment\nmcp_servers:\n  bleib:\n    command: /usr/bin/other\n    args: [serve]\n';
  await writeFile(join(root, '.hermes/config.yaml'), foreign);
  await expect(connect('hermes', { executable: '/new/node' })).rejects.toThrow('~/.hermes/config.yaml already has a “bleib” entry, so remove it and try again.');
  await writeFile(join(root, '.hermes/config.yaml'), 'mcp_servers: [unclosed');
  await expect(connect('hermes', {})).rejects.toThrow('bleib can’t read ~/.hermes/config.yaml, so fix it or move it aside and try again.');
});

it('revokes the agent whose credential a Node.js update took out of the app', async () => {
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
  const apps = join(root, 'apps');
  await mkdir(apps);
  vi.stubEnv('HOME', apps);
  await writeFile(join(apps, '.claude.json'), '{}');
  const owner = () => true;
  const digest = async () => (await daemon.wallet.installedClients(owner)).find(item => item.client === 'claude-code')!.digest;
  expect(await daemon.wallet.connectClient('claude-code', await digest(), 'local', '/bleib', owner)).toMatchObject({ status: 'added' });
  const config = JSON.parse(await readFile(join(apps, '.claude.json'), 'utf8'));
  config.mcpServers.bleib.command = '/old/node/bin/node';
  await writeFile(join(apps, '.claude.json'), JSON.stringify(config));
  expect(await daemon.wallet.connectClient('claude-code', await digest(), 'local', '/bleib', owner))
    .toMatchObject({ status: 'updated', replaced: 'Claude Code' });
  expect((await daemon.wallet.grants(owner)).agents.filter(agent => agent.name === 'Claude Code')).toHaveLength(1);
});

it('keeps owner commands off the public port and requires fresh recovery authentication', async () => {
  const home = join(root, 'wallet');
  await daemon.close();
  daemon = await startDaemon(home, { ephemeralPort: true, idleMs: 3_600_000, now: () => now });
  await daemon.wallet.unlock(phrase);
  const paths = ['/', '/recovery', '/owner', '/browser-owner', '/extension', '/proposals', '/extension-connect'];
  for (const path of paths) {
    for (const method of ['GET', 'POST']) {
      const result = await fetch(daemon.origin + path, { method, headers: { Origin: daemon.origin } });
      expect(result.status).toBe(404);
      expect(result.headers.get('set-cookie')).toBeNull();
    }
  }
  await expect(callOwner(home, { action: 'recovery-kit', passphrase: 'wrong synthetic passphrase' })).rejects.toThrow('passphrase');
  now += 1001;
  const kit = await callOwner(home, { action: 'recovery-kit', passphrase: phrase }) as string;
  expect(kit).toContain(parseRecoveryKit(await readFile(join(root, 'kit'), 'utf8'))!);
});

it('rejects the retired approval choice without writing a receipt or changing approval', async () => {
  await capture('I prefer aisle seats');
  const pending = await quiet('Plan a flight');
  const forged = { action: 'approve', id: pending.grant_request_id, choice: 'always', confirmed: true };
  await expect(callOwner(join(root, 'wallet'), forged as never)).rejects.toThrow('not understood');
  expect(await daemon.wallet.receipts()).toEqual([]);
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
  expect((await quiet('Choose tea')).state).toBe('approval_required');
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

it('keeps the weekly reminder pending until the owner acknowledges it', async () => {
  const home = join(root, 'wallet');
  await capture('I live in Berlin');
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await callOwner(home, { action: 'proposals' });
  const caller = 'bleib@bleib.dev';
  await expect(callBrowserOwner(home, caller, { action: 'review-seen' })).rejects.toThrow('Unlock');
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 1 });
  await callOwner(home, { action: 'review-seen' });
  expect(await ipc({ action: 'review-status', credential })).toMatchObject({ count: 0 });
});

it('shares increasing unlock backoff across channels and resets it after success', async () => {
  const home = join(root, 'wallet');
  const caller = 'bleib@bleib.dev';
  const browser = (passphrase: string) => callBrowserOwner(home, caller, { action: 'unlock', passphrase });
  const socket = (passphrase: string) => callOwner(home, { action: 'unlock', passphrase });
  const wrong = 'synthetic incorrect passphrase';
  await callOwner(home, { action: 'lock' });
  await expect(browser(wrong)).rejects.toThrow('could not unlock');
  await expect(socket(phrase)).rejects.toThrow('Wait');
  now += 1001;
  await expect(socket(wrong)).rejects.toThrow('could not unlock');
  now += 1001;
  await expect(browser(phrase)).rejects.toThrow('Wait');
  now += 1001;
  await expect(browser(phrase)).resolves.toMatchObject({ session: expect.any(String) });
  await expect(socket(wrong)).rejects.toThrow('could not unlock');
  now += 1001;
  await expect(socket(phrase)).resolves.toBeNull();
});

it('bounds concurrent verification before it enters the wallet queue', async () => {
  const home = join(root, 'wallet');
  await callOwner(home, { action: 'lock' });
  const original = Store.unlock;
  const spy = vi.spyOn(Store, 'unlock');
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const pending = new Promise<void>(resolve => { entered = resolve; });
  spy.mockImplementationOnce(async function (...args) {
    entered();
    await gate;
    return original.apply(Store, args);
  });
  const first = callOwner(home, { action: 'unlock', passphrase: phrase });
  await pending;
  try {
    await expect(callBrowserOwner(home, 'bleib@bleib.dev', { action: 'unlock', passphrase: phrase })).rejects.toThrow('current unlock');
  } finally {
    release();
    await first;
    spy.mockRestore();
  }
});

it('expires pending browser connections and clears them on lock', async () => {
  const home = join(root, 'wallet');
  const first = await ipc({ action: 'begin-connect' });
  const second = await ipc({ action: 'begin-connect' });
  expect(second.request).not.toBe(first.request);
  expect(second.code).not.toBe(first.code);
  const [a, b] = await callOwner(home, { action: 'connections' }) as { id: string }[];
  await callOwner(home, { action: 'approve-browser', id: b!.id });
  expect(await ipc({ action: 'connection', request: first.request })).toMatchObject({ state: 'waiting' });
  expect(await ipc({ action: 'connection', request: second.request })).toMatchObject({ state: 'paired' });
  now += 10 * 60_000 + 1;
  await expect(callOwner(home, { action: 'approve-browser', id: a!.id })).rejects.toThrow('again');
  expect(await callOwner(home, { action: 'connections' })).toEqual([]);
  const next = await ipc({ action: 'begin-connect', request: first.request });
  expect(next.request).not.toBe(first.request);
  await callOwner(home, { action: 'lock' });
  expect(await ipc({ action: 'connection', request: next.request })).toMatchObject({ state: 'expired' });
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
  // The explicit owner-only flag excludes the note from all AI offers.
  expect((await quiet('Plan a flight')).state).toBe('no_match');
});

it('binds manual approval to its exact browser tab scope and drops pending decisions on lock', async () => {
  await capture('I prefer aisle seats');
  const preview = (scope: string) => ipc({ action: 'preview', credential, site: 'claude',
    requestScope: scope.repeat(64), ask: { question: 'Plan a flight' } });
  const first = await preview('a');
  const second = await preview('b');
  expect(first.state).toBe('approval_required');
  expect(second.state).toBe('approval_required');
  expect(second.grant_request_id).not.toBe(first.grant_request_id);

  await daemon.wallet.approve(first.grant_request_id, 'once', false);
  expect((await preview('b')).state).toBe('approval_required');
  const approved = await preview('a');
  expect(approved.state).toBe('preview');
  expect(await ipc({ action: 'release', credential, site: 'claude', ticket: approved.ticket })).toMatchObject({ state: 'released' });
  expect((await preview('a')).state).toBe('approval_required');
  await daemon.wallet.lock();
  await daemon.wallet.unlock(phrase);
  expect((await daemon.wallet.approvals()).map(item => item.id)).not.toContain(second.grant_request_id);
  await expect(daemon.wallet.approve(second.grant_request_id, 'once', false)).rejects.toThrow('no longer active');
  expect((await daemon.wallet.verifyReceipts()).count).toBe(1);
});

it('keeps per-memory automatic choices behind the first share and rechecks a pending offer after Ask', async () => {
  const wallet = daemon.wallet;
  const { id } = await wallet.newMemory('I prefer aisle seats', undefined, false, undefined);
  const { id: privateId } = await wallet.newMemory('I have asthma', 'preferences', false, undefined);
  expect(await wallet.entry(privateId)).toMatchObject({ sensitive: true });
  const request = 'Plan a weekend in Lisbon';
  const first = await ipc({ action: 'quiet', credential, site: 'claude', request, language: 'en' });
  expect(first).toMatchObject({ state: 'suggested', first: true });
  const ai = (await wallet.grants()).agents.find(item => item.browserSite === 'claude')!;
  await expect(wallet.memorySharing(id, 1, ai.id, 'always')).rejects.toThrow('This account cannot add this memory automatically.');
  expect(await ipc({ action: 'pick', credential, site: 'claude', ticket: first.ticket, include: [0], mode: 'once' }))
    .toMatchObject({ state: 'released' });
  await wallet.automatic(ai.id, true);
  await expect(wallet.memorySharing(privateId, 1, ai.id, 'always')).rejects.toThrow();
  await wallet.memorySharing(id, 1, ai.id, 'always');
  const offer = await ipc({ action: 'quiet', credential, site: 'claude', request: 'Plan a weekend in Lisbon', language: 'en' });
  expect(offer).toMatchObject({ state: 'suggested', automatic: true, automaticIndices: [0] });
  expect(await wallet.entry(id)).toMatchObject({ sharing: { [ai.id]: 'always' } });
  await wallet.memorySharing(id, 1, ai.id, 'ask');
  const receipts = await wallet.verifyReceipts();
  expect(await ipc({ action: 'pick', credential, site: 'claude', ticket: offer.ticket, include: [0], mode: 'automatic' }))
    .toMatchObject({ state: 'stale' });
  expect(await wallet.verifyReceipts()).toEqual(receipts);
  expect(await ipc({ action: 'quiet', credential, site: 'claude', request: 'Plan a weekend in Lisbon', language: 'en' }))
    .toMatchObject({ state: 'suggested', automatic: false });
});

it('keeps everyday memories shared and the same sentence once, in English and German (loop-2 P1-5)', async () => {
  const wallet = daemon.wallet;
  for (const [first, again] of [['Ich mag dunkle Schokolade.', 'ich mag dunkle Schokolade'], ['I like dark chocolate', 'I like dark chocolate!'],
    ['Always answer in British English.', 'always answer in British English'], ['Antworte immer auf britischem Englisch.', 'Antworte immer auf britischem Englisch']]) {
    const { id } = await wallet.newMemory(first!, undefined, false, undefined);
    expect(await wallet.entry(id), first).toMatchObject({ sensitive: false, kind: 'preferences' });
    expect((await wallet.newMemory(again!, undefined, false, undefined)).id, again).toBe(id);
  }
  // The person's "not Private" is kept for a sentence bleib can't place; clearly sensitive words stay Private anyway.
  expect(await wallet.entry((await wallet.newMemory('The blue mug is mine', undefined, false, undefined)).id)).toMatchObject({ sensitive: false });
  expect(await wallet.entry((await wallet.newMemory('My salary is 50k', undefined, false, undefined)).id)).toMatchObject({ sensitive: true });
  // Asking for a Private copy of a shared memory keeps them apart rather than quietly sharing it.
  const shared = (await wallet.newMemory('I like sushi.', undefined, false, undefined)).id;
  expect((await wallet.newMemory('I like sushi', undefined, true, undefined)).id).not.toBe(shared);
  expect(await wallet.entries()).toHaveLength(8);
});

it('binds a merge to the displayed proposal and restores both memories with Undo', async () => {
  const wallet = daemon.wallet;
  // A second copy now comes from an edit (or a restore, sync or import), since adding the same sentence finds the first.
  const { id } = await wallet.newMemory('I like dark chocolate.', undefined, false, undefined);
  const { id: second } = await wallet.newMemory('I like milk chocolate', undefined, false, undefined);
  await wallet.edit(second, 1, { title: 'I like dark chocolate', body: 'I like dark chocolate', sensitive: false, kind: 'preferences' });
  const [preview] = await wallet.tidyMemories();
  expect(preview).toMatchObject({ type: 'duplicate', safe: true });
  await wallet.edit(id, 1, { title: 'Chocolate', body: 'I like dark chocolate.', sensitive: false, kind: 'preferences' });
  await expect(wallet.tidyMemory([preview!.key], true, 'merge')).rejects.toThrow('changed');
  const [fresh] = await wallet.tidyMemories();
  const { token } = await wallet.tidyMemory([fresh!.key], true, 'merge');
  expect(await wallet.entries()).toHaveLength(1);
  await wallet.undoTidy(token);
  expect(await wallet.entries()).toHaveLength(2);
});

it('reuses chat capture for owner drafts and keeps confirmation and undo scoped', async () => {
  const { wallet } = daemon;
  const first = await capture('Ich bevorzuge einen Gangplatz.');
  const replacement = await wallet.captureOwner('I prefer window seats.');
  expect(first).toMatchObject({ state: 'saved' });
  expect(replacement).toMatchObject({ state: 'saved' });
  if (first.state !== 'saved' || replacement.state !== 'saved') return;
  expect(first).not.toHaveProperty('replaced');
  expect(replacement).toMatchObject({ replaced: { id: first.id, text: 'Ich bevorzuge einen Gangplatz.' } });
  expect(await wallet.entries()).toMatchObject([{ id: replacement.id }]);
  expect(await ipc({ action: 'undo-save', credential, site: 'chatgpt', id: replacement.id })).toMatchObject({ state: 'stale' });
  expect(await wallet.undoOwnerCapture(replacement.id)).toEqual({ state: 'undone' });
  expect(await wallet.entries()).toMatchObject([{ id: first.id }]);
  // Telling bleib is saving: a Private sentence is saved at once as Private, never asked about again (loop 4 P1-6).
  const privateNote = 'I have asthma.';
  const saved = await wallet.captureOwner(privateNote);
  expect(saved).toMatchObject({ state: 'saved', kind: 'health', private: true });
  if (saved.state !== 'saved') return;
  expect(await wallet.memoryDetail(saved.id)).toMatchObject({ privateEntry: true, fixedPrivacy: true, sensitive: true });
  expect(await wallet.undoOwnerCapture(saved.id)).toEqual({ state: 'undone' });
  // An everyday sentence bleib would not save by itself from a chat is saved at once too, and not Private.
  const told = await wallet.captureOwner('I read the news every morning.');
  expect(told).toMatchObject({ state: 'saved' });
  expect(told).not.toHaveProperty('private');
  expect(await wallet.captureOwner('I read the news every morning.')).toMatchObject({ state: 'duplicate' });
});

it('keeps the newest ordinary contradiction and records the older entry in history', async () => {
  const { wallet } = daemon;
  const earlier = await wallet.newMemory('I am vegetarian.', 'preferences', false, 'food');
  now += 1000;
  const recent = await wallet.newMemory('I eat fish now.', 'preferences', false, 'food');
  const preview = (await wallet.tidyMemories()).find(item => item.type === 'conflict')!;
  expect(preview.safe).toBe(true);
  expect(preview.entries.map(item => item.entry.id)).toEqual([recent.id, earlier.id]);
  await expect(wallet.tidyMemory([preview.key], true, 'merge')).rejects.toThrow('changed');
  const { token } = await wallet.tidyMemory([preview.key], true, 'newest');
  expect((await wallet.entries()).map(entry => entry.id)).toEqual([recent.id]);
  expect((await wallet.memoryChanges())[0]).toMatchObject({
    action: 'superseded', entry: { id: recent.id }, previous: { id: earlier.id }, previousTitle: 'I am vegetarian.',
  });
  await wallet.undoTidy(token, undefined, true);
  expect(await wallet.entries()).toHaveLength(2);
  expect(await wallet.tidyMemories()).toEqual([]);
  now += 1_000;
  await wallet.edit(recent.id, 1, { title: 'I eat fish for dinner now.', body: 'I eat fish for dinner now.', kind: 'preferences', sensitive: false, category: 'food' });
  const updated = (await wallet.tidyMemories()).find(item => item.type === 'conflict')!;
  const second = await wallet.tidyMemory([updated.key], true, 'newest');
  now += 11 * 60_000;
  await expect(wallet.undoTidy(second.token)).rejects.toThrow('can no longer be undone');
  const [history] = await wallet.memoryChanges();
  expect(history?.canRestore).toBe(true);
  await wallet.restoreReviewedMemory(history!.id);
  expect(await wallet.entries()).toHaveLength(2);
  expect(await wallet.tidyMemories()).toEqual([]);
  await wallet.setPrivateKind('preferences', true);
  const seat = await wallet.newMemory('I prefer aisle seats.', 'preferences', false, 'travel');
  now += 1000;
  await wallet.newMemory('I prefer window seats.', 'preferences', false, 'travel');
  const privateConflict = (await wallet.tidyMemories()).find(item => item.entries.some(row => row.entry.id === seat.id))!;
  expect(privateConflict.safe).toBe(false);
  await expect(wallet.tidyMemory([privateConflict.key], true, 'newest')).rejects.toThrow('changed');
});

it('treats travel habits and favourite places as everyday, and keeps precise places private', () => {
  for (const sentence of ['I travel to Lisbon every spring.', 'I spend my summers in Sardinia.', 'My favourite city is Kyoto.',
    'Ich verbringe den Sommer an der Ostsee.', 'Meine Lieblingsstadt ist Wien.', 'I fly to New York twice a year.']) {
    expect(assessFact(sentence)).toEqual({ kind: 'activities', automatic: false });
  }
  for (const sentence of ['I travel to my flat at Hauptstraße 12 every week.', 'I visit my doctor in Munich every spring.',
    'I travel to Lisbon today.', 'I go to 10115 Berlin every Friday.']) {
    expect(assessFact(sentence).kind).not.toBe('activities');
  }
  expect(assessFact('I live in Berlin.')).toMatchObject({ kind: 'location', slot: 'residence' });
});
