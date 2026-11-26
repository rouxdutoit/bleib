import { updateClientJson } from './client-connect.js';
import { UserError } from './domain.js';
import { extensionRequest } from './mcp-extension-client.js';
import { codingClient, type CodingClient } from './mcp-protocol.js';
import { sha256 } from './primitives.js';
import { ruleCandidate } from './rule-learning.js';

const clientHooks = {
  'claude-code': ['.claude/settings.json', 'UserPromptSubmit', 'session_id'],
  codex: ['.codex/hooks.json', 'UserPromptSubmit', 'session_id'],
  cursor: ['.cursor/hooks.json', 'beforeSubmitPrompt', 'conversation_id'],
  gemini: ['.gemini/settings.json', 'BeforeAgent', 'session_id'],
} as const;

function shellArgument(value: string) {
  if (process.platform !== 'win32') return "'" + value.replaceAll("'", "'\\''") + "'";
  if (/["%!^\r\n]/u.test(value)) throw new UserError('Choose an installation path supported by Windows command files.');
  return '"' + value + '"';
}

export async function installPromptHook(client: CodingClient, home: string, runtime: string, root: string) {
  const [file, event] = clientHooks[client];
  const command = [process.execPath, runtime, 'prompt-hook', root, client].map(shellArgument).join(' ');
  await updateClientJson(home, file, settings => {
    const value = settings.hooks ?? (settings.hooks = {});
    if (typeof value !== 'object' || !value || Array.isArray(value)) throw new UserError('Review the existing app hooks first.');
    const hooks = value as Record<string, unknown>;
    const rows = hooks[event] ?? (hooks[event] = []);
    if (!Array.isArray(rows)) throw new UserError('Review the existing prompt hooks first.');
    if (client === 'cursor' && settings.version === undefined) settings.version = 1;
    const known = rows.some(row => row?.command === command || Array.isArray(row?.hooks) && row.hooks.some((hook: { command?: string }) => hook?.command === command));
    if (known) return false;
    const hook = { type: 'command', command, timeout: 2 };
    rows.push(client === 'cursor' ? { command, timeout: 2 } :
      { hooks: [client === 'gemini' ? { ...hook, timeout: 1500 } : hook] });
    return true;
  });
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
