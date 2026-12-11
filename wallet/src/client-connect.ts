import { lstat, readFile, mkdir, mkdtemp, open, rename, rm, realpath } from 'node:fs/promises';
import { dirname, join, resolve, relative, delimiter, isAbsolute, sep } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { isNode, parseDocument } from 'yaml';
import { claudeCodeConfigOverride, clientConfigLocation, clientName, clients, setupSnippet } from './setup.js';
import type { McpClient } from './mcp-protocol.js';
import { sha256, UserError } from './domain.js';
import { shownPath } from './shown-path.js';
import { cutJson } from './json-cut.js';

const names = { 'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code', cursor: 'Cursor', openclaw: 'OpenClaw', hermes: 'Hermes' };

async function clientConfig(client: ReturnType<typeof clientName>, home: string) {
  const location = await clientConfigLocation(client, home);
  const path = resolve(home, location.replace(/^~\//, ''));
  const override = client === 'claude-code' ? claudeCodeConfigOverride() : undefined;
  const root = override ?? home;
  return { path, root };
}

// The home folder with links resolved; connect reads the app's settings before it creates anything, so it may not exist yet.
export const realHome = (home: string) => realpath(home).catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'ENOENT') return resolve(home);
  throw error;
});

// One message for every app settings file bleib can't make sense of: it names the file and the way out.
export const unreadableFile = (file: string) => new UserError(`bleib can’t read ${file}, so fix it or move it aside and try again.`);

async function snapshot(path: string, root: string) {
  const tail = relative(root, path);
  const parts = tail.split(sep);
  if (isAbsolute(tail) || parts.includes('..')) throw new UserError(`${shownPath(path)} is outside your home folder, so bleib won’t change it.`);
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    const info = await lstat(current).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    });
    if (info?.isSymbolicLink()) throw new UserError(`${shownPath(path)} goes through a symbolic link, so bleib won’t change it.`);
  }
  const bytes = await readFile(path).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  });
  if (bytes && bytes.length > 2 * 1024 * 1024) throw new UserError(`${shownPath(path)} is too large for bleib to change.`);
  return { bytes, digest: sha256(bytes ?? '') };
}

export async function installedClients(root = homedir(), executablePaths = (process.env.PATH ?? '').split(delimiter)) {
  const detected = [];
  for (const client of clients) {
    const { path, root: configRoot } = await clientConfig(client, root);
    const directory = client === 'claude-code' ? claudeCodeConfigOverride() ?? join(root, '.claude') : dirname(path);
    const command = client === 'claude-code' ? 'claude' : client === 'claude-desktop' ? '' : client;
    const binary = command && (await Promise.all(executablePaths.filter(Boolean).map(folder =>
      lstat(join(folder, command)).then(info => info.isFile() || info.isSymbolicLink(), () => false)))).some(Boolean);
    const app = process.platform === 'darwin' && ['claude-desktop', 'cursor'].includes(client) &&
      await lstat(`/Applications/${client === 'cursor' ? 'Cursor' : 'Claude'}.app`).then(info => info.isDirectory(), () => false);
    const exists = binary || app || await lstat(path).then(() => true, () => false) ||
      await lstat(directory).then(info => info.isDirectory(), () => false);
    if (!exists) continue;
    const current = await snapshot(path, configRoot);
    detected.push({ client, name: names[client], path, digest: current.digest });
  }
  return detected;
}

type Entry = Record<string, unknown>;
// replaced is the digest of the credential an update took out of bleib's entry, so the wallet can revoke its agent.
export type ConnectChange = { status: 'added' | 'updated' | 'unchanged'; file: string; replaced?: string };
export type ConnectPlan = ConnectChange & { write: () => Promise<void> };

const isEntry = (value: unknown): value is Entry => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const envOf = (entry: Entry) => isEntry(entry.env) ? entry.env : undefined;

// bleib's own entry starts the same program with the same arguments for the same wallet. After a Node.js update only
// the command differs, so bleib replaces it and keeps any keys the person added. Anything else isn't bleib's to change.
function entryChange(existing: unknown, wanted: Entry) {
  if (!isEntry(existing) || !sameValue(existing.args, wanted.args) ||
      !sameValue(envOf(existing)?.BLEIB_HOME, envOf(wanted)?.BLEIB_HOME)) return undefined;
  if (Object.keys(wanted).every(key => sameValue(existing[key], wanted[key]))) return 'unchanged' as const;
  const moved = typeof existing.command === 'string' && isAbsolute(existing.command) && existing.command !== wanted.command;
  return moved ? 'updated' as const : undefined;
}

// The entry after an update: bleib's keys and environment over the person's, so what they added stays.
function updatedEntry(existing: unknown, wanted: Entry) {
  const current = isEntry(existing) ? existing : {};
  const env = envOf(current) && envOf(wanted) ? { env: { ...envOf(current), ...envOf(wanted) } } : {};
  return { ...current, ...wanted, ...env };
}

function replacedCredential(existing: unknown, wanted: Entry) {
  const old = isEntry(existing) ? envOf(existing)?.BLEIB_AGENT_TOKEN : undefined;
  return typeof old === 'string' && old !== envOf(wanted)?.BLEIB_AGENT_TOKEN ? { replaced: sha256(old) } : {};
}

function foreignEntry(file: string, name: string) {
  return new UserError(name === 'bleib' ? `${file} already has a “bleib” entry, so remove it and try again.`
    : `${file} already has a “${name}” entry that bleib didn’t write, so remove it and run this command again.`);
}

function merged(client: ReturnType<typeof clientName> | 'gemini', before: string, snippet: string, file: string, name = 'bleib') {
  const route = client === 'openclaw' ? ['mcp', 'servers', name] : [client === 'hermes' ? 'mcp_servers' : 'mcpServers', name];
  if (client === 'hermes') return mergedYaml(before, snippet, file, route);
  let document: unknown;
  try {
    document = JSON.parse(before || '{}');
  } catch {
    throw unreadableFile(file);
  }
  if (!isEntry(document)) throw unreadableFile(file);
  const source = JSON.parse(snippet) as Entry;
  let target = document;
  let value = source;
  for (const key of route.slice(0, -1)) {
    if (target[key] === undefined) target[key] = {};
    const next = target[key];
    if (!isEntry(next)) throw unreadableFile(file);
    target = next;
    value = value[key] as Entry;
  }
  const wanted = value[name] as Entry;
  let status: ConnectChange['status'] = 'added';
  if (Object.hasOwn(target, name)) {
    const change = entryChange(target[name], wanted);
    if (!change) throw foreignEntry(file, name);
    if (change === 'unchanged') return { text: before, status: change };
    status = change;
  }
  const replaced = replacedCredential(target[name], wanted);
  target[name] = updatedEntry(target[name], wanted);
  return { text: JSON.stringify(document, null, 2) + '\n', status, ...replaced };
}

const plain = (node: unknown): unknown => isNode(node) ? node.toJSON() : node;

function mergedYaml(before: string, snippet: string, file: string, route: string[]) {
  const document = parseDocument(before || '{}', { uniqueKeys: true });
  if (document.errors.length) throw unreadableFile(file);
  const wanted = plain(parseDocument(snippet).getIn(route, true)) as Entry;
  let status: ConnectChange['status'] = 'added';
  let replaced = {};
  try {
    const current = plain(document.getIn(route, true));
    if (document.hasIn(route)) {
      const change = entryChange(current, wanted);
      if (!change) throw foreignEntry(file, route[route.length - 1]!);
      if (change === 'unchanged') return { text: before, status: change };
      status = change;
    }
    replaced = replacedCredential(current, wanted);
    document.setIn(route, document.createNode(updatedEntry(current, wanted)));
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw unreadableFile(file);
  }
  return { text: document.toString(), status, ...replaced };
}

export async function writeClientConnection(client: ReturnType<typeof clientName>, digest: string, settings: {
  home: string; origin: string; credential: string; executable: string; cli: string;
}, home = homedir()): Promise<ConnectChange> {
  const { path, root } = await clientConfig(client, home);
  const before = await snapshot(path, root);
  if (before.digest !== digest) throw new UserError('The client configuration changed while you were reviewing it.');
  const snippet = setupSnippet(client, settings.home, settings.credential, settings.executable, settings.cli);
  const file = shownPath(path, home);
  const { text, ...change } = merged(client, before.bytes?.toString('utf8') ?? '', snippet, file);
  if (change.status !== 'unchanged') await writeConfig(path, root, digest, text);
  return { ...change, file };
}

function configLock(path: string) {
  return open(path + '.bleib-lock', 'wx', 0o600).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new UserError('Another bleib connection is being saved.');
    throw error;
  });
}

const changedWhileSaving = (path: string) => new UserError(`${shownPath(path)} changed while bleib was saving it, so run this command again.`);

async function writeConfig(path: string, root: string, digest: string, after: string | Uint8Array) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const actual = await realpath(dirname(path));
  if (actual !== dirname(path)) throw new UserError(`${shownPath(dirname(path))} goes through a symbolic link, so bleib won’t change it.`);
  const lock = await configLock(path);
  const temp = path + '.bleib-' + randomUUID();
  try {
    if ((await snapshot(path, root)).digest !== digest) throw changedWhileSaving(path);
    const handle = await open(temp, 'wx', 0o600);
    try { await handle.writeFile(after); await handle.sync(); } finally { await handle.close(); }
    if ((await snapshot(path, root)).digest !== digest) throw changedWhileSaving(path);
    await rename(temp, path);
    if (process.platform !== 'win32') {
      const directory = await open(dirname(path), 'r');
      try { await directory.sync(); } finally { await directory.close(); }
    }
  } finally {
    await lock.close();
    await rm(path + '.bleib-lock', { force: true });
    await rm(temp, { force: true });
  }
}

// Changes an app's JSON settings in memory only. write saves them if nobody changed the file in between, and restore
// puts back the exact bytes from before, or removes the file if bleib created it. undefined when nothing changes.
export async function planClientJson(root: string, file: string, update: (settings: Record<string, unknown>) => boolean) {
  const path = join(root, file);
  const before = await snapshot(path, root);
  let settings: unknown;
  try { settings = JSON.parse(before.bytes?.toString('utf8') ?? '{}'); }
  catch { throw unreadableFile(shownPath(path)); }
  if (!isEntry(settings)) throw unreadableFile(shownPath(path));
  if (!update(settings)) return undefined;
  const after = JSON.stringify(settings, null, 2) + '\n';
  return { write: () => writeConfig(path, root, before.digest, after), restore: () => restoreConfig(path, root, after, before) };
}

// Takes text out of an app's JSON settings without re-writing the rest: cut gets the text and what it holds and
// returns the new text. write and restore work as in planClientJson. undefined when the file is missing or unchanged.
export async function planClientCut(root: string, path: string, cut: (text: string, settings: Record<string, unknown>) => string) {
  const before = await snapshot(path, root);
  if (!before.bytes) return undefined;
  const text = before.bytes.toString('utf8');
  if (!Buffer.from(text).equals(before.bytes)) throw unreadableFile(shownPath(path));
  let settings: unknown;
  try { settings = JSON.parse(text); }
  catch { throw unreadableFile(shownPath(path)); }
  if (!isEntry(settings)) throw unreadableFile(shownPath(path));
  const after = cut(text, settings);
  if (after === text) return undefined;
  return { write: () => writeConfig(path, root, before.digest, after), restore: () => restoreConfig(path, root, after, before) };
}

export async function updateClientJson(root: string, file: string, update: (settings: Record<string, unknown>) => boolean) {
  const plan = await planClientJson(root, file, update);
  await plan?.write();
  return Boolean(plan);
}

export type ExtensionServer = 'bleib-extension' | 'bleib-edge';

// What Codex pre-approval means for the person; docs/pilot/mcp-en.md says the same.
export const codexDisclosure = 'Codex won’t ask before using bleib. bleib asks you before Codex sees anything, unless you chose Always Add for Codex. It always asks before sharing private details like health or money.';

// Alphabetical, the order Codex writes tool tables in, so the block survives Codex rewriting the file.
export const codexTools = ['bleib_context_request', 'bleib_propose_memory', 'bleib_status'] as const;
const lastCodexTool = codexTools[codexTools.length - 1]!;

// The only Codex settings bleib writes: per-tool approval on bleib's own server, never server-wide or global.
export function codexApprovalBlock(server: ExtensionServer, eol = '\n') {
  return codexTools.map(tool => `[mcp_servers.${server}.tools.${tool}]${eol}approval_mode = "approve"${eol}`).join(eol);
}

// A string the way Codex writes it: literal quotes for a path with backslashes, as on Windows.
function tomlString(value: string) {
  if (/[\\"]/u.test(value) && !/['\u0000-\u001f\u007f]/u.test(value)) return `'${value}'`;
  return JSON.stringify(value).replace(/\u007f/gu, '\\u007f');
}

// bleib's server table, spelled the way Codex writes one.
export function codexServerBlock(server: ExtensionServer, command: string, args: string[], eol = '\n') {
  return `[mcp_servers.${server}]${eol}command = ${tomlString(command)}${eol}args = [${args.map(tomlString).join(', ')}]${eol}`;
}

const codexEntry = (server: ExtensionServer, command: string, args: string[], eol: string) =>
  codexServerBlock(server, command, args, eol) + eol + codexApprovalBlock(server, eol);

// CRLF only when every line of the file already uses it.
const lineEnding = (text: string) => text.includes('\r\n') && !/(?:^|[^\r])\n/u.test(text) ? '\r\n' : '\n';

// Offsets of the lines that start outside a multi-line string, so text inside a string never counts as settings.
function settingLines(text: string) {
  const starts = new Set<number>([0]);
  const close = (from: number, quote: string, escapes: boolean) => {
    for (let index = from; index < text.length; index++) {
      if (escapes && text[index] === '\\') { index++; continue; }
      if (text.startsWith(quote.repeat(3), index)) {
        let end = index + 3;
        // Up to two more quotes belong to the string itself.
        while (end < index + 5 && text[end] === quote) end++;
        return end;
      }
    }
    return text.length;
  };
  for (let index = 0; index < text.length;) {
    const char = text[index]!;
    if (char === '\n') { starts.add(++index); continue; }
    if (char === '#') { const end = text.indexOf('\n', index); index = end < 0 ? text.length : end; continue; }
    if (char === '"' || char === "'") {
      if (text.startsWith(char.repeat(3), index)) { index = close(index + 3, char, char === '"'); continue; }
      for (index++; index < text.length && text[index] !== char && text[index] !== '\n'; index++) {
        if (char === '"' && text[index] === '\\') index++;
      }
      if (text[index] === char) index++;
      continue;
    }
    index++;
  }
  return starts;
}

function blockStarts(text: string, block: string, lines = settingLines(text)) {
  const starts: number[] = [];
  for (let index = text.indexOf(block); index !== -1; index = text.indexOf(block, index + 1)) {
    if (lines.has(index)) starts.push(index);
  }
  return starts;
}

// Each setting line between from and to, outside multi-line strings, without its line ending.
function* eachLine(text: string, lines: Set<number>, from = 0, to = text.length) {
  for (let start = from; start < to;) {
    const newline = text.indexOf('\n', start);
    const end = newline < 0 || newline >= to ? to : newline;
    if (lines.has(start)) yield text.slice(start, end).trim();
    start = end + 1;
  }
}

const escapes = new Map([['b', '\b'], ['t', '\t'], ['n', '\n'], ['f', '\f'], ['r', '\r'], ['"', '"'], ['\\', '\\']]);

// Reads a TOML dotted key starting at index, so `a."b".'c'` and `a.b.c` give the same path.
function dottedKey(line: string, index: number) {
  const segments: string[] = [];
  const space = () => { while (line[index] === ' ' || line[index] === '\t') index++; };
  for (;;) {
    space();
    const quote = line[index];
    if (quote === '"' || quote === "'") {
      let value = '';
      for (index++; index < line.length && line[index] !== quote; index++) {
        if (quote === "'" || line[index] !== '\\') { value += line[index]; continue; }
        const next = line[++index] ?? '';
        const width = next === 'u' ? 4 : next === 'U' ? 8 : 0;
        if (width) {
          const hex = line.slice(index + 1, index + 1 + width);
          const code = /^[0-9a-f]+$/iu.test(hex) && hex.length === width ? Number.parseInt(hex, 16) : -1;
          if (code < 0 || code > 0x10ffff) return undefined;
          value += String.fromCodePoint(code);
          index += width;
          continue;
        }
        const escaped = escapes.get(next);
        if (escaped === undefined) return undefined;
        value += escaped;
      }
      if (line[index] !== quote) return undefined;
      index++;
      segments.push(value);
    } else {
      const bare = /^[A-Za-z0-9_-]+/u.exec(line.slice(index))?.[0];
      if (!bare) return undefined;
      segments.push(bare);
      index += bare.length;
    }
    space();
    if (line[index] !== '.') return { path: segments.join('.'), end: index };
    index++;
  }
}

const tableHeader = (line: string) => {
  if (!line.startsWith('[')) return undefined;
  const key = dottedKey(line, line.startsWith('[[') ? 2 : 1);
  return key && line[key.end] === ']' ? key.path : undefined;
};

// The table paths the file declares with a header line, outside strings.
const codexTables = (text: string, lines = settingLines(text)) =>
  [...eachLine(text, lines)].map(tableHeader).filter((path): path is string => path !== undefined);

// Line-based and deliberately strict: any other mention of tool settings for bleib's server is a conflict.
export function codexToolSettings(text: string, server: ExtensionServer): 'absent' | 'present' | 'conflict' {
  const lines = settingLines(text);
  const block = codexApprovalBlock(server, lineEnding(text));
  const starts = blockStarts(text, block, lines);
  if (starts.length > 1) return 'conflict';
  const prefix = `mcp_servers.${server}`;
  const tools = prefix + '.tools';
  const within = (path: string) => path === tools || path.startsWith(tools + '.') || path === prefix + '.default_tools_approval_mode';
  const conflicting = (from: number, to: number, table: string) => {
    for (const line of eachLine(text, lines, from, to)) {
      if (!line || line.startsWith('#')) continue;
      if (line.includes(`"${server}"`) || line.includes(`'${server}'`)) return true;
      if (line.startsWith('[')) {
        const path = tableHeader(line);
        // Not a table header (a line of a nested array, say), so the current table goes on.
        if (path === undefined) continue;
        table = path;
        if (within(table)) return true;
        continue;
      }
      const key = dottedKey(line, 0);
      if (!key || line[key.end] !== '=') continue;
      const path = table ? table + '.' + key.path : key.path;
      if (within(path)) return true;
      // An inline table for bleib's server, or for every server, could carry tool settings too.
      if ((path === prefix || path === 'mcp_servers') && /tools|\{[^}]*$/u.test(line.slice(key.end + 1))) return true;
    }
    return false;
  };
  const start = starts[0];
  if (start === undefined) return conflicting(0, text.length, '') ? 'conflict' : 'absent';
  // Lines right after the block would belong to bleib's last tool table, so scan them in that table.
  return conflicting(0, start, '') || conflicting(start + block.length, text.length, `${tools}.${lastCodexTool}`)
    ? 'conflict' : 'present';
}

type Span = { start: number; end: number };

// Where bleib's own text sits in the file, so disconnect cuts exactly that and nothing else.
function codexEntrySpans(text: string, server: ExtensionServer, command: string, args: string[]): Span[] | undefined {
  const lines = settingLines(text);
  const eol = lineEnding(text);
  const own = new Set(codexTools.map(tool => `mcp_servers.${server}.tools.${tool}`));
  // A table the person added under bleib's server (env, say) would be left without its server.
  if (codexTables(text, lines).some(path => path.startsWith(`mcp_servers.${server}.`) && !own.has(path))) return undefined;
  const find = (block: string) => {
    const starts = blockStarts(text, block, lines).filter(start => /^(?:[ \t]*\r?\n)*(?:\[|$)/u.test(text.slice(start + block.length)));
    return starts.length === 1 ? [{ start: starts[0]!, end: starts[0]! + block.length }] : undefined;
  };
  const whole = find(codexEntry(server, command, args, eol));
  if (whole) return whole;
  const table = find(codexServerBlock(server, command, args, eol));
  if (!table) return undefined;
  if (codexToolSettings(text, server) === 'absent') return table;
  const approvals = find(codexApprovalBlock(server, eol));
  return approvals && [...table, ...approvals].sort((a, b) => b.start - a.start);
}

// Cuts spans (last first) with the line break bleib put in front of each, the way connect added them.
function cutSpans(text: string, spans: Span[]) {
  const eol = lineEnding(text);
  for (const { start, end } of spans) {
    const before = text.slice(0, start);
    // A blank line before the block, or a lone line break when the block ends the file.
    const from = before.endsWith(eol + eol) || (end === text.length && before.endsWith(eol)) ? start - eol.length : start;
    const to = from === 0 && text.startsWith(eol, end) ? end + eol.length : end;
    text = text.slice(0, from) + text.slice(to);
  }
  return text;
}

const exec = promisify(execFile);
const codexBinary = () => process.platform === 'win32' ? 'codex.exe' : 'codex';

// Codex merges a trusted project's .codex/config.toml from its working directory, so bleib runs it from an
// empty folder and sees only the person's own configuration.
async function inNeutralFolder<T>(work: (codex: (args: string[]) => Promise<{ stdout: string }>) => Promise<T>) {
  const folder = await mkdtemp(join(tmpdir(), 'bleib-codex-'));
  try {
    return await work(args => exec(codexBinary(), args, { cwd: folder }));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

type Codex = (args: string[]) => Promise<{ stdout: string }>;

// Codex reads its whole configuration for this and fails if any of it doesn't load.
const codexLoads = (codex: Codex) => codex(['mcp', 'list', '--json']).then(() => 'ok' as const,
  (error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? 'missing' as const : 'broken' as const);

async function codexServer(codex: Codex, server: ExtensionServer) {
  const result = await codex(['mcp', 'get', server, '--json']).catch(() => undefined);
  if (!result) return undefined;
  try {
    const parsed = JSON.parse(result.stdout) as { transport?: { command?: unknown; args?: unknown } } | null;
    return { transport: parsed?.transport };
  } catch {
    return { transport: undefined };
  }
}

function sameTransport(current: { transport?: { command?: unknown; args?: unknown } } | undefined, command: string, args: string[]) {
  return current?.transport?.command === command && JSON.stringify(current.transport.args) === JSON.stringify(args);
}

// Codex keeps its settings in $CODEX_HOME, by default ~/.codex.
export async function codexHome(home: string) {
  const configured = process.env.CODEX_HOME;
  const root = configured ? resolve(configured) : join(await realHome(home), '.codex');
  const actual = await realpath(root).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return root;
    throw error;
  });
  if (actual !== root) throw new UserError(`${shownPath(root)} goes through a symbolic link, so bleib won’t change it.`);
  return root;
}

async function codexConfig(home: string) {
  const root = await codexHome(home);
  const path = join(root, 'config.toml');
  return { path, root, file: shownPath(path, await realHome(home)) };
}

async function codexText(path: string, root: string) {
  const current = await snapshot(path, root);
  const text = current.bytes?.toString('utf8') ?? '';
  if (current.bytes && !Buffer.from(text).equals(current.bytes)) throw unreadableFile(shownPath(path));
  return { ...current, text };
}

// Puts back the bytes from before bleib's write, unless someone else has changed the file since.
async function restoreConfig(path: string, root: string, written: string, before: { bytes?: Buffer | undefined }) {
  if (before.bytes) return writeConfig(path, root, sha256(written), before.bytes);
  const lock = await configLock(path);
  try {
    if ((await snapshot(path, root)).digest !== sha256(written)) throw changedWhileSaving(path);
    await rm(path);
  } finally {
    await lock.close();
    await rm(path + '.bleib-lock', { force: true });
  }
}

const codexMissing = () => new UserError('Codex CLI isn’t installed. Install it, then run this command again.');
const codexRefusedAdd = () => new UserError('Codex couldn’t add bleib. Run codex mcp list to check Codex, then try again.');
const codexRefusedRemove = () => new UserError('Codex couldn’t remove bleib. Run codex mcp list to check Codex, then try again.');

function codexUnavailable(state: 'missing' | 'broken') {
  return state === 'missing' ? codexMissing() : codexRefusedAdd();
}

const codexSettingsConflict = (file: string, server: ExtensionServer) =>
  new UserError(`${file} has settings for “${server}” that bleib didn’t write, so remove them and run this command again.`);

// bleib's entry plus its approvals, or the approvals alone for an entry from an earlier bleib, or a new entry in place of
// bleib's old one after a Node.js update; undefined when bleib's entry is already as it should be.
async function codexChange(codex: Codex, text: string, file: string, server: ExtensionServer, command: string, args: string[]) {
  const state = codexToolSettings(text, server);
  if (state === 'conflict') throw codexSettingsConflict(file, server);
  const loads = await codexLoads(codex);
  if (loads !== 'ok') throw codexUnavailable(loads);
  const existing = await codexServer(codex, server);
  const eol = lineEnding(text);
  // One line break: a blank line after a file that ends with one, and disconnect can tell which it was.
  const append = (base: string, addition: string) => base + (base ? eol : '') + addition;
  if (!existing) {
    // Approvals without their server wouldn't load in Codex, so they aren't bleib's.
    if (state === 'present') throw codexSettingsConflict(file, server);
    return { status: 'added' as const, after: append(text, codexEntry(server, command, args, eol)) };
  }
  // Only a server table in the person's own file can take bleib's approvals.
  if (!codexTables(text).includes(`mcp_servers.${server}`)) {
    throw new UserError(`Codex already has a “${server}” entry outside ${file}, so remove it and run this command again.`);
  }
  if (sameTransport(existing, command, args)) {
    return state === 'present' ? undefined : { status: 'updated' as const, after: append(text, codexApprovalBlock(server, eol)) };
  }
  const old = existing.transport?.command;
  if (typeof old !== 'string' || !isAbsolute(old) || !sameValue(existing.transport?.args, args)) throw foreignEntry(file, server);
  // bleib's connector started by another Node.js: cut bleib's own text and write the new entry in its place.
  const spans = codexEntrySpans(text, server, old, args);
  if (!spans) throw new UserError(`bleib can’t update the “${server}” entry in ${file}, so remove it and run this command again.`);
  return { status: 'updated' as const, after: append(cutSpans(text, spans), codexEntry(server, command, args, eol)) };
}

const planCodex = (command: string, args: string[], home: string, server: ExtensionServer) => inNeutralFolder(async (codex): Promise<ConnectPlan> => {
  const { path, root, file } = await codexConfig(home);
  const before = await codexText(path, root);
  const change = await codexChange(codex, before.text, file, server, command, args);
  if (!change) return { status: 'unchanged', file, write: async () => undefined };
  // One locked write, then Codex itself must load the result, or the bytes from before come back.
  return { status: change.status, file, write: () => inNeutralFolder(async codex => {
    await writeConfig(path, root, before.digest, change.after);
    if (await codexLoads(codex) === 'ok' && sameTransport(await codexServer(codex, server), command, args)) return;
    await restoreConfig(path, root, change.after, before);
    throw codexRefusedAdd();
  }) };
});

// Reads the app's settings and decides what connect changes there, writing nothing until write is called.
export async function planExtensionClient(client: McpClient, command: string, args: string[], root = homedir(),
  extensionServer: ExtensionServer = 'bleib-extension'): Promise<ConnectPlan> {
  if (client === 'codex') return planCodex(command, args, root, extensionServer);
  const home = await realHome(root);
  const { path, root: configRoot } = await extensionClientConfig(client, home);
  const current = await snapshot(path, configRoot);
  const entry = { command, args, ...(client === 'claude-code' && { type: 'stdio' }) };
  const source = JSON.stringify({ mcpServers: { [extensionServer]: entry } });
  const file = shownPath(path, home);
  const { text, status } = merged(client, current.bytes?.toString('utf8') ?? '', source, file, extensionServer);
  return { status, file, write: async () => { if (status !== 'unchanged') await writeConfig(path, configRoot, current.digest, text); } };
}

async function extensionClientConfig(client: Exclude<McpClient, 'codex'>, home: string) {
  if (client === 'claude-desktop' && process.platform === 'win32') {
    const appData = process.env.APPDATA ?? join(home, 'AppData', 'Roaming');
    return { path: join(appData, 'Claude', 'claude_desktop_config.json'), root: home };
  }
  if (client === 'gemini') return { path: join(home, '.gemini', 'settings.json'), root: home };
  return clientConfig(client, home);
}

// Where connect writes bleib's entry for this app, found the same way connect finds it. Reads, never writes.
export async function appSettingsFile(client: McpClient, root = homedir()) {
  if (client === 'codex') return codexConfig(root);
  const home = await realHome(root);
  const { path, root: configRoot } = await extensionClientConfig(client, home);
  return { path, root: configRoot, file: shownPath(path, home) };
}

// The app's settings as text, with the same checks connect makes; undefined when the file is missing. Never writes.
export async function readAppSettings(path: string, root: string) {
  const { bytes } = await snapshot(path, root);
  if (!bytes) return undefined;
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes)) throw unreadableFile(shownPath(path));
  return text;
}

// The command of bleib's entry in the app's settings text, or undefined when there is none. JSON the app can't
// read throws. A Codex entry counts only in the spelling bleib and Codex write.
export function bleibEntryCommand(client: McpClient, text: string, server: ExtensionServer, args: string[]) {
  if (client === 'codex') {
    const lines = settingLines(text);
    let table = '';
    for (const line of eachLine(text, lines)) {
      if (line.startsWith('[')) {
        const path = tableHeader(line);
        if (path !== undefined) table = path;
        continue;
      }
      if (table !== `mcp_servers.${server}`) continue;
      const key = dottedKey(line, 0);
      if (!key || key.path !== 'command' || line[key.end] !== '=') continue;
      const value = line.slice(key.end + 1).trim();
      // A TOML string reads the way a quoted key does.
      const command = value.startsWith('"') || value.startsWith("'") ? dottedKey(value, 0)?.path : undefined;
      if (command === undefined) return undefined;
      return blockStarts(text, codexServerBlock(server, command, args, lineEnding(text)), lines).length ? command : undefined;
    }
    return undefined;
  }
  const settings: unknown = JSON.parse(text);
  if (!isEntry(settings)) throw new UserError('The settings are not a JSON object.');
  const servers = settings.mcpServers;
  const entry = isEntry(servers) ? servers[server] : undefined;
  return isBleibEntry(client, entry, args) && isEntry(entry) ? entry.command as string : undefined;
}

// bleib's entry starts its own connector with these exact arguments from an absolute path; for Claude Code also as stdio.
function isBleibEntry(client: Exclude<McpClient, 'codex'>, entry: unknown, args: string[]) {
  return isEntry(entry) && typeof entry.command === 'string' && isAbsolute(entry.command) && sameValue(entry.args, args) &&
    (client !== 'claude-code' || entry.type === 'stdio');
}

// Reads where connect wrote bleib's entry and plans to cut exactly that entry, plus the mcpServers it leaves empty,
// because connect made it. also cuts more from the same text in the same write (Gemini's prompt hook).
// file comes back even when nothing is removed, so the message can name where bleib looked.
export async function planExtensionRemoval(client: Exclude<McpClient, 'codex'>, server: ExtensionServer, args: string[],
  root = homedir(), also?: (text: string) => string) {
  const home = await realHome(root);
  const { path, root: configRoot } = await extensionClientConfig(client, home);
  const file = shownPath(path, home);
  let entry = false;
  let extra = false;
  const plan = await planClientCut(configRoot, path, (text, settings) => {
    let next = text;
    const servers = settings.mcpServers;
    if (isEntry(servers) && isBleibEntry(client, servers[server], args)) {
      next = cutJson(text, ['mcpServers', server]);
      entry = next !== text;
      if (entry && sameValue(JSON.parse(next).mcpServers, {})) next = cutJson(next, ['mcpServers']);
    }
    if (also) {
      const cut = also(next);
      extra = cut !== next;
      next = cut;
    }
    return next;
  });
  return { file, plan, entry: Boolean(plan) && entry, also: Boolean(plan) && extra };
}

// Codex removes bleib from its own file; file comes back either way, so the message can name where bleib looked.
// Whether Codex CLI is installed and loads its settings, asked from an empty folder.
export const codexState = () => inNeutralFolder(codexLoads);

// Every Codex server table whose arguments name bleib's connector folder, in any spelling: what still uses the
// connector, for uninstall and doctor. Cutting text uses only bleib's exact spelling.
export function codexConnectorEntries(text: string, connector: string) {
  const lines = settingLines(text);
  const found = new Map<string, { server: string; command?: string; args: string[] }>();
  let table = '';
  const value = (source: string) => source.startsWith('"') || source.startsWith("'") ? dottedKey(source, 0)?.path : undefined;
  for (const line of eachLine(text, lines)) {
    if (line.startsWith('[')) {
      const path = tableHeader(line);
      if (path !== undefined) table = path;
      continue;
    }
    const server = /^mcp_servers\.([^.]+)$/u.exec(table)?.[1];
    const key = server && dottedKey(line, 0);
    if (!server || !key || line[key.end] !== '=') continue;
    const entry = found.get(server) ?? { server, args: [] };
    found.set(server, entry);
    const source = line.slice(key.end + 1).trim();
    if (key.path === 'command') entry.command = value(source);
    if (key.path === 'args') {
      entry.args = (source.match(/"(?:[^"\\]|\\.)*"|'[^']*'/gu) ?? []).map(value).filter((arg): arg is string => arg !== undefined);
    }
  }
  return [...found.values()].filter(entry => entry.args.some(arg => arg === connector || arg.startsWith(connector + sep)));
}

// The servers in an app's settings text that start bleib's connector from this folder, in any spelling. JSON the
// app can't read throws.
export function connectorUsers(client: McpClient, text: string, connector: string) {
  if (client === 'codex') return codexConnectorEntries(text, connector).map(entry => entry.server);
  const settings: unknown = JSON.parse(text);
  if (!isEntry(settings)) throw new UserError('The settings are not a JSON object.');
  const servers = isEntry(settings.mcpServers) ? settings.mcpServers : {};
  return Object.keys(servers).filter(name => {
    const args = (servers[name] as { args?: unknown } | undefined)?.args;
    return Array.isArray(args) && args.some(arg => typeof arg === 'string' && (arg === connector || arg.startsWith(connector + sep)));
  });
}

// Whether Codex's settings text holds bleib's entry in exactly the spelling bleib can cut.
export function codexCuttable(text: string, server: ExtensionServer, args: string[]) {
  const command = bleibEntryCommand('codex', text, server, args);
  return command !== undefined && codexToolSettings(text, server) !== 'conflict' && codexEntrySpans(text, server, command, args) !== undefined;
}

export const removeCodexClient = (home: string, server: ExtensionServer, args: string[]) => inNeutralFolder(async codex => {
  const loads = await codexLoads(codex);
  // A Codex that can't load its settings can't confirm the removal, so bleib changes nothing.
  if (loads === 'broken') throw codexRefusedRemove();
  const { path, root, file } = await codexConfig(home);
  if (loads === 'missing') {
    // Without Codex, bleib still takes out its own block in its own spelling; anything else waits for Codex.
    const before = await codexText(path, root);
    const command = bleibEntryCommand('codex', before.text, server, args);
    if (command !== undefined && codexCuttable(before.text, server, args)) {
      await writeConfig(path, root, before.digest, cutSpans(before.text, codexEntrySpans(before.text, server, command, args)!));
      return { file, removed: true };
    }
    if (codexConnectorEntries(before.text, args[2]!).length) throw codexMissing();
    return { file, removed: false };
  }
  const current = await codexServer(codex, server);
  const command = current?.transport?.command;
  if (typeof command !== 'string' || !isAbsolute(command) || JSON.stringify(current?.transport?.args) !== JSON.stringify(args)) {
    return { file, removed: false };
  }
  const before = await codexText(path, root);
  // Codex found it somewhere other than the person's own file, which bleib leaves alone.
  if (!codexTables(before.text).includes(`mcp_servers.${server}`)) return { file, removed: false };
  // Tool settings for bleib's server that bleib didn't write: the person reviews them, bleib changes nothing.
  if (codexToolSettings(before.text, server) === 'conflict') throw codexSettingsConflict(file, server);
  const spans = codexEntrySpans(before.text, server, command, args);
  if (spans) {
    const after = cutSpans(before.text, spans);
    await writeConfig(path, root, before.digest, after);
    if (await codexLoads(codex) === 'ok' && !await codexServer(codex, server)) return { file, removed: true };
    await restoreConfig(path, root, after, before);
    throw codexRefusedRemove();
  }
  // Not in bleib's own spelling (edited by hand, say): Codex removes it and rewrites its list of MCP servers.
  try { await codex(['mcp', 'remove', server]); }
  catch { throw codexRefusedRemove(); }
  if (await codexServer(codex, server)) throw codexRefusedRemove();
  return { file, removed: true };
});
