import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { appSettingsFile, bleibEntryCommand, codexCuttable, codexHome, codexState, connectorUsers, planExtensionClient,
  planExtensionRemoval, readAppSettings, realHome, removeCodexClient, unreadableFile, type ExtensionServer } from './client-connect.js';
import { UserError } from './domain.js';
import { connectorHome, privateConnector } from './mcp-endpoint.js';
import { codingClient, mcpClients, mcpClientSchema, mcpHost, pilotChromeId, type McpBrowser, type McpClient } from './mcp-protocol.js';
import { cutPromptHooks, hasPromptHook, planPromptHook, planPromptHookRemoval, promptHookFile } from './prompt-hooks.js';
import { planRuleBlockRemoval, ruleFilePath } from './rules-file.js';
import { shownPath } from './shown-path.js';
import { applySkillPlan, planSkillFolder, skillFolderPath } from './skill-folder.js';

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

const hostDescription = 'Connect bleib to local AI apps';

async function registerHost(root: string, runtime: string, browser: McpBrowser, id: string, home: string, profile?: string) {
  const registration = hostRegistration(browser, home, process.platform, process.env.XDG_CONFIG_HOME, profile);
  const windows = 'key' in registration;
  const caller = browser === 'firefox' ? id : `chrome-extension://${id}/`;
  const path = join(root, browser + (windows ? '.cmd' : '-host'));
  const manifest = JSON.stringify({
    name: mcpHost, description: hostDescription, path, type: 'stdio',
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

// Checks an existing connection key without changing it: a private regular file of the user's with a valid key.
// A missing key passes, and undefined comes back.
export async function checkConnectionKey(path: string) {
  const stat = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!stat) return undefined;
  if (!stat.isFile() || stat.size !== 43 || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new UserError(`The connection key file ${shownPath(path)} isn’t private, so run this command again with --rotate-key to replace it.`);
  }
  const stored = await readFile(path, 'utf8');
  if (!/^[A-Za-z0-9_-]{43}$/u.test(stored)) {
    throw new UserError(`The connection key in ${shownPath(path)} is invalid, so run this command again with --rotate-key to replace it.`);
  }
  return stored;
}

// The app's connection key; replaced says a key from an earlier connect gave way to a new one, created that this
// connect made the first one.
async function connectionKey(path: string, rotate: boolean) {
  const key = randomBytes(32).toString('base64url');
  // Only a regular file's key was ever bleib's; a link is replaced itself, never followed.
  const earlier = rotate && (await lstat(path).catch(() => undefined))?.isFile() ? await readFile(path, 'utf8').catch(() => undefined) : undefined;
  let created = rotate;
  if (rotate) await replaceFile(path, key, 0o600);
  else {
    try {
      await writeFile(path, key, { flag: 'wx', mode: 0o600 });
      created = true;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  const stored = await checkConnectionKey(path);
  if (stored === undefined) throw new UserError(`The connection key file ${shownPath(path)} is missing, so run this command again.`);
  return { key: stored, replaced: earlier !== undefined && earlier !== stored, created };
}

function mcpBrowser(browser = 'chrome'): McpBrowser {
  if (browser === 'chrome' || browser === 'edge' || browser === 'firefox') return browser;
  throw new UserError('Choose Chrome, Edge or Firefox.');
}

export function extensionServer(browser: McpBrowser) {
  return browser === 'edge' ? 'bleib-edge' : 'bleib-extension';
}

export function connectorArgs(root: string, client: McpClient) {
  return [join(root, 'connector.cjs'), 'stdio', root, client];
}

export type DisconnectResult = {
  client: McpClient; file: string; entry: boolean; hook: boolean; hookFile?: string; key: boolean; rules: string[]; skill: boolean;
};

// Whether the app still has bleib's entry for the other browser's connector, so its shared rules stay.
async function otherConnection(client: McpClient, browser: McpBrowser, home: string) {
  const other: McpBrowser = browser === 'edge' ? 'chrome' : 'edge';
  try {
    const settings = await appSettingsFile(client, home);
    const text = await readAppSettings(settings.path, settings.root);
    return text !== undefined && bleibEntryCommand(client, text, extensionServer(other), connectorArgs(connectorHome(other), client)) !== undefined;
  } catch {
    return false;
  }
}

// bleib's managed rule block and bleib-rules skill for a coding app, read and planned, nothing written yet.
async function planRuleRemoval(client: McpClient, home: string) {
  const coding = codingClient.safeParse(client);
  if (!coding.success) return { rules: [], skill: undefined };
  const real = await realHome(home);
  const paths = [ruleFilePath(coding.data, real)];
  // The rules sync writes ~/.codex/AGENTS.md, and Codex itself reads AGENTS.md in CODEX_HOME.
  if (coding.data === 'codex') paths.unshift(join(await codexHome(home), 'AGENTS.md'));
  const rules = [];
  for (const path of new Set(paths)) {
    const plan = await planRuleBlockRemoval(path, shownPath(path, real));
    if (plan) rules.push(plan);
  }
  const folder = skillFolderPath(coding.data, real);
  // A bleib-rules skill bleib didn't write isn't bleib's to remove.
  const skill = folder ? await planSkillFolder(folder, undefined).catch(() => undefined) : undefined;
  return { rules, skill };
}

// Whether this app still starts bleib's connector from this folder: an entry in its settings, in the active place or
// the default one for Claude Code and Codex, or bleib's prompt hook. Anything unreadable counts as still used.
async function connectorStillUsed(client: McpClient, home: string, root: string) {
  const coding = codingClient.safeParse(client);
  try {
    if (coding.success && await hasPromptHook(coding.data, home, root)) return true;
    const places = [await appSettingsFile(client, home)];
    const real = await realHome(home);
    if (client === 'claude-code') {
      for (const path of [join(real, '.claude', '.config.json'), join(real, '.claude.json')]) places.push({ path, root: real, file: path });
    }
    if (client === 'codex') places.push({ path: join(real, '.codex', 'config.toml'), root: real, file: '' });
    for (const place of places) {
      // A missing file reads as undefined; one that can't be read throws, and counts as still used below.
      const text = await readAppSettings(place.path, place.root);
      if (text !== undefined && connectorUsers(client, text, root).length) return true;
    }
    return false;
  } catch {
    return true;
  }
}

// Takes out exactly what connect put in the app: bleib's entry, the prompt hook --learn-rules added and the app's key.
export async function disconnectMcp(clientInput: string | undefined, browserInput?: string, home = homedir(),
  connector?: string): Promise<DisconnectResult> {
  const parsed = mcpClientSchema.safeParse(clientInput);
  if (!parsed.success) throw new UserError('Choose claude-desktop, claude-code, codex, cursor or gemini.');
  const client = parsed.data;
  const browser = mcpBrowser(browserInput);
  const root = connector ?? connectorHome(browser);
  const server = extensionServer(browser);
  const args = connectorArgs(root, client);
  // Read everything first, so a file bleib can't read stops disconnect before anything changes.
  const hook = client === 'claude-desktop' || client === 'gemini' ? undefined : await planPromptHookRemoval(client, home, root);
  // The rule block and skill serve every browser's connection to the app, so they stay while another one is left.
  const shared = await otherConnection(client, browser, home) ? { rules: [], skill: undefined } : await planRuleRemoval(client, home);
  let file: string;
  let entry: boolean;
  let hookRemoved = false;
  if (client === 'codex') {
    // Codex writes and checks its own file, so the hook follows once Codex has let bleib go.
    ({ file, removed: entry } = await removeCodexClient(home, server, args));
    await hook?.plan?.write();
  } else {
    const removal = await planExtensionRemoval(client, server, args, home,
      client === 'gemini' ? text => cutPromptHooks('gemini', text, root) : undefined);
    file = removal.file;
    entry = removal.entry;
    hookRemoved = removal.also;
    await removal.plan?.write();
    try {
      await hook?.plan?.write();
    } catch (error) {
      await removal.plan?.restore().catch(() => undefined);
      throw error;
    }
  }
  if (hook?.plan) hookRemoved = true;
  // The key only opens bleib for this app's entry or hook, so it goes once this run took one out and none is left.
  // A run that found nothing keeps it: the entry may sit in another CLAUDE_CONFIG_DIR or CODEX_HOME, where it still
  // works. It is removed before the rule files, so a failure there can't leave it behind. Never through a link.
  let key = false;
  if ((entry || hookRemoved) && !await connectorStillUsed(client, home, root)) {
    const path = join(root, client + '.key');
    const info = await lstat(path).catch(() => undefined);
    if (info?.isFile()) {
      await rm(path, { force: true });
      key = true;
    }
  }
  for (const rule of shared.rules) await rule.apply();
  if (shared.skill) await applySkillPlan(shared.skill);
  const hookFile = client === 'gemini' ? file : hook?.file;
  return { client, file, entry, hook: hookRemoved, ...(hookRemoved && hookFile && { hookFile }), key,
    rules: shared.rules.map(rule => rule.file), skill: Boolean(shared.skill) };
}

export type CodexLeftover = { reason: 'missing' | 'broken'; server: string; file: string; hookFile?: string };
export type UninstallResult = { removed: string[]; registry: boolean; leftovers?: CodexLeftover[] };

// A manifest bleib wrote for this browser: its name, description and launcher in bleib's connector folder.
export async function ownManifest(file: string, root: string, browser: McpBrowser) {
  const info = await lstat(file).catch(() => undefined);
  if (!info?.isFile()) return false;
  try {
    const manifest = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    return manifest.name === mcpHost && manifest.description === hostDescription && manifest.type === 'stdio' &&
      manifest.path === join(root, browser + '-host');
  } catch {
    return false;
  }
}

// Takes bleib's connector folders and its browser registrations off this computer, once no app uses them.
export async function uninstallMcp(home = homedir(), platform: NodeJS.Platform = process.platform): Promise<UninstallResult> {
  const roots: Record<McpBrowser, string> = { chrome: join(home, '.bleib-mcp'), firefox: join(home, '.bleib-mcp'), edge: join(home, '.bleib-mcp-edge') };
  const servers: [ExtensionServer, string, string][] = [['bleib-extension', roots.chrome, ''], ['bleib-edge', roots.edge, ' --browser edge']];
  const left: string[] = [];
  const manual: string[] = [];
  const leftovers: CodexLeftover[] = [];
  const apps = new Set<string>();
  for (const client of Object.keys(mcpClients) as McpClient[]) {
    const settings = await appSettingsFile(client, home);
    const text = await readAppSettings(settings.path, settings.root);
    const coding = codingClient.safeParse(client);
    for (const [server, root, flag] of servers) {
      // Any entry that starts the connector from this folder still needs it, however it is spelled.
      let users: string[];
      try { users = text === undefined ? [] : connectorUsers(client, text, root); }
      catch { throw unreadableFile(settings.file); }
      // A prompt hook left behind would fail on every prompt once the connector is gone.
      const hook = coding.success && await hasPromptHook(coding.data, home, root);
      if (client === 'codex' && users.includes(server)) {
        // disconnect can't take out an entry Codex must remove while Codex is missing or broken, so it stays behind.
        const state = await codexState();
        if (state === 'broken' || (state === 'missing' && !codexCuttable(text!, server, connectorArgs(root, client)))) {
          const hookFile = hook ? shownPath((await promptHookFile('codex', home)).path, home) : undefined;
          leftovers.push({ reason: state, server, file: settings.file, ...(hookFile && { hookFile }) });
          users = users.filter(name => name !== server);
          if (!users.length) continue;
        }
      }
      const others = users.filter(name => name !== server);
      for (const name of others) manual.push(`the “${name}” entry from ${settings.file}`);
      if (users.includes(server) || hook) left.push(`bleib disconnect ${client}${flag}`);
      if (users.length || hook) apps.add(mcpClients[client]);
    }
  }
  if (left.length || manual.length) {
    const list = (items: string[]) => items.length === 1 ? items[0]! : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
    const steps = [...(left.length ? [`run ${list(left)}`] : []), ...(manual.length ? [`remove ${list(manual)}`] : [])].join(' and ');
    throw new UserError(`bleib is still set up in ${list([...apps])}. ${steps[0]!.toUpperCase() + steps.slice(1)} first, then run bleib uninstall again.`);
  }
  const removed: string[] = [];
  let registry = false;
  for (const browser of ['chrome', 'edge', 'firefox'] as const) {
    const registration = hostRegistration(browser, home, platform, process.env.XDG_CONFIG_HOME);
    // TODO: remove bleib's HKCU NativeMessagingHosts keys on Windows; until then the message says to.
    if ('key' in registration) { registry = true; continue; }
    for (const file of registration.files) {
      if (!await ownManifest(file, roots[browser], browser)) continue;
      await rm(file, { force: true });
      removed.push(shownPath(file, home));
    }
  }
  for (const root of new Set(Object.values(roots))) {
    if (!(await lstat(root).catch(() => undefined))?.isDirectory()) continue;
    await rm(root, { recursive: true, force: true });
    removed.push(shownPath(root, home));
  }
  return { removed, registry, ...(leftovers.length && { leftovers }) };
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
  const keyFile = join(root, client + '.key');
  // A new key is made only once the app's settings are saved, so a failed save leaves the earlier connection
  // working instead of a dead one with no code to replace it.
  // Without --rotate-key a key file that isn't right stops connect here; --rotate-key replaces it after the save.
  let kept: Awaited<ReturnType<typeof connectionKey>> | undefined;
  if (options.rotate !== true) kept = await connectionKey(keyFile, false);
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
  // replaceFile is atomic: if the rotation itself fails, the earlier key is still in place.
  const { key, replaced, created } = kept ?? await connectionKey(keyFile, true);
  const change = { status: app.status, file: app.file };
  // Nothing new for bleib: the app's entry and its key were already there, so the CLI keeps the code to itself.
  const alreadyConnected = !created && app.status === 'unchanged';
  return { client, code: `bleib:${client}:${key}`, change, replacedKey: replaced, alreadyConnected, hookAdded: Boolean(promptHook) };
}
