import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callOwner, startDaemon } from './daemon.js';
import { prepareKit } from './store.js';
import { secret, UserError } from './domain.js';
import { desktopDialog, Keyring } from './keyring.js';
import { installBrowserHost } from './native-host.js';

function open(url: string) {
  const child = spawn(process.platform === 'darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open', [url], { stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

async function initialize(home: string, keyring: Keyring) {
  await desktopDialog(['--question', '--title', 'bleib', '--text',
    'Create your wallet using your system keyring? Your recovery key will be saved there too. Export a separate recovery copy from your password manager to protect against losing this device.']);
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

export async function desktop(home: string, cli: string) {
  const keyring = new Keyring(home);
  const exists = await stat(join(home, 'identity.json')).then(() => true, error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  });
  const passphrase = exists ? await keyring.read('unlock') : await initialize(home, keyring);
  if (!passphrase) throw new UserError('Your system keyring did not unlock the wallet.');
  const connected = await callOwner(home, { action: 'unlock', passphrase }).then(() => true, () => false);
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  if (!connected) {
    daemon = await startDaemon(home, { idleMs: 15 * 60_000, systemUnlock: () => keyring.read('unlock') });
    await daemon.wallet.unlock(passphrase);
  }
  await installBrowserHost(home, 'firefox', 'bleib@bleib.dev', cli);
  const chromeId = process.env.BLEIB_CHROME_EXTENSION_ID;
  if (chromeId) await installBrowserHost(home, 'chrome', chromeId, cli);
  const path = await callOwner(home, { action: 'ui' }) as string;
  const { walletOrigin } = await import('./daemon.js');
  open(walletOrigin(home) + path);
  if (daemon) {
    const stop = () => { void daemon!.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
}
