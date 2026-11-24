import { readFile, writeFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { callOwner, startDaemon } from './daemon.js';
import { prepareRecovery, recoveryKit } from './store.js';
import { UserError } from './domain.js';
import { desktopDialog, desktopPassphrase, showRecovery, Keyring } from './keyring.js';
import { installBrowserHost } from './native-host.js';
import { installStartup } from './desktop-startup.js';

function open(url: string) {
  const child = spawn(process.platform === 'darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open', [url], { stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

async function initialize(home: string) {
  const setup = await prepareRecovery(home);
  await showRecovery(setup.contents);
  const passphrase = await desktopPassphrase();
  const word = /Confirmation word: (\S+)/.exec(setup.contents)![1]!;
  await setup.confirm(word, passphrase);
  return passphrase;
}

async function integrations(home: string, cli: string) {
  const path = join(home, 'desktop-consent.json');
  const agreed = await readFile(path, 'utf8').then(text => text === 'accepted\n', () => false);
  if (!agreed) {
    const german = /^de/i.test(process.env.LANG || '');
    await desktopDialog(['--question', '--title', 'bleib', '--text', german
      ? 'bleib mit deinem Browser verbinden' + (process.platform === 'linux' ? ' und bei deiner Anmeldung starten?' : '?')
      : 'Connect bleib to your browser' + (process.platform === 'linux' ? ' and start it when you sign in?' : '?')]);
    await writeFile(path, 'accepted\n', { flag: 'wx', mode: 0o600 });
  }
  await installBrowserHost(home, 'firefox', 'bleib@bleib.dev', cli);
  const chromeId = process.env.BLEIB_CHROME_EXTENSION_ID;
  if (chromeId) await installBrowserHost(home, 'chrome', chromeId, cli);
  if (process.platform === 'linux') await installStartup(home, cli);
}

async function unlockDetails(home: string, keyring: Keyring, exists: boolean, background: boolean) {
  const secured = await stat(join(home, 'desktop-security-v2')).then(() => true, () => false);
  const migrate = exists && !secured && !background;
  let legacy: string | undefined;
  let cleanupLegacy = false;
  if (migrate) {
    await desktopDialog(['--question', '--title', 'bleib', '--text', /^de/i.test(process.env.LANG || '')
      ? 'Sichere deinen Wiederherstellungsschlüssel außerhalb dieses Geräts und wähle eine eigene Passphrase, bevor bleib die alten Schlüsselbundeinträge entfernt.'
      : 'Save recovery outside this device and choose your own passphrase before bleib removes the old keyring entries.']);
    legacy = await keyring.legacyUnlock();
    cleanupLegacy = Boolean(legacy) || await keyring.legacyRecoveryExists();
    if (legacy) await recoveryKit(home, legacy).catch(() => { legacy = undefined; });
  }
  let passphrase: string | undefined;
  let saveSystemUnlock = !exists || migrate;
  if (!background) {
    if (legacy) passphrase = legacy;
    else if (!exists) passphrase = await initialize(home);
    else {
      const remembered = process.platform === 'darwin' ? await keyring.read('unlock') : undefined;
      passphrase = remembered || await desktopPassphrase();
      if (!remembered) saveSystemUnlock = true;
    }
  }
  if (!background && !passphrase) throw new UserError('Enter your passphrase to unlock the wallet.');
  return { passphrase, migrate, cleanupLegacy, saveSystemUnlock };
}

export async function desktop(home: string, cli: string, background = false) {
  const keyring = new Keyring(home);
  const exists = await stat(join(home, 'identity.json')).then(() => true, error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  });
  if (background && !exists) return;
  const details = await unlockDetails(home, keyring, exists, background);
  const { migrate, cleanupLegacy, saveSystemUnlock } = details;
  let { passphrase } = details;
  const connected = await callOwner(home, passphrase ? { action: 'unlock', passphrase } : { action: 'ui' }).then(() => true, error => {
    if (error instanceof UserError && error.message.startsWith('Start bleib serve')) return false;
    throw error;
  });
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  if (!connected) {
    daemon = await startDaemon(home, { idleMs: 15 * 60_000 });
    if (passphrase) await daemon.wallet.unlock(passphrase);
  }
  try {
    if (migrate && passphrase) {
      const kit = await recoveryKit(home, passphrase);
      await showRecovery(kit);
      passphrase = await desktopPassphrase();
      await callOwner(home, { action: 'recover', identity: /Recovery key: (\S+)/.exec(kit)![1]!, passphrase });
      await callOwner(home, { action: 'unlock', passphrase });
    }
    if (!background) {
      if (cleanupLegacy) await keyring.clearLegacy();
      if (process.platform === 'darwin' && saveSystemUnlock && passphrase) await keyring.store('unlock', passphrase);
      await writeFile(join(home, 'desktop-security-v2'), '2\n', { mode: 0o600 });
      await integrations(home, cli);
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
