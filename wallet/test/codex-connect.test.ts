import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codexApprovalBlock, codexDisclosure, codexToolSettings } from '../src/client-connect.js';
import { codexDisclosures } from '../src/connect-copy.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

// A stand-in for the Codex CLI. It only ever works on $CODEX_HOME/config.toml and refuses to run without it.
// Like Codex 0.173, add and remove rewrite every mcp_servers table: comments inside them go, tool tables
// are sorted, an empty args list is dropped, and the section is written back where it first began.
const fakeCodex = String.raw`'use strict';
const fs = require('node:fs');
const path = require('node:path');
const home = process.env.CODEX_HOME;
if (!home) process.exit(2);
const argv = process.argv.slice(2);
if (process.env.FAKE_CODEX_LOG) fs.appendFileSync(process.env.FAKE_CODEX_LOG, argv.join(' ') + '\n');
const file = path.join(home, 'config.toml');
let text = '';
try { text = fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const fail = message => { process.stderr.write(message + '\n'); process.exit(1); };
const loadError = 'Error: failed to load bootstrap configuration';
const isHeader = line => line.trim().startsWith('[');
// Multi-line strings are blanked out for reading, so text inside them is never a table.
const masked = text.replace(/"""(?:\\[\s\S]|[^\\])*?"""|'''[\s\S]*?'''/g, match => match.replace(/[^\n]/g, ' ')).split('\n');
const value = source => JSON.parse(source.replace(/'([^']*)'/g, (_, inner) => JSON.stringify(inner)));
// Quoted and bare spellings of one table compare equal, as they do in TOML.
const tableName = line => line.trim().replace(/^\[\[?/, '').replace(/\]\]?\s*(#.*)?$/, '').replace(/\s+/g, '').replace(/["']/g, '');
const tables = [{ name: '', header: null, body: [] }];
text.split('\n').forEach((raw, index) => {
  if (isHeader(masked[index])) tables.push({ name: tableName(raw), header: raw, body: [] });
  else tables[tables.length - 1].body.push(raw);
});
const seen = new Set();
for (const table of tables.slice(1)) {
  if (seen.has(table.name)) fail(loadError);
  seen.add(table.name);
  if (process.env.FAKE_CODEX_REJECT_TOOLS === '1' && table.name.includes('.tools.bleib_')) fail(loadError);
  for (const raw of table.body) {
    const mode = /^\s*approval_mode\s*=\s*"([^"]*)"/.exec(raw);
    if (mode && !['auto', 'prompt', 'writes', 'approve'].includes(mode[1])) fail(loadError);
  }
}
function serversIn(list) {
  const found = new Map();
  for (const table of list) {
    const match = /^mcp_servers\.([A-Za-z0-9_-]+)$/.exec(table.name);
    if (!match) continue;
    let program = null;
    let args = [];
    for (const raw of table.body) {
      const field = /^(command|args)\s*=\s*(.*)$/.exec(raw.trim());
      if (field && field[1] === 'command') program = value(field[2]);
      if (field && field[1] === 'args') args = value(field[2]);
    }
    if (typeof program !== 'string') fail(loadError);
    found.set(match[1], { command: program, args });
  }
  return found;
}
const servers = serversIn(tables);
// A tool table without its server doesn't load, as in Codex.
for (const table of tables) {
  const match = /^mcp_servers\.([A-Za-z0-9_-]+)\./.exec(table.name);
  if (match && !servers.has(match[1])) fail(loadError);
}
// Like Codex, a trusted project's .codex/config.toml in the working directory adds servers (read-only here).
const project = path.join(process.cwd(), '.codex', 'config.toml');
const merged = new Map(servers);
if (fs.existsSync(project)) {
  const extra = [{ name: '', body: [] }];
  for (const raw of fs.readFileSync(project, 'utf8').split('\n')) {
    if (isHeader(raw)) extra.push({ name: tableName(raw), body: [] });
    else extra[extra.length - 1].body.push(raw);
  }
  for (const [key, server] of serversIn(extra)) merged.set(key, server);
}
const transport = server => ({ type: 'stdio', command: server.command, args: server.args, env: null, env_vars: [], cwd: null });
function rewrite(change) {
  const order = [];
  const groups = new Map();
  const kept = [];
  let first = -1;
  for (const table of tables) {
    const match = /^mcp_servers\.([A-Za-z0-9_-]+)(\..*)?$/.exec(table.name);
    if (!match) { kept.push(table); continue; }
    if (first < 0) first = kept.length;
    if (!groups.has(match[1])) { groups.set(match[1], []); order.push(match[1]); }
    groups.get(match[1]).push(table);
  }
  if (first < 0) first = kept.length;
  change(order, groups);
  const section = [];
  for (const server of order) {
    const own = 'mcp_servers.' + server;
    const list = groups.get(server).slice().sort((a, b) => a.name === own ? -1 : b.name === own ? 1 : a.name < b.name ? -1 : 1);
    for (const table of list) {
      if (section.length) section.push('');
      section.push('[' + table.name + ']');
      for (const raw of table.body) {
        const line = raw.trim();
        if (line && !line.startsWith('#') && line !== 'args = []') section.push(line);
      }
    }
  }
  const lines = [];
  const chunk = table => table.header === null ? table.body : [table.header, ...table.body];
  const trim = () => { while (lines.length && lines[lines.length - 1] === '') lines.pop(); };
  kept.forEach((table, index) => {
    if (index === first && section.length) { trim(); if (lines.length) lines.push(''); lines.push(...section, ''); }
    lines.push(...chunk(table));
  });
  if (first === kept.length && section.length) { trim(); if (lines.length) lines.push(''); lines.push(...section); }
  trim();
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(file, lines.length ? lines.join('\n') + '\n' : '');
}
const [group, command, name, ...rest] = argv;
if (group !== 'mcp') process.exit(2);
if (command === 'list' && name === '--json' && rest.length === 0) {
  process.stdout.write(JSON.stringify([...merged].map(([key, server]) => ({ name: key, enabled: true, transport: transport(server) }))) + '\n');
  process.exit(0);
}
if (!name) process.exit(2);
if (command === 'get' && rest.length === 1 && rest[0] === '--json') {
  const server = merged.get(name);
  if (!server) fail("Error: No MCP server named '" + name + "' found.");
  process.stdout.write(JSON.stringify({ name, enabled: true, transport: transport(server) }) + '\n');
  process.exit(0);
}
if (command === 'add' && rest[0] === '--' && rest.length >= 2) {
  if (servers.has(name)) fail('Error: MCP server already exists.');
  rewrite((order, groups) => {
    order.push(name);
    groups.set(name, [{ name: 'mcp_servers.' + name, body: ['command = ' + JSON.stringify(rest[1]),
      'args = [' + rest.slice(2).map(value => JSON.stringify(value)).join(', ') + ']'] }]);
  });
  process.exit(0);
}
if (command === 'remove' && rest.length === 0) {
  if (!servers.has(name)) fail("Error: No MCP server named '" + name + "' found.");
  rewrite((order, groups) => { order.splice(order.indexOf(name), 1); groups.delete(name); });
  process.exit(0);
}
process.exit(2);
`;

const original = [
  '# Personal Codex settings',
  'approval_policy = "never"',
  'model = "gpt-test"',
  '',
  '[profiles.work]',
  'model = "gpt-work"',
  '',
  '[mcp_servers.other]',
  '# A helper the person keeps for reading files',
  'command = "/usr/bin/other"',
  'args = []',
  '',
  '[mcp_servers.other.tools.read]',
  'approval_mode = "prompt"',
  '',
].join('\n');

const block = (server: string) =>
  `[mcp_servers.${server}.tools.bleib_context_request]\napproval_mode = "approve"\n\n` +
  `[mcp_servers.${server}.tools.bleib_propose_memory]\napproval_mode = "approve"\n\n` +
  `[mcp_servers.${server}.tools.bleib_status]\napproval_mode = "approve"\n`;

const differing = [
  ['a prompting subtable', '\n[mcp_servers.bleib-extension.tools.bleib_status]\napproval_mode = "prompt"\n'],
  ['a dotted key under mcp_servers', '\n[mcp_servers]\nbleib-extension.tools.bleib_context_request.approval_mode = "approve"\n'],
  ['a quoted server name', '\n[mcp_servers."bleib-extension".tools.bleib_status]\napproval_mode = "approve"\n'],
  ['a quoted server-wide default', '\n[mcp_servers.bleib-extension]\n"default_tools_approval_mode" = "prompt"\n'],
  ['a quoted tools segment', '\n[mcp_servers.bleib-extension.\'tools\'.bleib_status]\napproval_mode = "approve"\n'],
  ['an inline tools table', '\n[mcp_servers.bleib-extension]\ntools = { bleib_status = { approval_mode = "prompt" } }\n'],
] as const;

type Context = { root: string; home: string; codexHome: string; bin: string; log: string; config: string };
let ctx: Context;

function serverTable(server: 'bleib-extension' | 'bleib-edge', home = ctx.home) {
  const connector = join(home, server === 'bleib-edge' ? '.bleib-mcp-edge' : '.bleib-mcp');
  const args = [join(connector, 'connector.cjs'), 'stdio', connector, 'codex'];
  // Codex writes a string with a backslash in literal quotes.
  const quote = (value: string) => value.includes('\\') ? `'${value}'` : JSON.stringify(value);
  return `\n[mcp_servers.${server}]\ncommand = ${quote(process.execPath)}\n` +
    `args = [${args.map(quote).join(', ')}]\n`;
}

function run(args: string[], extraEnv: Record<string, string> = {}, cwd = ctx.root) {
  return new Promise<{ stdout: string; stderr: string; code: number }>(resolve => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: ctx.home,
      XDG_CONFIG_HOME: join(ctx.root, 'xdg', 'config'),
      XDG_DATA_HOME: join(ctx.root, 'xdg', 'data'),
      XDG_STATE_HOME: join(ctx.root, 'xdg', 'state'),
      XDG_CACHE_HOME: join(ctx.root, 'xdg', 'cache'),
      CODEX_HOME: ctx.codexHome,
      FAKE_CODEX_LOG: ctx.log,
      PATH: ctx.bin + delimiter + (process.env.PATH ?? ''),
      ...extraEnv,
    };
    delete env.CLAUDE_CONFIG_DIR;
    for (const name of ['FAKE_CODEX_REJECT_TOOLS', 'LC_ALL', 'LC_MESSAGES', 'LANG']) if (!(name in extraEnv)) delete env[name];
    const inside = relative(ctx.root, env.CODEX_HOME!);
    expect(inside.startsWith('..') || isAbsolute(inside)).toBe(false);
    execFile(process.execPath, [cli, ...args], { env, cwd, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
  });
}

const read = () => readFile(ctx.config, 'utf8');
const conflict = (server: string) =>
  `${ctx.config} has settings for “${server}” that bleib didn’t write, so remove them and run this command again.\n`;
// Runs the stand-in Codex itself, as the person would, against the same CODEX_HOME.
const codexCli = (args: string[]) => new Promise<{ code: number }>(resolve => {
  execFile(join(ctx.bin, 'codex'), args, { env: { ...process.env, CODEX_HOME: ctx.codexHome }, timeout: 30_000 },
    error => resolve({ code: error ? 1 : 0 }));
});
const removedLine = () => `Removed bleib from Codex CLI (${ctx.config}). To stop its access to your memories too, ` +
  'open bleib → Settings → AIs and Tools → Codex CLI and choose Disconnect.\n';
const noEntryLine = () => `Codex CLI has no bleib entry in ${ctx.config}. ` +
  'If you connected with --browser edge or another CODEX_HOME, add the same option here.\n';
const refusedAdd = 'Codex couldn’t add bleib. Run codex mcp list to check Codex, then try again.';
const logged = () => readFile(ctx.log, 'utf8').catch(() => '');
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe.skipIf(process.platform !== 'linux')('bleib connect and disconnect codex', () => {
  beforeEach(async () => {
    const root = await mkdtemp(join(tmpdir(), 'bleib-codex-'));
    ctx = { root, home: join(root, 'home'), codexHome: join(root, 'codex'), bin: join(root, 'bin'),
      log: join(root, 'codex.log'), config: join(root, 'codex', 'config.toml') };
    for (const directory of [ctx.home, ctx.codexHome, ctx.bin, ...['config', 'data', 'state', 'cache'].map(name => join(root, 'xdg', name))]) {
      await mkdir(directory, { recursive: true });
    }
    await writeFile(join(root, 'fake-codex.cjs'), fakeCodex);
    const wrapper = join(ctx.bin, 'codex');
    await writeFile(wrapper, `#!/bin/sh\nexec '${process.execPath}' '${join(root, 'fake-codex.cjs')}' "$@"\n`);
    await chmod(wrapper, 0o755);
  });
  afterEach(async () => {
    await rm(ctx.root, { recursive: true, force: true });
  });

  it('pre-approves exactly bleib\'s three tools, stays idempotent and disconnects to the original bytes', async () => {
    await writeFile(ctx.config, original);

    // (a) connect adds bleib's server and only its three per-tool approvals.
    const first = await run(['connect', 'codex']);
    expect(first.code).toBe(0);
    const connected = await read();
    expect(connected).toBe(original + serverTable('bleib-extension') + '\n' + block('bleib-extension'));
    expect(count(connected, 'approval_mode = "approve"')).toBe(3);
    expect(connected).not.toContain('default_tools_approval_mode');
    expect(count(connected, 'approval_policy = "never"')).toBe(1);
    expect(first.stdout).toMatch(/^bleib:codex:[A-Za-z0-9_-]{43}\n$/u);
    expect(first.stderr.endsWith('Then restart Codex CLI. Keep the code private.\n\n' + codexDisclosure + '\n')).toBe(true);
    const german = await run(['connect', 'codex', '--show-code'], { LANG: 'de_DE.UTF-8' });
    expect(german.stderr.endsWith('\n' + codexDisclosures.de + '\n')).toBe(true);
    expect(german.stdout).toBe(first.stdout);

    // (b) a second connect changes nothing and keeps the code to itself unless asked.
    const second = await run(['connect', 'codex']);
    expect(second).toMatchObject({ code: 0, stdout: '' });
    expect(second.stderr).toBe('Codex CLI is already connected to bleib. To see its connection code again, add --show-code.\n');
    expect((await run(['connect', 'codex', '--show-code'])).stdout).toBe(first.stdout);
    expect(await read()).toBe(connected);
    // bleib writes its own entry in one go and never asks Codex to rewrite the file.
    expect(await logged()).not.toMatch(/mcp (add|remove)/u);

    // (c) disconnect restores the original bytes; a second one finds nothing.
    const removed = await run(['disconnect', 'codex']);
    expect(removed.code).toBe(0);
    expect(removed.stdout).toContain(removedLine());
    expect(await read()).toBe(original);
    const again = await run(['disconnect', 'codex']);
    expect(again.code).toBe(0);
    expect(again.stdout).toContain(noEntryLine());
    expect(await read()).toBe(original);
    expect(await logged()).not.toMatch(/mcp (add|remove)/u);
  });

  // (h) Codex rewrites its MCP server list whenever the person adds a server; bleib's entry survives it.
  it('stays idempotent and removable after Codex rewrites the file', async () => {
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect((await codexCli(['mcp', 'add', 'zz-new', '--', '/bin/true'])).code).toBe(0);
    const rewritten = await read();
    expect(rewritten).not.toContain('# A helper the person keeps');
    expect(rewritten).toContain(serverTable('bleib-extension').slice(1) + '\n' + block('bleib-extension'));

    const again = await run(['connect', 'codex']);
    expect(again.code).toBe(0);
    expect(await read()).toBe(rewritten);
    expect((await run(['connect', 'codex', '--browser', 'edge', '--extension-id', 'abcdefghijklmnopabcdefghijklmnop'])).code).toBe(0);
    const withEdge = await read();
    expect(withEdge).toBe(rewritten + serverTable('bleib-edge') + '\n' + block('bleib-edge'));
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(withEdge);

    expect((await run(['disconnect', 'codex'])).stdout).toContain(removedLine());
    expect((await run(['disconnect', 'codex', '--browser', 'edge'])).stdout).toContain(removedLine());
    const left = await read();
    expect(left).not.toContain('bleib');
    expect(left).toContain('[mcp_servers.zz-new]\ncommand = "/bin/true"\n');
    expect(left.startsWith(original.slice(0, original.indexOf('[mcp_servers.other]')))).toBe(true);
    expect((await codexCli(['mcp', 'list', '--json'])).code).toBe(0);
    expect(count(await logged(), 'mcp remove')).toBe(0);
  });

  // (i) a server entry from an earlier bleib, without approvals, gets them; disconnect still restores the bytes.
  it('adds approvals to an earlier bleib entry and removes both', async () => {
    const earlier = original + serverTable('bleib-extension');
    await writeFile(ctx.config, earlier);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(earlier + '\n' + block('bleib-extension'));
    expect((await run(['disconnect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(original);

    await writeFile(ctx.config, earlier);
    expect((await run(['disconnect', 'codex'])).stdout).toContain(removedLine());
    expect(await read()).toBe(original);
    expect(await logged()).not.toMatch(/mcp (add|remove)/u);
  });

  // (j) disconnect refuses, and changes nothing, while someone else's tool setting sits on bleib's server.
  it('refuses to disconnect when bleib\'s server has tool settings bleib did not write', async () => {
    const mixed = original + serverTable('bleib-extension') + '\n' + block('bleib-extension') +
      '\n[mcp_servers.bleib-extension.tools.bleib_working_rules]\napproval_mode = "prompt"\n';
    await writeFile(ctx.config, mixed);
    const result = await run(['disconnect', 'codex']);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(conflict('bleib-extension'));
    expect(await read()).toBe(mixed);
    expect(await logged()).not.toMatch(/mcp (add|remove)/u);
  });

  // (k) an entry the person edited is left to Codex's own remove, which still keeps their other settings.
  it('lets Codex remove an edited bleib entry', async () => {
    const edited = original + serverTable('bleib-extension') + 'startup_timeout_sec = 20\n';
    await writeFile(ctx.config, edited);
    expect((await run(['disconnect', 'codex'])).stdout).toContain(removedLine());
    const left = await read();
    expect(left).not.toContain('bleib');
    expect(left).toContain('approval_policy = "never"');
    expect(left).toContain('[mcp_servers.other.tools.read]\napproval_mode = "prompt"\n');
    expect(count(await logged(), 'mcp remove bleib-extension')).toBe(1);
  });

  // (d) differing tool settings for bleib's server are refused before Codex runs.
  it.each(differing)('refuses to change %s and leaves the file alone', async (_label, extra) => {
    await writeFile(ctx.config, original + extra);
    const result = await run(['connect', 'codex']);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(conflict('bleib-extension'));
    expect(await read()).toBe(original + extra);
    expect(await logged()).toBe('');
  });

  // (e) entries that aren't bleib's are never changed or removed.
  it('leaves a bleib-named entry that is not bleib\'s alone', async () => {
    const owner = original + '\n[mcp_servers.bleib-extension]\ncommand = "/owner/tool"\nargs = []\n';
    await writeFile(ctx.config, owner);
    const connect = await run(['connect', 'codex']);
    expect(connect.code).toBe(1);
    expect(connect.stderr).toBe(`${ctx.config} already has a “bleib-extension” entry that bleib didn’t write, ` +
      'so remove it and run this command again.\n');
    expect(await read()).toBe(owner);
    // Nothing else was set up either: no connector and no native host.
    expect(await readdir(ctx.home)).toEqual([]);
    expect(await readdir(join(ctx.root, 'xdg', 'config'))).toEqual([]);
    const disconnect = await run(['disconnect', 'codex']);
    expect(disconnect.stdout).toContain(noEntryLine());
    expect(await read()).toBe(owner);

    const connector = join(ctx.home, '.bleib-mcp');
    const args = [join(connector, 'connector.cjs'), 'stdio', connector, 'codex'];
    const relativeCommand = original + '\n[mcp_servers.bleib-extension]\ncommand = "node"\n' +
      `args = [${args.map(value => JSON.stringify(value)).join(', ')}]\n`;
    await writeFile(ctx.config, relativeCommand);
    const relativeDisconnect = await run(['disconnect', 'codex']);
    expect(relativeDisconnect.stdout).toContain(noEntryLine());
    expect(await read()).toBe(relativeCommand);
    expect(await logged()).not.toContain('mcp remove');
  });

  // (q) after a Node.js update bleib's entry starts another node: bleib cuts its old text and writes the new entry.
  it.each([
    ['with its approvals', (table: string) => original + table + '\n' + block('bleib-extension')],
    ['from an earlier bleib, without approvals', (table: string) => original + table],
  ])('replaces bleib\'s own entry %s in one write', async (_label, shape) => {
    const moved = serverTable('bleib-extension').replace(JSON.stringify(process.execPath), '"/old/node/bin/node"');
    await writeFile(ctx.config, shape(moved));
    const result = await run(['connect', 'codex']);
    expect(result.code).toBe(0);
    expect(result.stderr.startsWith(`Updated bleib in Codex CLI (${ctx.config}). If Codex CLI isn’t connected in bleib yet, `)).toBe(true);
    expect(await read()).toBe(original + serverTable('bleib-extension') + '\n' + block('bleib-extension'));
    expect(await logged()).not.toMatch(/mcp (add|remove)/u);
    const again = await run(['connect', 'codex']);
    expect(again.stderr).not.toContain('Updated bleib');
    expect((await run(['disconnect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(original);
  });

  it('replaces bleib\'s entry after Codex rewrote the file, and restores the bytes if Codex rejects the result', async () => {
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect((await codexCli(['mcp', 'add', 'zz-new', '--', '/bin/true'])).code).toBe(0);
    const rewritten = (await read()).replace(JSON.stringify(process.execPath), '"/old/node/bin/node"');
    await writeFile(ctx.config, rewritten);
    expect((await run(['connect', 'codex'])).stderr).toContain('Updated bleib in Codex CLI');
    const updated = await read();
    expect(updated).not.toContain('/old/node');
    expect(updated).toContain('[mcp_servers.zz-new]\ncommand = "/bin/true"\n');
    expect(count(updated, 'approval_mode = "approve"')).toBe(3);
    expect((await codexCli(['mcp', 'list', '--json'])).code).toBe(0);

    const earlier = original + serverTable('bleib-extension').replace(JSON.stringify(process.execPath), '"/old/node/bin/node"');
    await writeFile(ctx.config, earlier);
    const rejected = await run(['connect', 'codex'], { FAKE_CODEX_REJECT_TOOLS: '1' });
    expect(rejected.code).toBe(1);
    expect(rejected.stderr).toContain(refusedAdd);
    expect(await read()).toBe(earlier);
  });

  it('names the file when bleib can\'t update its entry', async () => {
    const withEnv = original + serverTable('bleib-extension').replace(JSON.stringify(process.execPath), '"/old/node/bin/node"') +
      '\n[mcp_servers.bleib-extension.env]\nA = "1"\n';
    await writeFile(ctx.config, withEnv);
    const edited = await run(['connect', 'codex']);
    expect(edited.code).toBe(1);
    expect(edited.stderr).toBe(`bleib can’t update the “bleib-extension” entry in ${ctx.config}, so remove it and run this command again.\n`);
    expect(await read()).toBe(withEnv);
  });

  // (r) Codex reads its hooks from $CODEX_HOME, so the prompt hook goes there too, never to ~/.codex.
  it('writes the prompt hook next to the Codex configuration', async () => {
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex', '--learn-rules'])).code).toBe(0);
    const hooks = JSON.parse(await readFile(join(ctx.codexHome, 'hooks.json'), 'utf8'));
    expect(hooks.hooks.UserPromptSubmit).toHaveLength(1);
    expect(await readdir(ctx.home)).not.toContain('.codex');
  });

  it('takes the prompt hook and the key out with the entry', async () => {
    await writeFile(ctx.config, original);
    const hooks = JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: '/usr/bin/true' }] }] } }, null, 2) + '\n';
    await writeFile(join(ctx.codexHome, 'hooks.json'), hooks);
    expect((await run(['connect', 'codex', '--learn-rules'])).code).toBe(0);
    expect(await readFile(join(ctx.codexHome, 'hooks.json'), 'utf8')).toContain('prompt-hook');
    expect(await readdir(join(ctx.home, '.bleib-mcp'))).toContain('codex.key');
    // The managed rules: AGENTS.md in CODEX_HOME, where Codex reads it, and ~/.codex, where the rules sync writes it.
    const block = '<!-- bleib:start -->\n- Use plain language.\n<!-- bleib:end -->\n';
    await writeFile(join(ctx.codexHome, 'AGENTS.md'), '# Mine\n\n' + block);
    await mkdir(join(ctx.home, '.codex'));
    await writeFile(join(ctx.home, '.codex', 'AGENTS.md'), block + 'Also mine.\n');
    const removed = await run(['disconnect', 'codex']);
    expect(removed.stdout).toBe(removedLine().replace(`(${ctx.config})`,
      `(${ctx.config}, its prompt hook and its rules in ${join(ctx.codexHome, 'AGENTS.md')} and ~/.codex/AGENTS.md)`));
    expect(await readFile(join(ctx.codexHome, 'AGENTS.md'), 'utf8')).toBe('# Mine\n\n');
    expect(await readFile(join(ctx.home, '.codex', 'AGENTS.md'), 'utf8')).toBe('Also mine.\n');
    expect(await read()).toBe(original);
    expect(await readFile(join(ctx.codexHome, 'hooks.json'), 'utf8')).toBe(hooks);
    expect(await readdir(join(ctx.home, '.bleib-mcp'))).not.toContain('codex.key');
    expect((await run(['disconnect', 'codex'])).stdout).toBe(noEntryLine());
  });

  it('takes out bleib’s own block without Codex, and changes nothing while Codex refuses', async () => {
    const noCodex = { PATH: join(ctx.root, 'no-codex-here') };
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex', '--learn-rules'])).code).toBe(0);
    const connected = await read();
    const hooks = await readFile(join(ctx.codexHome, 'hooks.json'), 'utf8');
    // Codex installed but its settings don't load: nothing changes.
    const broken = connected + '\n[mcp_servers.other]\ncommand = "/twice"\n';
    await writeFile(ctx.config, broken);
    const refused = await run(['disconnect', 'codex']);
    expect(refused).toMatchObject({ code: 1, stdout: '',
      stderr: 'Codex couldn’t remove bleib. Run codex mcp list to check Codex, then try again.\n' });
    expect(await read()).toBe(broken);
    expect(await readFile(join(ctx.codexHome, 'hooks.json'), 'utf8')).toBe(hooks);
    expect(await readdir(join(ctx.home, '.bleib-mcp'))).toContain('codex.key');
    // Codex uninstalled: bleib's block in its own spelling still comes out, byte for byte.
    await writeFile(ctx.config, connected);
    const missing = await run(['disconnect', 'codex'], noCodex);
    expect(missing.code).toBe(0);
    expect(missing.stdout).toBe(removedLine().replace(`(${ctx.config})`, `(${ctx.config} and its prompt hook)`));
    expect(await read()).toBe(original);
    expect(await readdir(join(ctx.home, '.bleib-mcp'))).not.toContain('codex.key');
    expect((await run(['uninstall'], noCodex)).code).toBe(0);
  });

  it('lets uninstall go ahead past an entry only Codex could remove while Codex is missing', async () => {
    const noCodex = { PATH: join(ctx.root, 'no-codex-here') };
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    // Spaced by hand, so only Codex can remove it.
    const edited = (await read()).replace(/^args = \[(".*\.bleib-mcp.*)\]$/mu, 'args = [ $1 ]');
    expect(edited).toContain('args = [ "');
    await writeFile(ctx.config, edited);
    const blocked = await run(['uninstall']);
    expect(blocked).toMatchObject({ code: 1, stderr: 'bleib is still set up in Codex CLI. Run bleib disconnect codex first, ' +
      'then run bleib uninstall again.\n' });
    const disconnect = await run(['disconnect', 'codex'], noCodex);
    expect(disconnect).toMatchObject({ code: 1, stderr: 'Codex CLI isn’t installed. Install it, then run this command again.\n' });
    const result = await run(['uninstall'], noCodex);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Codex CLI isn’t installed, so bleib left its “bleib-extension” entry in ${ctx.config}. Remove it there yourself.`);
    expect(await read()).toBe(edited);
    expect(await readdir(ctx.home)).not.toContain('.bleib-mcp');
  });

  it('keeps the connector while any Codex table starts it', async () => {
    const connector = join(ctx.home, '.bleib-mcp');
    await mkdir(connector, { mode: 0o700 });
    await writeFile(join(connector, 'connector.cjs'), '');
    await writeFile(ctx.config, original + `\n[mcp_servers.my-bleib]\ncommand = "/usr/bin/node"\nargs = [ "${connector}/connector.cjs", "stdio" ]\n`);
    const result = await run(['uninstall']);
    expect(result).toMatchObject({ code: 1, stderr: `bleib is still set up in Codex CLI. Remove the “my-bleib” entry from ${ctx.config} ` +
      'first, then run bleib uninstall again.\n' });
    expect(await readdir(connector)).toEqual(['connector.cjs']);
  });

  // (f) if Codex cannot load the result, the original bytes come back.
  it('restores the original configuration when Codex rejects the approvals', async () => {
    await writeFile(ctx.config, original);
    const result = await run(['connect', 'codex'], { FAKE_CODEX_REJECT_TOOLS: '1' });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(refusedAdd + '\n');
    expect(await read()).toBe(original);
    expect(await readdir(ctx.codexHome)).toEqual(['config.toml']);

    // With no configuration before, the rollback removes the file bleib made.
    await rm(ctx.config);
    const fresh = await run(['connect', 'codex'], { FAKE_CODEX_REJECT_TOOLS: '1' });
    expect(fresh.code).toBe(1);
    expect(await readdir(ctx.codexHome)).toEqual([]);
  });

  // --rotate-key makes the new key only after Codex took the settings, so a refusal keeps the earlier connection.
  it('keeps the earlier key when Codex refuses the settings during --rotate-key', async () => {
    await writeFile(ctx.config, original);
    const connector = join(ctx.home, '.bleib-mcp');
    await mkdir(connector, { mode: 0o700 });
    const seeded = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE';
    expect(seeded).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    await writeFile(join(connector, 'codex.key'), seeded, { mode: 0o600 });
    const refused = await run(['connect', 'codex', '--rotate-key'], { FAKE_CODEX_REJECT_TOOLS: '1' });
    expect(refused).toMatchObject({ code: 1, stdout: '', stderr: refusedAdd + '\n' });
    expect(await readFile(join(connector, 'codex.key'), 'utf8')).toBe(seeded);
    expect(await read()).toBe(original);
    const plain = await run(['connect', 'codex']);
    expect(plain.code).toBe(0);
    expect(plain.stdout).toBe(`bleib:codex:${seeded}\n`);
  });

  // A refusal after the prompt hook was written puts hooks.json back as it was, or removes the one bleib made.
  it('puts the prompt hook back when Codex rejects the settings', async () => {
    await writeFile(ctx.config, original);
    const fresh = await run(['connect', 'codex', '--learn-rules'], { FAKE_CODEX_REJECT_TOOLS: '1' });
    expect(fresh.code).toBe(1);
    expect(fresh.stderr).toContain(refusedAdd);
    expect(await read()).toBe(original);
    expect(await readdir(ctx.codexHome)).toEqual(['config.toml']);

    const hooks = '{"hooks":{"UserPromptSubmit":[{"hooks":[{"type":"command","command":"/usr/bin/true"}]}]}}';
    await writeFile(join(ctx.codexHome, 'hooks.json'), hooks);
    expect((await run(['connect', 'codex', '--learn-rules'], { FAKE_CODEX_REJECT_TOOLS: '1' })).code).toBe(1);
    expect(await readFile(join(ctx.codexHome, 'hooks.json'), 'utf8')).toBe(hooks);
    expect(await read()).toBe(original);
  });

  // (l) Codex merges a trusted project's settings from its working directory; bleib only looks at the person's own file.
  it('ignores a project\'s .codex settings in the working directory', async () => {
    await writeFile(ctx.config, original);
    const project = join(ctx.root, 'project');
    await mkdir(join(project, '.codex'), { recursive: true });
    await writeFile(join(project, '.codex', 'config.toml'), serverTable('bleib-extension').slice(1));
    const result = await run(['connect', 'codex'], {}, project);
    expect(result.code).toBe(0);
    expect(await read()).toBe(original + serverTable('bleib-extension') + '\n' + block('bleib-extension'));
    expect((await codexCli(['mcp', 'list', '--json'])).code).toBe(0);
    expect((await run(['disconnect', 'codex'], {}, project)).stdout).toContain(removedLine());
    expect(await read()).toBe(original);
  });

  // (m) CRLF files, files without a final newline, and files converted to CRLF later all round-trip.
  it('keeps line endings and a missing final newline', async () => {
    const crlf = original.replaceAll('\n', '\r\n');
    await writeFile(ctx.config, crlf);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    const connected = await read();
    expect(connected).toBe((original + serverTable('bleib-extension') + '\n' + block('bleib-extension')).replaceAll('\n', '\r\n'));
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(connected);
    expect((await run(['disconnect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(crlf);

    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    await writeFile(ctx.config, (await read()).replaceAll('\n', '\r\n'));
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect((await run(['disconnect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(crlf);

    const unterminated = original.trimEnd();
    await writeFile(ctx.config, unterminated);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect((await run(['disconnect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(unterminated);
  });

  // (n) a table the person added under bleib's server would be orphaned by a cut, so Codex removes the entry.
  it('lets Codex remove an entry with a table the person added', async () => {
    const withEnv = original + serverTable('bleib-extension') + '\n' + block('bleib-extension') +
      '\n[mcp_servers.bleib-extension.env]\nA = "1"\n';
    await writeFile(ctx.config, withEnv);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(withEnv);
    expect((await run(['disconnect', 'codex'])).stdout).toContain(removedLine());
    expect(await read()).not.toContain('bleib');
    expect(count(await logged(), 'mcp remove bleib-extension')).toBe(1);
  });

  // (o) a path with a backslash, as on Windows, is written the way Codex writes it, so it survives a rewrite.
  it('spells backslash paths the way Codex does', async () => {
    const home = join(ctx.root, 'win\\home');
    await mkdir(home);
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex'], { HOME: home })).code).toBe(0);
    expect(await read()).toBe(original + serverTable('bleib-extension', home) + '\n' + block('bleib-extension'));
    expect((await codexCli(['mcp', 'add', 'zz-new', '--', '/bin/true'])).code).toBe(0);
    const rewritten = await read();
    expect((await run(['connect', 'codex'], { HOME: home })).code).toBe(0);
    expect(await read()).toBe(rewritten);
    expect((await run(['disconnect', 'codex'], { HOME: home })).code).toBe(0);
    expect(await read()).not.toContain('bleib');
    expect(await logged()).not.toContain('mcp remove');
  });

  // (p) text inside a multi-line string is never taken for settings, escaped quotes included.
  it('leaves a multi-line string that quotes bleib\'s block alone', async () => {
    const quoted = original + '\n[profiles.notes]\ndeveloper_instructions = """Quote: \\"""\n' +
      serverTable('bleib-extension').slice(1) + '\n' + block('bleib-extension') + '[my notes]\n"""\n';
    await writeFile(ctx.config, quoted);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(quoted + serverTable('bleib-extension') + '\n' + block('bleib-extension'));
    expect((await run(['disconnect', 'codex'])).code).toBe(0);
    expect(await read()).toBe(quoted);
  });

  it('asks for a working Codex CLI before changing anything', async () => {
    const broken = original + '\n[mcp_servers.other]\ncommand = "/twice"\n';
    await writeFile(ctx.config, broken);
    const result = await run(['connect', 'codex']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(refusedAdd);
    expect(await read()).toBe(broken);

    const missing = await run(['connect', 'codex'], { PATH: join(ctx.root, 'no-codex-here') });
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain('Codex CLI isn’t installed. Install it, then run this command again.');
    expect(await read()).toBe(broken);
  });

  // (g) Edge gets its own server and approvals, and each disconnect removes only its own.
  it('keeps Chrome and Edge connectors and approvals separate', async () => {
    await writeFile(ctx.config, original);
    expect((await run(['connect', 'codex'])).code).toBe(0);
    const afterChrome = await read();
    const edge = await run(['connect', 'codex', '--browser', 'edge', '--extension-id', 'abcdefghijklmnopabcdefghijklmnop']);
    expect(edge.code).toBe(0);
    const afterEdge = await read();
    expect(afterEdge).toBe(afterChrome + serverTable('bleib-edge') + '\n' + block('bleib-edge'));
    expect(count(afterEdge, 'approval_mode = "approve"')).toBe(6);
    expect(count(afterEdge, '[mcp_servers.bleib-extension.tools.')).toBe(3);
    expect(count(afterEdge, '[mcp_servers.bleib-edge.tools.')).toBe(3);

    expect((await run(['disconnect', 'codex', '--browser', 'edge'])).stdout).toContain(removedLine());
    expect(await read()).toBe(afterChrome);
    expect((await run(['disconnect', 'codex'])).stdout).toContain(removedLine());
    expect(await read()).toBe(original);
  });
});

// The printed line and the guides make the same, accurate promise: Always Add shares everyday details without asking.
describe('Codex disclosure', () => {
  it('says exactly when bleib asks, in the CLI and both guides', async () => {
    expect(codexDisclosure).toBe('Codex won’t ask before using bleib. bleib asks you before Codex sees anything, ' +
      'unless you chose Always Add for Codex. It always asks before sharing private details like health or money.');
    const guide = (name: string) => readFile(fileURLToPath(new URL(`../../docs/pilot/${name}`, import.meta.url)), 'utf8');
    expect(await guide('mcp-en.md')).toContain(codexDisclosure);
    expect(await guide('mcp-de.md')).toContain(codexDisclosures.de);
  });
});

describe('Codex tool settings classifier', () => {
  it('finds bleib\'s exact approvals and nothing else', () => {
    expect(codexApprovalBlock('bleib-extension')).toBe(block('bleib-extension'));
    expect(codexToolSettings('', 'bleib-extension')).toBe('absent');
    expect(codexToolSettings(original, 'bleib-extension')).toBe('absent');
    expect(codexToolSettings('[mcp_servers.bleib-extension-old.tools.x]\napproval_mode = "approve"\n', 'bleib-extension')).toBe('absent');
    const connected = original + '\n' + block('bleib-extension');
    expect(codexToolSettings(connected, 'bleib-extension')).toBe('present');
    expect(codexToolSettings(connected, 'bleib-edge')).toBe('absent');
    // Inside a multi-line string the block is only text.
    expect(codexToolSettings(original + 'notes = """\n' + block('bleib-extension') + '"""\n', 'bleib-extension')).toBe('absent');
    expect(codexToolSettings(original + "notes = '''\n" + block('bleib-extension') + "'''\n", 'bleib-extension')).toBe('absent');
    expect(codexToolSettings(original + 'notes = """\n[x]"""\nmcp_servers.bleib-extension.tools.bleib_status.approval_mode = "prompt"\n',
      'bleib-extension')).toBe('absent');
    expect(codexToolSettings('mcp_servers.bleib-extension.tools.bleib_status.approval_mode = "prompt"\n' + original + 'notes = """\n[x]\n"""\n',
      'bleib-extension')).toBe('conflict');
  });

  it.each([
    ['the block twice', original + '\n' + block('bleib-extension') + '\n' + block('bleib-extension')],
    ...differing.map(([label, extra]) => [label, original + extra]),
    ['a dotted tool key in the server table', original + '\n[mcp_servers.bleib-extension]\ntools.bleib_status.approval_mode = "approve"\n'],
    ['a root-level dotted tool key', 'mcp_servers.bleib-extension.tools.bleib_status.approval_mode = "approve"\n' + original],
    ['a server-wide default', original + '\n[mcp_servers.bleib-extension]\ndefault_tools_approval_mode = "approve"\n'],
    ['a key added to bleib\'s last tool table', original + '\n' + block('bleib-extension') + 'approval_mode_extra = "x"\n'],
    ['an escaped server name', original + '\n[mcp_servers."bleib\\u002dextension".tools.bleib_status]\napproval_mode = "approve"\n'],
  ])('reports %s as a conflict', (_label, text) => {
    expect(codexToolSettings(text, 'bleib-extension')).toBe('conflict');
  });
});
