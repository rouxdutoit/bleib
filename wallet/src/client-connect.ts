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

async function writeConfig(path: string, root: string, digest: string, after: string) {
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

type ExtensionServer = 'bleib-extension' | 'bleib-edge';

export async function writeExtensionClient(client: McpClient, command: string, args: string[], root = homedir(),
  extensionServer: ExtensionServer = 'bleib-extension') {
  if (client === 'codex') {
    const exec = promisify(execFile);
    const binary = process.platform === 'win32' ? 'codex.exe' : 'codex';
    const existing = await exec(binary, ['mcp', 'get', extensionServer, '--json']).catch(() => undefined);
    if (existing) {
      const current = JSON.parse(existing.stdout) as { transport?: { command: string; args: string[] } };
      if (current.transport?.command === command && JSON.stringify(current.transport.args) === JSON.stringify(args)) return;
      throw new UserError('Review the existing bleib client configuration first.');
    }
    try { await exec(binary, ['mcp', 'add', extensionServer, '--', command, ...args]); }
    catch { throw new UserError('Codex could not save the MCP server; install Codex CLI and try again.'); }
    return;
  }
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
