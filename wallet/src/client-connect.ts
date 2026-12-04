import { lstat, readFile, mkdir, open, rename, rm, realpath } from 'node:fs/promises';
import { dirname, join, resolve, relative, delimiter, isAbsolute, sep } from 'node:path';
import { homedir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { parseDocument } from 'yaml';
import { claudeCodeConfigOverride, clientConfigLocation, clientName, clients, setupSnippet } from './setup.js';
import type { McpClient } from './mcp-protocol.js';
import { sha256, UserError } from './domain.js';

const names = { 'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code', cursor: 'Cursor', openclaw: 'OpenClaw', hermes: 'Hermes' };

async function clientConfig(client: ReturnType<typeof clientName>, home: string) {
  const location = await clientConfigLocation(client, home);
  const path = resolve(home, location.replace(/^~\//, ''));
  const override = client === 'claude-code' ? claudeCodeConfigOverride() : undefined;
  const root = override ?? home;
  return { path, root };
}

async function snapshot(path: string, root: string) {
  const tail = relative(root, path);
  const parts = tail.split(sep);
  if (isAbsolute(tail) || parts.includes('..')) throw new UserError('The client configuration must be in your home directory.');
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    const info = await lstat(current).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    });
    if (info?.isSymbolicLink()) throw new UserError('The client configuration contains a symbolic link.');
  }
  const bytes = await readFile(path).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  });
  if (bytes && bytes.length > 2 * 1024 * 1024) throw new UserError('The client configuration is too large.');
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

function merged(client: ReturnType<typeof clientName> | 'gemini', before: string, snippet: string, name = 'bleib') {
  const route = client === 'openclaw' ? ['mcp', 'servers', name] : [client === 'hermes' ? 'mcp_servers' : 'mcpServers', name];
  if (client === 'hermes') {
    const document = parseDocument(before || '{}', { uniqueKeys: true });
    const source = parseDocument(snippet);
    if (document.errors.length || document.hasIn(route)) throw new UserError('Review the existing bleib client configuration first.');
    document.setIn(route, source.getIn(route));
    return document.toString();
  }
  let document: Record<string, unknown>;
  try {
    document = JSON.parse(before || '{}') as Record<string, unknown>;
  } catch {
    throw new UserError('The client configuration could not be read.');
  }
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new UserError('The client configuration must contain an object.');
  }
  const source = JSON.parse(snippet) as Record<string, unknown>;
  let target = document;
  let value = source;
  for (const key of route.slice(0, -1)) {
    if (target[key] === undefined) target[key] = {};
    if (!target[key] || typeof target[key] !== 'object' || Array.isArray(target[key])) throw new UserError('The client configuration has an unexpected structure.');
    target = target[key] as Record<string, unknown>;
    value = value[key] as Record<string, unknown>;
  }
  if (Object.hasOwn(target, name)) {
    if ((name === 'bleib-extension' || name === 'bleib-edge') &&
        JSON.stringify(target[name]) === JSON.stringify(value[name])) return before;
    throw new UserError('Review the existing bleib client configuration first.');
  }
  target[name] = value[name];
  return JSON.stringify(document, null, 2) + '\n';
}

export async function writeClientConnection(client: ReturnType<typeof clientName>, digest: string, settings: {
  home: string; origin: string; credential: string; executable: string; cli: string;
}, home = homedir()) {
  const { path, root } = await clientConfig(client, home);
  const before = await snapshot(path, root);
  if (before.digest !== digest) throw new UserError('The client configuration changed while you were reviewing it.');
  const snippet = setupSnippet(client, settings.home, settings.credential, settings.executable, settings.cli);
  const after = merged(client, before.bytes?.toString('utf8') ?? '', snippet);
  await writeConfig(path, root, digest, after);
}

async function writeConfig(path: string, root: string, digest: string, after: string | Uint8Array) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const actual = await realpath(dirname(path));
  if (actual !== dirname(path)) throw new UserError('The client configuration directory changed.');
  const lock = await open(path + '.bleib-lock', 'wx', 0o600).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new UserError('Another bleib connection is being saved.');
    throw error;
  });
  const temp = path + '.bleib-' + randomUUID();
  try {
    if ((await snapshot(path, root)).digest !== digest) throw new UserError('The client configuration changed before saving.');
    const handle = await open(temp, 'wx', 0o600);
    try { await handle.writeFile(after); await handle.sync(); } finally { await handle.close(); }
    if ((await snapshot(path, root)).digest !== digest) throw new UserError('The client configuration changed before saving.');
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

export async function updateClientJson(root: string, file: string, update: (settings: Record<string, unknown>) => boolean) {
  const path = join(root, file);
  const before = await snapshot(path, root);
  const settings: unknown = JSON.parse(before.bytes?.toString('utf8') ?? '{}');
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new UserError('Review the existing app settings first.');
  if (!update(settings as Record<string, unknown>)) return false;
  await writeConfig(path, root, before.digest, JSON.stringify(settings, null, 2) + '\n');
  return true;
}

export type ExtensionServer = 'bleib-extension' | 'bleib-edge';

export const codexTools = ['bleib_status', 'bleib_context_request', 'bleib_propose_memory'] as const;

// The only Codex settings bleib writes: per-tool approval on bleib's own server, never server-wide or global.
export function codexApprovalBlock(server: ExtensionServer) {
  return codexTools.map(tool => `[mcp_servers.${server}.tools.${tool}]\napproval_mode = "approve"\n`).join('\n');
}

function blockStarts(text: string, block: string) {
  const starts: number[] = [];
  for (let index = text.indexOf(block); index !== -1; index = text.indexOf(block, index + 1)) {
    if (index === 0 || text[index - 1] === '\n') starts.push(index);
  }
  return starts;
}

// Line-based and deliberately strict: any other mention of tool settings for bleib's server is a conflict.
export function codexToolSettings(text: string, server: ExtensionServer): 'absent' | 'present' | 'conflict' {
  const block = codexApprovalBlock(server);
  const starts = blockStarts(text, block);
  if (starts.length > 1) return 'conflict';
  const prefix = `mcp_servers.${server}`;
  const tools = prefix + '.tools';
  const within = (path: string) => path === tools || path.startsWith(tools + '.') || path === prefix + '.default_tools_approval_mode';
  const conflicting = (part: string, table: string) => {
    for (const raw of part.split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.includes(`"${server}"`) || line.includes(`'${server}'`)) return true;
      if (line.startsWith('[')) {
        table = line.replace(/^\[\[?/u, '').split(']')[0]!.replace(/\s+/gu, '');
        if (within(table)) return true;
        continue;
      }
      const equals = line.indexOf('=');
      if (equals < 0) continue;
      const key = line.slice(0, equals).replace(/\s+/gu, '');
      const path = table ? table + '.' + key : key;
      if (within(path)) return true;
      if (path === prefix && line.slice(equals + 1).includes('tools')) return true;
    }
    return false;
  };
  const start = starts[0];
  if (start === undefined) return conflicting(text, '') ? 'conflict' : 'absent';
  // Lines right after the block would belong to bleib's last tool table, so scan them in that table.
  return conflicting(text.slice(0, start), '') || conflicting(text.slice(start + block.length), `${tools}.${codexTools[2]}`)
    ? 'conflict' : 'present';
}

const exec = promisify(execFile);
const codexBinary = () => process.platform === 'win32' ? 'codex.exe' : 'codex';
const codex = (args: string[]) => exec(codexBinary(), args);

async function codexServer(server: ExtensionServer) {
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

async function codexConfig(home: string) {
  const configured = process.env.CODEX_HOME;
  const root = configured ? resolve(configured) : join(await realpath(home), '.codex');
  const actual = await realpath(root).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return root;
    throw error;
  });
  if (actual !== root) throw new UserError('The client configuration contains a symbolic link.');
  return { path: join(root, 'config.toml'), root };
}

async function connectCodex(command: string, args: string[], home: string, server: ExtensionServer) {
  const review = () => new UserError('Review the existing bleib client configuration first.');
  const { path, root } = await codexConfig(home);
  const original = await snapshot(path, root);
  const state = codexToolSettings(original.bytes?.toString('utf8') ?? '', server);
  if (state === 'conflict') throw review();
  const existing = await codexServer(server);
  if (existing) {
    if (!sameTransport(existing, command, args)) throw review();
  } else {
    try { await codex(['mcp', 'add', server, '--', command, ...args]); }
    catch { throw new UserError('Codex could not save the MCP server; install Codex CLI and try again.'); }
  }
  if (state === 'present') return;
  const added = await snapshot(path, root);
  const text = added.bytes?.toString('utf8') ?? '';
  if (codexToolSettings(text, server) !== 'absent') throw review();
  const separator = text ? (text.endsWith('\n') ? '\n' : '\n\n') : '';
  const after = Buffer.concat([added.bytes ?? Buffer.alloc(0), Buffer.from(separator + codexApprovalBlock(server))]);
  await writeConfig(path, root, added.digest, after);
  if (sameTransport(await codexServer(server), command, args)) return;
  if (original.bytes) await writeConfig(path, root, sha256(after), original.bytes);
  else {
    if ((await snapshot(path, root)).digest !== sha256(after)) throw new UserError('The client configuration changed before saving.');
    await rm(path);
  }
  throw new UserError('Codex could not load the bleib settings, so bleib restored your Codex configuration.');
}

export async function writeExtensionClient(client: McpClient, command: string, args: string[], root = homedir(),
  extensionServer: ExtensionServer = 'bleib-extension') {
  if (client === 'codex') return connectCodex(command, args, root, extensionServer);
  const home = await realpath(root);
  const { path, root: configRoot } = await extensionClientConfig(client, home);
  const current = await snapshot(path, configRoot);
  const entry = { command, args, ...(client === 'claude-code' && { type: 'stdio' }) };
  const source = JSON.stringify({ mcpServers: { [extensionServer]: entry } });
  const before = current.bytes?.toString('utf8') ?? '';
  const after = merged(client, before, source, extensionServer);
  if (before !== after) await writeConfig(path, configRoot, current.digest, after);
}

async function extensionClientConfig(client: Exclude<McpClient, 'codex'>, home: string) {
  if (client === 'claude-desktop' && process.platform === 'win32') {
    const appData = process.env.APPDATA ?? join(home, 'AppData', 'Roaming');
    return { path: join(appData, 'Claude', 'claude_desktop_config.json'), root: home };
  }
  if (client === 'gemini') return { path: join(home, '.gemini', 'settings.json'), root: home };
  return clientConfig(client, home);
}

export async function removeClaudeCodeClient(home: string, server: ExtensionServer, args: string[]) {
  const { path, root } = await clientConfig('claude-code', await realpath(home));
  return updateClientJson(root, relative(root, path), settings => {
    const entries = settings.mcpServers;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return false;
    const servers = entries as Record<string, unknown>;
    const entry = servers[server] as { type?: unknown; command?: unknown; args?: unknown } | undefined;
    if (entry?.type !== 'stdio' || typeof entry.command !== 'string' || !isAbsolute(entry.command) ||
        JSON.stringify(entry.args) !== JSON.stringify(args)) return false;
    delete servers[server];
    return true;
  });
}

export async function removeCodexClient(home: string, server: ExtensionServer, args: string[]) {
  const current = await codexServer(server);
  const command = current?.transport?.command;
  if (typeof command !== 'string' || !isAbsolute(command) || JSON.stringify(current?.transport?.args) !== JSON.stringify(args)) return false;
  const { path, root } = await codexConfig(home);
  const before = await snapshot(path, root);
  const text = before.bytes?.toString('utf8') ?? '';
  if (before.bytes && codexToolSettings(text, server) === 'present') {
    const bytes = before.bytes;
    const block = Buffer.from(codexApprovalBlock(server));
    let start = bytes.indexOf(block);
    while (start > 0 && bytes[start - 1] !== 0x0a) start = bytes.indexOf(block, start + 1);
    // Also drop the blank line bleib put in front of the block.
    const from = start >= 2 && bytes[start - 2] === 0x0a ? start - 1 : start;
    await writeConfig(path, root, before.digest, Buffer.concat([bytes.subarray(0, from), bytes.subarray(start + block.length)]));
  }
  try { await codex(['mcp', 'remove', server]); }
  catch { throw new UserError('Codex could not remove the bleib connector.'); }
  if (await codexServer(server)) throw new UserError('Codex still lists the bleib connector.');
  return true;
}
