import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { connectionCode, pilotChromeId } from '../src/mcp-protocol.js';
import { hostRegistration, installMcp as preflight } from '../src/mcp-install.js';

const url = new URL('../dist/mcp-install.js', import.meta.url);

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
      const code = await installMcp(app, { profile }, home, connector);
      const [, name, key] = connectionCode.parse(code);
      expect(name).toBe(app);
      expect(await installMcp(app, { profile }, home, connector)).toBe(code);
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
    const original = await installMcp('cursor', { profile }, home, connector);
    expect(await installMcp('cursor', { profile, rotate: true }, home, connector)).not.toBe(original);
    const contrary = '{"mcpServers":{"bleib-extension":{"command":"owner-choice"}}}';
    await writeFile(join(home, '.cursor', 'mcp.json'), contrary);
    await expect(installMcp('cursor', { profile }, home, connector)).rejects.toThrow(/existing/);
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
    const chromeCode = await installMcp('cursor', { profile: chrome }, home, chromeConnector);
    const options = { browser: 'edge', profile: edge, extensionId };
    const edgeCode = await installMcp('cursor', options, home, edgeConnector);
    expect(edgeCode).not.toBe(chromeCode);
    expect(await installMcp('cursor', options, home, edgeConnector)).toBe(edgeCode);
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
