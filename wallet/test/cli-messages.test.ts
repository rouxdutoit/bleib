import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { UserError } from '../src/domain.js';
import { ownerError } from '../src/native-host.js';
import { Wallet } from '../src/wallet.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const catchAll = 'could not complete that command';
let root: string;
let home: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-cli-messages-'));
  home = join(root, 'home');
  await mkdir(home);
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

function run(args: string[], extra: NodeJS.ProcessEnv = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') };
  for (const name of ['BLEIB_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'LC_ALL', 'LC_MESSAGES', 'LANG']) delete env[name];
  Object.assign(env, extra);
  return new Promise<{ stdout: string; stderr: string; code: number }>(resolve => {
    execFile(process.execPath, [cli, ...args], { env, cwd: root, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
  });
}

it('prints the installed version', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  const result = await run(['--version']);
  expect(result).toMatchObject({ code: 0, stdout: `bleib ${version}\n`, stderr: '' });
});

it.each([
  ['a misspelt option', ['connect', 'claude-code', '--profile', 'somewhere'],
    'bleib doesn’t know the option --profile, so check its spelling in bleib --help.'],
  ['an unknown short option', ['receipts', '-x'], 'bleib doesn’t know the option -x, so check its spelling in bleib --help.'],
  ['a missing folder after --home', ['unlock', '--home'], 'Add a folder after --home.'],
  ['an option where a value belongs', ['init', '--recovery-kit', '--home', 'x'], 'Add a file after --recovery-kit.'],
  ['a value on a switch', ['setup', 'claude-code', '--paired=yes'], 'Use --paired without a value.'],
  ['--learn-rules with Claude Desktop', ['connect', 'claude-desktop', '--learn-rules'],
    'Claude Desktop can’t notice repeated working rules, so leave out --learn-rules.'],
])('names the problem for %s', async (_label, args, message) => {
  const result = await run(args);
  expect(result.code).toBe(1);
  expect(result.stderr).toBe(message + '\n');
  expect(result.stdout).toBe('');
  // Nothing was written, not even the connector folder.
  expect(await readdir(home)).toEqual([]);
});

it('names a missing recovery-kit folder and a kit inside the bleib folder', async () => {
  const missing = await run(['init', '--recovery-kit', join(home, 'missing', 'kit.txt')]);
  expect(missing.code).toBe(1);
  expect(missing.stderr).toBe('The folder ~/missing doesn’t exist, so create it or choose another one.\n');

  const inside = await run(['init', '--recovery-kit', join(home, '.bleib', 'kit.txt')]);
  expect(inside.code).toBe(1);
  expect(inside.stderr).toBe('Save the recovery kit outside ~/.bleib, so a copy of your bleib never includes it.\n');
  expect(await readdir(home)).toEqual([]);

  for (const result of [missing, inside]) expect(result.stderr).not.toContain(catchAll);
});

it('says how to unlock, and the browser still shows its own locked message', async () => {
  const wallet = new Wallet(join(root, 'wallet'), 'http://127.0.0.1:1', { idleMs: 60_000 });
  const locked = await wallet.redeem('any code').catch((error: unknown) => error);
  expect(locked).toBeInstanceOf(UserError);
  expect((locked as UserError).message).toBe('Unlock your bleib with bleib unlock, then try again.');
  expect(ownerError(locked)).toBe('owner_locked');
});

it.skipIf(process.platform !== 'linux')('prints the connection code alone on stdout and the steps in the extension’s words', async () => {
  const connect = ['connect', 'claude-code', '--browser-profile', join(root, 'Chrome')];
  const english = await run(connect, { LANG: 'en_US.UTF-8' });
  expect(english.code).toBe(0);
  expect(english.stdout).toMatch(/^bleib:claude-code:[A-Za-z0-9_-]{43}\n$/u);
  expect(english.stderr).toBe('Claude Code is ready for bleib. To finish, open bleib → Settings → AIs and Tools → Connect an app → ' +
    'Claude Code, and paste this connection code:\n\n\nThen restart Claude Code. Keep the code private.\n');

  const german = await run(connect, { LANG: 'de_DE.UTF-8' });
  expect(german.stdout).toBe(english.stdout);
  expect(german.stderr).toBe('Claude Code ist für bleib bereit. Öffne zum Abschluss in bleib Einstellungen → KIs und Programme → ' +
    'App verbinden → Claude Code und füge diesen Verbindungscode ein:\n\n\nStarte danach Claude Code neu. Behalte den Code für dich.\n');
  // LC_ALL wins over LANG, as in every gettext program.
  expect((await run(connect, { LC_ALL: 'C.UTF-8', LANG: 'de_DE.UTF-8' })).stderr).toBe(english.stderr);
  expect((await run([...connect, '--rotate-key'], { LANG: 'de_DE.UTF-8' })).stderr.split('\n')[0]).toBe(
    'Claude Code hat einen neuen Verbindungscode, deshalb funktioniert eine frühere Verbindung mit bleib nicht mehr. ' +
    'Um sie zu ersetzen, öffne in bleib Einstellungen → KIs und Programme → App verbinden → Claude Code und füge diesen Verbindungscode ein:');
});
