import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { connectionCode, pilotChromeId } from '../src/mcp-protocol.js';

const url = new URL('../dist/mcp-install.js', import.meta.url);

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
