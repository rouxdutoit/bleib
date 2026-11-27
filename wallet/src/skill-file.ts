import { parse, stringify } from 'yaml';
import * as z from 'zod';
import { UserError } from './domain.js';
import { importRuleRows, ruleFileLimit, type RuleScope } from './working-rules.js';

// agentskills.io: lowercase letters, digits and single inner hyphens, at most 64 characters.
const skillNamePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const frontmatter = /^\uFEFF?---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/u;
export const rulesSkillName = 'bleib-rules';
export const rulesSkillDescription = 'The person\'s standing working rules, kept in their bleib. Apply them on every task, ' +
  'in every reply and every change, unless the person says otherwise in the conversation.';
const rulesSkillIntro = '# Working rules\n\nFollow these standing rules from the person\'s bleib on every task. ' +
  'A rule the person gives in the conversation takes precedence.\n';
const revisionKey = 'bleib-revision';

const skillFields = z.object({
  name: z.string().max(64).regex(skillNamePattern),
  description: z.string().trim().min(1).max(1024),
  license: z.string().optional(),
  compatibility: z.string().max(500).optional(),
  metadata: z.record(z.string(), z.string()).optional(),
  'allowed-tools': z.string().optional(),
});
export type Skill = { name: string; description: string; metadata?: Record<string, string>; body: string };

export function isSkillFolderName(name: string) {
  return name.length <= 64 && skillNamePattern.test(name);
}

// Unknown frontmatter, such as Claude Code's extras, is accepted and ignored.
export function parseSkill(text: string, folder?: string): Skill {
  const match = frontmatter.exec(text);
  if (!match) throw new UserError('This SKILL.md has no frontmatter.');
  let fields: unknown;
  try { fields = parse(match[1] ?? '', { maxAliasCount: 0, uniqueKeys: true }); }
  catch { throw new UserError('This SKILL.md has unreadable frontmatter.'); }
  const parsed = skillFields.safeParse(fields);
  if (!parsed.success) throw new UserError('This SKILL.md needs a valid name and description.');
  if (folder !== undefined && folder !== parsed.data.name) throw new UserError('The skill name must match its folder name.');
  return { name: parsed.data.name, description: parsed.data.description, metadata: parsed.data.metadata, body: text.slice(match[0].length) };
}

export function renderSkill(skill: Skill) {
  const fields = skillFields.pick({ name: true, description: true, metadata: true }).parse(skill);
  if (/<[^>]*>/u.test(fields.description)) throw new UserError('Keep markup out of the skill description.');
  const header = stringify({ name: fields.name, description: fields.description, ...(fields.metadata && { metadata: fields.metadata }) },
    { lineWidth: 0 });
  return '---\n' + header + '---\n' + skill.body;
}

// `content` is the approved rule list, one `- rule` per line, as in the managed block.
export function rulesSkillBody(content: string) {
  const lines = content.split('\n');
  if (!content || /<!--|[\u0000-\u0008\u000b-\u001f\u007f\p{Cf}<>]/u.test(content) || !lines.every(line => /^- \S/u.test(line))) {
    throw new UserError('The approved rules could not be written safely.');
  }
  return rulesSkillIntro + '\n' + content + '\n';
}

export function renderRulesSkill(content: string, revision: number) {
  if (!Number.isSafeInteger(revision) || revision < 1) throw new UserError('Use a positive skill revision.');
  return renderSkill({ name: rulesSkillName, description: rulesSkillDescription,
    metadata: { [revisionKey]: String(revision) }, body: rulesSkillBody(content) });
}

// Only a skill bleib wrote carries its revision; anything else in the folder belongs to someone else.
export function rulesSkillRevision(text: string) {
  try {
    const skill = parseSkill(text, rulesSkillName);
    const value = skill.metadata?.[revisionKey];
    return value && /^[1-9]\d{0,14}$/u.test(value) ? { revision: Number(value), body: skill.body } : undefined;
  } catch { return undefined; }
}

export function rulesFromContent(content: string) {
  return content.split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2));
}

// A SKILL.md is checked as a skill before its body is reviewed like any other rules file. The YAML reader stays
// out of working-rules.ts so the owner window, which only needs `isRuleFile`, does not bundle it.
export async function importRuleFile(name: string, text: string, project?: RuleScope) {
  if (/^SKILL\.md$/iu.test(name)) {
    // bleib writes this skill itself, so importing it would only loop the same rules back.
    if (parseSkill(text).name === rulesSkillName) throw new UserError('This skill already comes from your bleib.');
  }
  return importRuleRows(name, text, project);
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
