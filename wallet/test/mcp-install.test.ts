import { execFile } from 'node:child_process';
import { chmod, mkdtemp, mkdir, readdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connectionCode, pilotChromeId } from '../src/mcp-protocol.js';
import { hostRegistration, installMcp as preflight } from '../src/mcp-install.js';

const url = new URL('../dist/mcp-install.js', import.meta.url);
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const exec = promisify(execFile);

// A disposable home next to each test's own folder, never its parent, so expected paths stay absolute and
// nothing reaches the real home, even when TMPDIR is inside it.
let testHome: string;
beforeEach(async () => {
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
  testHome = await mkdtemp(join(tmpdir(), 'bleib-test-home-'));
  vi.stubEnv('HOME', testHome);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(testHome, { recursive: true, force: true });
});

it('uses the Microsoft Edge per-user host location on all three desktop systems', () => {
  const home = '/home/pilot';
  expect(hostRegistration('edge', home, 'linux')).toEqual({
    files: [join(home, '.config/microsoft-edge/NativeMessagingHosts/dev.bleib.mcp.json')],
  });
  expect(hostRegistration('edge', home, 'linux', '/config')).toEqual({
    files: [join('/config', 'microsoft-edge/NativeMessagingHosts/dev.bleib.mcp.json')],
  });
  expect(hostRegistration('edge', home, 'darwin')).toEqual({
    files: [join(home, 'Library/Application Support/Microsoft Edge/NativeMessagingHosts/dev.bleib.mcp.json')],
  });
  expect(hostRegistration('edge', home, 'win32')).toEqual({
    key: 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\dev.bleib.mcp',
  });
});

it('requires a valid Edge ID before installing anything', async () => {
  await expect(preflight('cursor', { browser: 'edge' })).rejects.toThrow(/--extension-id/);
  await expect(preflight('cursor', { browser: 'edge', extensionId: 'bleib@bleib.dev' })).rejects.toThrow(/extension ID/);
});

it.skipIf(process.platform !== 'linux')('installs and rotates isolated client keys without overwriting another server', async () => {
  const { installMcp } = await import(url.href) as typeof import('../src/mcp-install.js');
  const home = await mkdtemp(join(tmpdir(), 'bleib-mcp-install-'));
  const profile = join(home, 'Chrome');
  const connector = join(home, 'connector');
  try {
    const apps = [
      ['claude-desktop', '.config/Claude/claude_desktop_config.json'],
      ['claude-code', '.claude.json'],
      ['cursor', '.cursor/mcp.json'],
      ['gemini', '.gemini/settings.json'],
    ] as const;
    await mkdir(join(home, '.gemini'));
    await writeFile(join(home, '.gemini', 'settings.json'), '{"mcpServers":{"other":{"command":"keep"}}}');
    for (const [app, config] of apps) {
      const { code, change } = await installMcp(app, { profile }, home, connector);
      const [, name, key] = connectionCode.parse(code);
      expect(name).toBe(app);
      expect(change).toEqual({ status: 'added', file: '~/' + config });
      expect(await installMcp(app, { profile }, home, connector)).toEqual({ client: app, code, change: { status: 'unchanged', file: '~/' + config },
        replacedKey: false, alreadyConnected: true });
      const path = join(connector, app + '.key');
      expect((await stat(path)).mode & 0o777).toBe(0o600);
      const document = await readFile(join(home, config), 'utf8');
      expect(document).not.toContain(key);
      expect(JSON.parse(document).mcpServers['bleib-extension']).toMatchObject({
        command: process.execPath, args: [join(connector, 'connector.cjs'), 'stdio', connector, app],
      });
    }
    expect(JSON.parse(await readFile(join(home, '.gemini', 'settings.json'), 'utf8')).mcpServers.other.command).toBe('keep');
    const manifest = JSON.parse(await readFile(join(profile, 'NativeMessagingHosts/dev.bleib.mcp.json'), 'utf8'));
    expect(manifest.allowed_origins).toEqual([`chrome-extension://${pilotChromeId}/`]);
    const original = (await installMcp('cursor', { profile }, home, connector)).code;
    const rotated = await installMcp('cursor', { profile, rotate: true }, home, connector);
    expect(rotated.code).not.toBe(original);
    expect(rotated.replacedKey).toBe(true);
    const contrary = '{"mcpServers":{"bleib-extension":{"command":"owner-choice"}}}';
    await writeFile(join(home, '.cursor', 'mcp.json'), contrary);
    await expect(installMcp('cursor', { profile }, home, connector)).rejects.toThrow(
      '~/.cursor/mcp.json already has a “bleib-extension” entry that bleib didn’t write, so remove it and run this command again.');
    expect(await readFile(join(home, '.cursor', 'mcp.json'), 'utf8')).toBe(contrary);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it.skipIf(process.platform !== 'linux')('pins the Edge store ID and preserves an existing app connection to Chrome', async () => {
  const { installMcp } = await import(url.href) as typeof import('../src/mcp-install.js');
  const home = await mkdtemp(join(tmpdir(), 'bleib-edge-install-'));
  const chrome = join(home, 'Chrome');
  const edge = join(home, 'Edge');
  const chromeConnector = join(home, 'chrome-connector');
  const edgeConnector = join(home, 'edge-connector');
  const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
  try {
    const chromeCode = (await installMcp('cursor', { profile: chrome }, home, chromeConnector)).code;
    const options = { browser: 'edge', profile: edge, extensionId };
    const edgeCode = (await installMcp('cursor', options, home, edgeConnector)).code;
    expect(edgeCode).not.toBe(chromeCode);
    expect((await installMcp('cursor', options, home, edgeConnector)).code).toBe(edgeCode);
    const manifestFile = 'NativeMessagingHosts/dev.bleib.mcp.json';
    const manifest = JSON.parse(await readFile(join(edge, manifestFile), 'utf8'));
    expect(manifest.allowed_origins).toEqual([`chrome-extension://${extensionId}/`]);
    expect(manifest.allowed_extensions).toBeUndefined();
    expect(manifest.path).toBe(join(edgeConnector, 'edge-host'));
    expect(await readFile(manifest.path, 'utf8')).toContain(`'chrome-extension://${extensionId}/'`);
    const chromeManifest = JSON.parse(await readFile(join(chrome, manifestFile), 'utf8'));
    expect(chromeManifest.allowed_origins).toEqual([`chrome-extension://${pilotChromeId}/`]);
    const { mcpServers } = JSON.parse(await readFile(join(home, '.cursor/mcp.json'), 'utf8'));
    expect(mcpServers['bleib-edge'].args).toEqual([join(edgeConnector, 'connector.cjs'), 'stdio', edgeConnector, 'cursor']);
    expect(mcpServers['bleib-extension'].args).toEqual([join(chromeConnector, 'connector.cjs'), 'stdio', chromeConnector, 'cursor']);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it.skipIf(process.platform !== 'linux')('updates its own entry after a Node.js update and keeps what the person added', async () => {
  const { installMcp } = await import(url.href) as typeof import('../src/mcp-install.js');
  const home = await mkdtemp(join(tmpdir(), 'bleib-mcp-update-'));
  const connector = join(home, 'connector');
  const options = { profile: join(home, 'Chrome') };
  try {
    for (const [app, config] of [['claude-desktop', '.config/Claude/claude_desktop_config.json'], ['claude-code', '.claude.json'],
      ['cursor', '.cursor/mcp.json'], ['gemini', '.gemini/settings.json']] as const) {
      const args = [join(connector, 'connector.cjs'), 'stdio', connector, app];
      const older = { mcpServers: { other: { command: 'keep' }, 'bleib-extension': {
        ...(app === 'claude-code' && { type: 'stdio' }), command: '/old/node/bin/node', args, env: { DEBUG: '1' } } } };
      await mkdir(dirname(join(home, config)), { recursive: true });
      await writeFile(join(home, config), JSON.stringify(older));
      expect((await installMcp(app, options, home, connector)).change).toEqual({ status: 'updated', file: '~/' + config });
      const { mcpServers } = JSON.parse(await readFile(join(home, config), 'utf8'));
      expect(mcpServers.other).toEqual({ command: 'keep' });
      expect(mcpServers['bleib-extension']).toEqual({ ...older.mcpServers['bleib-extension'], command: process.execPath });
      expect((await installMcp(app, options, home, connector)).change.status).toBe('unchanged');
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it.skipIf(process.platform !== 'linux')('leaves nothing behind when an app already has an entry bleib did not write', async () => {
  const { installMcp } = await import(url.href) as typeof import('../src/mcp-install.js');
  const home = await mkdtemp(join(tmpdir(), 'bleib-mcp-refused-'));
  const connector = join(home, 'connector');
  const profile = join(home, 'Chrome');
  try {
    const foreign = JSON.stringify({ mcpServers: { 'bleib-extension': { command: process.execPath, args: ['/elsewhere/tool.js'] } } });
    await mkdir(join(home, '.cursor'));
    await writeFile(join(home, '.cursor', 'mcp.json'), foreign);
    await expect(installMcp('cursor', { profile, learnRules: true }, home, connector)).rejects.toThrow(
      '~/.cursor/mcp.json already has a “bleib-extension” entry that bleib didn’t write, so remove it and run this command again.');
    expect(await readFile(join(home, '.cursor', 'mcp.json'), 'utf8')).toBe(foreign);
    // No connector, native host or prompt hook was written.
    expect((await readdir(home)).sort()).toEqual(['.cursor']);
    expect(await readdir(join(home, '.cursor'))).toEqual(['mcp.json']);

    await writeFile(join(home, '.cursor', 'mcp.json'), '{ not json');
    await expect(installMcp('cursor', { profile }, home, connector)).rejects.toThrow(
      'bleib can’t read ~/.cursor/mcp.json, so fix it or move it aside and try again.');
    expect((await readdir(home)).sort()).toEqual(['.cursor']);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it.skipIf(process.platform !== 'linux')('leaves the app’s files as they were when connect stops after reading them', async () => {
  const { installMcp } = await import(url.href) as typeof import('../src/mcp-install.js');
  const home = await mkdtemp(join(tmpdir(), 'bleib-mcp-late-refusal-'));
  const connector = join(home, 'connector');
  const profile = join(home, 'Chrome');
  try {
    // A prompt-hook file bleib can't read stops connect before Claude Code's settings are written.
    await writeFile(join(home, '.claude.json'), '{"theme":"dark"}');
    await mkdir(join(home, '.claude'));
    await writeFile(join(home, '.claude', 'settings.json'), '{ broken');
    await expect(installMcp('claude-code', { profile, learnRules: true }, home, connector)).rejects.toThrow(
      'settings.json, so fix it or move it aside and try again.');
    expect(await readFile(join(home, '.claude.json'), 'utf8')).toBe('{"theme":"dark"}');
    expect(await readdir(home)).not.toContain('connector');

    // A connector folder others can open stops connect after Cursor's settings were read, not written.
    await mkdir(connector);
    await chmod(connector, 0o750);
    await expect(installMcp('cursor', { profile }, home, connector)).rejects.toThrow(
      `connector folder ${connector} isn’t private, so make it readable only by you and try again.`);
    expect(await readdir(home)).not.toContain('.cursor');

    // Gemini keeps its prompt hook and its servers in one file, and both land there.
    await chmod(connector, 0o700);
    expect((await installMcp('gemini', { profile, learnRules: true }, home, connector)).change)
      .toEqual({ status: 'added', file: '~/.gemini/settings.json' });
    const gemini = JSON.parse(await readFile(join(home, '.gemini', 'settings.json'), 'utf8'));
    expect(gemini.mcpServers['bleib-extension'].command).toBe(process.execPath);
    expect(gemini.hooks.BeforeAgent).toHaveLength(1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it.skipIf(process.platform !== 'linux')('says on stderr when connect updated bleib in an app', async () => {
  const home = await mkdtemp(join(tmpdir(), 'bleib-mcp-updated-cli-'));
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), CLAUDE_CONFIG_DIR: '',
    LC_ALL: '', LC_MESSAGES: '', LANG: 'en_US.UTF-8' };
  const run = (...args: string[]) => exec(process.execPath, [cli, ...args], { cwd: home, env });
  try {
    const connect = ['connect', 'cursor', '--browser-profile', join(home, 'Chrome')];
    expect((await run(...connect)).stderr).not.toContain('Updated bleib');
    const config = join(home, '.cursor', 'mcp.json');
    const written = JSON.parse(await readFile(config, 'utf8'));
    written.mcpServers['bleib-extension'].command = '/old/node/bin/node';
    await writeFile(config, JSON.stringify(written));
    const updated = await run(...connect);
    expect(updated.stderr.startsWith('Updated bleib in Cursor (~/.cursor/mcp.json). If Cursor isn’t connected in bleib yet, open bleib → ')).toBe(true);
    expect(JSON.parse(await readFile(config, 'utf8')).mcpServers['bleib-extension'].command).toBe(process.execPath);
    // A new code means the one bleib may already use stops working, and pasting it replaces that connection.
    const rotated = await run(...connect, '--rotate-key');
    expect(rotated.stdout).not.toBe(updated.stdout);
    expect(rotated.stderr.startsWith('bleib made a new code for Cursor. The old code keeps working in bleib until you paste this one ' +
      'or disconnect Cursor there. Open bleib → Settings → AIs and Tools → Connect an app → Cursor, and paste this connection code:\n\n')).toBe(true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it.skipIf(process.platform !== 'linux').each([
  ['default legacy', undefined, 'home/.claude.json', 'home/.claude/.claude.json', 'chrome'],
  ['default relocated', undefined, 'home/.claude/.config.json', 'home/.claude.json', 'chrome'],
  ['empty override with a project decoy', '', 'home/.claude/.config.json', '.config.json', 'chrome'],
  ['custom legacy', 'custom', 'custom/.claude.json', 'home/.claude.json', 'chrome'],
  ['custom relocated', 'custom', 'custom/.config.json', 'custom/.claude.json', 'edge'],
])('connects and disconnects Claude Code with %s configuration', async (_label, override, target, inactive, browser) => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-mcp-claude-'));
  const config = join(root, target);
  const decoy = join(root, inactive);
  const home = join(root, 'home');
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'),
    CLAUDE_CONFIG_DIR: override ? join(root, override) : override };
  const run = (...args: string[]) => exec(process.execPath, [cli, ...args], { cwd: root, env });
  const connection = ['claude-code', '--browser', browser];
  const server = browser === 'edge' ? 'bleib-edge' : 'bleib-extension';
  const registration = browser === 'edge' ? ['--extension-id', 'abcdefghijklmnopabcdefghijklmnop'] : [];
  const other = { theme: 'dark', mcpServers: { other: { command: 'keep' } } };
  const competing = '{"mcpServers":{"different":{"command":"keep-too"}}}';
  try {
    await mkdir(dirname(config), { recursive: true });
    await mkdir(dirname(decoy), { recursive: true });
    await writeFile(config, JSON.stringify(other));
    await writeFile(decoy, competing);

    const opened = await run('connect', ...connection, ...registration);
    expect(await readFile(decoy, 'utf8')).toBe(competing);
    const installed = await readFile(config, 'utf8');
    expect(JSON.parse(installed)).toMatchObject({
      ...other, mcpServers: { ...other.mcpServers, [server]: { type: 'stdio', command: process.execPath } },
    });
    expect((await run('connect', ...connection, ...registration, '--show-code')).stdout).toBe(opened.stdout);
    expect(await readFile(config, 'utf8')).toBe(installed);

    expect((await run('disconnect', ...connection)).stdout).toContain('Removed bleib from Claude Code (');
    const removed = await readFile(config, 'utf8');
    expect(JSON.parse(removed)).toEqual(other);
    expect((await run('disconnect', ...connection)).stdout).toContain('Claude Code has no bleib entry');
    expect(await readFile(config, 'utf8')).toBe(removed);

    const ownerEntry = JSON.stringify({ ...other, mcpServers: { ...other.mcpServers,
      [server]: { type: 'stdio', command: '/owner/tool', args: [] } } });
    await writeFile(config, ownerEntry);
    expect((await run('disconnect', ...connection)).stdout).toContain('Claude Code has no bleib entry');
    expect(await readFile(config, 'utf8')).toBe(ownerEntry);
    expect(await readFile(decoy, 'utf8')).toBe(competing);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
