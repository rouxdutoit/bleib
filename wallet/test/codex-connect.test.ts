import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codexApprovalBlock, codexToolSettings } from '../src/client-connect.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

// A stand-in for the Codex CLI. It only ever works on $CODEX_HOME/config.toml and refuses to run without it.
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
const norm = line => line.trim().replace(/^\[\[?/, '').replace(/\]\]?$/, '').replace(/\s+/g, '');
const isHeader = line => line.trim().startsWith('[');
const lines = text.split('\n');
const seen = new Set();
for (const raw of lines) {
  const line = raw.trim();
  if (isHeader(line)) {
    if (seen.has(line)) fail(loadError);
    seen.add(line);
    if (process.env.FAKE_CODEX_REJECT_TOOLS === '1' && line.includes('.tools.bleib_')) fail(loadError);
  }
  const mode = /^approval_mode\s*=\s*"([^"]*)"/.exec(line);
  if (mode && !['auto', 'prompt', 'writes', 'approve'].includes(mode[1])) fail(loadError);
}
const [group, command, name, ...rest] = argv;
if (group !== 'mcp' || !name) process.exit(2);
const header = '[mcp_servers.' + name + ']';
const index = lines.findIndex(line => line.trim() === header);
if (command === 'get' && rest.length === 1 && rest[0] === '--json') {
  if (index < 0) fail("Error: No MCP server named '" + name + "' found.");
  let program = null;
  let args = [];
  for (let line = index + 1; line < lines.length && !isHeader(lines[line]); line++) {
    const match = /^\s*(command|args)\s*=\s*(.*)$/.exec(lines[line]);
    if (match && match[1] === 'command') program = JSON.parse(match[2]);
    if (match && match[1] === 'args') args = JSON.parse(match[2]);
  }
  process.stdout.write(JSON.stringify({ name, enabled: true,
    transport: { type: 'stdio', command: program, args, env: null, env_vars: [], cwd: null } }) + '\n');
  process.exit(0);
}
if (command === 'add' && rest[0] === '--' && rest.length >= 2) {
  if (index >= 0) fail('Error: MCP server already exists.');
  let out = text;
  if (out && !out.endsWith('\n')) out += '\n';
  if (out) out += '\n';
  out += header + '\n' + 'command = ' + JSON.stringify(rest[1]) + '\n' +
    'args = [' + rest.slice(2).map(value => JSON.stringify(value)).join(', ') + ']\n';
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(file, out);
  process.exit(0);
}
if (command === 'remove' && rest.length === 0) {
  if (index < 0) fail("Error: No MCP server named '" + name + "' found.");
  const trailing = text.endsWith('\n');
  const body = (trailing ? text.slice(0, -1) : text).split('\n');
  const drop = body.map(() => false);
  const target = 'mcp_servers.' + name;
  for (let line = 0; line < body.length; line++) {
    if (!isHeader(body[line])) continue;
    const table = norm(body[line]);
    if (table !== target && !table.startsWith(target + '.')) continue;
    let start = line;
    while (start > 0 && body[start - 1].trim() === '') start--;
    let next = line + 1;
    while (next < body.length && !isHeader(body[next])) next++;
    let stop = next;
    while (stop > line + 1 && body[stop - 1].trim() === '') stop--;
    for (let k = start; k < stop; k++) drop[k] = true;
  }
  let out = body.filter((_, k) => !drop[k]).join('\n');
  if (out && trailing) out += '\n';
  fs.writeFileSync(file, out);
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
  'command = "/usr/bin/other"',
  'args = []',
  '',
  '[mcp_servers.other.tools.read]',
  'approval_mode = "prompt"',
  '',
].join('\n');

const block = (server: string) =>
  `[mcp_servers.${server}.tools.bleib_status]\napproval_mode = "approve"\n\n` +
  `[mcp_servers.${server}.tools.bleib_context_request]\napproval_mode = "approve"\n\n` +
  `[mcp_servers.${server}.tools.bleib_propose_memory]\napproval_mode = "approve"\n`;

const differing = [
  ['a prompting subtable', '\n[mcp_servers.bleib-extension.tools.bleib_status]\napproval_mode = "prompt"\n'],
  ['a dotted key under mcp_servers', '\n[mcp_servers]\nbleib-extension.tools.bleib_context_request.approval_mode = "approve"\n'],
  ['a quoted server name', '\n[mcp_servers."bleib-extension".tools.bleib_status]\napproval_mode = "approve"\n'],
] as const;

type Context = { root: string; home: string; codexHome: string; bin: string; log: string; config: string };
let ctx: Context;

function serverTable(server: 'bleib-extension' | 'bleib-edge') {
  const connector = join(ctx.home, server === 'bleib-edge' ? '.bleib-mcp-edge' : '.bleib-mcp');
  const args = [join(connector, 'connector.cjs'), 'stdio', connector, 'codex'];
  return `\n[mcp_servers.${server}]\ncommand = ${JSON.stringify(process.execPath)}\n` +
    `args = [${args.map(value => JSON.stringify(value)).join(', ')}]\n`;
}

function run(args: string[], extraEnv: Record<string, string> = {}) {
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
    if (!('FAKE_CODEX_REJECT_TOOLS' in extraEnv)) delete env.FAKE_CODEX_REJECT_TOOLS;
    const inside = relative(ctx.root, env.CODEX_HOME!);
    expect(inside.startsWith('..') || isAbsolute(inside)).toBe(false);
    execFile(process.execPath, [cli, ...args], { env, cwd: ctx.root, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
  });
}

const read = () => readFile(ctx.config, 'utf8');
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
    expect(first.stdout).toContain("Codex won't ask before using bleib; bleib asks you before sharing anything.");

    // (b) a second connect changes nothing.
    const second = await run(['connect', 'codex']);
    expect(second.code).toBe(0);
    expect(second.stdout).toBe(first.stdout);
    expect(await read()).toBe(connected);
    expect(count(await logged(), 'mcp add ')).toBe(1);

    // (c) disconnect restores the original bytes; a second one finds nothing.
    const removed = await run(['disconnect', 'codex']);
    expect(removed.code).toBe(0);
    expect(removed.stdout).toContain('Removed the bleib connector from Codex CLI.');
    expect(await read()).toBe(original);
    const again = await run(['disconnect', 'codex']);
    expect(again.code).toBe(0);
    expect(again.stdout).toContain('Codex CLI has no matching bleib connector.');
    expect(await read()).toBe(original);
  });

  // (d) differing tool settings for bleib's server are refused before Codex runs.
  it.each(differing)('refuses to change %s and leaves the file alone', async (_label, extra) => {
    await writeFile(ctx.config, original + extra);
    const result = await run(['connect', 'codex']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Review the existing bleib client configuration first.');
    expect(await read()).toBe(original + extra);
    expect(await logged()).toBe('');
  });

  // (e) entries that aren't bleib's are never changed or removed.
  it('leaves a bleib-named entry that is not bleib\'s alone', async () => {
    const owner = original + '\n[mcp_servers.bleib-extension]\ncommand = "/owner/tool"\nargs = []\n';
    await writeFile(ctx.config, owner);
    const connect = await run(['connect', 'codex']);
    expect(connect.code).toBe(1);
    expect(connect.stderr).toContain('Review the existing bleib client configuration first.');
    expect(await read()).toBe(owner);
    const disconnect = await run(['disconnect', 'codex']);
    expect(disconnect.stdout).toContain('Codex CLI has no matching bleib connector.');
    expect(await read()).toBe(owner);

    const connector = join(ctx.home, '.bleib-mcp');
    const args = [join(connector, 'connector.cjs'), 'stdio', connector, 'codex'];
    const relativeCommand = original + '\n[mcp_servers.bleib-extension]\ncommand = "node"\n' +
      `args = [${args.map(value => JSON.stringify(value)).join(', ')}]\n`;
    await writeFile(ctx.config, relativeCommand);
    const relativeDisconnect = await run(['disconnect', 'codex']);
    expect(relativeDisconnect.stdout).toContain('Codex CLI has no matching bleib connector.');
    expect(await read()).toBe(relativeCommand);
    expect(await logged()).not.toContain('mcp remove');
  });

  // (f) if Codex cannot load the result, the original bytes come back.
  it('restores the original configuration when Codex rejects the approvals', async () => {
    await writeFile(ctx.config, original);
    const result = await run(['connect', 'codex'], { FAKE_CODEX_REJECT_TOOLS: '1' });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Codex could not load the bleib settings, so bleib restored your Codex configuration.');
    expect(await read()).toBe(original);
    expect(await readdir(ctx.codexHome)).toEqual(['config.toml']);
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

    expect((await run(['disconnect', 'codex', '--browser', 'edge'])).stdout).toContain('Removed the bleib connector from Codex CLI.');
    expect(await read()).toBe(afterChrome);
    expect((await run(['disconnect', 'codex'])).stdout).toContain('Removed the bleib connector from Codex CLI.');
    expect(await read()).toBe(original);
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
  });

  it.each([
    ['the block twice', original + '\n' + block('bleib-extension') + '\n' + block('bleib-extension')],
    ...differing.map(([label, extra]) => [label, original + extra]),
    ['a dotted tool key in the server table', original + '\n[mcp_servers.bleib-extension]\ntools.bleib_status.approval_mode = "approve"\n'],
    ['a root-level dotted tool key', 'mcp_servers.bleib-extension.tools.bleib_status.approval_mode = "approve"\n' + original],
    ['a server-wide default', original + '\n[mcp_servers.bleib-extension]\ndefault_tools_approval_mode = "approve"\n'],
    ['a key added to bleib\'s last tool table', original + '\n' + block('bleib-extension') + 'approval_mode_extra = "x"\n'],
  ])('reports %s as a conflict', (_label, text) => {
    expect(codexToolSettings(text, 'bleib-extension')).toBe('conflict');
  });
});
