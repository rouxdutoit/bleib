import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

const canonical = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const at = (path: string) => join(home, path);
const read = (path: string) => readFile(at(path), 'utf8');
async function put(path: string, text: string) {
  await mkdir(dirname(at(path)), { recursive: true });
  await writeFile(at(path), text);
}
const exists = (path: string) => readFile(at(path)).then(() => true, () => false);
const removed = (app: string, parts: string) =>
  `Removed bleib from ${app} (${parts}). To stop its access to your memories too, open bleib → Settings → AIs and Tools → ${app} and choose Disconnect.\n`;
const other = { command: '/usr/bin/other', args: ['--keep'] };
const personHook = { hooks: [{ type: 'command', command: '/usr/bin/true' }] };

describe.skipIf(process.platform !== 'linux')('bleib disconnect', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'bleib-disconnect-'));
    home = join(root, 'home');
    await mkdir(home);
  });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });

  it.each([
    ['claude-desktop', 'Claude Desktop', '.config/Claude/claude_desktop_config.json', undefined, undefined],
    ['claude-code', 'Claude Code', '.claude.json', '.claude/settings.json', { hooks: { UserPromptSubmit: [personHook] } }],
    ['cursor', 'Cursor', '.cursor/mcp.json', '.cursor/hooks.json', { version: 1, hooks: { beforeSubmitPrompt: [{ command: '/usr/bin/true' }] } }],
    ['gemini', 'Gemini CLI', '.gemini/settings.json', '.gemini/settings.json', { hooks: { BeforeAgent: [personHook] } }],
  ] as const)('gives %s its settings back byte for byte', async (client, app, file, hookFile, hooks) => {
    const settings = canonical({ theme: 'dark', mcpServers: { other }, ...(hookFile === file && hooks) });
    await put(file, settings);
    const hookText = hookFile && hookFile !== file ? canonical(hooks) : undefined;
    if (hookText) await put(hookFile!, hookText);

    const connect = await run(['connect', client, ...(hookFile ? ['--learn-rules'] : [])]);
    expect(connect.code).toBe(0);
    expect(await read(file)).not.toBe(settings);
    if (hookText) expect(await read(hookFile!)).not.toBe(hookText);
    expect(await exists(`.bleib-mcp/${client}.key`)).toBe(true);

    const first = await run(['disconnect', client]);
    expect(first).toMatchObject({ code: 0, stderr: '' });
    expect(first.stdout).toBe(removed(app, `~/${file}${hookFile ? ' and its prompt hook' : ''}`));
    expect(await read(file)).toBe(settings);
    if (hookText) expect(await read(hookFile!)).toBe(hookText);
    expect(await exists(`.bleib-mcp/${client}.key`)).toBe(false);
    // The connector itself stays for the other apps.
    expect(await exists('.bleib-mcp/connector.cjs')).toBe(true);

    const again = await run(['disconnect', client]);
    expect(again.code).toBe(0);
    const hint = client === 'claude-code' ? 'If you connected with --browser edge or another CLAUDE_CONFIG_DIR, add the same option here.'
      : 'If you connected with --browser edge, add the same option here.';
    expect(again.stdout).toBe(`${app} has no bleib entry in ~/${file}. ${hint}\n`);
    expect(await read(file)).toBe(settings);
    if (hookText) expect(await read(hookFile!)).toBe(hookText);
  });

  it.each([
    ['claude-desktop', '.config/Claude/claude_desktop_config.json', false],
    ['cursor', '.cursor/mcp.json', false],
    ['gemini', '.gemini/settings.json', true],
  ] as const)('takes out the mcpServers %s connect added to a file without one', async (client, file, learn) => {
    const settings = canonical({ theme: 'dark', nested: { list: [1, 2] } });
    await put(file, settings);
    expect((await run(['connect', client, ...(learn ? ['--learn-rules'] : [])])).code).toBe(0);
    expect((await run(['disconnect', client])).code).toBe(0);
    expect(await read(file)).toBe(settings);
  });

  it('cuts exactly bleib’s member from a file written by hand', async () => {
    const connector = at('.bleib-mcp');
    const args = [join(connector, 'connector.cjs'), 'stdio', connector, 'cursor'];
    const entry = `"bleib-extension": {"command": ${JSON.stringify(process.execPath)}, "args": ${JSON.stringify(args)}, "env": {"X": "1"}}`;
    const before = '{\n\t"theme": "x",\n\t"mcpServers": {\n\t\t"other": {"command": "keep"},\n\t\t' + entry + '\n\t},\n\t"z": [1,2]\n}';
    const after = '{\n\t"theme": "x",\n\t"mcpServers": {\n\t\t"other": {"command": "keep"}\n\t},\n\t"z": [1,2]\n}';
    await put('.cursor/mcp.json', before);
    await put('.bleib-mcp/cursor.key', 'k'.repeat(43));
    await put('.bleib-mcp/claude-code.key', 'k'.repeat(43));
    const result = await run(['disconnect', 'cursor']);
    expect(result.stdout).toBe(removed('Cursor', '~/.cursor/mcp.json'));
    expect(await read('.cursor/mcp.json')).toBe(after);
    expect(await exists('.bleib-mcp/cursor.key')).toBe(false);
    expect(await exists('.bleib-mcp/claude-code.key')).toBe(true);

    // bleib first in the list, CRLF line endings.
    const first = '{\r\n  "mcpServers": {\r\n    ' + entry + ',\r\n    "other": {"command": "keep"}\r\n  }\r\n}\r\n';
    await put('.cursor/mcp.json', first);
    expect((await run(['disconnect', 'cursor'])).code).toBe(0);
    expect(await read('.cursor/mcp.json')).toBe('{\r\n  "mcpServers": {\r\n    "other": {"command": "keep"}\r\n  }\r\n}\r\n');
  });

  it('keeps Chrome and Edge apart', async () => {
    await put('.cursor/mcp.json', canonical({ mcpServers: { other } }));
    expect((await run(['connect', 'cursor', '--browser', 'edge', '--extension-id', edgeId])).code).toBe(0);
    const edgeOnly = await read('.cursor/mcp.json');
    const plain = await run(['disconnect', 'cursor']);
    expect(plain.stdout).toBe('Cursor has no bleib entry in ~/.cursor/mcp.json. If you connected with --browser edge, add the same option here.\n');
    expect(await read('.cursor/mcp.json')).toBe(edgeOnly);
    expect(await exists('.bleib-mcp-edge/cursor.key')).toBe(true);

    expect((await run(['connect', 'cursor'])).code).toBe(0);
    const both = JSON.parse(await read('.cursor/mcp.json')).mcpServers;
    const edge = await run(['disconnect', 'cursor', '--browser', 'edge']);
    expect(edge.stdout).toBe(removed('Cursor', '~/.cursor/mcp.json'));
    expect(JSON.parse(await read('.cursor/mcp.json')).mcpServers).toEqual({ other, 'bleib-extension': both['bleib-extension'] });
    expect(await exists('.bleib-mcp-edge/cursor.key')).toBe(false);
    expect(await exists('.bleib-mcp/cursor.key')).toBe(true);

    const none = await run(['disconnect', 'cursor', '--browser', 'edge']);
    expect(none.stdout).toBe('Cursor has no bleib entry for Edge in ~/.cursor/mcp.json. If you connected without --browser edge, leave it out here.\n');
    const code = await run(['disconnect', 'claude-code', '--browser', 'edge']);
    expect(code.stdout).toBe('Claude Code has no bleib entry for Edge in ~/.claude.json. ' +
      'If you connected without --browser edge or with another CLAUDE_CONFIG_DIR, run this the same way.\n');
  });

  it('never touches an owner’s entry under bleib’s name or the person’s hooks', async () => {
    const owner = canonical({ mcpServers: { 'bleib-extension': { command: '/owner/tool', args: [] } } });
    await put('.cursor/mcp.json', owner);
    const hooks = canonical({ version: 1, hooks: { beforeSubmitPrompt: [{ command: '/usr/bin/true' }, { command: "'/usr/bin/node' 'x' 'prompt-hook'" }] } });
    await put('.cursor/hooks.json', hooks);
    await put('.bleib-mcp/cursor.key', 'k'.repeat(43));
    const result = await run(['disconnect', 'cursor']);
    expect(result.stdout).toContain('Cursor has no bleib entry in ~/.cursor/mcp.json.');
    expect(await read('.cursor/mcp.json')).toBe(owner);
    expect(await read('.cursor/hooks.json')).toBe(hooks);
    expect(await exists('.bleib-mcp/cursor.key')).toBe(true);

    // The Edge connection's hook is not the Chrome connection's.
    await rm(at('.cursor'), { recursive: true });
    expect((await run(['connect', 'cursor', '--learn-rules', '--browser', 'edge', '--extension-id', edgeId])).code).toBe(0);
    const edgeHooks = await read('.cursor/hooks.json');
    expect((await run(['disconnect', 'cursor'])).stdout).toContain('has no bleib entry');
    expect(await read('.cursor/hooks.json')).toBe(edgeHooks);
  });

  it('keeps the person’s hooks that share a row with bleib’s', async () => {
    await put('.claude/settings.json', canonical({ hooks: { UserPromptSubmit: [personHook] } }));
    expect((await run(['connect', 'claude-code', '--learn-rules'])).code).toBe(0);
    const settings = JSON.parse(await read('.claude/settings.json'));
    const own = settings.hooks.UserPromptSubmit[1].hooks[0];
    settings.hooks.UserPromptSubmit = [{ hooks: [personHook.hooks[0], own] }];
    await put('.claude/settings.json', canonical(settings));
    // The entry is gone already, so only the hook is left to take out.
    await put('.claude.json', canonical({ theme: 'dark' }));
    const result = await run(['disconnect', 'claude-code']);
    expect(result.stdout).toBe(removed('Claude Code', 'its prompt hook in ~/.claude/settings.json'));
    expect(await read('.claude/settings.json')).toBe(canonical({ hooks: { UserPromptSubmit: [personHook] } }));
    expect(await exists('.bleib-mcp/claude-code.key')).toBe(false);
  });

  it('follows CLAUDE_CONFIG_DIR the way connect does', async () => {
    const custom = join(root, 'claude');
    await mkdir(custom);
    await writeFile(join(custom, '.claude.json'), canonical({ theme: 'dark' }));
    expect((await run(['connect', 'claude-code'], { CLAUDE_CONFIG_DIR: custom })).code).toBe(0);
    const missing = await run(['disconnect', 'claude-code']);
    expect(missing.stdout).toBe('Claude Code has no bleib entry in ~/.claude.json. ' +
      'If you connected with --browser edge or another CLAUDE_CONFIG_DIR, add the same option here.\n');
    const found = await run(['disconnect', 'claude-code'], { CLAUDE_CONFIG_DIR: custom });
    expect(found.stdout).toBe(removed('Claude Code', join(custom, '.claude.json')));
    expect(await readFile(join(custom, '.claude.json'), 'utf8')).toBe(canonical({ theme: 'dark' }));
  });

  it('speaks German when the terminal does', async () => {
    await put('.cursor/mcp.json', canonical({ mcpServers: { other } }));
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    const german = await run(['disconnect', 'cursor'], { LANG: 'de_DE.UTF-8' });
    expect(german.stdout).toBe('bleib wurde aus Cursor entfernt (~/.cursor/mcp.json). Damit Cursor auch nicht mehr auf deine ' +
      'Erinnerungen zugreifen kann, öffne in bleib Einstellungen → KIs und Programme → Cursor und wähle Trennen.\n');
    expect((await run(['disconnect', 'cursor'], { LANG: 'de_DE.UTF-8' })).stdout).toBe('Cursor hat keinen bleib-Eintrag in ' +
      '~/.cursor/mcp.json. Falls du mit --browser edge verbunden hast, gib das hier auch an.\n');
    expect((await run(['disconnect', 'cursor', '--browser', 'edge'], { LANG: 'de_DE.UTF-8' })).stdout).toBe('Cursor hat keinen ' +
      'bleib-Eintrag für Edge in ~/.cursor/mcp.json. Falls du ohne --browser edge verbunden hast, lass es hier weg.\n');
  });

  it('names the apps it knows and changes nothing for an unreadable file', async () => {
    const unknown = await run(['disconnect', 'openclaw']);
    expect(unknown).toMatchObject({ code: 1, stdout: '', stderr: 'Choose claude-desktop, claude-code, codex, cursor or gemini.\n' });
    await put('.cursor/mcp.json', '{ broken');
    await put('.bleib-mcp/cursor.key', 'k'.repeat(43));
    const broken = await run(['disconnect', 'cursor']);
    expect(broken.code).toBe(1);
    expect(broken.stderr).toBe('bleib can’t read ~/.cursor/mcp.json, so fix it or move it aside and try again.\n');
    expect(await read('.cursor/mcp.json')).toBe('{ broken');
    expect(await readdir(at('.bleib-mcp'))).toEqual(['cursor.key']);
  });
});
