import { spawn } from 'node:child_process';
import { isAbsolute, join } from 'node:path';
import { sha256, UserError } from './domain.js';

function command(executable: string, args: string[], input?: string) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const buffers: Buffer[] = [];
    child.stderr.resume();
    child.stdout.on('data', chunk => buffers.push(chunk));
    child.on('error', () => reject(new UserError('Your system keyring could not be opened.')));
    child.on('close', code => code === 0 ? resolve(Buffer.concat(buffers).toString('utf8'))
      : code === 3 && executable.endsWith('/bleib-keychain') && args[0] === 'lookup' ? resolve('')
      : reject(new UserError('Your system keyring could not finish that step.')));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

export class Keyring {
  private readonly id: string;
  constructor(home: string, private readonly platform = process.platform, private readonly run = command) {
    this.id = sha256(home);
  }

  private helper() {
    const resources = process.env.BLEIB_DESKTOP_RESOURCES;
    if (!resources || !isAbsolute(resources)) throw new UserError('Open the signed bleib desktop application.');
    return join(resources, 'bleib-keychain');
  }

  private invoke(action: 'store' | 'lookup', kind: 'unlock' | 'recovery', input?: string) {
    if (kind !== 'unlock') throw new UserError('Save recovery information outside this device.');
    if (this.platform !== 'darwin') throw new UserError('Enter your passphrase to unlock on this platform.');
    return this.run(this.helper(), [action, this.id, kind], input);
  }

  async store(kind: 'unlock' | 'recovery', value: string) {
    await this.invoke('store', kind, value);
  }

  async read(kind: 'unlock' | 'recovery') { return this.invoke('lookup', kind); }
}

export async function desktopPassphrase(message = /^de/i.test(process.env.LANG || '') ? 'Gib deine bleib-Passphrase ein.' : 'Enter your bleib passphrase.') {
  const value = await desktopDialog(['--entry', '--hide-text', '--title', 'bleib', '--text', message]);
  return value.replace(/\r?\n$/, '');
}

export async function desktopFile(title: string, filename?: string) {
  const result = process.platform === 'linux'
    ? await command('/usr/bin/zenity', ['--file-selection', '--title', title, ...(filename ? ['--save', '--filename', filename] : [])])
    : await command('/usr/bin/osascript', ['-e', filename
      ? 'on run argv\nPOSIX path of (choose file name with prompt (item 1 of argv) default name (item 2 of argv))\nend run'
      : 'on run argv\nPOSIX path of (choose file with prompt (item 1 of argv))\nend run', title, ...(filename ? [filename] : [])]);
  return result.replace(/\r?\n$/, '');
}

export async function desktopDialog(args: string[]) {
  if (process.platform === 'linux') return command('/usr/bin/zenity', args);
  const title = 'bleib';
  const text = args[args.indexOf('--text') + 1] ?? title;
  if (args.includes('--entry')) return command('/usr/bin/osascript', ['-e',
    'on run argv\ndisplay dialog (item 1 of argv) with title "bleib" default answer "" with hidden answer\ntext returned of result\nend run', text]);
  if (args.includes('--question')) {
    const choice = (flag: string, fallback: string) => args.includes(flag) ? args[args.indexOf(flag) + 1]! : fallback;
    const german = /^de/i.test(process.env.LANG || '');
    return command('/usr/bin/osascript', ['-e',
      'on run argv\nset closeLabel to item 2 of argv\nset confirmLabel to item 3 of argv\ndisplay dialog (item 1 of argv) with title "bleib" buttons {closeLabel, confirmLabel} default button confirmLabel cancel button closeLabel\nend run',
      text, choice('--cancel-label', german ? 'Abbrechen' : 'Cancel'), choice('--ok-label', german ? 'Weiter' : 'Continue')]);
  }
  return command('/usr/bin/osascript', ['-e',
    'on run argv\ndisplay dialog (item 1 of argv) with title "bleib" buttons {"OK"} default button "OK"\nend run', text]);
}
