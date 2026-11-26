import { homedir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { connectorHome } from './mcp-endpoint.js';
import { extensionRequest } from './mcp-extension-client.js';
import { codingClient, codingClients, type McpBrowser, type McpRequest } from './mcp-protocol.js';
import { isRuleFile, ruleFileLimit } from './working-rules.js';
import { managedDiff, readRuleFile, replaceRuleBlock, ruleFilePath, writeRuleFile } from './rules-file.js';
import { workingProject } from './working-rule-project.js';
import { UserError } from './domain.js';

function browserChoice(value?: string): McpBrowser {
  if (value === undefined) return 'chrome';
  if (value === 'chrome' || value === 'edge' || value === 'firefox') return value;
  throw new UserError('Choose Chrome, Edge or Firefox.');
}

type Ask = (label: string) => Promise<string>;
export async function syncWorkingRules(clientName: string | undefined, options: { browser?: string; project?: string; remove?: boolean }, ask: Ask) {
  const app = codingClient.safeParse(clientName);
  if (!app.success) throw new UserError('Choose claude-code, codex, cursor or gemini.');
  const target = options.project ? await workingProject(options.project) : { projects: [], project: undefined, folder: undefined };
  const home = await realpath(homedir());
  const path = ruleFilePath(app.data, home, target.folder);
  const before = await readRuleFile(path);
  const original = before?.text ?? '';
  if (options.remove && replaceRuleBlock(original, undefined) === original) {
    console.log('This file has no bleib block.');
    return;
  }
  const root = connectorHome(browserChoice(options.browser));
  const request = { action: 'working-rules', projects: target.projects, project: target.project,
    mode: options.remove ? 'remove' : 'sync', operation: randomUUID() } as const;
  for (let attempts = 0; attempts < 80; attempts++) {
    const result = await extensionRequest(root, app.data, request).catch(() => undefined);
    if (result?.state === 'released') {
      const after = replaceRuleBlock(original, options.remove ? undefined : result.content, !before && app.data === 'cursor');
      if (after === original) {
        console.log('The bleib block is up to date.');
        return;
      }
      console.log('File: ' + path.replace(/[\p{Cc}\p{Cf}]/gu, ''));
      console.log(managedDiff(original, after));
      if ((await ask('Apply this change? [y/N] ')).trim().toLowerCase() !== 'y') return;
      // Recheck unlock immediately before changing the file. The approved disclosure is single-use.
      if ((await extensionRequest(root, app.data, { action: 'status' })).state !== 'ready') throw new UserError('Unlock bleib and try again.');
      await writeRuleFile(path, before, after);
      console.log(options.remove ? 'Removed the bleib block.' : 'Updated the bleib block.');
      return;
    }
    if (result?.state === 'no_match') { console.log('There are no matching working rules.'); return; }
    if (result?.state !== 'approval_required') throw new UserError('Open and unlock the bleib connected to this app, then try again.');
    if (attempts === 0) process.stderr.write('Review this file change in the bleib browser toolbar.\n');
    await wait(1500);
  }
  throw new UserError('The approval timed out. Try the command again.');
}

export async function importWorkingRules(file: string | undefined, options: { browser?: string; project?: string }) {
  const name = file && basename(file);
  if (!file || !name || !isRuleFile(name)) throw new UserError('Choose a supported rules file.');
  const chosen = await readRuleFile(resolve(file), ruleFileLimit);
  if (!chosen) throw new UserError('Choose an existing rules file.');
  const located = await workingProject(options.project ?? dirname(resolve(file)));
  const root = connectorHome(browserChoice(options.browser));
  const folder = options.project ? located.folder : located.repo;
  const request: McpRequest = { action: 'working-rules-import', name, text: chosen.text,
    ...(folder ? { project: { kind: 'folder', value: folder } } : {}) };
  for (const app of codingClients) {
    const answer = await extensionRequest(root, app, request).catch(() => undefined);
    if (answer?.state === 'proposal_pending') {
      console.log('Open Review in your bleib to choose the working rules to save.');
      return;
    }
    if (answer?.state === 'locked') throw new UserError('Unlock your bleib before importing rules.');
  }
  throw new UserError('Connect a coding tool to your bleib before using this command.');
}
