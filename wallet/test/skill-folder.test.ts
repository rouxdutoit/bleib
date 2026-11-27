import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { combineSkills, scanSkillFolders, skillFolderPath, syncClientSkill, syncSkillFolder } from '../src/skill-folder.js';
import { parseSkill } from '../src/skill-file.js';
import { importRuleRows } from '../src/working-rules.js';

let root: string;
const skillText = (name: string, body = '- Use plain words.\n') => '---\nname: ' + name + '\ndescription: ' + name + ' rules\n---\n' + body;
async function put(path: string, text: string) {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, text);
}

beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'bleib-skill-folder-')); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

it('maps each coding tool to its user and project skill folder', () => {
  expect(skillFolderPath('claude-code', '/h')).toBe('/h/.claude/skills/bleib-rules');
  expect(skillFolderPath('codex', '/h')).toBe('/h/.agents/skills/bleib-rules');
  expect(skillFolderPath('gemini', '/h', '/repo')).toBe('/repo/.agents/skills/bleib-rules');
  expect(skillFolderPath('cursor', '/h')).toBeUndefined();
});

it('writes, updates and removes only the bleib-rules folder, never other skills', async () => {
  const other = join(root, '.claude/skills/release-notes/SKILL.md');
  await put(other, skillText('release-notes'));
  expect(await syncClientSkill('claude-code', root, '- Use plain words.')).toBe('written');
  const file = join(root, '.claude/skills/bleib-rules/SKILL.md');
  expect(parseSkill(await readFile(file, 'utf8'), 'bleib-rules')).toMatchObject({ metadata: { 'bleib-revision': '1' } });
  expect(await syncClientSkill('claude-code', root, '- Use plain words.')).toBe('unchanged');
  expect(await syncClientSkill('claude-code', root, '- Write in plain language.')).toBe('written');
  const updated = await readFile(file, 'utf8');
  expect(updated).toContain('bleib-revision: "2"');
  expect(updated).not.toContain('Use plain words');
  expect(await readdir(join(root, '.claude/skills/bleib-rules'))).toEqual(['SKILL.md']);
  expect(await syncClientSkill('claude-code', root, '')).toBe('written');
  expect(await readdir(join(root, '.claude/skills'))).toEqual(['release-notes']);
  expect(await readFile(other, 'utf8')).toBe(skillText('release-notes'));
  expect(await syncClientSkill('claude-code', root, '')).toBe('unchanged');
  expect(await syncClientSkill('cursor', root, '- Use plain words.')).toBe('unchanged');
  expect(await syncClientSkill('codex', root, '- Use plain words.')).toBe('written');
  expect(await syncClientSkill('gemini', root, '- Use plain words.')).toBe('unchanged');
});

it('leaves a bleib-rules skill it did not write and refuses symlinks', async () => {
  const folder = join(root, '.agents/skills/bleib-rules');
  await put(join(folder, 'SKILL.md'), skillText('bleib-rules'));
  await expect(syncSkillFolder(folder, '- Use plain words.')).rejects.toThrow('different');
  await expect(syncSkillFolder(folder, undefined)).rejects.toThrow('different');
  expect(await readFile(join(folder, 'SKILL.md'), 'utf8')).toBe(skillText('bleib-rules'));
  const target = join(root, 'elsewhere');
  await mkdir(target);
  await mkdir(join(root, '.claude/skills'), { recursive: true });
  await symlink(target, join(root, '.claude/skills/bleib-rules'));
  await expect(syncClientSkill('claude-code', root, '- Use plain words.')).rejects.toThrow();
  expect(await readdir(target)).toEqual([]);
});

it('keeps a removed folder that holds extra files', async () => {
  const folder = join(root, '.claude/skills/bleib-rules');
  await syncSkillFolder(folder, '- Use plain words.');
  await writeFile(join(folder, 'notes.txt'), 'mine');
  expect(await syncSkillFolder(folder, undefined)).toBe('written');
  expect(await readdir(folder)).toEqual(['notes.txt']);
});

it('scans the six skill folders and skips bleib-rules, synced and invalid skills', async () => {
  const home = join(root, 'home');
  const project = join(root, 'repo');
  const bases = ['.claude/skills', '.agents/skills', '.gemini/skills'];
  for (const [index, base] of bases.entries()) {
    await put(join(home, base, 'user-' + index, 'SKILL.md'), skillText('user-' + index));
    await put(join(project, base, 'project-' + index, 'SKILL.md'), skillText('project-' + index));
  }
  await syncClientSkill('claude-code', home, '- Use plain words.');
  await put(join(home, '.claude/skills/synced/SKILL.md'), skillText('synced'));
  await put(join(home, '.claude/skills/mismatch/SKILL.md'), skillText('other-name'));
  await put(join(home, '.claude/skills/Upper/SKILL.md'), skillText('Upper'));
  await put(join(home, '.claude/skills/huge/SKILL.md'), skillText('huge', 'x'.repeat(30_000)));
  await mkdir(join(home, '.claude/skills/empty'));
  await symlink(join(home, '.claude/skills/user-0'), join(home, '.agents/skills/user-0-link'));
  const { found, skipped } = await scanSkillFolders(home, project);
  expect(found.map(skill => [skill.name, skill.tool])).toEqual([
    ['user-0', 'Claude Code'], ['user-1', 'Codex CLI'], ['user-2', 'Gemini CLI'],
    ['project-0', 'Claude Code'], ['project-1', 'Codex CLI'], ['project-2', 'Gemini CLI'],
  ]);
  expect(skipped.map(path => path.slice(home.length))).toEqual(['/.claude/skills/Upper/SKILL.md', '/.claude/skills/huge/SKILL.md',
    '/.claude/skills/mismatch/SKILL.md']);
  expect((await scanSkillFolders(join(root, 'missing'))).found).toEqual([]);
});

it('combines found skills into one review without bleib-rules', async () => {
  const skills = [{ text: skillText('house-style', '# Copy\n- Use plain words.\n') }, { text: skillText('testing', '- Run the focused tests.\n') }];
  const combined = combineSkills(skills);
  expect(combined).toMatchObject({ included: ['house-style', 'testing'], left: [] });
  expect(parseSkill(combined.text).name).toBe('imported-skills');
  expect((await importRuleRows('SKILL.md', combined.text)).map(row => row.text)).toEqual(['Copy: Use plain words.', 'testing: Run the focused tests.']);
  expect(combineSkills([skills[0]!]).text).toBe(skills[0]!.text);
  const big = combineSkills([...skills, { text: skillText('long', 'x'.repeat(24_500)) }], 24_576);
  expect(big.left).toEqual(['long']);
  expect(combineSkills([{ text: skillText('bleib-rules') }]).text).toBe('');
});
