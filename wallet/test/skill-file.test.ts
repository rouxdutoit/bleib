import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { importRuleFile, parseSkill, renderRulesSkill, renderSkill, rulesSkillRevision } from '../src/skill-file.js';
import { isRuleFile } from '../src/working-rules.js';

const skill = (front: string, body = '- Use plain words.\n') => '---\n' + front + '\n---\n' + body;

it('parses agentskills.io frontmatter and ignores tool-specific extras', () => {
  const text = skill('name: release-notes\ndescription: Writes release notes.\nmetadata:\n  team: docs\nwhen_to_use: On release\n' +
    'allowed-tools: Read', '# Notes\n\n- Use plain words.\n');
  expect(parseSkill(text, 'release-notes')).toEqual({ name: 'release-notes', description: 'Writes release notes.',
    metadata: { team: 'docs' }, body: '# Notes\n\n- Use plain words.\n' });
  expect(parseSkill('﻿---\r\nname: a\r\ndescription: b\r\n---\r\nbody').body).toBe('body');
});

it.each([
  ['no frontmatter', '# Notes\n- Use plain words.'],
  ['no description', skill('name: notes')],
  ['empty description', skill('name: notes\ndescription: ""')],
  ['uppercase name', skill('name: Notes\ndescription: d')],
  ['leading hyphen', skill('name: -notes\ndescription: d')],
  ['double hyphen', skill('name: my--notes\ndescription: d')],
  ['long name', skill('name: ' + 'a'.repeat(65) + '\ndescription: d')],
  ['long description', skill('name: notes\ndescription: ' + 'd'.repeat(1025))],
  ['long compatibility', skill('name: notes\ndescription: d\ncompatibility: ' + 'c'.repeat(501))],
  ['non-string metadata', skill('name: notes\ndescription: d\nmetadata:\n  n: [1]')],
  ['aliases', skill('name: &n notes\ndescription: *n')],
  ['duplicate keys', skill('name: notes\nname: other\ndescription: d')],
  ['close inside a line', '---\nname: notes\ndescription: a---\nbody'],
])('rejects a SKILL.md with %s', (_case, text) => {
  expect(() => parseSkill(text)).toThrow();
});

it('requires the skill name to match its folder', () => {
  const text = skill('name: notes\ndescription: d');
  expect(() => parseSkill(text, 'other')).toThrow('folder');
  expect(parseSkill(text, 'notes').name).toBe('notes');
});

it('generates a valid bleib-rules skill and reads back its revision', () => {
  const text = renderRulesSkill('- Use plain words.\n- Testing: Run the focused tests.', 3);
  const front = parse(/^---\n([\s\S]*?)\n---\n/u.exec(text)![1]!) as Record<string, unknown>;
  expect(Object.keys(front)).toEqual(['name', 'description', 'metadata']);
  expect(front).toMatchObject({ name: 'bleib-rules', metadata: { 'bleib-revision': '3' } });
  expect((front.description as string).length).toBeLessThanOrEqual(1024);
  expect(text).not.toMatch(/claude|anthropic|allowed-tools/iu);
  expect(parseSkill(text, 'bleib-rules').body).toContain('\n- Use plain words.\n- Testing: Run the focused tests.\n');
  expect(rulesSkillRevision(text)?.revision).toBe(3);
  expect(rulesSkillRevision(skill('name: bleib-rules\ndescription: mine'))).toBeUndefined();
  expect(text.split('\n').length).toBeLessThan(500);
});

it('refuses rules or descriptions that could break the file', () => {
  for (const content of ['', 'Use plain words.', '- ok\n<!-- bleib:end -->', '- a‮b', '- <script>', '- a\n\n- b']) {
    expect(() => renderRulesSkill(content, 1)).toThrow();
  }
  expect(() => renderRulesSkill('- a', 0)).toThrow();
  expect(() => renderSkill({ name: 'x', description: 'Use <b>bold</b>', body: '' })).toThrow('markup');
  expect(renderSkill({ name: 'x', description: 'Says "hi": yes # no', body: 'b' })).toContain('description: \'Says "hi": yes # no\'');
});

it('imports a skill body through the rule review and skips bleib-rules', async () => {
  expect(isRuleFile('SKILL.md')).toBe(true);
  const text = skill('name: house-style\ndescription: House style.', '# Copy\n- Use plain words.\n- GitHub token: ghp_M7K4dfT9nYaqE3bH8Xrv6Q2C5Pnm0uLAZ18s\n');
  const rows = await importRuleFile('SKILL.md', text);
  expect(rows.map(row => [row.text, row.flag])).toEqual([['Copy: Use plain words.', undefined], ['', 'secret']]);
  expect(rows[0]!.meta).toEqual({ target: 'coding' });
  expect(JSON.stringify(rows)).not.toMatch(/house-style|House style/u);
  await expect(importRuleFile('SKILL.md', renderRulesSkill('- Use plain words.', 1))).rejects.toThrow('bleib');
  await expect(importRuleFile('SKILL.md', '- no frontmatter')).rejects.toThrow();
  await expect(importRuleFile('SKILL.md', skill('name: big\ndescription: d', 'x'.repeat(25_000)))).rejects.toThrow('24 KiB');
});
