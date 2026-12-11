import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startDaemon } from '../src/daemon.js';
import { prepareKit } from '../src/store.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
let root: string;
let home: string;
let bin: string;

function run(args: string[], extra: NodeJS.ProcessEnv = {}) {
  // The CLI runs through process.execPath, so PATH can be an empty folder: doctor finds no app commands there.
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: bin };
  for (const name of ['BLEIB_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'LC_ALL', 'LC_MESSAGES', 'LANG']) delete env[name];
  Object.assign(env, extra);
  return new Promise<{ stdout: string; stderr: string; code: number }>(resolve => {
    execFile(process.execPath, [cli, ...args], { env, cwd: root, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
  });
}

const doctorLines = async (extra: NodeJS.ProcessEnv = {}, args: string[] = []) => {
  const result = await run(['doctor', ...args], extra);
  return { ...result, lines: result.stdout.trimEnd().split('\n') };
};

// Every name, size and modification time under a folder, to prove doctor wrote nothing.
async function tree(folder: string): Promise<string[]> {
  const rows: string[] = [];
  for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(folder, entry.name);
    const info = await stat(path);
    rows.push(`${path} ${info.size} ${info.mtimeMs} ${info.mode}`);
    if (entry.isDirectory()) rows.push(...await tree(path));
  }
  return rows;
}

const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

describe.skipIf(process.platform !== 'linux')('bleib doctor', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'bleib-doctor-'));
    home = join(root, 'home');
    bin = join(root, 'bin');
    await mkdir(home);
    await mkdir(bin);
  });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });

  it('changes nothing and starts every line with a status word', async () => {
    const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    const before = await tree(root);
    const result = await doctorLines();
    expect(await tree(root)).toEqual(before);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.lines[0]).toBe(`bleib ${version} · Node.js ${process.versions.node}`);
    expect(result.lines.length).toBeGreaterThan(5);
    for (const line of result.lines.slice(1)) expect(line.startsWith('—       ')).toBe(true);
    expect(result.lines).toContain('—       There’s no bleib in ~/.bleib. If yours is in another folder, add --home <folder>.');
    expect(result.lines).toContain('—       Cursor isn’t installed.');
    expect(result.lines).toContain('—       Chrome has no bleib connection.');

    // With apps connected and lines to check, it still writes nothing.
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    await rm(join(home, '.bleib-mcp', 'chrome-host'));
    const connected = await tree(root);
    expect((await doctorLines()).code).toBe(1);
    expect(await tree(root)).toEqual(connected);
  });

  it('reports a connected app and a working browser, and names the fix for a moved Node.js', async () => {
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    const good = await doctorLines();
    expect(good.code).toBe(0);
    expect(good.lines).toContain('OK      Chrome can reach bleib.');
    expect(good.lines).toContain('OK      Cursor is connected (~/.cursor/mcp.json).');
    expect(good.lines).toContain('—       Claude Code isn’t installed.');
    for (const line of good.lines.slice(1)) expect(line).toMatch(/^(?:OK {6}|Check {3}|— {7})\S/u);

    const config = join(home, '.cursor', 'mcp.json');
    const settings = JSON.parse(await readFile(config, 'utf8'));
    settings.mcpServers['bleib-extension'].command = '/old/node/bin/node';
    await writeFile(config, JSON.stringify(settings));
    const moved = await doctorLines();
    expect(moved.code).toBe(1);
    expect(moved.lines).toContain('Check   Cursor uses a Node.js that’s no longer installed. Run bleib connect cursor.');
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    expect((await doctorLines()).code).toBe(0);
  });

  it('checks that the connector and a browser registration are still there', async () => {
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    await rm(join(home, '.bleib-mcp', 'connector.cjs'));
    const gone = await doctorLines();
    expect(gone.code).toBe(1);
    expect(gone.lines).toContain('Check   Cursor can’t reach bleib, because ~/.bleib-mcp/connector.cjs is gone. Run bleib connect cursor.');
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    await rm(join(home, '.config'), { recursive: true });
    const unregistered = await doctorLines();
    expect(unregistered.code).toBe(1);
    expect(unregistered.lines).toContain('Check   Chrome has no bleib connection, but Cursor uses it. Run bleib connect cursor.');
    expect(unregistered.lines).toContain('—       Edge has no bleib connection.');
  });

  it('counts a Codex entry in any spelling that starts the connector', async () => {
    const codexHome = join(home, '.codex');
    await mkdir(codexHome);
    const connector = join(home, '.bleib-mcp');
    await mkdir(connector);
    await writeFile(join(connector, 'connector.cjs'), '');
    await writeFile(join(connector, 'codex.key'), 'A'.repeat(43), { mode: 0o600 });
    await writeFile(join(codexHome, 'config.toml'), '[mcp_servers.bleib-extension]\n' +
      `command = ${JSON.stringify(process.execPath)}\nargs = [ ${JSON.stringify(join(connector, 'connector.cjs'))}, "stdio", ` +
      `${JSON.stringify(connector)}, "codex" ]\n`);
    expect((await doctorLines()).lines).toContain('OK      Codex CLI is connected (~/.codex/config.toml).');
  });

  it('names the app to connect again when the browser connection is broken', async () => {
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    await rm(join(home, '.bleib-mcp', 'chrome-host'));
    const result = await doctorLines();
    expect(result.code).toBe(1);
    const line = result.lines.find(text => text.startsWith('Check   Chrome can’t reach bleib because '));
    expect(line).toContain('is broken. Run bleib connect cursor.');
  });

  it('detects missing, invalid and non-private app keys and suggests a working repair', async () => {
    expect((await run(['connect', 'claude-code'])).code).toBe(0);
    const key = join(home, '.bleib-mcp', 'claude-code.key');
    await rm(key);
    const missing = await doctorLines();
    expect(missing.code).toBe(1);
    expect(missing.lines).toContain('Check   Claude Code can’t use its connection key at ~/.bleib-mcp/claude-code.key; it is missing. ' +
      'Run bleib connect claude-code. Then reconnect Claude Code in bleib with the new code.');
    expect((await run(['connect', 'claude-code'])).code).toBe(0);
    expect((await doctorLines()).code).toBe(0);

    await writeFile(key, '!'.repeat(43));
    const invalid = await doctorLines();
    expect(invalid.code).toBe(1);
    expect(invalid.stdout).toContain('unreadable or invalid. Run bleib connect claude-code --rotate-key.');
    expect((await run(['connect', 'claude-code', '--rotate-key'])).code).toBe(0);
    expect((await doctorLines()).code).toBe(0);
    await chmod(key, 0o644);
    expect((await doctorLines()).stdout).toContain('unreadable or invalid. Run bleib connect claude-code --rotate-key.');
    expect((await run(['connect', 'claude-code', '--rotate-key'])).code).toBe(0);
    expect((await doctorLines()).code).toBe(0);
    await chmod(key, 0o000);
    expect((await doctorLines()).stdout).toContain('unreadable or invalid. Run bleib connect claude-code --rotate-key.');
    expect((await run(['connect', 'claude-code', '--rotate-key'])).code).toBe(0);
    expect((await doctorLines()).code).toBe(0);
  });

  it('names uninstall for an orphaned registration and explains malformed JSON needs a first step', async () => {
    expect((await run(['connect', 'claude-code'])).code).toBe(0);
    expect((await run(['disconnect', 'claude-code'])).code).toBe(0);
    await rm(join(home, '.bleib-mcp', 'chrome-host'));
    const orphan = await doctorLines();
    expect(orphan.code).toBe(1);
    expect(orphan.stdout).toContain('then run bleib uninstall to remove the unused registration.');
    expect(orphan.stdout).not.toContain('<app>');
    expect((await run(['uninstall'])).code).toBe(0);
    expect((await doctorLines()).code).toBe(0);

    await writeFile(join(home, '.claude.json'), '{ broken');
    const malformed = await doctorLines();
    expect(malformed.code).toBe(1);
    expect(malformed.stdout).toContain('first fix it or move it aside, then run bleib connect claude-code. No single command can fix both steps.');
  });

  it('does not invent an Edge ID or a repair command for a foreign registration', async () => {
    const id = 'abcdefghijklmnopabcdefghijklmnop';
    expect((await run(['connect', 'cursor', '--browser', 'edge', '--extension-id', id])).code).toBe(0);
    const manifest = join(home, '.config', 'microsoft-edge', 'NativeMessagingHosts', 'dev.bleib.mcp.json');
    await rm(manifest);
    const missing = await doctorLines();
    expect(missing.code).toBe(1);
    expect(missing.stdout).toContain('Find the Edge extension ID in bleib, then run bleib connect cursor --browser edge');
    expect(missing.stdout).toContain('no single command can fix this before you have it');
    expect(missing.stdout).not.toContain('<id>');
    await writeFile(manifest, JSON.stringify({ name: 'another-host', path: '/missing' }));
    const foreign = await doctorLines();
    expect(foreign.stdout).toContain('Inspect this registration first; no single command can safely repair it.');
  });

  it('notices a Claude Code entry that CLAUDE_CONFIG_DIR hides', async () => {
    await writeFile(join(home, '.claude.json'), '{}\n');
    expect((await run(['connect', 'claude-code'])).code).toBe(0);
    const custom = join(root, 'claude');
    await mkdir(custom);
    const result = await doctorLines({ CLAUDE_CONFIG_DIR: custom });
    expect(result.code).toBe(1);
    expect(result.lines).toContain(`Check   Claude Code’s bleib entry is in ~/.claude.json, but CLAUDE_CONFIG_DIR points to ${custom}. ` +
      'Run bleib connect claude-code to add it there.');
    expect((await doctorLines()).lines).toContain('OK      Claude Code is connected (~/.claude.json).');
  });

  it('notices a Codex prompt hook outside CODEX_HOME without running Codex', async () => {
    const codexHome = join(root, 'codex');
    await mkdir(codexHome);
    const connector = join(home, '.bleib-mcp');
    const args = [join(connector, 'connector.cjs'), 'stdio', connector, 'codex'];
    await writeFile(join(codexHome, 'config.toml'), 'model = "x"\n\n[mcp_servers.bleib-extension]\n' +
      `command = ${JSON.stringify(process.execPath)}\nargs = [${args.map(value => JSON.stringify(value)).join(', ')}]\n`);
    const command = [process.execPath, join(connector, 'connector.cjs'), 'prompt-hook', connector, 'codex'].map(quote).join(' ');
    await mkdir(connector, { recursive: true });
    await writeFile(join(connector, 'connector.cjs'), '');
    await writeFile(join(connector, 'codex.key'), 'A'.repeat(43), { mode: 0o600 });
    await mkdir(join(home, '.codex'));
    await writeFile(join(home, '.codex', 'hooks.json'),
      JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command, timeout: 2 }] }] } }));
    // A Codex that leaves a mark if anything runs it.
    const marker = join(root, 'codex-ran');
    await writeFile(join(bin, 'codex'), `#!/bin/sh\ntouch '${marker}'\n`);
    await chmod(join(bin, 'codex'), 0o755);

    const result = await doctorLines({ CODEX_HOME: codexHome });
    expect(result.code).toBe(1);
    expect(result.lines).toContain(`OK      Codex CLI is connected (${join(codexHome, 'config.toml')}).`);
    expect(result.lines).toContain(`Check   The Codex prompt hook is in ~/.codex, but Codex reads ${codexHome}. ` +
      'Run bleib connect codex --learn-rules to add it there.');
    await expect(stat(marker)).rejects.toMatchObject({ code: 'ENOENT' });

    await writeFile(join(codexHome, 'hooks.json'), await readFile(join(home, '.codex', 'hooks.json')));
    // Only the browser registration is left to check, since this test never ran connect.
    expect((await doctorLines({ CODEX_HOME: codexHome })).lines.filter(line => line.startsWith('Check'))).toEqual([
      'Check   Chrome has no bleib connection, but Codex CLI uses it. Run bleib connect codex.']);
  });

  it('says whether bleib serve is running and locked', async () => {
    const wallet = join(root, 'wallet');
    const kit = join(root, 'kit.txt');
    const setup = await prepareKit(wallet, kit);
    await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, 'synthetic doctor wallet');
    const stopped = await doctorLines({}, ['--home', wallet]);
    expect(stopped.lines[1]).toBe(`OK      Your bleib is set up in ${wallet}.`);
    expect(stopped.lines[2]).toBe('—       bleib serve isn’t running.');
    const daemon = await startDaemon(wallet, { ephemeralPort: true, idleMs: 120_000 });
    try {
      const running = await doctorLines({}, ['--home', wallet]);
      expect(running.lines[2]).toBe('OK      bleib serve is running. Your bleib is locked.');
      expect(running.code).toBe(0);
    } finally {
      await daemon.close();
    }
  });

  it('is listed in the help', async () => {
    const help = await run(['--help']);
    expect(help.stdout.split('\n').some(line => line.startsWith('  doctor ') &&
      line.indexOf('Check bleib and your AI apps without changing anything') === 40)).toBe(true);
    expect(help.stdout).toContain('  disconnect <client> [--browser chrome|edge|firefox]\n' + ' '.repeat(40) +
      'Remove bleib, its prompt hook, rules and skill\n' + ' '.repeat(40) + 'from an AI app\n');
  });
});
