import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callOwner, startDaemon } from './daemon.js';
import { prepareKit } from './store.js';
import { secret, UserError } from './domain.js';
import { desktopDialog, Keyring } from './keyring.js';
import { installBrowserHost } from './native-host.js';
import { installStartup } from './desktop-startup.js';

function open(url: string) {
  const child = spawn(process.platform === 'darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open', [url], { stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

async function initialize(home: string, keyring: Keyring) {
  const german = /(^|[_-])de(?:[_-]|$)|^de/i.test(process.env.LC_ALL || process.env.LANG || '');
  const startup = process.platform === 'linux' ? german ? ' bleib startet bei deiner Anmeldung.' : ' bleib starts when you sign in.' : '';
  const message = german
    ? 'Dein Wallet mit dem Systemschlüsselbund einrichten? Dort wird auch dein Wiederherstellungsschlüssel gespeichert.' + startup + ' Sichere zusätzlich eine Kopie außerhalb dieses Geräts.'
    : 'Create your wallet using your system keyring? Your recovery key will be saved there too.' + startup + ' Keep a separate recovery copy outside this device.';
  await desktopDialog(['--question', '--title', 'bleib', '--text', message]);
  const temp = await mkdtemp(join(tmpdir(), 'bleib-setup-'));
  try {
    const kit = join(temp, 'recovery');
    const setup = await prepareKit(home, kit);
    const contents = await readFile(kit, 'utf8');
    const word = /Confirmation word: (\S+)/.exec(contents)![1]!;
    const passphrase = secret();
    // Recovery is verified in the OS vault before any wallet file is initialized.
    await keyring.store('recovery', contents);
    await keyring.store('unlock', passphrase);
    await setup.confirm(word, passphrase);
    return passphrase;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function desktop(home: string, cli: string, background = false) {
  const keyring = new Keyring(home);
  const exists = await stat(join(home, 'identity.json')).then(() => true, error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  });
  const passphrase = exists ? await keyring.read('unlock') : await initialize(home, keyring);
  if (!passphrase) throw new UserError('Your system keyring did not unlock the wallet.');
  const connected = await callOwner(home, { action: 'unlock', passphrase }).then(() => true, error => {
    if (error instanceof UserError && error.message.startsWith('Start bleib serve')) return false;
    throw error;
  });
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  if (!connected) {
    daemon = await startDaemon(home, { idleMs: 15 * 60_000, systemUnlock: () => keyring.read('unlock'), systemRecovery: () => keyring.read('recovery') });
    await daemon.wallet.unlock(passphrase);
  }
  try {
    await installBrowserHost(home, 'firefox', 'bleib@bleib.dev', cli);
    const chromeId = process.env.BLEIB_CHROME_EXTENSION_ID;
    if (chromeId) await installBrowserHost(home, 'chrome', chromeId, cli);
    if (process.platform === 'linux') await installStartup(home, cli);
    if (!background) {
      const path = await callOwner(home, { action: 'ui' }) as string;
      const { walletOrigin } = await import('./daemon.js');
      open(walletOrigin(home) + path);
    }
  } catch (error) {
    await daemon?.close();
    throw error;
  }
  if (daemon) {
    const stop = () => { void daemon!.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
}
