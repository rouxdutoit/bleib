import { homedir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { connectorHome } from './mcp-endpoint.js';
import { extensionRequest } from './mcp-extension-client.js';
import { codingClient, codingClients, type CodingClient, type McpBrowser, type McpRequest } from './mcp-protocol.js';
import { isRuleFile, ruleFileLimit } from './working-rules.js';
import { managedDiff, readRuleFile, replaceRuleBlock, ruleFilePath, writeRuleFile } from './rules-file.js';
import { workingProject } from './working-rule-project.js';
import { applySkillPlan, combineSkills, planSkillFolder, scanSkillFolders, skillDiff, skillFolderPath } from './skill-folder.js';
import { parseSkill, rulesSkillName } from './skill-file.js';
import { readSkillZip, skillZipLimits } from './skill-zip.js';
import { UserError } from './domain.js';

function browserChoice(value?: string): McpBrowser {
  if (value === undefined) return 'chrome';
  if (value === 'chrome' || value === 'edge' || value === 'firefox') return value;
  throw new UserError('Choose Chrome, Edge or Firefox.');
}

type Ask = (label: string) => Promise<string>;
type Released = { content: string; skill?: string };

// Claude Code alone reads its skill folder, so it gets the block's rules; the shared folder gets only rules for every app.
function skillContent(client: CodingClient, result: Released, remove?: boolean) {
  if (remove) return '';
  return client === 'claude-code' ? result.content : result.skill;
}

async function skillChange(client: CodingClient, home: string, project: string | undefined, content: string | undefined) {
  const folder = skillFolderPath(client, home, project);
  if (!folder) return undefined;
  if (content === undefined) {
    console.log('Update bleib in your browser to keep the bleib-rules skill current too.');
    return undefined;
  }
  return planSkillFolder(folder, content || undefined);
}

export async function syncWorkingRules(clientName: string | undefined, options: { browser?: string; project?: string; remove?: boolean }, ask: Ask) {
  const app = codingClient.safeParse(clientName);
  if (!app.success) throw new UserError('Choose claude-code, codex, cursor or gemini.');
  const target = options.project ? await workingProject(options.project) : { projects: [], project: undefined, folder: undefined };
  const home = await realpath(homedir());
  const path = ruleFilePath(app.data, home, target.folder);
  const before = await readRuleFile(path);
  const original = before?.text ?? '';
  const skillFolder = skillFolderPath(app.data, home, target.folder);
  if (options.remove && replaceRuleBlock(original, undefined) === original && !(skillFolder && await planSkillFolder(skillFolder, undefined))) {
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
      const skill = await skillChange(app.data, home, target.folder, skillContent(app.data, result, options.remove));
      if (after === original && !skill) {
        console.log('The bleib block is up to date.');
        return;
      }
      if (after !== original) {
        console.log('File: ' + path.replace(/[\p{Cc}\p{Cf}]/gu, ''));
        console.log(managedDiff(original, after));
      }
      if (skill) {
        console.log('Skill: ' + skill.file.replace(/[\p{Cc}\p{Cf}]/gu, ''));
        console.log(skillDiff(skill));
        if (target.folder) console.log('Project skill folders can be committed with the repository.');
      }
      if ((await ask('Apply this change? [y/N] ')).trim().toLowerCase() !== 'y') return;
      // Recheck unlock immediately before changing the file. The approved disclosure is single-use.
      if ((await extensionRequest(root, app.data, { action: 'status' })).state !== 'ready') throw new UserError('Unlock bleib and try again.');
      if (after !== original) await writeRuleFile(path, before, after);
      if (skill) await applySkillPlan(skill);
      const changed = [after !== original && 'the bleib block', skill && 'the bleib-rules skill'].filter(Boolean).join(' and ');
      console.log((options.remove ? 'Removed ' : 'Updated ') + changed + '.');
      return;
    }
    if (result?.state === 'no_match') { console.log('There are no matching working rules.'); return; }
    if (result?.state !== 'approval_required') throw new UserError('Open and unlock the bleib connected to this app, then try again.');
    if (attempts === 0) process.stderr.write('Review this file change in the bleib browser toolbar.\n');
    await wait(1500);
  }
  throw new UserError('The approval timed out. Try the command again.');
}

async function stageImport(options: { browser?: string }, name: string, text: string, folder?: string) {
  const root = connectorHome(browserChoice(options.browser));
  const request: McpRequest = { action: 'working-rules-import', name, text,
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

async function readZip(path: string) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => { throw new UserError('Choose an existing skill zip.'); });
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > skillZipLimits.archive) throw new UserError('Choose a skill zip up to 8 MB.');
    return new Uint8Array(await handle.readFile());
  } finally { await handle.close(); }
}

function reportSkills(included: string[], left: string[]) {
  if (!included.length) throw new UserError('There are no skills to import.');
  console.log('Skills in this review: ' + included.join(', ').replace(/[\p{Cc}\p{Cf}]/gu, ''));
  if (left.length) console.log('Import these separately, they did not fit: ' + left.join(', ').replace(/[\p{Cc}\p{Cf}]/gu, ''));
}

// Several skills enter Review as one combined SKILL.md, so an app's two waiting files never push one out.
async function importSkills(options: { browser?: string; project?: string }) {
  const project = options.project ? await workingProject(options.project) : undefined;
  const { found, skipped } = await scanSkillFolders(project?.folder ?? await realpath(homedir()));
  for (const path of skipped) console.log('Skipped an invalid skill: ' + path.replace(/[\p{Cc}\p{Cf}]/gu, ''));
  const { text, included, left } = combineSkills(found);
  reportSkills(included, left);
  await stageImport(options, 'SKILL.md', text, project?.folder);
}

async function importZip(file: string, options: { browser?: string; project?: string }) {
  const skills = (await readSkillZip(await readZip(resolve(file))))
    .filter(skill => parseSkill(skill.text, skill.folder).name !== rulesSkillName);
  const { text, included, left } = combineSkills(skills);
  reportSkills(included, left);
  await stageImport(options, 'SKILL.md', text, options.project ? (await workingProject(options.project)).folder : undefined);
}

export async function importWorkingRules(file: string | undefined, options: { browser?: string; project?: string; skills?: boolean }) {
  if (options.skills && !file) return importSkills(options);
  if (file && /\.zip$/iu.test(file)) return importZip(file, options);
  const name = file && basename(file);
  if (!file || !name || !isRuleFile(name)) throw new UserError('Choose a supported rules file.');
  const chosen = await readRuleFile(resolve(file), ruleFileLimit);
  if (!chosen) throw new UserError('Choose an existing rules file.');
  const located = await workingProject(options.project ?? dirname(resolve(file)));
  await stageImport(options, name, chosen.text, options.project ? located.folder : located.repo);
}
