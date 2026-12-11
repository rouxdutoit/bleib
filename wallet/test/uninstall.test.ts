import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uninstallMessage } from '../src/connect-copy.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const edgeId = 'abcdefghijklmnopabcdefghijklmnop';
let root: string;
let home: string;

function run(args: string[], extra: NodeJS.ProcessEnv = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') };
  for (const name of ['BLEIB_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'LC_ALL', 'LC_MESSAGES', 'LANG']) delete env[name];
  Object.assign(env, { LANG: 'en_US.UTF-8' }, extra);
  return new Promise<{ stdout: string; stderr: string; code: number }>(resolve => {
    execFile(process.execPath, [cli, ...args], { env, cwd: root, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
  });
}

const at = (path: string) => join(home, path);
const exists = (path: string) => readFile(at(path)).then(() => true, () => false);
const manifest = (folder: string) => `.config/${folder}/NativeMessagingHosts/dev.bleib.mcp.json`;
const closing = 'Also remove the apps in bleib → Settings → AIs and Tools.\n';

describe.skipIf(process.platform !== 'linux')('bleib uninstall', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'bleib-uninstall-'));
    home = join(root, 'home');
    await mkdir(home);
  });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });

  it('waits until every app is disconnected, then removes only what bleib wrote', async () => {
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    expect((await run(['connect', 'claude-code', '--browser', 'edge', '--extension-id', edgeId])).code).toBe(0);
    const refused = await run(['uninstall']);
    expect(refused).toMatchObject({ code: 1, stdout: '', stderr: 'bleib is still set up in Claude Code and Cursor. Run bleib disconnect ' +
      'claude-code --browser edge and bleib disconnect cursor first, then run bleib uninstall again.\n' });
    expect(await exists('.bleib-mcp/connector.cjs')).toBe(true);
    expect(await exists(manifest('google-chrome'))).toBe(true);

    expect((await run(['disconnect', 'cursor'])).code).toBe(0);
    expect((await run(['disconnect', 'claude-code', '--browser', 'edge'])).code).toBe(0);
    // A manifest under bleib's host name that another program wrote stays, and so does an unrelated host.
    const foreign = JSON.stringify({ name: 'dev.bleib.mcp', description: 'Someone else', path: '/opt/other/host', type: 'stdio' });
    await writeFile(at(manifest('chromium')), foreign);
    const firefox = at('.mozilla/native-messaging-hosts/dev.bleib.mcp.json');
    await mkdir(dirname(firefox), { recursive: true });
    await writeFile(firefox, foreign);
    await writeFile(at('.config/google-chrome/NativeMessagingHosts/other.json'), '{}');

    const done = await run(['uninstall']);
    expect(done.code).toBe(0);
    expect(done.stdout).toBe('Removed bleib from this computer (~/' + manifest('google-chrome') + ', ~/' + manifest('google-chrome-for-testing') +
      ', ~/' + manifest('microsoft-edge') + ', ~/.bleib-mcp, ~/.bleib-mcp-edge). ' + closing);
    expect((await readdir(home)).sort()).toEqual(['.claude.json', '.config', '.cursor', '.mozilla']);
    expect(await readFile(at(manifest('chromium')), 'utf8')).toBe(foreign);
    expect(await readFile(firefox, 'utf8')).toBe(foreign);
    expect(await readdir(at('.config/google-chrome/NativeMessagingHosts'))).toEqual(['other.json']);

    const again = await run(['uninstall'], { LANG: 'de_DE.UTF-8' });
    expect(again).toMatchObject({ code: 0, stderr: '',
      stdout: 'bleib ist auf diesem Computer nicht mehr eingerichtet. Entferne die Apps auch in bleib unter Einstellungen → KIs und Programme.\n' });
  });

  it('counts a prompt hook left behind as still set up', async () => {
    expect((await run(['connect', 'cursor', '--learn-rules'])).code).toBe(0);
    const config = at('.cursor/mcp.json');
    const settings = JSON.parse(await readFile(config, 'utf8'));
    delete settings.mcpServers['bleib-extension'];
    await writeFile(config, JSON.stringify(settings));
    const refused = await run(['uninstall']);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toBe('bleib is still set up in Cursor. Run bleib disconnect cursor first, then run bleib uninstall again.\n');
    expect(await exists('.bleib-mcp/connector.cjs')).toBe(true);
    expect((await run(['disconnect', 'cursor'])).code).toBe(0);
    expect((await run(['uninstall'])).code).toBe(0);
    expect(await exists('.bleib-mcp/connector.cjs')).toBe(false);
  });

  it('says what it leaves in the Windows registry, and is in the help', async () => {
    expect(uninstallMessage('en', { removed: [], registry: true })).toBe('bleib isn’t set up on this computer anymore. bleib uninstall ' +
      'doesn’t remove the browser entries in the Windows registry yet. Delete dev.bleib.mcp under HKCU\\Software\\…\\NativeMessagingHosts ' +
      'yourself. ' + closing);
    expect(uninstallMessage('de', { removed: ['~/.bleib-mcp'], registry: false })).toBe('bleib wurde von diesem Computer entfernt (~/.bleib-mcp). ' +
      'Entferne die Apps auch in bleib unter Einstellungen → KIs und Programme.\n');
    const help = await run(['--help']);
    expect(help.stdout).toContain('\n  uninstall                             Remove bleib');
    expect(help.stdout).toContain('--show-code');
  });
});
