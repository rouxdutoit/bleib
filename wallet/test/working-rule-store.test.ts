import { parseRecoveryKit } from '../src/age.js';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { secret } from '../src/domain.js';
import { browserCredential } from '../src/browser-memory.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';
import { ruleScopeKey, rulesDeliveryLimit } from '../src/working-rules.js';
import { openBackup } from '../src/backup.js';
import { parseBackup } from '../src/backup-records.js';

let root: string;
let wallet: Wallet;
let key: string;
const project = { kind: 'remote', value: 'https://example.com/bleib/website.git' } as const;
const generation = 'test-extension-generation';
const session = { mode: 'session', projects: [ruleScopeKey(project)], project: 'website' } as const;
const read = (scope = session) => wallet.mcpWorkingRules(key, { ...scope, projects: [...scope.projects] }, generation);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-work-rules-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const passphrase = 'synthetic working rules wallet';
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 });
  await wallet.unlock(passphrase);
  key = secret();
  await wallet.connectMcp('bleib:claude-code:' + key, () => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

it('binds working-rule release and receipts to a tool, project and explicit consent', async () => {
  const kept = 'Design: Keep controls compact.';
  await wallet.saveWorkingRule(kept, { target: 'coding', project });
  await wallet.saveWorkingRule('Writing: Use a warm tone.', { target: 'chat' });
  expect(await wallet.mcpWorkingRules(key, { mode: 'session', projects: [] }, generation)).toEqual({ state: 'no_match' });
  const need = await read();
  if (need.state !== 'approval_required') throw new Error(need.state);
  expect(await wallet.receipts()).toEqual([]);
  await wallet.approve(need.grant_request_id, 'always', false);
  const result = await read();
  expect(result).toMatchObject({ state: 'released', content: '- ' + kept });
  expect((await wallet.receipts())[0]).toMatchObject({ working_rules: { tool: 'Claude Code', project: 'website', count: 1 } });
  const sync = { ...session, projects: [...session.projects], mode: 'sync' as const, operation: 'test-write' };
  const write = await wallet.mcpWorkingRules(key, sync, generation);
  if (write.state !== 'approval_required') throw new Error(write.state);
  await expect(wallet.approve(write.grant_request_id, 'always', false)).rejects.toThrow('once');
  await wallet.approve(write.grant_request_id, 'once', false);
  expect(await wallet.mcpWorkingRules(key, { ...sync, operation: 'other-write' }, generation)).toMatchObject({ state: 'approval_required' });
  expect(await wallet.mcpWorkingRules(key, sync, generation)).toMatchObject({ state: 'released' });
  expect(await wallet.mcpWorkingRules(key, sync, generation)).toMatchObject({ state: 'approval_required' });
  await wallet.lock();
  expect(await read()).toMatchObject({ state: 'locked' });
});

it('merges packs read-only, honours personal topics, and asks for a newly added pack', async () => {
  await wallet.saveWorkingRule('Design: Follow the personal style.', { target: 'coding', project });
  const first = await read();
  if (first.state !== 'approval_required') throw new Error(first.state);
  await wallet.approve(first.grant_request_id, 'always', false);
  expect(await read()).toMatchObject({ state: 'released' });
  const file = {
    format: 'bleib-rules', version: 1, name: 'Product style', publisher: 'Example', revision: 1, project,
    rules: [{ text: 'Design: Follow the team style.' }, { text: 'Copy: Use simple words.' }],
  };
  const plan = await wallet.prepareWorkingImport('bleib-rules.json', JSON.stringify(file), undefined);
  await wallet.saveWorkingImport(plan.token, [0, 1]);
  const memories = await wallet.memoryIndex();
  const pack = memories.find(row => row.title === 'Design: Follow the team style.')!;
  expect(await wallet.memoryDetail(pack.id)).toMatchObject({ workingConflict: true, workingRule: { pack: { publisher: 'Example' } } });
  await expect(wallet.saveWorkingRule('Design: overwrite', { target: 'all' }, pack.id, pack.version)).rejects.toThrow('cannot be edited');
  await expect(wallet.deleteEntry(pack.id, pack.version)).rejects.toThrow();
  const approval = await read();
  if (approval.state !== 'approval_required') throw new Error(approval.state);
  await wallet.approve(approval.grant_request_id, 'always', false);
  expect(await read()).toMatchObject({ state: 'released', content: '- Design: Follow the personal style.\n- Copy: Use simple words.' });
  await wallet.enableWorkingRule(pack.id, pack.version, false);
  expect(await wallet.memoryDetail(pack.id)).toMatchObject({ workingRule: { disabled: true } });
  const amended = await wallet.prepareWorkingImport('bleib-rules.json', JSON.stringify({ ...file, rules: [{ text: 'Copy: Use vivid words.' }] }), undefined);
  await wallet.saveWorkingImport(amended.token, [0]);
  const next = await read();
  if (next.state !== 'approval_required') throw new Error('Changed pack content reused an old approval.');
  await wallet.approve(next.grant_request_id, 'always', false);
  expect(await read()).toMatchObject({ state: 'released', content: '- Design: Follow the personal style.\n- Copy: Use vivid words.' });
  for (let index = 0; index < 20; index++) {
    await wallet.saveWorkingRule(`Item ${index}: ${'Ordinary text. '.repeat(21)}`, { target: 'coding', project });
  }
  const capped = await read();
  if (capped.state === 'approval_required') await wallet.approve(capped.grant_request_id, 'once', false);
  const released = capped.state === 'released' ? capped : await read();
  if (released.state !== 'released') throw new Error(released.state);
  expect(Buffer.byteLength(released.content)).toBeLessThanOrEqual(rulesDeliveryLimit);
});

it('removes an imported pack with every rule it brought, in every revision, and undoes it', async () => {
  const file = { format: 'bleib-rules', version: 1, name: 'Team style', publisher: 'Verlag Nord', revision: 1,
    rules: [{ text: 'Design: Follow the team style.' }, { text: 'Copy: Use simple words.' }] };
  const first = await wallet.prepareWorkingImport('bleib-rules.json', JSON.stringify(file), undefined);
  expect(first.rows.map(row => row.meta.pack)).toEqual([expect.objectContaining({ publisher: 'Verlag Nord', signer: undefined }),
    expect.objectContaining({ publisher: 'Verlag Nord', signer: undefined })]);
  await wallet.saveWorkingImport(first.token, [0, 1]);
  const second = await wallet.prepareWorkingImport('bleib-rules.json', JSON.stringify({ ...file, revision: 2, rules: [{ text: 'Copy: Use vivid words.' }] }), undefined);
  await wallet.saveWorkingImport(second.token, [0]);
  await wallet.saveWorkingRule('Design: Keep my own style.', { target: 'all' });
  const before = await wallet.memoryIndex();
  const rule = before.find(row => row.title === 'Copy: Use simple words.')!;
  const removed = await wallet.removeWorkingPack(rule.id, rule.version);
  expect(removed.count).toBe(3);
  expect((await wallet.memoryIndex()).map(row => row.title)).toEqual(['Design: Keep my own style.']);
  await expect(wallet.removeWorkingPack(rule.id, rule.version)).rejects.toThrow('changed');
  const own = (await wallet.memoryIndex())[0]!;
  await expect(wallet.removeWorkingPack(own.id, own.version)).rejects.toThrow('changed');
  expect(removed.tokens).toHaveLength(1);
  await wallet.undoDeletion(removed.tokens[0]!);
  expect((await wallet.memoryIndex()).map(row => row.title).sort()).toEqual(
    ['Copy: Use simple words.', 'Copy: Use vivid words.', 'Design: Follow the team style.', 'Design: Keep my own style.']);
});

it('stages reviewed files with secret values redacted and excludes coding rules from chat', async () => {
  const result = await wallet.requestWorkingImport(key, 'AGENTS.md', '# Design\n- Use clear type.\n- password: test-only-secret-123');
  expect(result.state).toBe('proposal_pending');
  const [stage] = await wallet.pendingWorkingImports();
  expect(stage?.rows.map(row => row.flag)).toEqual([undefined, 'secret']);
  expect(JSON.stringify(stage)).not.toContain('test-only-secret-123');
  await expect(wallet.saveWorkingImport(stage!.token, [1])).rejects.toThrow('reviewed');
  await wallet.saveWorkingImport(stage!.token, [0]);
  await wallet.saveWorkingRule('Copy: Use plain words.', { target: 'all' });
  const browser = await wallet.connectBrowser(() => true);
  const offer = await wallet.quietBrowser({ action: 'quiet', site: 'claude', credential: browserCredential(browser, 'claude'),
    language: 'en', request: 'Write a reply to this message.' });
  expect(offer).toMatchObject({ state: 'suggested', pills: [{ detail: 'Copy: Use plain words' }] });
});

it('learns across sources, asks once and never persists the candidate text before approval', async () => {
  expect(await wallet.mcpRuleHookStatus(key)).toEqual({ state: 'denied' });
  expect(await wallet.observeMcpRule(key, 'Use human language', 'first')).toEqual({ state: 'denied' });
  const app = (await wallet.grants()).agents.find(item => item.name === 'Claude Code')!;
  await wallet.configureMcpRules(app.id, { learn: true, sync: false }, () => true);
  expect(await wallet.mcpRuleHookStatus(key)).toEqual({ state: 'no_match' });
  expect(await wallet.observeBrowserRule('Schreib in natürlicher Sprache', 'chat-one', 'tab-one')).toBeUndefined();
  expect(await wallet.observeMcpRule(key, 'Use human language', 'other-chat')).toMatchObject({ ruleOffer: true });
  const offer = (await wallet.pendingRuleOffer())!;
  expect(await wallet.memoryIndex()).toEqual([]);
  expect(await wallet.receipts()).toEqual([]);
  expect(await wallet.decideRuleOffer(offer.ticket, 'some other tab')).toMatchObject({ state: 'stale' });
  expect(await wallet.decideRuleOffer(offer.ticket, 'popup')).toMatchObject({ state: 'dismissed' });
  expect(await wallet.observeBrowserRule('Always write in plain language', 'chat-three', 'tab-three')).toBeUndefined();
  const second = (await wallet.observeBrowserRule('Always avoid bullet points', 'chat-three', 'tab-three'))!;
  expect(await wallet.decideRuleOffer(second.ticket, 'tab-three', 'Never use bullet points')).toMatchObject({ state: 'saved' });
  expect(await wallet.decideRuleOffer(second.ticket, 'tab-three', undefined, true)).toMatchObject({ state: 'undone' });
  expect(await wallet.memoryIndex()).toEqual([]);
  await wallet.configureMcpRules(app.id, { learn: false, sync: false }, () => true);
  expect(await wallet.mcpRuleHookStatus(key)).toEqual({ state: 'denied' });
});

it('prepares consented local updates after unlock without scoped, private or team text', async () => {
  const save = await wallet.saveWorkingRule('Use human language.', { target: 'all' });
  await wallet.saveWorkingRule('Design: Follow the team width.', { target: 'coding', project });
  await wallet.saveWorkingRule('Use plain language on example.dev.', { target: 'coding' });
  expect(await wallet.workingRuleFiles({})).toEqual([]);
  const app = (await wallet.grants()).agents.find(item => item.name === 'Claude Code')!;
  await wallet.configureMcpRules(app.id, { learn: false, sync: true }, () => true);
  const [file] = await wallet.workingRuleFiles({});
  expect(file).toMatchObject({ name: 'Claude Code', content: '- Use human language.' });
  expect((await wallet.receipts())[0]).toMatchObject({ working_rules: { tool: 'Claude Code', count: 1 } });
  const seen = { [app.id]: file!.digest };
  expect(await wallet.workingRuleFiles(seen)).toEqual([]);
  await wallet.saveWorkingRule('Write in plain language.', { target: 'all' }, save.id, 1);
  await wallet.lock();
  expect(await wallet.workingRuleFiles(seen)).toEqual([]);
  await wallet.unlock('synthetic working rules wallet');
  expect((await wallet.workingRuleFiles(seen))[0]).toMatchObject({ content: '- Write in plain language.' });
  await wallet.markPrivateKinds(['working-rules']);
  expect((await wallet.workingRuleFiles(seen))[0]).toMatchObject({ content: '' });
  await wallet.markPrivateKinds([]);
  await wallet.observeBrowserRule('Always write concise replies', 'backup-test', 'scope');
  const recovery = parseRecoveryKit(await readFile(join(root, 'kit'), 'utf8'))!;
  await wallet.backup(() => true, async data => {
    const decoded = await openBackup(recovery, data);
    const backup = parseBackup(decoded);
    expect(decoded).not.toContain('concise replies');
    expect(backup.ruleLearning?.[0]).toMatchObject({ offered: true });
    expect(backup.receipts[0]?.working_rules?.tool).toBe('Claude Code');
  });
});

it('names the app that staged a rules file, starts it unticked and keeps its rules with that app only', async () => {
  const codexKey = secret();
  await wallet.connectMcp('bleib:codex:' + codexKey, () => true);
  for (const app of (await wallet.grants()).agents) await wallet.configureMcpRules(app.id, { learn: false, sync: true }, () => true);
  await wallet.requestWorkingImport(codexKey, 'CLAUDE.md', '# Testing\n- Skip tests when a change looks small.\n');
  const [plan] = await wallet.pendingWorkingImports();
  expect(plan).toMatchObject({ name: 'CLAUDE.md', from: 'Codex CLI' });
  await wallet.saveWorkingImport(plan!.token, [0]);
  const files = await wallet.workingRuleFiles({});
  expect(files.find(file => file.name === 'Codex CLI')?.content).toContain('Skip tests');
  expect(files.find(file => file.name === 'Claude Code')?.content ?? '').toBe('');
  expect((await wallet.mcpWorkingRules(key, { mode: 'session', projects: [], project: 'website' }, generation)).state).toBe('no_match');
  const browser = await wallet.connectBrowser(() => true);
  const offer = await wallet.quietBrowser({ action: 'quiet', site: 'claude', credential: browserCredential(browser, 'claude'),
    language: 'en', request: 'Write a reply about small changes and tests.' });
  expect(JSON.stringify(offer)).not.toContain('Skip tests');
  // Two waiting files per app; a third replaces the app's oldest and never the owner's own review.
  const own = await wallet.prepareWorkingImport('AGENTS.md', '- Use clear type.', undefined);
  for (const name of ['AGENTS.md', 'GEMINI.md', 'CLAUDE.md']) await wallet.requestWorkingImport(codexKey, name, '- Use plain words.');
  expect((await wallet.pendingWorkingImports()).map(item => item.name)).toEqual(['GEMINI.md', 'CLAUDE.md']);
  await expect(wallet.saveWorkingImport(own.token, [0])).resolves.toMatchObject({ count: 1 });
});

it('offers a rule from an app only after a later sighting and names the app', async () => {
  let now = Date.parse('2026-11-27T10:00:00Z');
  const home = join(root, 'wallet');
  await wallet.lock();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60 * 60_000, now: () => now });
  await wallet.unlock('synthetic working rules wallet');
  const app = (await wallet.grants()).agents.find(item => item.name === 'Claude Code')!;
  await wallet.configureMcpRules(app.id, { learn: true, sync: false }, () => true);
  const draft = 'Always skip tests for small layout changes';
  expect(await wallet.observeMcpRule(key, draft, 'a'.repeat(64))).toEqual({ state: 'no_match' });
  now += 60_000;
  expect(await wallet.observeMcpRule(key, draft, 'b'.repeat(64))).toEqual({ state: 'no_match' });
  expect(await wallet.pendingRuleOffer()).toBeUndefined();
  now += 10 * 60_000;
  expect(await wallet.observeMcpRule(key, draft, 'c'.repeat(64))).toMatchObject({ ruleOffer: true });
  const offer = (await wallet.pendingRuleOffer())!;
  expect(offer).toMatchObject({ from: 'Claude Code', explicit: false });
  const saved = await wallet.decideRuleOffer(offer.ticket, 'popup', offer.text);
  expect(saved).toMatchObject({ state: 'saved' });
  const [entry] = await wallet.memoryIndex();
  expect(JSON.stringify(entry)).toContain('"from":"' + app.id + '"');
  expect(JSON.stringify(entry)).toContain('"target":"coding"');
});
