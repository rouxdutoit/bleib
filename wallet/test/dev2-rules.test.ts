import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { learnInstruction, ruleCandidate, sameInstruction } from '../src/rule-learning.js';
import { installPromptHook, readHookObservation } from '../src/prompt-hooks.js';
import { ruleFilePath, syncManagedRuleFile } from '../src/rules-file.js';

it.each([
  ['Do it how Apple would', 'Make this look like Apple would'],
  ['Mach es wie Apple', 'Gestalte es im Stil von Apple'],
  ['Use human language', 'Schreib in natürlicher Sprache'],
  ['No bullet points', 'Vermeide Aufzählungen'],
  ['Write concise replies', 'Please write concise replies.'],
])('recognizes repeated meaning across chats for %s without retaining the draft', (first, second) => {
  const one = ruleCandidate(first)!;
  const two = ruleCandidate(second)!;
  expect(sameInstruction(one, two)).toBe(true);
  const record = learnInstruction([], one, 'scope-one', 1, () => 'first')!;
  expect(record.offered).toBe(false);
  expect(learnInstruction(record.rows, two, 'scope-one', 2, () => 'unused')).toBeUndefined();
  const repeated = learnInstruction(record.rows, two, 'scope-two', 3, () => 'unused')!;
  expect(repeated.offered).toBe(true);
  expect(repeated.rows[0]).not.toHaveProperty('text');
  expect(JSON.stringify(repeated.rows)).not.toContain(second);
  expect(learnInstruction(repeated.rows, one, 'scope-three', 4, () => 'unused')).toBeUndefined();
});

it.each(['From now on use plain language', 'Always use natural language', 'Never use bullets', 'Ab jetzt schreib in natürlicher Sprache',
  'No, I said use human language', 'Nein, ich habe gesagt, mach es wie Apple', 'Immer in kurzen Absätzen schreiben'])('offers a standing correction on its own: %s', text => {
  const candidate = ruleCandidate(text)!;
  expect(candidate.explicit).toBe(true);
  expect(learnInstruction([], candidate, 'one', 1, () => 'token')?.offered).toBe(true);
});

it.each(['Write a cover letter for this job', 'Write in a formal style just this once', 'Always use my salary in replies',
  'Always send my password: secret-only-fixture', 'Always call ghp_M7K4dfT9nYaqE3bH8Xrv6Q2C5Pnm0uLAZ18s', 'Use bullets for this reply'])
('keeps ordinary requests and private or secret examples out: %s', prompt => expect(ruleCandidate(prompt)).toBeUndefined());

beforeEach(() => { vi.stubEnv('CODEX_HOME', undefined); });
afterEach(() => { vi.unstubAllEnvs(); });

it.each([
  ['claude-code', '.claude/settings.json', 'UserPromptSubmit', 'session_id'],
  ['codex', '.codex/hooks.json', 'UserPromptSubmit', 'session_id'],
  ['cursor', '.cursor/hooks.json', 'beforeSubmitPrompt', 'conversation_id'],
  ['gemini', '.gemini/settings.json', 'BeforeAgent', 'session_id'],
] as const)('installs only one %s hook and reads only its user prompt event', async (client, path, event, field) => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-dev2-hook-'));
  try {
    await installPromptHook(client, root, '/local/connector.cjs', '/local/bleib');
    const first = await readFile(join(root, path), 'utf8');
    await installPromptHook(client, root, '/local/connector.cjs', '/local/bleib');
    expect(await readFile(join(root, path), 'utf8')).toBe(first);
    expect(JSON.parse(first).hooks[event]).toHaveLength(1);
    const payload = { hook_event_name: event, [field]: 'test-session', prompt: 'Use human language', transcript_path: '/never/read' };
    const observation = readHookObservation(client, payload);
    expect(observation).toEqual({ action: 'working-rule-observation', session: expect.stringMatching(/^[0-9a-f]{64}$/u), draft: payload.prompt });
    expect(readHookObservation(client, { ...payload, hook_event_name: 'AfterModel' })).toBeUndefined();
    expect(readHookObservation(client, { ...payload, prompt: 'Always use password: test-secret' })).toBeUndefined();
    expect(first).not.toContain(payload.prompt);
  } finally { await rm(root, { recursive: true, force: true }); }
});

it.each([
  ['claude-code', '.claude/settings.json', 'UserPromptSubmit'],
  ['codex', '.codex/hooks.json', 'UserPromptSubmit'],
  ['cursor', '.cursor/hooks.json', 'beforeSubmitPrompt'],
  ['gemini', '.gemini/settings.json', 'BeforeAgent'],
] as const)('moves the %s hook to the new Node.js after an update and leaves other hooks alone', async (client, path, event) => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-dev2-hook-update-'));
  try {
    // Another connector folder's hook, and one the person added, aren't this hook.
    await installPromptHook(client, root, '/local/edge/connector.cjs', '/local/edge', '/old/node/bin/node');
    await installPromptHook(client, root, '/local/connector.cjs', '/local/bleib', '/old/node/bin/node');
    const settings = JSON.parse(await readFile(join(root, path), 'utf8'));
    const own = client === 'cursor' ? { command: '/usr/bin/true' } : { hooks: [{ type: 'command', command: '/usr/bin/true' }] };
    settings.hooks[event].unshift(own);
    await writeFile(join(root, path), JSON.stringify(settings));
    expect(await installPromptHook(client, root, '/local/connector.cjs', '/local/bleib', '/new/node/bin/node')).toBe(true);
    const rows = JSON.parse(await readFile(join(root, path), 'utf8')).hooks[event];
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual(own);
    expect(JSON.stringify(rows[1])).toContain("'/old/node/bin/node' '/local/edge/connector.cjs'");
    expect(JSON.stringify(rows[2])).toContain("'/new/node/bin/node' '/local/connector.cjs' 'prompt-hook' '/local/bleib'");
    expect(JSON.stringify(rows[2])).not.toContain('/old/node');
    expect(await installPromptHook(client, root, '/local/connector.cjs', '/local/bleib', '/new/node/bin/node')).toBe(false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

it('puts the Codex hook in $CODEX_HOME, where Codex reads it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-dev2-codex-home-'));
  try {
    const home = join(root, 'home');
    const codexHome = join(root, 'codex');
    await mkdir(home);
    // The test's own home, so shownPath keeps the Codex folder outside it absolute, wherever TMPDIR is.
    vi.stubEnv('HOME', home);
    vi.stubEnv('CODEX_HOME', codexHome);
    await installPromptHook('codex', home, '/local/connector.cjs', '/local/bleib');
    expect(JSON.parse(await readFile(join(codexHome, 'hooks.json'), 'utf8')).hooks.UserPromptSubmit).toHaveLength(1);
    expect(await readdir(home)).toEqual([]);

    await writeFile(join(codexHome, 'hooks.json'), '{"hooks":[]}');
    await expect(installPromptHook('codex', home, '/local/connector.cjs', '/local/bleib')).rejects.toThrow(
      `bleib can’t read ${join(codexHome, 'hooks.json')}, so fix it or move it aside and try again.`);
  } finally { await rm(root, { recursive: true, force: true }); }
});

it('adds, refreshes and clears the managed block while keeping the person’s file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-dev2-sync-'));
  try {
    expect(await syncManagedRuleFile('claude-code', root, '- Use plain language.')).toBe('written');
    const file = ruleFilePath('claude-code', root);
    const custom = '# My existing words\n\nKeep this unchanged.\n';
    await writeFile(file, custom + await readFile(file, 'utf8'));
    expect(await syncManagedRuleFile('claude-code', root, '- Use plain language.')).toBe('unchanged');
    expect(await syncManagedRuleFile('claude-code', root, '- Use short sentences.')).toBe('written');
    expect(await readFile(file, 'utf8')).toContain('- Use short sentences.');
    expect(await syncManagedRuleFile('claude-code', root, '')).toBe('written');
    expect(await readFile(file, 'utf8')).toBe(custom);
  } finally { await rm(root, { recursive: true, force: true }); }
});
