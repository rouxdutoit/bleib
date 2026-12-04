import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateX25519Identity } from 'age-encryption';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { hybridIdentityRequired, parseRecoveryKit, recoveryText, requireHybridAgeHeader } from '../src/age.js';
import { callOwner, startDaemon } from '../src/daemon.js';
import type { ToolReply } from '../src/domain.js';
import { clients } from '../src/setup.js';
import { prepareKit } from '../src/store.js';

const bin = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const fixture = fileURLToPath(new URL('fixtures/openclaw', import.meta.url));
const passphrase = 'synthetic setup test passphrase';
let root: string;
let home: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
let kit: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bl-setup-'));
  home = join(root, 'notes');
  kit = join(root, 'kit.txt');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  daemon = await startDaemon(home, { localOnly: true, idleMs: 120_000, now: () => Date.parse('2026-11-24T12:00:00Z') });
  await daemon.wallet.unlock(passphrase);
  await daemon.wallet.importWorkspace(fixture, 'openclaw');
  await writeFile(join(root, '.claude.json'), '{"existing":"keep"}');
}, 20_000);

afterAll(async () => {
  await daemon?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

function cli(args: string[], input = '', walletHome = home) {
  const child = spawn(process.execPath, [bin, '--home', walletHome, ...args], {
    cwd: root, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
  const done = new Promise<string>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve(output) : reject(new Error(`CLI exited with ${code}\n${errors}`)));
  });
  child.stdin.end(input);
  return done;
}

type Stdio = { command: string; args: string[]; env: Record<string, string> };

it.each(clients)('prints usable %s config and connects from the generated entry', async name => {
  const { code } = await daemon.wallet.pair(name, 'local');
  const { credential } = await daemon.wallet.redeem(code);
  const output = await cli(['setup', name, '--paired'], credential + '\n');
  const config = name === 'hermes' ? parseYaml(output) : JSON.parse(output);
  const sdk = new Client({ name, version: 'test' });
  const entry = (name === 'openclaw' ? config.mcp.servers.bleib
    : name === 'hermes' ? config.mcp_servers.bleib : config.mcpServers.bleib) as Stdio;
  expect(output).not.toMatch(/localhost|127\.0\.0\.1|Authorization/u);
  await sdk.connect(new StdioClientTransport({ command: entry.command, args: entry.args, env: entry.env, stderr: 'pipe' }));
  try {
    expect((await sdk.callTool({ name: 'bleib_status' })).structuredContent).toMatchObject({ state: 'ready', agent: name });
    const ask = () => sdk.callTool({ name: 'bleib_context_request',
      arguments: { purpose: 'Pick tea', kinds: ['preferences'], question: 'Which tea?' } });
    const pending = (await ask()).structuredContent as ToolReply;
    if (pending.state !== 'approval_required') throw new Error('Missing approval');
    await daemon.wallet.approve(pending.grant_request_id, 'once', false);
    expect((await ask()).content).toEqual([{ type: 'text', text: 'My preferred tea is jasmine.' }]);
    expect(await readFile(join(root, '.claude.json'), 'utf8')).toBe('{"existing":"keep"}');
  } finally {
    await sdk.close();
  }
}, 15_000);

it('verifies and exports receipts through the packaged CLI entry point', async () => {
  expect(await cli(['verify-receipts'])).toContain('Verified 5 receipts.');
  const raw = await cli(['export-receipts'], passphrase + '\n');
  expect(raw).not.toContain('My preferred tea');
  const report = JSON.parse(raw);
  expect(report.chain.count).toBe(5);
  expect(report.receipts[0].resources[0].category).toBe('https://w3id.org/dpv/pd#Preference');
  expect(await cli(['summary'])).toContain('5 AIs saw 5 facts');
});


it('restores and recovers via the CLI using a German CRLF hybrid kit', async () => {
  const identity = parseRecoveryKit(await readFile(kit, 'utf8'))!;
  const germanKit = join(root, 'recovery-de.txt');
  const classicalKit = join(root, 'classical-recovery.txt');
  const backup = join(root, 'companion-backup.age');
  const restored = join(root, 'restored');
  const replacement = 'synthetic replacement CLI passphrase';
  await writeFile(germanKit, recoveryText(identity, '', 'de').replaceAll('\n', '\r\n'));
  await writeFile(classicalKit, `Recovery key\n${await generateX25519Identity()}\n`);
  await callOwner(home, { action: 'backup', path: backup, passphrase });
  requireHybridAgeHeader(await readFile(backup));
  await expect(cli(['restore', backup, classicalKit], `${replacement}\n${replacement}\n`, restored)).rejects.toThrow(hybridIdentityRequired.en);
  await expect(cli(['restore', backup, germanKit], `${passphrase}\n${passphrase}\n`, restored)).resolves.toContain('was restored');
  const secondDaemon = await startDaemon(restored, { idleMs: 120_000, localOnly: true });
  try {
    await expect(cli(['recover', classicalKit], '', restored)).rejects.toThrow(hybridIdentityRequired.en);
    await expect(cli(['recover', germanKit], `${replacement}\n${replacement}\n`, restored)).resolves.toContain('Passphrase reset');
    await expect(cli(['unlock'], `${replacement}\n`, restored)).resolves.toContain('Wallet unlocked');
    expect(await secondDaemon.wallet.entries()).toHaveLength(3);
  } finally {
    await secondDaemon.close();
  }
});
