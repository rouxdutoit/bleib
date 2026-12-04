import { stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { stringify } from 'yaml';
import { UserError } from './domain.js';

export const clients = ['claude-desktop', 'claude-code', 'openclaw', 'hermes', 'cursor'] as const;
type Client = (typeof clients)[number];

const locations: Record<Exclude<Client, 'claude-code'>, string> = {
  'claude-desktop': process.platform === 'darwin' ? '~/Library/Application Support/Claude/claude_desktop_config.json'
    : process.platform === 'win32' ? '%APPDATA%\\Claude\\claude_desktop_config.json'
      : '~/.config/Claude/claude_desktop_config.json',
  openclaw: '~/.openclaw/openclaw.json',
  hermes: '~/.hermes/config.yaml',
  cursor: '~/.cursor/mcp.json',
};

export function clientName(input: string | undefined): Client {
  const client = clients.find(name => name === input);
  if (!client) throw new UserError(`Choose a client: ${clients.join(', ')}.`);
  return client;
}

export function claudeCodeConfigOverride() {
  const directory = process.env.CLAUDE_CONFIG_DIR;
  // A nonempty override is required to select a directory outside the home.
  return directory ? resolve(directory) : undefined;
}

export async function clientConfigLocation(client: Client, home: string) {
  if (client !== 'claude-code') return locations[client];
  const override = claudeCodeConfigOverride();
  const config = resolve(override ?? join(home, '.claude'), '.config.json');
  // Claude Code 2.1.334 prefers the relocated file once it exists.
  try {
    await stat(config);
    return config;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
  }
  return override ? join(override, '.claude.json') : '~/.claude.json';
}

export function setupSnippet(client: Client, home: string, credential: string, executable: string, cli: string) {
  const stdio = { command: executable, args: [cli, 'mcp'], env: { BLEIB_HOME: home, BLEIB_AGENT_TOKEN: credential } };
  let snippet;
  if (client === 'openclaw') {
    snippet = JSON.stringify({ mcp: { servers: { bleib: {
      ...stdio, transport: 'stdio',
    } } } }, null, 2);
  } else if (client === 'hermes') {
    snippet = stringify({ mcp_servers: { bleib: stdio } });
  } else {
    snippet = JSON.stringify({
      mcpServers: { bleib: client === 'claude-desktop' ? stdio : { type: 'stdio', ...stdio } },
    }, null, 2);
  }
  return snippet.trimEnd();
}
