import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { secret } from '../src/domain.js';
import { endpointId, privateConnector, publishEndpoint, socketPath } from '../src/mcp-endpoint.js';
import { mcpEnvelope, mcpPacket, openMcp, sealMcp, type McpRequest } from '../src/mcp-protocol.js';
import { encodeNativeFrame, NativeFrames } from '../src/native-frames.js';
import { writeSkillZip } from '../src/skill-zip.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
let home: string;
let server: Server;
let requests: McpRequest[];
let reply: (request: McpRequest) => unknown;
const skillText = (name: string, body: string) => '---\nname: ' + name + '\ndescription: ' + name + '\n---\n' + body;

// Stands in for the browser extension behind the native host: it opens each sealed request and seals the answer.
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'bleib-skill-cli-'));
  requests = [];
  const root = join(home, '.bleib-mcp');
  await privateConnector(root);
  const keys: Record<string, string> = {};
  for (const client of ['claude-code', 'codex', 'cursor', 'gemini']) {
    keys[client] = secret();
    await writeFile(join(root, client + '.key'), keys[client]!, { mode: 0o600 });
  }
  const id = endpointId();
  server = createServer(socket => {
    const parser = new NativeFrames();
    socket.on('data', bytes => parser.push(bytes, value => void (async () => {
      const envelope = mcpEnvelope.parse(value);
      for (const key of Object.values(keys)) {
        const packet = await openMcp(envelope, key, envelope.recipient).catch(() => undefined);
        if (!packet) continue;
        const { request } = mcpPacket.parse(packet);
        requests.push(request);
        socket.end(encodeNativeFrame(await sealMcp(reply(request), key, envelope.recipient, envelope.nonce)));
        return;
      }
    })()));
  });
  await new Promise<void>(resolve => server.listen(socketPath(root, id), resolve));
  await publishEndpoint(root, id);
});
afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(home, { recursive: true, force: true });
});

function run(args: string[], input = '') {
  return new Promise<{ stdout: string; stderr: string; code: number }>(resolve => {
    const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') };
    const child = execFile(process.execPath, [cli, ...args], { env, timeout: 20_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
    child.stdin!.end(input);
  });
}

it('syncs the block and the bleib-rules skill after one confirmation and removes both', async () => {
  reply = request => request.action === 'status' ? { state: 'ready' } : request.action === 'working-rules'
    ? { state: 'released', receipt_id: 'r', content: request.mode === 'remove' ? '' : '- Use plain words.\n- Codex only.',
      skill: request.mode === 'remove' ? '' : '- Use plain words.' } : { state: 'denied' };
  const first = await run(['sync', 'codex'], 'y\n');
  expect(first).toMatchObject({ code: 0 });
  expect(first.stdout).toContain('Skill: ' + join(home, '.agents/skills/bleib-rules/SKILL.md'));
  expect(first.stdout).toContain('+ - Use plain words.');
  expect(first.stdout).toContain('Updated the bleib block and the bleib-rules skill.');
  const skill = await readFile(join(home, '.agents/skills/bleib-rules/SKILL.md'), 'utf8');
  expect(skill).toContain('- Use plain words.');
  expect(skill).not.toContain('Codex only');
  expect(await readFile(join(home, '.codex/AGENTS.md'), 'utf8')).toContain('- Codex only.');
  expect((await run(['sync', 'codex'], 'y\n')).stdout).toContain('up to date');
  const removed = await run(['sync', 'codex', '--remove'], 'y\n');
  expect(removed.stdout).toContain('Removed the bleib block and the bleib-rules skill.');
  await expect(stat(join(home, '.agents/skills/bleib-rules'))).rejects.toThrow();
  expect((await run(['sync', 'codex', '--remove'])).stdout).toContain('no bleib block');
});

it('writes project skill folders on request and gives Claude Code its block rules', async () => {
  reply = request => request.action === 'status' ? { state: 'ready' }
    : { state: 'released', receipt_id: 'r', content: '- Use plain words.' };
  const project = join(home, 'repo');
  await mkdir(project);
  const result = await run(['sync', 'claude-code', '--project', project], 'y\n');
  expect(result.stdout).toContain('can be committed');
  expect(await readFile(join(project, '.claude/skills/bleib-rules/SKILL.md'), 'utf8')).toContain('- Use plain words.');
  const older = await run(['sync', 'gemini'], 'y\n');
  expect(older.stdout).toContain('Update bleib in your browser');
  await expect(stat(join(home, '.agents/skills/bleib-rules'))).rejects.toThrow();
});

it('stages skills from the skill folders and from a zip as one review, skipping bleib-rules', async () => {
  reply = request => request.action === 'working-rules-import' ? { state: 'proposal_pending', proposal_id: 'p' } : { state: 'denied' };
  for (const [base, name] of [['.claude/skills', 'house-style'], ['.agents/skills', 'testing'], ['.gemini/skills', 'review']]) {
    await mkdir(join(home, base!, name!), { recursive: true });
    await writeFile(join(home, base!, name!, 'SKILL.md'), skillText(name!, '- Rule from ' + name + '.\n'));
  }
  await mkdir(join(home, '.claude/skills/bleib-rules'));
  await writeFile(join(home, '.claude/skills/bleib-rules/SKILL.md'), skillText('bleib-rules', '- Loop.\n'));
  const scanned = await run(['import-rules', '--skills']);
  expect(scanned.stdout).toContain('Skills in this review: house-style, testing, review');
  const staged = requests.at(-1) as Extract<McpRequest, { action: 'working-rules-import' }>;
  expect(staged).toMatchObject({ name: 'SKILL.md' });
  expect(staged.text).toContain('- Rule from testing.');
  expect(staged.text).not.toContain('Loop');
  const zip = join(home, 'skills.zip');
  await writeFile(zip, writeSkillZip([{ path: 'notes/SKILL.md', text: skillText('notes', '- Rule from notes.\n') },
    { path: 'bleib-rules/SKILL.md', text: skillText('bleib-rules', '- Loop.\n') }]));
  expect((await run(['import-rules', zip])).stdout).toContain('Skills in this review: notes');
  expect((requests.at(-1) as { text: string }).text).toBe(skillText('notes', '- Rule from notes.\n'));
  await writeFile(zip, writeSkillZip([{ path: 'wrong/SKILL.md', text: skillText('notes', '- x\n') }]));
  expect((await run(['import-rules', zip])).stderr).toContain('folder name');
});

it('names the skill folder bleib keeps current when connecting a coding tool', async () => {
  // Codex connects through its own CLI, so these runs use the tools whose settings bleib writes in the test home.
  expect((await run(['connect', 'gemini'])).stdout).toContain('keeps the skill in ~/.agents/skills/bleib-rules current');
  expect((await run(['connect', 'claude-code'])).stdout).toContain('~/.claude/skills/bleib-rules');
  expect((await run(['connect', 'cursor'])).stdout).not.toContain('skill');
});
