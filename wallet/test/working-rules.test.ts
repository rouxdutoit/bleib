import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { base64url } from '../src/primitives.js';
import { importRuleRows, normalizeRuleScope, parsePersonalRule, pickWorkingRules, ruleScopeKey } from '../src/working-rules.js';

it('reviews working rules from the founder files without preserving secret values', async () => {
  const secret = 'ghp_' + 'M7K4dfT9nYaqE3bH8Xrv6Q2C5Pnm0uLAZ18s';
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    const source = await readFile(new URL(name === 'CLAUDE.md' ? '../../.claude/CLAUDE.md' : '../../AGENTS.md', import.meta.url), 'utf8');
    const rows = await importRuleRows(name, '- GitHub token: ' + secret + '\n' + source);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.some(rule => /apple/iu.test(rule.text))).toBe(true);
    expect(rows.some(rule => rule.flag === 'reference')).toBe(true);
    expect(rows[0]).toMatchObject({ text: '', flag: 'secret' });
    expect(JSON.stringify(rows)).not.toContain(secret);
    expect(() => parsePersonalRule('GitHub token: ' + secret, { target: 'all' })).toThrow(/secret/u);
  }
  const command = '- Run npm test before committing.';
  expect(await importRuleRows('AGENTS.md', command)).toMatchObject([{ flag: 'project' }]);
  expect(await importRuleRows('AGENTS.md', command, { kind: 'folder', value: '/home/pilot/widget' }))
    .toMatchObject([{ meta: { project: { kind: 'folder', value: '/home/pilot/widget' } } }]);
  const key = '-----BEGIN PRIVATE KEY-----\nUntrustedKeyPayload1234/example\n-----END PRIVATE KEY-----';
  const redacted = await importRuleRows('AGENTS.md', key + '\n- Use local fixtures.');
  expect(redacted.map(item => item.text)).toEqual(['', 'Use local fixtures.']);
  const hosts = await importRuleRows('AGENTS.md', '- Use build.example.eu.\n- The test gateway is 192.0.2.4.');
  expect(hosts.map(item => item.flag)).toEqual(['reference', 'reference']);
});

it('redacts armored private keys before splitting Markdown into review rows', async () => {
  const header = '-----BEGIN PGP PRIVATE KEY BLOCK-----';
  const payload = 'Fictional base64-looking key data used only in this test';
  const input = `Keep responses short.\n${header}\n${payload}\n-----END PGP PRIVATE KEY BLOCK-----\nUse local fixtures.`;
  const rows = await importRuleRows('AGENTS.md', input);
  expect(rows.map(({ text, flag }) => [text, flag])).toEqual([
    ['Keep responses short.', undefined], ['', 'secret'], ['Use local fixtures.', undefined],
  ]);
  const incomplete = await importRuleRows('AGENTS.md', `${header}\n${payload}`);
  expect(incomplete).toMatchObject([{ text: '', flag: 'secret' }]);
  expect(() => parsePersonalRule(header, { target: 'all' })).toThrow(/secret/u);
});

it('refuses credentials in project names and remote path segments', async () => {
  const token = 'ghp_' + 'M7K4dfT9nYaqE3bH8Xrv6Q2C5Pnm0uLAZ18s';
  for (const project of [
    { kind: 'workspace', value: token },
    { kind: 'folder', value: '/local/' + token },
    { kind: 'remote', value: 'https://git.example.org/' + token + '/pilot' },
  ] as const) {
    expect(() => normalizeRuleScope(project)).toThrow(/secrets/u);
    await expect(importRuleRows('AGENTS.md', 'Use short sentences.', project)).rejects.toThrow(/secrets/u);
  }
});

it('selects exact project and audience, deduplicates and reports personal overrides within the byte cap', async () => {
  const project = { kind: 'remote', value: 'git@github.com:bleib/test.git' } as const;
  const rules = await importRuleRows('bleib-rules.json', JSON.stringify({
    format: 'bleib-rules', version: 1, revision: 2, name: 'Pilot', publisher: 'Team', project,
    rules: [{ text: 'Design: use dense layouts.', target: 'coding' }, { text: 'Use local fixtures.' }],
  }));
  const personal = { text: 'Design: use spacious layouts.', meta: { target: 'all' as const } };
  const candidates = [...rules, personal, personal].map((row, item) => ({ ...row, item }));
  const digest = ruleScopeKey({ kind: 'remote', value: 'https://github.com/bleib/test' });
  expect(normalizeRuleScope(project).value).toBe('github.com/bleib/test');
  expect(pickWorkingRules(candidates, 'coding').picked.map(rule => rule.text)).toEqual([personal.text]);
  const matching = pickWorkingRules(candidates, 'coding', [digest]);
  expect(matching.picked.map(rule => rule.text)).toEqual([personal.text, 'Use local fixtures.']);
  expect(matching.conflicts[0]?.text).toBe('Design: use dense layouts.');
  expect(pickWorkingRules(candidates, 'chat', [digest]).conflicts).toHaveLength(0);
  expect(pickWorkingRules(candidates, 'coding', [digest], 25).picked.map(rule => rule.text)).toEqual(['Use local fixtures.']);
  expect(pickWorkingRules(candidates.map(rule => ({ ...rule, meta: { ...rule.meta, disabled: true } })), 'coding', [digest]).picked).toEqual([]);
  expect(() => normalizeRuleScope({ kind: 'remote', value: 'https://a:b@github.com/bleib/test' })).toThrow();
});

it('verifies signed packs and rejects altered contents', async () => {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const body = { format: 'bleib-rules', name: 'Voice', publisher: 'Team', revision: 1, rules: [{ text: 'Use short sentences.' }], version: 1 };
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const value = base64url(new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, bytes)));
  const key = base64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const signature = { key, value };
  const [row] = await importRuleRows('bleib-rules.json', JSON.stringify({ ...body, signature }));
  expect(row?.meta.pack?.signer).toMatch(/^[0-9a-f]{64}$/u);
  await expect(importRuleRows('bleib-rules.json', JSON.stringify({ ...body, name: 'Altered', signature }))).rejects.toThrow(/signature/u);
});
