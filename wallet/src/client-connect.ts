import { lstat, readFile, mkdir, open, rename, rm, realpath } from 'node:fs/promises';
import { dirname, join, resolve, relative, delimiter } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { parseDocument } from 'yaml';
import { clientName, clients, setupSnippet } from './setup.js';
import { sha256, UserError } from './domain.js';

const names = { 'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code', cursor: 'Cursor', openclaw: 'OpenClaw', hermes: 'Hermes' };

async function configFile(client: ReturnType<typeof clientName>, root: string) {
  const { location } = setupSnippet(client, '', '', '', '', '');
  return resolve(root, location.replace(/^~\//, ''));
}

async function snapshot(path: string, root: string) {
  const parts = relative(root, path).split('/');
  if (parts.includes('..')) throw new UserError('The client configuration must be in your home directory.');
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
    const path = await configFile(client, root);
    const directory = client === 'claude-code' ? join(root, '.claude') : dirname(path);
    const command = client === 'claude-code' ? 'claude' : client === 'claude-desktop' ? '' : client;
    const binary = command && (await Promise.all(executablePaths.filter(Boolean).map(folder =>
      lstat(join(folder, command)).then(info => info.isFile() || info.isSymbolicLink(), () => false)))).some(Boolean);
    const app = process.platform === 'darwin' && ['claude-desktop', 'cursor'].includes(client) &&
      await lstat(`/Applications/${client === 'cursor' ? 'Cursor' : 'Claude'}.app`).then(info => info.isDirectory(), () => false);
    const exists = binary || app || await lstat(path).then(() => true, () => false) ||
      await lstat(directory).then(info => info.isDirectory(), () => false);
    if (!exists) continue;
    const current = await snapshot(path, root);
    detected.push({ client, name: names[client], path, digest: current.digest });
  }
  return detected;
}

function merged(client: ReturnType<typeof clientName>, before: string, snippet: string) {
  const route = client === 'openclaw' ? ['mcp', 'servers', 'bleib'] : [client === 'hermes' ? 'mcp_servers' : 'mcpServers', 'bleib'];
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
  if (Object.hasOwn(target, 'bleib')) throw new UserError('Review the existing bleib client configuration first.');
  target.bleib = value.bleib;
  return JSON.stringify(document, null, 2) + '\n';
}

export async function writeClientConnection(client: ReturnType<typeof clientName>, digest: string, settings: {
  home: string; origin: string; credential: string; executable: string; cli: string;
}, root = homedir()) {
  const path = await configFile(client, root);
  const before = await snapshot(path, root);
  if (before.digest !== digest) throw new UserError('The client configuration changed while you were reviewing it.');
  const snippet = setupSnippet(client, settings.home, settings.origin, settings.credential, settings.executable, settings.cli).snippet;
  const after = merged(client, before.bytes?.toString('utf8') ?? '', snippet);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  if ((await realpath(dirname(path))) !== root && !(await realpath(dirname(path))).startsWith(root + '/')) throw new UserError('The client configuration directory changed.');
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
    const directory = await open(dirname(path), 'r');
    try { await directory.sync(); } finally { await directory.close(); }
  } finally {
    await lock.close();
    await rm(path + '.bleib-lock', { force: true });
    await rm(temp, { force: true });
  }
}
