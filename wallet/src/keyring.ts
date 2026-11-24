import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { sha256, UserError } from './domain.js';

function command(executable: string, args: string[], input?: string) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    const buffers: Buffer[] = [];
    child.stdout.on('data', chunk => buffers.push(chunk));
    child.on('error', () => reject(new UserError('Your system keyring could not be opened.')));
    child.on('close', code => code === 0 ? resolve(Buffer.concat(buffers).toString('utf8').trimEnd())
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

  private invoke(action: 'store' | 'lookup', kind: 'unlock' | 'recovery', input?: string) {
    if (this.platform === 'linux') {
      const args = action === 'store' ? ['store', '--label', `bleib ${kind}`] : ['lookup'];
      return this.run('/usr/bin/secret-tool', [...args, 'application', 'bleib', 'wallet', this.id, 'kind', kind], input);
    }
    if (this.platform === 'darwin') {
      return this.run(join(process.env.BLEIB_DESKTOP_RESOURCES ?? '', 'bleib-keychain'), [action, this.id, kind], input);
    }
    throw new UserError('System unlock is available on macOS and Linux.');
  }

  async store(kind: 'unlock' | 'recovery', value: string) {
    await this.invoke('store', kind, value);
    if (await this.read(kind) !== value) throw new UserError('The system keyring did not retain your recovery information.');
  }

  read(kind: 'unlock' | 'recovery') {
    return this.invoke('lookup', kind);
  }
}

export async function desktopDialog(args: string[]) {
  if (process.platform === 'linux') return command('/usr/bin/zenity', args);
  const title = 'bleib';
  const text = args[args.indexOf('--text') + 1] ?? title;
  if (args.includes('--question')) {
    return command('/usr/bin/osascript', ['-e',
      'on run argv\ndisplay dialog (item 1 of argv) with title "bleib" buttons {"Cancel", "Continue"} default button "Continue"\nend run', text]);
  }
  return command('/usr/bin/osascript', ['-e',
    'on run argv\ndisplay dialog (item 1 of argv) with title "bleib" buttons {"OK"} default button "OK"\nend run', text]);
}
