import { lstat, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { appSettingsFile, bleibEntryCommand, codexConnectorEntries, readAppSettings, type ExtensionServer } from './client-connect.js';
import { callOwner } from './daemon.js';
import { OldTestFormatError } from './age.js';
import { parseEnvelope } from './crypto.js';
import { checkConnectionKey, connectorArgs, hostRegistration, ownManifest } from './mcp-install.js';
import { mcpClients, mcpHost, type McpBrowser, type McpClient } from './mcp-protocol.js';
import { isOwnPromptHook } from './prompt-hooks.js';
import { shownPath } from './shown-path.js';
import { initialized } from './store.js';

// bleib doctor only looks: lstat, stat, readFile, realpath and one status question to a running bleib serve.
// It never writes, never makes a folder and never starts a program, Codex included.

const ok = 'OK      ';
const check = 'Check   ';
const none = '—       ';

const browsers = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox' } as const;
const commands: Record<McpClient, string> = { 'claude-desktop': '', 'claude-code': 'claude', codex: 'codex', cursor: 'cursor', gemini: 'gemini' };

const exists = (path: string) => lstat(path).then(() => true, () => false);
const isFile = (path: string) => stat(path).then(info => info.isFile(), () => false);
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// appSettingsFile follows CLAUDE_CONFIG_DIR and CODEX_HOME from process.env, as connect does; env is the same object
// from the CLI and only picks the extra checks here.
type Options = { home: string; version: string; userHome?: string; env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform };

// Whether a Codex hooks.json holds bleib's prompt hook for one of bleib's connector folders.
async function hasCodexHook(path: string, roots: string[]) {
  try {
    const rows = (JSON.parse(await readFile(path, 'utf8')) as { hooks?: Record<string, unknown> })?.hooks?.UserPromptSubmit;
    if (!Array.isArray(rows)) return false;
    return rows.flatMap((row: unknown) => [row, ...(isObject(row) && Array.isArray(row.hooks) ? row.hooks : [])])
      .some(hook => isObject(hook) && roots.some(root => isOwnPromptHook('codex', hook.command, root)));
  } catch {
    return false;
  }
}

// The Edge extension ID in a manifest bleib wrote, for the command that sets it up again.
async function edgeId(files: string[]) {
  for (const file of files) {
    try {
      const origins = (JSON.parse(await readFile(file, 'utf8')) as { allowed_origins?: unknown }).allowed_origins;
      const id = Array.isArray(origins) ? /^chrome-extension:\/\/([a-p]{32})\/$/u.exec(String(origins[0]))?.[1] : undefined;
      if (id) return id;
    } catch { /* a different registration may still hold the ID */ }
  }
}

async function reachable(file: string) {
  try {
    const manifest = JSON.parse(await readFile(file, 'utf8')) as { name?: unknown; path?: unknown };
    return manifest.name === mcpHost && typeof manifest.path === 'string' && isAbsolute(manifest.path) && await isFile(manifest.path);
  } catch {
    return false;
  }
}

export async function runDoctor({ home, version, userHome = homedir(), env = process.env, platform = process.platform }: Options) {
  const lines = [`bleib ${version} · Node.js ${process.versions.node}`];
  const shown = (path: string) => shownPath(path, userHome);

  // The wallet. In the pilot the browser keeps it, so no wallet here isn't a fault.
  let walletReady = await initialized(home).catch(() => false);
  if (walletReady) {
    try {
      parseEnvelope(await readFile(join(home, 'identity.json'), 'utf8'));
      lines.push(`${ok}Your bleib is set up in ${shown(home)}.`);
    } catch (error) {
      walletReady = false;
      lines.push(error instanceof OldTestFormatError ? `${check}${error.message}`
        : `${check}bleib can’t read the wallet in ${shown(home)}; check the wallet files, as no single command can repair them.`);
    }
  } else {
    lines.push(`${none}There’s no bleib in ${shown(home)}. If yours is in another folder, add --home <folder>.`);
  }
  if (walletReady) {
    let status: string | undefined;
    try {
      // owner-status writes nothing from this process and doesn't reset the idle timer, though bleib serve may run
      // its own lock-on-expiry inside the same serial queue while it answers.
      if ((await lstat(join(home, 'owner.sock'))).isSocket()) {
        const answer = await callOwner(home, { action: 'owner-status' }) as { unlocked?: unknown } | null;
        if (typeof answer?.unlocked === 'boolean') status = answer.unlocked ? 'unlocked' : 'locked';
      }
    } catch { /* not running */ }
    lines.push(status ? `${ok}bleib serve is running. Your bleib is ${status}.` : `${none}bleib serve isn’t running.`);
  }

  const roots: Record<ExtensionServer, string> = { 'bleib-extension': join(userHome, '.bleib-mcp'), 'bleib-edge': join(userHome, '.bleib-mcp-edge') };
  const manifests = (browser: McpBrowser) => {
    const registration = hostRegistration(browser, userHome, platform, env.XDG_CONFIG_HOME);
    return 'files' in registration ? registration.files : [];
  };
  const edge = await edgeId(manifests('edge'));
  const repair = (client: McpClient, browser: McpBrowser, extra = '') => {
    if (browser === 'edge' && !edge) return `Find the Edge extension ID in bleib, then run bleib connect ${client} --browser edge${extra} ` +
      'with --extension-id followed by that ID; no single command can fix this before you have it.';
    const flags = browser === 'edge' ? ` --browser edge --extension-id ${edge}` : browser === 'firefox' ? ' --browser firefox' : '';
    return `Run bleib connect ${client}${flags}${extra}.`;
  };
  const paths = (env.PATH ?? '').split(delimiter).filter(Boolean);

  // The apps first, so a browser line can name an app that uses it.
  const appLines: string[] = [];
  const connected: Partial<Record<ExtensionServer, McpClient>> = {};
  for (const client of Object.keys(mcpClients) as McpClient[]) {
    const app = mcpClients[client];
    let settings: Awaited<ReturnType<typeof appSettingsFile>>;
    try {
      settings = await appSettingsFile(client, userHome);
    } catch {
      appLines.push(`${check}bleib can’t read the ${app} settings; first fix them or move them aside, then run bleib connect ${client}. No single command can fix both steps.`);
      continue;
    }
    const folder = client === 'claude-code' ? (env.CLAUDE_CONFIG_DIR ? resolve(env.CLAUDE_CONFIG_DIR) : join(userHome, '.claude'))
      : dirname(settings.path);
    const command = commands[client];
    const installed = await exists(settings.path) || await stat(folder).then(info => info.isDirectory(), () => false) ||
      (command !== '' && (await Promise.all(paths.map(path => exists(join(path, command))))).some(Boolean));
    if (!installed) {
      appLines.push(`${none}${app} isn’t installed.`);
      continue;
    }
    const found: string[] = [];
    let text: string | undefined;
    const entries: Partial<Record<ExtensionServer, string>> = {};
    try {
      text = await readAppSettings(settings.path, settings.root);
      for (const server of Object.keys(roots) as ExtensionServer[]) {
        if (text === undefined) continue;
        // Codex rewrites its file in its own spelling, so any table that starts this connector counts there.
        const codex = client === 'codex' ? codexConnectorEntries(text, roots[server]) : [];
        const entry = client === 'codex'
          ? (codex.length ? codex.find(found => found.command)?.command ?? '' : undefined)
          : bleibEntryCommand(client, text, server, connectorArgs(roots[server], client));
        if (entry !== undefined) entries[server] = entry;
      }
    } catch {
      appLines.push(`${check}bleib can’t read ${settings.file}; first fix it or move it aside, then run bleib connect ${client}. No single command can fix both steps.`);
      continue;
    }
    for (const server of Object.keys(entries) as ExtensionServer[]) {
      connected[server] ??= client;
      const forEdge = server === 'bleib-edge';
      const browser = forEdge ? 'edge' : 'chrome';
      const connector = join(roots[server], 'connector.cjs');
      if (!await isFile(entries[server]!)) {
        found.push(`${check}${app} uses a Node.js that’s no longer installed. ${repair(client, browser)}`);
      } else if (!await isFile(connector)) {
        found.push(`${check}${app} can’t reach bleib, because ${shown(connector)} is gone. ${repair(client, browser)}`);
      } else {
        const keyPath = join(roots[server], client + '.key');
        const key = await checkConnectionKey(keyPath).then(value => value === undefined ? 'missing' : 'ready', () => 'invalid');
        if (key !== 'ready') {
          const extra = key === 'invalid' ? ' --rotate-key' : '';
          found.push(`${check}${app} can’t use its connection key at ${shown(keyPath)}; it is ${key === 'missing' ? 'missing' : 'unreadable or invalid'}. ` +
            `${repair(client, browser, extra)} Then reconnect ${app} in bleib with the new code.`);
        } else {
          found.push(`${ok}${app} is connected${forEdge ? ' for Edge' : ''} (${settings.file}).`);
        }
      }
    }
    // Claude Code reads CLAUDE_CONFIG_DIR, so an entry in the default place doesn't count there.
    const override = env.CLAUDE_CONFIG_DIR;
    if (client === 'claude-code' && override && !found.length) {
      const relocated = join(userHome, '.claude', '.config.json');
      const fallback = await exists(relocated) ? relocated : join(userHome, '.claude.json');
      try {
        const other = await readAppSettings(fallback, userHome);
        const elsewhere = other !== undefined && (Object.keys(roots) as ExtensionServer[])
          .some(server => bleibEntryCommand(client, other, server, connectorArgs(roots[server], client)) !== undefined);
        if (elsewhere) {
          found.push(`${check}Claude Code’s bleib entry is in ${shown(fallback)}, but CLAUDE_CONFIG_DIR points to ` +
            `${shown(resolve(override))}. Run bleib connect claude-code to add it there.`);
        }
      } catch { /* the default file isn't readable, so there is nothing to point to */ }
    }
    // Codex reads its prompt hook from CODEX_HOME, so one in ~/.codex does nothing.
    if (client === 'codex' && Object.keys(entries).length && env.CODEX_HOME) {
      const codexHome = resolve(env.CODEX_HOME);
      const fallback = join(userHome, '.codex');
      if (codexHome !== fallback && await hasCodexHook(join(fallback, 'hooks.json'), Object.values(roots)) &&
          !await hasCodexHook(join(codexHome, 'hooks.json'), Object.values(roots))) {
        found.push(`${check}The Codex prompt hook is in ~/.codex, but Codex reads ${shown(codexHome)}. ` +
          'Run bleib connect codex --learn-rules to add it there.');
      }
    }
    appLines.push(...(found.length ? found : [`${none}${app} isn’t connected to bleib.`]));
  }

  // The browsers: Windows keeps the connection in the registry, which doctor doesn't read.
  if (platform !== 'win32') {
    for (const browser of Object.keys(browsers) as McpBrowser[]) {
      const name = browsers[browser];
      const present = [];
      for (const file of manifests(browser)) if (await exists(file)) present.push(file);
      if (!present.length) {
        // An app connected through this browser can't reach bleib without its registration. Chrome and Firefox
        // share one connector, so either one's registration serves the app.
        const server: ExtensionServer = browser === 'edge' ? 'bleib-edge' : 'bleib-extension';
        const user = browser === 'firefox' ? undefined : connected[server];
        const shared = browser === 'chrome' && (await Promise.all(manifests('firefox').map(exists))).some(Boolean);
        lines.push(user && !shared
          ? `${check}${name} has no bleib connection, but ${mcpClients[user]} uses it. ` +
            `${repair(user, browser)}`
          : `${none}${name} has no bleib connection.`);
        continue;
      }
      let broken: string | undefined;
      for (const file of present) if (!broken && !await reachable(file)) broken = file;
      if (!broken) {
        lines.push(`${ok}${name} can reach bleib.`);
        continue;
      }
      const server: ExtensionServer = browser === 'edge' ? 'bleib-edge' : 'bleib-extension';
      const app = connected[server];
      const own = await ownManifest(broken, roots[server], browser);
      const hint = !own ? 'Inspect this registration first; no single command can safely repair it.'
        : app ? repair(app, browser)
          : 'Disconnect any remaining apps first, then run bleib uninstall to remove the unused registration.';
      lines.push(`${check}${name} can’t reach bleib because its registration ${shown(broken)} is broken. ${hint}`);
    }
  }
  lines.push(...appLines);
  return { lines, needsCheck: lines.some(line => line.startsWith(check)) };
}
