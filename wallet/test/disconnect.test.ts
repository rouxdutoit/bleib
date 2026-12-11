import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderRulesSkill } from '../src/skill-file.js';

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
    // This run took nothing of bleib's out, so the key stays: bleib can't tell where else it is still used.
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

  it.each(['custom', 'empty', 'unset'] as const)('uses the %s Claude profile for setup, hooks, doctor and removal', async profile => {
    const custom = join(root, 'claude-profile');
    const extra = profile === 'custom' ? { CLAUDE_CONFIG_DIR: custom }
      : profile === 'empty' ? { CLAUDE_CONFIG_DIR: '' } : {};
    const folder = profile === 'custom' ? custom : join(home, '.claude');
    const config = profile === 'custom' ? join(custom, '.claude.json') : join(home, '.claude.json');
    const settings = join(folder, 'settings.json');
    await mkdir(folder, { recursive: true });
    await writeFile(settings, canonical({ hooks: { UserPromptSubmit: [personHook] } }));
    if (profile === 'custom') await put('.claude/settings.json', canonical({ untouched: true }));
    expect((await run(['setup', 'claude-code'], extra)).stderr).toContain(profile === 'custom' ? config : '~/.claude.json');
    expect((await run(['connect', 'claude-code', '--learn-rules'], extra)).code).toBe(0);
    expect(JSON.parse(await readFile(settings, 'utf8')).hooks.UserPromptSubmit).toHaveLength(2);
    if (profile === 'custom') expect(JSON.parse(await read('.claude/settings.json'))).toEqual({ untouched: true });
    expect((await run(['doctor'], extra)).code).toBe(0);
    expect((await run(['uninstall'], extra)).code).toBe(1);
    expect((await run(['disconnect', 'claude-code'], extra)).code).toBe(0);
    expect(JSON.parse(await readFile(settings, 'utf8'))).toEqual({ hooks: { UserPromptSubmit: [personHook] } });
    expect((await run(['uninstall'], extra)).code).toBe(0);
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

  it('takes out bleib’s rule block and bleib-rules skill and keeps the person’s words', async () => {
    const block = '<!-- bleib:start -->\n- Use plain language.\n<!-- bleib:end -->\n';
    const mine = '# My rules\r\n\r\nKeep my words exactly.\r\n';
    const skill = renderRulesSkill('- Use plain language.', 1);
    await put('.claude/CLAUDE.md', mine + block.replaceAll('\n', '\r\n') + 'After the block.\r\n');
    await put('.claude/skills/bleib-rules/SKILL.md', skill);
    await put('.claude/skills/mine/SKILL.md', 'my own skill');
    expect((await run(['connect', 'claude-code', '--learn-rules'])).code).toBe(0);
    const result = await run(['disconnect', 'claude-code']);
    expect(result.stdout).toBe(removed('Claude Code', '~/.claude.json, its prompt hook, its rules in ~/.claude/CLAUDE.md and the bleib-rules skill'));
    expect(await read('.claude/CLAUDE.md')).toBe(mine + 'After the block.\r\n');
    expect(await readdir(at('.claude/skills'))).toEqual(['mine']);
    expect(await read('.claude/skills/mine/SKILL.md')).toBe('my own skill');

    // Cursor's bleib.mdc is bleib's own file, so it goes when only bleib's header is left.
    await put('.cursor/rules/bleib.mdc', '---\nalwaysApply: true\n---\n' + block);
    await put('.cursor/rules/mine.mdc', block.replace('Use plain language', 'Mine'));
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    expect((await run(['disconnect', 'cursor'])).stdout).toBe(removed('Cursor', '~/.cursor/mcp.json and its rules in ~/.cursor/rules/bleib.mdc'));
    expect(await readdir(at('.cursor/rules'))).toEqual(['mine.mdc']);

    // Gemini CLI: GEMINI.md and its skill, even when the app's entry is already gone.
    await put('.gemini/GEMINI.md', 'Mine first.\n' + block);
    await put('.gemini/skills/bleib-rules/SKILL.md', skill);
    const gemini = await run(['disconnect', 'gemini'], { LANG: 'de_DE.UTF-8' });
    expect(gemini.stdout).toBe('bleib wurde aus Gemini CLI entfernt (die Regeln in ~/.gemini/GEMINI.md und der Skill bleib-rules). ' +
      'Damit Gemini CLI auch nicht mehr auf deine Erinnerungen zugreifen kann, öffne in bleib Einstellungen → KIs und Programme → Gemini CLI ' +
      'und wähle Trennen.\n');
    expect(await read('.gemini/GEMINI.md')).toBe('Mine first.\n');
    expect(await exists('.gemini/skills/bleib-rules/SKILL.md')).toBe(false);
    expect((await run(['disconnect', 'gemini'])).stdout).toContain('has no bleib entry');
  });

  it('leaves a skill bleib didn’t write, and the rules while another browser’s connection is left', async () => {
    await put('.claude/skills/bleib-rules/SKILL.md', 'someone else’s skill');
    await put('.claude/CLAUDE.md', '<!-- bleib:start -->\n- Use plain language.\n<!-- bleib:end -->\n');
    expect((await run(['connect', 'claude-code'])).code).toBe(0);
    expect((await run(['connect', 'claude-code', '--browser', 'edge', '--extension-id', edgeId])).code).toBe(0);
    const edge = await run(['disconnect', 'claude-code', '--browser', 'edge']);
    expect(edge.stdout).toBe(removed('Claude Code', '~/.claude.json'));
    expect(await read('.claude/CLAUDE.md')).toContain('bleib:start');
    const chrome = await run(['disconnect', 'claude-code']);
    expect(chrome.stdout).toBe(removed('Claude Code', '~/.claude.json and its rules in ~/.claude/CLAUDE.md'));
    expect(await read('.claude/CLAUDE.md')).toBe('');
    expect(await read('.claude/skills/bleib-rules/SKILL.md')).toBe('someone else’s skill');
  });

  it('removes the key only when this run took the last entry out, so a working connection elsewhere keeps it', async () => {
    // The entry went by hand: this run removes nothing, so the key stays.
    expect((await run(['connect', 'cursor'])).code).toBe(0);
    const settings = JSON.parse(await read('.cursor/mcp.json'));
    delete settings.mcpServers;
    await writeFile(at('.cursor/mcp.json'), canonical(settings));
    expect((await run(['disconnect', 'cursor'])).stdout).toContain('Cursor has no bleib entry in ~/.cursor/mcp.json.');
    expect(await exists('.bleib-mcp/cursor.key')).toBe(true);

    // Connected in another CLAUDE_CONFIG_DIR, then disconnected without it: that connection keeps working.
    const custom = join(root, 'claude');
    await mkdir(custom);
    expect((await run(['connect', 'claude-code'], { CLAUDE_CONFIG_DIR: custom })).code).toBe(0);
    expect((await run(['disconnect', 'claude-code'])).stdout).toContain('has no bleib entry');
    expect(await exists('.bleib-mcp/claude-code.key')).toBe(true);
    expect(await readFile(join(custom, '.claude.json'), 'utf8')).toContain('bleib-extension');

    // The same run with the right folder takes the entry out, and the key with it.
    expect((await run(['disconnect', 'claude-code'], { CLAUDE_CONFIG_DIR: custom })).code).toBe(0);
    expect(await exists('.bleib-mcp/claude-code.key')).toBe(false);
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
