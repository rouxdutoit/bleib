import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Encrypter, generateX25519Identity, identityToRecipient } from 'age-encryption';
import { afterEach, expect, it } from 'vitest';
import { oldTestBackup, oldTestWallet } from '../src/age.js';
import { openBackup } from '../src/backup.js';
import { restoreBackupFile } from '../src/owner-files.js';
import { Store, verifyHome } from '../src/store.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
let root = '';
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); });

function run(args: string[], input = '') {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: root, env: { ...process.env, HOME: root, PATH: '' } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += String(chunk); });
    child.stderr.on('data', chunk => { stderr += String(chunk); });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

it('refuses a synthetic v1 wallet in serve, open and doctor without changing it', async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-old-wallet-'));
  const home = join(root, 'wallet');
  await mkdir(home, { mode: 0o700 });
  const recipient = await identityToRecipient(await generateX25519Identity());
  const envelope = JSON.stringify({ version: 1, recipient, salt: '0'.repeat(32), nonce: '0'.repeat(24),
    tag: '0'.repeat(32), identity: '0'.repeat(148), keyOrigin: 'local' });
  const file = join(home, 'identity.json');
  await writeFile(file, envelope);
  const before = await stat(file);
  await expect(verifyHome(home)).rejects.toThrow(oldTestWallet);
  await expect(Store.unlock(home, 'synthetic passphrase')).rejects.toThrow(oldTestWallet);
  const serve = await run(['--home', home, 'serve']);
  expect(serve.code).toBe(1);
  expect(serve.stderr).toContain(oldTestWallet);
  const doctor = await run(['--home', home, 'doctor']);
  expect(doctor.code).toBe(1);
  expect(doctor.stdout).toContain(`Check   ${oldTestWallet}`);
  expect(await readFile(file, 'utf8')).toBe(envelope);
  expect((await stat(file)).mtimeMs).toBe(before.mtimeMs);
  expect(await readdir(home)).toEqual(['identity.json']);
});

it('refuses an old classical backup before reading the kit or creating a wallet', async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-old-backup-'));
  const identity = await generateX25519Identity();
  const encrypt = new Encrypter();
  encrypt.addRecipient(await identityToRecipient(identity));
  const bytes = await encrypt.encrypt('{"format":"synthetic-v1"}');
  const backup = join(root, 'backup.age');
  const home = join(root, 'restored');
  await writeFile(backup, bytes);
  await expect(openBackup(identity, bytes)).rejects.toThrow(oldTestBackup.en);
  await expect(restoreBackupFile(home, backup, join(root, 'missing-kit'), 'synthetic passphrase')).rejects.toThrow(oldTestBackup.en);
  const result = await run(['--home', home, 'restore', backup, join(root, 'missing-kit')], 'synthetic passphrase\nsynthetic passphrase\n');
  expect(result.code).toBe(1);
  expect(result.stderr).toContain(oldTestBackup.en);
  expect(await readFile(backup)).toEqual(Buffer.from(bytes));
  expect(await readdir(root)).toEqual(['backup.age']);
});
