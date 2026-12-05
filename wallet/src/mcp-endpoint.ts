import { randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sha256, UserError } from './domain.js';
import type { McpBrowser } from './mcp-protocol.js';
import { shownPath } from './shown-path.js';

export const connectorHome = (browser?: McpBrowser) => join(homedir(), browser === 'edge' ? '.bleib-mcp-edge' : '.bleib-mcp');
export const endpointId = () => randomBytes(8).toString('hex');
export function socketPath(root: string, id: string) {
  if (!/^[a-f0-9]{16}$/u.test(id)) throw new Error('Invalid socket ID');
  return process.platform === 'win32' ? `\\\\.\\pipe\\bleib-${sha256(root).slice(0, 16)}-${id}` : join(root, id);
}

export async function privateConnector(root: string) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const stat = await lstat(root);
  if (!stat.isDirectory() || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new UserError(`bleib’s connector folder ${shownPath(root)} isn’t private, so make it readable only by you and try again.`);
  }
}

export async function publishEndpoint(root: string, id: string) {
  const temp = join(root, `endpoint-${id}`);
  try {
    await writeFile(temp, id, { flag: 'wx', mode: 0o600 });
    await rename(temp, join(root, 'endpoint'));
  } finally {
    await rm(temp, { force: true });
  }
}

export async function readEndpoint(root: string) {
  const path = join(root, 'endpoint');
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size !== 16) throw new Error('Invalid endpoint');
  return socketPath(root, await readFile(path, 'utf8'));
}
