import { readdir, realpath, rmdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { UserError } from './domain.js';
import type { CodingClient } from './mcp-protocol.js';
import { readRuleFile, writeRuleFile } from './rules-file.js';
import { isSkillFolderName, parseSkill, renderRulesSkill, renderSkill, rulesFromContent, rulesSkillBody, rulesSkillName, rulesSkillRevision } from './skill-file.js';
import { ruleFileLimit } from './working-rules.js';

// Claude Code reads only `.claude/skills`. Codex reads `.agents/skills`, which Gemini CLI also reads.
const skillBases: Record<CodingClient, string | undefined> = {
  'claude-code': '.claude/skills', codex: '.agents/skills', gemini: '.agents/skills', cursor: undefined,
};
export const skillSources = [
  { base: '.claude/skills', tool: 'Claude Code' },
  { base: '.agents/skills', tool: 'Codex CLI' },
  { base: '.gemini/skills', tool: 'Gemini CLI' },
] as const;
const maxScanned = 64;

export function skillFolderPath(client: CodingClient, home: string, project?: string) {
  const base = skillBases[client];
  return base && join(project ?? home, base, rulesSkillName);
}

async function removeSkillFile(file: string, before: NonNullable<Awaited<ReturnType<typeof readRuleFile>>>) {
  if ((await readRuleFile(file))?.text !== before.text) throw new UserError('The file changed. Review the diff again.');
  await unlink(file);
}

export type SkillPlan = { folder: string; file: string; before: Awaited<ReturnType<typeof readRuleFile>>; after?: string };

// The folder is bleib's alone: it is rewritten whole, and left untouched if it holds a skill bleib did not write.
export async function planSkillFolder(folder: string, content: string | undefined): Promise<SkillPlan | undefined> {
  const file = join(folder, 'SKILL.md');
  const before = await readRuleFile(file);
  const owned = before && rulesSkillRevision(before.text);
  if (before && !owned) throw new UserError('A different bleib-rules skill is already in this folder.');
  if (!content) return before && { folder, file, before };
  if (owned?.body === rulesSkillBody(content)) return undefined;
  return { folder, file, before, after: renderRulesSkill(content, (owned?.revision ?? 0) + 1) };
}

export async function applySkillPlan({ folder, file, before, after }: SkillPlan) {
  if (after !== undefined) return writeRuleFile(file, before, after);
  if (before) await removeSkillFile(file, before);
  await rmdir(folder).catch(() => {});
}

export async function syncSkillFolder(folder: string, content: string | undefined) {
  const plan = await planSkillFolder(folder, content);
  if (!plan) return 'unchanged';
  await applySkillPlan(plan);
  return 'written';
}

export function skillDiff(plan: SkillPlan) {
  const rules = (text?: string) => text ? rulesFromContent(parseSkill(text).body).map(rule => rule.replace(/[\p{Cc}\p{Cf}]/gu, '')) : [];
  return [...rules(plan.before?.text).map(rule => '- - ' + rule), ...rules(plan.after).map(rule => '+ - ' + rule)].join('\n');
}

export async function syncClientSkill(client: CodingClient, home: string, content: string) {
  const folder = skillFolderPath(client, await realpath(home));
  return folder ? syncSkillFolder(folder, content || undefined) : 'unchanged';
}

export type FoundSkill = { name: string; tool: string; path: string; text: string };

// The six documented skill folders: user level under `home`, project level under `project`.
export async function scanSkillFolders(home: string, project?: string) {
  const found: FoundSkill[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const root of project ? [home, project] : [home]) {
    for (const { base, tool } of skillSources) {
      const directory = join(root, base);
      const names = await readdir(directory).catch(() => [] as string[]);
      for (const name of names.sort()) {
        // `synced` holds Claude.ai skills that Claude Code downloads; bleib-rules is bleib's own export.
        if (name === rulesSkillName || name === 'synced' && base === '.claude/skills' || name.startsWith('.')) continue;
        const path = join(directory, name, 'SKILL.md');
        const folder = await realpath(join(directory, name)).catch(() => undefined);
        if (!folder || seen.has(folder) || !(await stat(folder).catch(() => undefined))?.isDirectory()) continue;
        seen.add(folder);
        if (found.length >= maxScanned) { skipped.push(path); continue; }
        try {
          if (!isSkillFolderName(name)) throw new UserError('Invalid skill name');
          const read = await readRuleFile(path, ruleFileLimit);
          if (!read) continue;
          parseSkill(read.text, name);
          found.push({ name, tool, path, text: read.text });
        } catch { skipped.push(path); }
      }
    }
  }
  return { found, skipped };
}

// Several skills enter one review as a single valid SKILL.md, one section per skill, so none is pushed out of Review.
export function combineSkills(skills: readonly { text: string }[], limit = ruleFileLimit) {
  const usable = skills.map(skill => ({ text: skill.text, ...parseSkill(skill.text) })).filter(skill => skill.name !== rulesSkillName);
  if (usable.length === 1) return { text: usable[0]!.text, included: [usable[0]!.name], left: [] as string[] };
  const wrap = (body: string) => renderSkill({ name: 'imported-skills', description: 'Working rules found in other skills.', body });
  const included: string[] = [];
  const left: string[] = [];
  let body = '';
  for (const skill of usable) {
    const section = '\n## ' + skill.name + '\n\n' + skill.body.trim() + '\n';
    if (new TextEncoder().encode(wrap(body + section)).length > limit) { left.push(skill.name); continue; }
    body += section;
    included.push(skill.name);
  }
  return { text: included.length ? wrap(body) : '', included, left };
}
