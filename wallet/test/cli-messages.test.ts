import { execFile } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { UserError } from '../src/domain.js';
import { ownerError } from '../src/native-host.js';
import { Wallet } from '../src/wallet.js';
import { prepareKit } from '../src/store.js';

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
  for (const name of ['BLEIB_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'LC_ALL', 'LC_MESSAGES', 'LANG', 'BLEIB_DESKTOP_RESOURCES']) delete env[name];
  Object.assign(env, extra);
  return new Promise<{ stdout: string; stderr: string; code: number }>(resolve => {
    execFile(process.execPath, [cli, ...args], { env, cwd: root, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ stdout, stderr, code: error ? 1 : 0 }));
  });
}

async function mockDesktopDialogs() {
  const preload = join(root, 'mock-dialog.cjs');
  await writeFile(preload, `
    const childProcess = require('node:child_process');
    const { EventEmitter } = require('node:events');
    const { PassThrough } = require('node:stream');
    const spawn = childProcess.spawn;
    childProcess.spawn = function (executable, args, options) {
      if (executable === '/usr/bin/python3' && args[1]?.endsWith('/owner.py')) {
        process.stderr.write('owner: launched\\n');
        const child = new EventEmitter();
        child.stdin = new PassThrough();
        child.stdout = new PassThrough();
        child.exitCode = null;
        process.nextTick(() => {
          child.exitCode = 1;
          child.stdout.end();
          child.emit('close', 1);
        });
        return child;
      }
      if (executable !== '/usr/bin/zenity' && executable !== '/usr/bin/osascript') return spawn.call(this, executable, args, options);
      process.stderr.write('dialog: ' + args[0] + '\\n');
      const child = new EventEmitter();
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      process.nextTick(() => {
        if (args.includes('--entry')) child.stdout.write('synthetic test passphrase\\n');
        if (args.includes('--error')) process.stderr.write(args[args.indexOf('--text') + 1] + '\\n');
        child.stdout.end();
        child.stderr.end();
        child.emit('close', args.includes('--question') || args.includes('--file-selection') ? 1 : 0);
      });
      return child;
    };
    require('node:module').syncBuiltinESMExports();
  `);
  return `${process.env.NODE_OPTIONS ?? ''} --require=${preload}`.trim();
}

async function desktopResources() {
  const resources = join(root, 'resources');
  await mkdir(join(resources, 'owner'), { recursive: true });
  for (const file of ['owner/owner.html', 'owner/owner.js', 'owner/design.css', 'owner.py']) {
    await writeFile(join(resources, file), 'synthetic desktop resource');
  }
  return resources;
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

it.each(['unset', 'relative', 'missing', 'incomplete'])('bleib ui leaves a fresh home untouched when resources are %s', async state => {
  const resources = join(root, 'resources');
  if (state === 'incomplete') {
    await mkdir(join(resources, 'owner'), { recursive: true });
    await writeFile(join(resources, 'owner', 'owner.html'), 'synthetic owner');
  }
  const separateHome = join(root, 'separate', 'wallet');
  const args = state === 'unset' ? ['ui'] : ['ui', '--home', separateHome];
  const result = await run(args, {
    NODE_OPTIONS: await mockDesktopDialogs(),
    ...(state === 'unset' ? {} : { BLEIB_DESKTOP_RESOURCES: state === 'relative' ? 'relative/resources' : resources }),
  });
  expect(result).toEqual({ code: 1, stdout: '',
    stderr: 'The bleib desktop app isn’t available yet; open bleib in the browser extension.\n' });
  expect(await readdir(home)).toEqual([]);
  await expect(lstat(join(root, 'separate'))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('bleib ui leaves an existing wallet untouched when desktop resources are missing', async () => {
  const phrase = 'synthetic test passphrase';
  const setup = await prepareKit(join(home, '.bleib'), join(root, 'kit.txt'));
  await setup.confirm(setup.word, phrase);
  const before = await readdir(home, { recursive: true });
  const result = await run(['ui'], { NODE_OPTIONS: await mockDesktopDialogs() });
  expect(result).toEqual({ code: 1, stdout: '',
    stderr: 'The bleib desktop app isn’t available yet; open bleib in the browser extension.\n' });
  expect(await readdir(home, { recursive: true })).toEqual(before);
});

it.skipIf(process.platform !== 'linux')('bleib ui still starts setup when desktop resources are present', async () => {
  const result = await run(['ui'], { BLEIB_DESKTOP_RESOURCES: await desktopResources(), NODE_OPTIONS: await mockDesktopDialogs() });
  expect(result).toEqual({ code: 1, stdout: '',
    stderr: 'dialog: --question\ndialog: --file-selection\ndialog: --error\nSave your recovery kit to continue.\n' });
  expect(await readdir(home)).toEqual([]);
});

it.skipIf(process.platform !== 'linux')('bleib ui still opens the owner view for an existing wallet with resources', async () => {
  const setup = await prepareKit(join(home, '.bleib'), join(root, 'kit.txt'));
  await setup.confirm(setup.word, 'synthetic test passphrase');
  const result = await run(['ui'], { BLEIB_DESKTOP_RESOURCES: await desktopResources(), NODE_OPTIONS: await mockDesktopDialogs() });
  expect(result).toEqual({ code: 1, stdout: '',
    stderr: 'dialog: --entry\ndialog: --question\nowner: launched\ndialog: --error\nThe bleib window could not open.\n' });
});

it('keeps the desktop background command unchanged without resources', async () => {
  const result = await run(['desktop', '--background'], { NODE_OPTIONS: await mockDesktopDialogs() });
  expect(result).toEqual({ code: 0, stdout: '', stderr: '' });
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

  // A repeat shows the code again only with --show-code.
  const german = await run([...connect, '--show-code'], { LANG: 'de_DE.UTF-8' });
  expect(german.stdout).toBe(english.stdout);
  expect(german.stderr).toBe('Claude Code ist für bleib bereit. Öffne zum Abschluss in bleib Einstellungen → KIs und Programme → ' +
    'App verbinden → Claude Code und füge diesen Verbindungscode ein:\n\n\nStarte danach Claude Code neu. Behalte den Code für dich.\n');
  // LC_ALL wins over LANG, as in every gettext program.
  expect((await run([...connect, '--show-code'], { LC_ALL: 'C.UTF-8', LANG: 'de_DE.UTF-8' })).stderr).toBe(english.stderr);
  const rotated = await run([...connect, '--rotate-key'], { LANG: 'de_DE.UTF-8' });
  expect(rotated.stdout).toMatch(/^bleib:claude-code:[A-Za-z0-9_-]{43}\n$/u);
  expect(rotated.stdout).not.toBe(english.stdout);
  expect(rotated.stderr.split('\n')[0]).toBe(
    'Claude Code verwendet jetzt diesen neuen Code. Bis du ihn einfügst, akzeptiert bleib noch den alten Code. Öffne in bleib ' +
    'Einstellungen → KIs und Programme → Claude Code, wähle Trennen, verbinde Claude Code dann erneut und füge diesen Code ein:');
});

it.skipIf(process.platform !== 'linux')('keeps the code of an app that is already connected off the screen unless asked', async () => {
  const connect = ['connect', 'cursor', '--browser-profile', join(root, 'Chrome')];
  const first = await run(connect, { LANG: 'en_US.UTF-8' });
  expect(first.stdout).toMatch(/^bleib:cursor:[A-Za-z0-9_-]{43}\n$/u);
  const repeat = await run(connect, { LANG: 'en_US.UTF-8' });
  expect(repeat).toEqual({ code: 0, stdout: '',
    stderr: 'Cursor is already connected to bleib. To see its connection code again, add --show-code.\n' });
  expect((await run(connect, { LANG: 'de_DE.UTF-8' })).stderr).toBe(
    'Cursor ist bereits mit bleib verbunden. Um den Verbindungscode noch einmal zu sehen, ergänze --show-code.\n');
  const shown = await run([...connect, '--show-code'], { LANG: 'en_US.UTF-8' });
  expect(shown.stdout).toBe(first.stdout);
  expect(shown.stderr.startsWith('Cursor is ready for bleib.')).toBe(true);
  // A Node.js update changes bleib's entry, so the code comes with the update notice.
  const config = join(home, '.cursor', 'mcp.json');
  const settings = JSON.parse(await readFile(config, 'utf8'));
  settings.mcpServers['bleib-extension'].command = '/old/node/bin/node';
  await writeFile(config, JSON.stringify(settings));
  expect((await run(connect, { LANG: 'en_US.UTF-8' })).stdout).toBe(first.stdout);
  const rotated = await run([...connect, '--rotate-key'], { LANG: 'en_US.UTF-8' });
  expect(rotated.stdout).toMatch(/^bleib:cursor:[A-Za-z0-9_-]{43}\n$/u);
  expect(rotated.stdout).not.toBe(first.stdout);
  expect(rotated.stderr.startsWith('Cursor now uses this new code. Until you paste it, bleib still accepts the old code. ' +
    'In bleib, open Settings → AIs and Tools → Cursor, choose Disconnect, then connect it again and paste this code:\n\n')).toBe(true);
  // --learn-rules on a connected app says the hook is new.
  expect((await run([...connect, '--learn-rules'], { LANG: 'en_US.UTF-8' })).stderr).toBe('Cursor is already connected to bleib, ' +
    'and its prompt hook is now set up. To see its connection code again, add --show-code.\n');
  expect((await run([...connect, '--learn-rules'], { LANG: 'de_DE.UTF-8' })).stderr).toBe(
    'Cursor ist bereits mit bleib verbunden. Um den Verbindungscode noch einmal zu sehen, ergänze --show-code.\n');
});

it.skipIf(process.platform !== 'linux')('repairs a broken key file only with --rotate-key', async () => {
  const connect = ['connect', 'cursor', '--browser-profile', join(root, 'Chrome')];
  expect((await run(connect)).code).toBe(0);
  const key = join(home, '.bleib-mcp', 'cursor.key');
  await chmod(key, 0o644);
  const refused = await run(connect);
  expect(refused).toMatchObject({ code: 1, stdout: '', stderr: 'The connection key file ~/.bleib-mcp/cursor.key isn’t private, ' +
    'so run this command again with --rotate-key to replace it.\n' });
  const repaired = await run([...connect, '--rotate-key']);
  expect(repaired.code).toBe(0);
  expect(repaired.stdout).toMatch(/^bleib:cursor:[A-Za-z0-9_-]{43}\n$/u);
  expect((await lstat(key)).mode & 0o777).toBe(0o600);
  // A link in place of the key is replaced itself; the file it pointed to stays as it was.
  const elsewhere = join(root, 'elsewhere.txt');
  await writeFile(elsewhere, 'not a key');
  await rm(key);
  await symlink(elsewhere, key);
  expect((await run(connect)).stderr).toContain('run this command again with --rotate-key');
  expect((await run([...connect, '--rotate-key'])).code).toBe(0);
  expect((await lstat(key)).isFile()).toBe(true);
  expect(await readFile(elsewhere, 'utf8')).toBe('not a key');
});
