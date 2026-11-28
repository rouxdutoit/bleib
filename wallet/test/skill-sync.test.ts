import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { secret } from '../src/domain.js';
import { encodeNativeFrame, NativeFrames } from '../src/native-frames.js';
import { rulesSkillZip, trimmedInstructions } from '../src/skill-export.js';
import { parseSkill } from '../src/skill-file.js';
import { readSkillZip } from '../src/skill-zip.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

let root: string;
let wallet: Wallet;
let claudeKey: string;
let codexKey: string;
const passphrase = 'synthetic skill sync wallet';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-skill-sync-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 });
  await wallet.unlock(passphrase);
  claudeKey = secret();
  codexKey = secret();
  await wallet.connectMcp('bleib:claude-code:' + claudeKey, () => true);
  await wallet.connectMcp('bleib:codex:' + codexKey, () => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

const fileFor = async (name: string, seen = {}) => (await wallet.workingRuleFiles(seen)).find(file => file.name === name);

it('prepares skill content after a rule change and after unlock, without app-only rules in the shared folder', async () => {
  const saved = await wallet.saveWorkingRule('Use human language.', { target: 'all' });
  for (const app of (await wallet.grants()).agents) await wallet.configureMcpRules(app.id, { learn: false, sync: true }, () => true);
  await wallet.requestWorkingImport(codexKey, 'SKILL.md', '---\nname: testing\ndescription: Tests.\n---\n- Run the focused tests first.\n');
  const [plan] = await wallet.pendingWorkingImports();
  await wallet.saveWorkingImport(plan!.token, [0]);
  const codex = (await fileFor('Codex CLI'))!;
  expect(codex.content).toBe('- Use human language.\n- Run the focused tests first.');
  expect(codex.skill).toBe('- Use human language.');
  const claude = (await fileFor('Claude Code'))!;
  expect(claude).toMatchObject({ content: '- Use human language.', skill: '- Use human language.' });
  const seen = { [claude.id]: claude.digest, [codex.id]: codex.digest };
  expect(await wallet.workingRuleFiles(seen)).toEqual([]);
  await wallet.saveWorkingRule('Write in plain language.', { target: 'all' }, saved.id, 1);
  await wallet.lock();
  expect(await wallet.workingRuleFiles(seen)).toEqual([]);
  await wallet.unlock(passphrase);
  expect((await wallet.workingRuleFiles(seen)).map(file => [file.name, file.skill])).toEqual(
    expect.arrayContaining([['Claude Code', '- Write in plain language.'], ['Codex CLI', '- Write in plain language.']]));
  await wallet.markPrivateKinds(['working-rules']);
  expect((await fileFor('Codex CLI', seen))).toMatchObject({ content: '', skill: '' });
});

it('returns the skill content with an approved manual sync and an empty one for remove', async () => {
  await wallet.saveWorkingRule('Use human language.', { target: 'coding' });
  const sync = { mode: 'sync', projects: [], operation: randomUUID() } as const;
  const need = await wallet.mcpWorkingRules(codexKey, { ...sync, projects: [] }, 'generation');
  if (need.state !== 'approval_required') throw new Error(need.state);
  await wallet.approve(need.grant_request_id, 'once', false);
  expect(await wallet.mcpWorkingRules(codexKey, { ...sync, projects: [] }, 'generation'))
    .toMatchObject({ state: 'released', content: '- Use human language.', skill: '- Use human language.' });
  const session = await wallet.mcpWorkingRules(codexKey, { mode: 'session', projects: [] }, 'generation');
  expect(session).not.toHaveProperty('skill');
});

it('gives the extension everyday rules to export as a zip or trimmed instructions', async () => {
  await wallet.saveWorkingRule('Use human language.', { target: 'all' });
  await wallet.saveWorkingRule('Writing: Use a warm tone.', { target: 'chat' });
  await wallet.saveWorkingRule('Testing: Run the focused tests.', { target: 'coding' });
  await wallet.saveWorkingRule('Design: Follow the team width.', { target: 'chat', project: { kind: 'workspace', value: 'Studio' } });
  const rules = await wallet.exportableWorkingRules();
  expect(rules).toEqual(['Use human language.', 'Writing: Use a warm tone.']);
  const [skill] = await readSkillZip(rulesSkillZip(rules));
  expect(parseSkill(skill!.text, 'bleib-rules').body).toContain('- Use human language.\n- Writing: Use a warm tone.\n');
  expect(trimmedInstructions(rules, 'chatgpt-free').included).toBe(2);
  await wallet.markPrivateKinds(['working-rules']);
  expect(await wallet.exportableWorkingRules()).toEqual([]);
});

function startHost(managed: string, connector: string) {
  const caller = 'chrome-extension://' + 'a'.repeat(32) + '/';
  const runtime = new URL('../dist/mcp-runtime.cjs', import.meta.url).pathname;
  const child = spawn(process.execPath, [runtime, 'host', connector, caller, '--managed-home', managed, caller]);
  const parser = new NativeFrames();
  const frames: unknown[] = [];
  child.stdout.on('data', bytes => parser.push(bytes as Buffer, value => frames.push(value)));
  return { child, frames };
}

// Waits for the native host's reply, not for a fixed number of polls: a host started under a loaded full gate can take
// several seconds, so the deadline is generous and the test's own timeout above it.
async function until(check: () => boolean, deadline = Date.now() + 20_000) {
  while (!check() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
  expect(check()).toBe(true);
}

it('keeps the skill folders current through the native host, like the managed blocks', async () => {
  const managed = join(root, 'home');
  const connector = join(root, 'connector');
  await mkdir(managed, { mode: 0o700 });
  let host: ChildProcessWithoutNullStreams | undefined;
  try {
    const started = startHost(managed, connector);
    host = started.child;
    const { frames } = started;
    await until(() => frames.length >= 2);
    expect(frames.slice(0, 2)).toEqual([{ type: 'working-rule-skills-ready' }, { type: 'working-rule-file-ready' }]);
    const send = (frame: object) => {
      const id = randomUUID();
      host!.stdin.write(encodeNativeFrame({ ...frame, id }));
      return id;
    };
    const done = (id: string) => frames.find(frame => (frame as { id?: string }).id === id) as { outcome: string } | undefined;
    const write = send({ type: 'working-rule-files', client: 'codex', content: '- Use plain words.\n- Codex only.', skill: '- Use plain words.' });
    await until(() => Boolean(done(write)));
    expect(done(write)?.outcome).toBe('written');
    const shared = await readFile(join(managed, '.agents/skills/bleib-rules/SKILL.md'), 'utf8');
    expect(parseSkill(shared, 'bleib-rules').body).toContain('- Use plain words.\n');
    expect(shared).not.toContain('Codex only');
    expect(await readFile(join(managed, '.codex/AGENTS.md'), 'utf8')).toContain('- Codex only.');
    const again = send({ type: 'working-rule-files', client: 'gemini', content: '- Use plain words.', skill: '- Use plain words.' });
    await until(() => Boolean(done(again)));
    expect(await readFile(join(managed, '.agents/skills/bleib-rules/SKILL.md'), 'utf8')).toBe(shared);
    const legacy = send({ type: 'working-rule-file', client: 'claude-code', content: '- Use plain words.' });
    await until(() => Boolean(done(legacy)));
    expect(await readFile(join(managed, '.claude/skills/bleib-rules/SKILL.md'), 'utf8')).toContain('- Use plain words.');
    const remove = send({ type: 'working-rule-files', client: 'codex', content: '', skill: '' });
    await until(() => Boolean(done(remove)));
    await expect(stat(join(managed, '.agents/skills/bleib-rules'))).rejects.toThrow();
    expect(await readFile(join(managed, '.codex/AGENTS.md'), 'utf8')).not.toContain('bleib:start');
  } finally {
    host?.stdin.end();
    host?.kill();
  }
}, 60_000);
