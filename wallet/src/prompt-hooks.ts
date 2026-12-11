import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { codexHome, planClientCut, planClientJson, realHome, unreadableFile } from './client-connect.js';
import { cutJson, jsonNode, jsonTree } from './json-cut.js';
import { UserError } from './domain.js';
import { extensionRequest } from './mcp-extension-client.js';
import { codingClient, type CodingClient } from './mcp-protocol.js';
import { sha256 } from './primitives.js';
import { ruleCandidate } from './rule-learning.js';
import { shownPath } from './shown-path.js';
import { claudeCodeConfigOverride } from './setup.js';

const clientHooks = {
  'claude-code': ['settings.json', 'UserPromptSubmit', 'session_id'],
  // In Codex's own folder, next to its config.toml.
  codex: ['hooks.json', 'UserPromptSubmit', 'session_id'],
  cursor: ['.cursor/hooks.json', 'beforeSubmitPrompt', 'conversation_id'],
  gemini: ['.gemini/settings.json', 'BeforeAgent', 'session_id'],
} as const;

function shellArgument(value: string) {
  if (process.platform !== 'win32') return "'" + value.replaceAll("'", "'\\''") + "'";
  if (/["%!^\r\n]/u.test(value)) throw new UserError('Choose an installation path supported by Windows command files.');
  return '"' + value + '"';
}

// Claude Code and Codex both read hooks from their selected profile folders.
export async function promptHookFile(client: CodingClient, home: string) {
  const [file] = clientHooks[client];
  const folder = client === 'codex' ? await codexHome(home)
    : client === 'claude-code' ? claudeCodeConfigOverride() ?? join(home, '.claude') : home;
  return { folder, file, path: join(folder, file) };
}

// bleib's hook is "<runtime> prompt-hook <root> <client>" run by whichever Node.js was current when connect ran,
// so a hook with that tail after one quoted absolute path is bleib's, whatever Node.js it names.
function ownHook(command: unknown, tail: string) {
  if (typeof command !== 'string' || !command.endsWith(' ' + tail)) return false;
  const runtime = command.slice(0, -tail.length - 1);
  const path = process.platform === 'win32' ? /^"([^"%!^\r\n]+)"$/u.exec(runtime)?.[1]
    : /^'((?:[^']|'\\'')+)'$/u.exec(runtime)?.[1]?.replaceAll("'\\''", "'");
  return path !== undefined && isAbsolute(path);
}

const hookTail = (client: CodingClient, root: string, runtime: string) =>
  [runtime, 'prompt-hook', root, client].map(shellArgument).join(' ');

// Whether command is bleib's prompt hook for this app and connector folder, run by any Node.js.
export function isOwnPromptHook(client: CodingClient, command: unknown, root: string, runtime = join(root, 'connector.cjs')) {
  return ownHook(command, hookTail(client, root, runtime));
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Decides the hook change without writing it: unchanged, bleib's hook with the current Node.js, or a new hook.
export async function planPromptHook(client: CodingClient, home: string, runtime: string, root: string, executable = process.execPath) {
  const [, event] = clientHooks[client];
  const { folder, file, path } = await promptHookFile(client, home);
  const tail = hookTail(client, root, runtime);
  const command = shellArgument(executable) + ' ' + tail;
  return planClientJson(folder, file, settings => {
    const value = settings.hooks ?? (settings.hooks = {});
    if (!isObject(value)) throw unreadableFile(shownPath(path));
    const rows = value[event] ?? (value[event] = []);
    if (!Array.isArray(rows)) throw unreadableFile(shownPath(path));
    if (client === 'cursor' && settings.version === undefined) settings.version = 1;
    const own = rows.flatMap((row: unknown) => [row, ...(isObject(row) && Array.isArray(row.hooks) ? row.hooks : [])])
      .filter((hook): hook is Record<string, unknown> => isObject(hook) && (hook.command === command || ownHook(hook.command, tail)));
    if (own.length) {
      if (own.every(hook => hook.command === command)) return false;
      // After a Node.js update the old path no longer runs, so bleib's hook gets the new one in place.
      for (const hook of own) hook.command = command;
      return true;
    }
    const hook = { type: 'command', command, timeout: 2 };
    rows.push(client === 'cursor' ? { command, timeout: 2 } :
      { hooks: [client === 'gemini' ? { ...hook, timeout: 1500 } : hook] });
    return true;
  });
}

// Takes bleib's prompt hook for this connector folder out of the text and leaves the person's hooks as they were:
// a row that is only bleib's goes whole, otherwise only bleib's hooks inside it. An event list or hooks object that
// ends up empty goes too, because connect made it. Cursor's version stays.
export function cutPromptHooks(client: CodingClient, text: string, root: string) {
  const [, event] = clientHooks[client];
  const own = (hook: unknown) => isObject(hook) && isOwnPromptHook(client, hook.command, root);
  let rows: unknown;
  try { rows = (JSON.parse(text) as { hooks?: Record<string, unknown> })?.hooks?.[event]; } catch { return text; }
  if (!Array.isArray(rows)) return text;
  let next = text;
  for (let index = rows.length - 1; index >= 0; index--) {
    const row: unknown = rows[index];
    if (!isObject(row)) continue;
    const inner = Array.isArray(row.hooks) ? row.hooks : undefined;
    if (own(row) || (inner?.length && inner.every(own))) {
      next = cutJson(next, ['hooks', event, index]);
      continue;
    }
    if (!inner) continue;
    for (let position = inner.length - 1; position >= 0; position--) {
      if (own(inner[position])) next = cutJson(next, ['hooks', event, index, 'hooks', position]);
    }
  }
  if (next === text) return text;
  const tree = jsonTree(next);
  const left = jsonNode(tree, ['hooks', event]);
  if (left?.kind === 'array' && !left.elements.length) next = cutJson(next, ['hooks', event]);
  const hooks = jsonNode(jsonTree(next), ['hooks']);
  if (hooks?.kind === 'object' && !hooks.members.length) next = cutJson(next, ['hooks']);
  return next;
}

// Plans to take bleib's prompt hook out of the file connect wrote it to, writing nothing until write is called.
export async function planPromptHookRemoval(client: CodingClient, home: string, root: string) {
  const { folder, path } = await promptHookFile(client, home);
  const file = shownPath(path, await realHome(home));
  const plan = await planClientCut(folder, path, text => cutPromptHooks(client, text, root));
  return { file, plan };
}

// Whether the app's hook file still holds bleib's prompt hook for this connector folder. Reads only.
export async function hasPromptHook(client: CodingClient, home: string, root: string) {
  const { path } = await promptHookFile(client, home);
  const text = await readFile(path, 'utf8').catch(() => undefined);
  return text !== undefined && cutPromptHooks(client, text, root) !== text;
}

export async function installPromptHook(client: CodingClient, home: string, runtime: string, root: string, executable = process.execPath) {
  const plan = await planPromptHook(client, home, runtime, root, executable);
  await plan?.write();
  return Boolean(plan);
}

export function readHookObservation(client: CodingClient, input: unknown) {
  if (!input || typeof input !== 'object') return;
  const item = input as Record<string, unknown>;
  const [, event, key] = clientHooks[client];
  const id = item[key];
  if (item.hook_event_name !== event || typeof id !== 'string' || !id || id.length > 200 || typeof item.prompt !== 'string' ||
      !ruleCandidate(item.prompt)) return;
  return { action: 'working-rule-observation' as const, draft: item.prompt, session: sha256(id) };
}

export async function captureHookPrompt(root: string, clientName: string) {
  const client = codingClient.safeParse(clientName);
  if (!client.success) return;
  try {
    if ((await extensionRequest(root, client.data, { action: 'working-rule-hook-status' }, 400)).state !== 'no_match') return;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 32_768) return;
      chunks.push(chunk);
    }
    const observation = readHookObservation(client.data, JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (observation) await extensionRequest(root, client.data, observation, 400);
  } catch {
    // A missing browser, expired session or malformed hook must never interrupt Send.
  } finally {
    if (client.data === 'cursor') process.stdout.write('{"continue":true}\n');
    if (client.data === 'gemini') process.stdout.write('{}\n');
  }
}
