import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { planExtensionClient, removeClaudeCodeClient, removeCodexClient } from './client-connect.js';
import { UserError } from './domain.js';
import { connectorHome, privateConnector } from './mcp-endpoint.js';
import { codingClient, mcpClients, mcpClientSchema, mcpHost, pilotChromeId, type McpBrowser, type McpClient } from './mcp-protocol.js';
import { planPromptHook } from './prompt-hooks.js';

const firefoxId = 'bleib@bleib.dev';
const exec = promisify(execFile);

const windowsVendors = { chrome: 'Google\\Chrome', edge: 'Microsoft\\Edge', firefox: 'Mozilla' } as const;

type HostRegistration = { key: string } | { files: string[] };

export function hostRegistration(browser: McpBrowser, home: string, platform: NodeJS.Platform,
  configHome?: string, profile?: string): HostRegistration {
  if (platform === 'win32') return { key: `HKCU\\Software\\${windowsVendors[browser]}\\NativeMessagingHosts\\${mcpHost}` };
  const file = mcpHost + '.json';
  if (profile) return { files: [join(resolve(profile), 'NativeMessagingHosts', file)] };
  const mac = platform === 'darwin';
  const config = mac ? join(home, 'Library', 'Application Support')
    : resolve(configHome || join(home, '.config'));
  if (browser === 'firefox') {
    const directory = mac ? join(config, 'Mozilla', 'NativeMessagingHosts') : join(home, '.mozilla', 'native-messaging-hosts');
    return { files: [join(directory, file)] };
  }
  const paths = browser === 'edge' ? [mac ? 'Microsoft Edge' : 'microsoft-edge'] :
    mac ? ['Google/Chrome', 'Google/ChromeForTesting', 'Chromium'] : ['google-chrome', 'google-chrome-for-testing', 'chromium'];
  return { files: paths.map(path => join(config, path, 'NativeMessagingHosts', file)) };
}

async function replaceFile(path: string, content: Uint8Array | string, mode: number) {
  const temp = path + '.' + randomUUID();
  try {
    await writeFile(temp, content, { flag: 'wx', mode });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

function launcher(command: string[], windows: boolean) {
  if (windows) {
    if (command.some(value => /["%!^\r\n]/u.test(value))) throw new UserError('Choose an installation path supported by Windows command files.');
    return `@echo off\r\n${command.map(value => '"' + value + '"').join(' ')} %*\r\n`;
  }
  return '#!/bin/sh\nexec ' + command.map(value => "'" + value.replaceAll("'", "'\\''") + "'").join(' ') + ' "$@"\n';
}

async function registerHost(root: string, runtime: string, browser: McpBrowser, id: string, home: string, profile?: string) {
  const registration = hostRegistration(browser, home, process.platform, process.env.XDG_CONFIG_HOME, profile);
  const windows = 'key' in registration;
  const caller = browser === 'firefox' ? id : `chrome-extension://${id}/`;
  const path = join(root, browser + (windows ? '.cmd' : '-host'));
  const manifest = JSON.stringify({
    name: mcpHost, description: 'Connect bleib to local AI apps', path, type: 'stdio',
    ...(browser === 'firefox' ? { allowed_extensions: [caller] } : { allowed_origins: [caller] }),
  }, null, 2) + '\n';
  await replaceFile(path, launcher([process.execPath, runtime, 'host', root, caller, '--managed-home', home], windows), 0o700);
  if (windows) {
    const file = join(root, browser + '.json');
    await replaceFile(file, manifest, 0o600);
    await exec('reg.exe', ['ADD', registration.key, '/ve', '/t', 'REG_SZ', '/d', file, '/f']);
    return;
  }
  for (const file of registration.files) {
    await mkdir(dirname(file), { recursive: true });
    await replaceFile(file, manifest, 0o600);
  }
}

// The app's connection key; replaced says a key from an earlier connect gave way to a new one.
async function connectionKey(path: string, rotate: boolean) {
  const key = randomBytes(32).toString('base64url');
  const earlier = rotate ? await readFile(path, 'utf8').catch(() => undefined) : undefined;
  if (rotate) await replaceFile(path, key, 0o600);
  else {
    try { await writeFile(path, key, { flag: 'wx', mode: 0o600 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size !== 43 || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new UserError('The connection key file must be private.');
  }
  const stored = await readFile(path, 'utf8');
  if (!/^[A-Za-z0-9_-]{43}$/u.test(stored)) throw new UserError('The connection key is invalid.');
  return { key: stored, replaced: earlier !== undefined && earlier !== stored };
}

function mcpBrowser(browser = 'chrome'): McpBrowser {
  if (browser === 'chrome' || browser === 'edge' || browser === 'firefox') return browser;
  throw new UserError('Choose Chrome, Edge or Firefox.');
}

function extensionServer(browser: McpBrowser) {
  return browser === 'edge' ? 'bleib-edge' : 'bleib-extension';
}

function connectorArgs(root: string, client: McpClient) {
  return [join(root, 'connector.cjs'), 'stdio', root, client];
}

export async function disconnectMcp(clientInput: string | undefined, browserInput?: string, home = homedir()) {
  if (clientInput !== 'claude-code' && clientInput !== 'codex') {
    throw new UserError('Usage: bleib disconnect claude-code|codex [--browser chrome|edge|firefox]');
  }
  const browser = mcpBrowser(browserInput);
  const args = connectorArgs(connectorHome(browser), clientInput);
  if (clientInput === 'codex') return removeCodexClient(home, extensionServer(browser), args);
  return removeClaudeCodeClient(home, extensionServer(browser), args);
}

export async function installMcp(clientInput: string, options: {
  browser?: string; extensionId?: string; profile?: string; rotate?: boolean; learnRules?: boolean;
} = {}, home = homedir(), connector?: string) {
  const parsed = mcpClientSchema.safeParse(clientInput);
  if (!parsed.success) throw new UserError('Choose claude-desktop, claude-code, codex, cursor or gemini.');
  const client = parsed.data;
  const coding = codingClient.safeParse(client);
  if (options.learnRules && !coding.success) {
    throw new UserError(`${mcpClients[client]} can’t notice repeated working rules, so leave out --learn-rules.`);
  }
  const hook = options.learnRules ? coding.data : undefined;
  const browser = mcpBrowser(options.browser);
  const id = options.extensionId ?? { chrome: pilotChromeId, firefox: firefoxId, edge: undefined }[browser];
  if (browser === 'edge' && id === undefined) {
    throw new UserError('Enter the Edge extension ID with --extension-id.');
  }
  if (!id || (browser === 'firefox' ? id !== firefoxId : !/^[a-p]{32}$/u.test(id))) {
    throw new UserError('Enter the extension ID shown by the browser.');
  }
  if (options.profile && (browser === 'firefox' || process.platform === 'win32')) {
    throw new UserError('A custom browser directory is available for Chrome and Edge on Linux and macOS.');
  }
  const root = connector ?? connectorHome(browser);
  const runtime = join(root, 'connector.cjs');
  const planApp = () => planExtensionClient(client, process.execPath, connectorArgs(root, client), home, extensionServer(browser));
  // First read and check the app's files, writing nothing, so a refusal leaves them as they were.
  let app = await planApp();
  const promptHook = hook ? await planPromptHook(hook, home, runtime, root) : undefined;
  // Then bleib's own files: the connector, the native host and the connection key.
  await privateConnector(root);
  await replaceFile(runtime, await readFile(new URL('./mcp-runtime.cjs', import.meta.url)), 0o600);
  await registerHost(root, runtime, browser, id, home, options.profile);
  const { key, replaced } = await connectionKey(join(root, client + '.key'), options.rotate === true);
  // The app's files last. If its settings can't be saved, the prompt hook goes back to how it was.
  await promptHook?.write();
  try {
    // Gemini keeps its hooks and its servers in one file, so the settings are read again after the hook.
    if (promptHook) app = await planApp();
    await app.write();
  } catch (error) {
    await promptHook?.restore().catch(() => undefined);
    throw error;
  }
  const change = { status: app.status, file: app.file };
  return { client, code: `bleib:${client}:${key}`, change, replacedKey: replaced };
}
