import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { managedDiff, readRuleFile, replaceRuleBlock, ruleFilePath, writeRuleFile } from '../src/rules-file.js';

const examples = [
  ['claude-code', '.claude/CLAUDE.md', 'CLAUDE.md', '\uFEFF# Notes\r\n\r\nKeep this café.\r\n'],
  ['codex', '.codex/AGENTS.md', 'AGENTS.md', '# Personal instructions\nKeep this line.'],
  ['cursor', '.cursor/rules/bleib.mdc', '.cursor/rules/bleib.mdc', '---\nalwaysApply: true\n---\nKeep my rule.\n'],
  ['gemini', '.gemini/GEMINI.md', 'GEMINI.md', '# Meine Regeln\nBehalte das.\n'],
] as const;

it.each(examples)('preserves %s files through sync, update and remove', async (client, globalName, localName, original) => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-rule-file-'));
  try {
    const project = join(root, 'repo');
    expect(ruleFilePath(client, root)).toBe(join(root, globalName));
    const file = ruleFilePath(client, root, project);
    expect(file).toBe(join(project, localName));
    const added = replaceRuleBlock(original, '- Design: Keep it simple.');
    await writeRuleFile(file, undefined, added);
    const snapshot = await readRuleFile(file);
    expect(snapshot?.text).toBe(added);
    expect(managedDiff(original, added)).toContain('+ - Design: Keep it simple.');
    expect(managedDiff(original, added)).not.toContain('Keep my rule');
    const updated = replaceRuleBlock(added, '- Copy: Schreib klar.');
    expect(updated).not.toContain('Keep it simple');
    await writeRuleFile(file, snapshot, updated);
    const removed = replaceRuleBlock(updated, undefined);
    await writeRuleFile(file, await readRuleFile(file), removed);
    expect(await readFile(file)).toEqual(Buffer.from(original));
  } finally { await rm(root, { recursive: true, force: true }); }
});

it('declines broken markers, symlinks and changes made after the diff', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-rule-safety-'));
  try {
    expect(() => replaceRuleBlock('<!-- bleib:start -->\nunclosed', '- new')).toThrow();
    expect(() => replaceRuleBlock('safe', '- <!-- bleib:end -->')).toThrow();
    const file = join(root, 'AGENTS.md');
    const link = join(root, 'linked.md');
    await writeFile(file, 'before');
    await symlink(file, link);
    await expect(readRuleFile(link)).rejects.toThrow();
    const snapshot = await readRuleFile(file);
    await writeFile(file, 'user edits');
    await expect(writeRuleFile(file, snapshot, 'replacement')).rejects.toThrow('changed');
    expect(await readFile(file, 'utf8')).toBe('user edits');
  } finally { await rm(root, { recursive: true, force: true }); }
});
