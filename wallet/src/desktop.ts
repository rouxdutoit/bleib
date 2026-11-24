import { readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { callBrowser, callOwner, startDaemon } from './daemon.js';
import { hasRotatedIdentity, prepareRecovery, recoveryKit, replacementRecovery } from './store.js';
import { UserError } from './domain.js';
import { desktopDialog, desktopPassphrase, showBrowserCode, showRecovery, Keyring } from './keyring.js';
import { installBrowserHost } from './native-host.js';
import { installStartup } from './desktop-startup.js';
import { browserCodeInstructions, openBrowser } from './open-browser.js';
import type { BrowserCode } from './owner-handoff.js';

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

async function legacyMigration(home: string, keyring: Keyring) {
  if (await hasRotatedIdentity(home)) return { rotate: false, cleanup: true };
  const legacy = await keyring.legacyUnlock();
  if (!legacy && !await keyring.legacyRecoveryExists()) return { rotate: false, cleanup: false };
  await desktopDialog(['--question', '--title', 'bleib', '--text', /^de/i.test(process.env.LANG || '')
    ? 'Dein bisheriges Wiederherstellungspaket funktioniert nach der Umstellung nicht mehr. Wähle eine neue Passphrase und sichere das neue Paket, das bleib dir einmal zeigt, außerhalb dieses Geräts.'
    : 'Your old recovery kit will stop working after this upgrade. Choose a new passphrase and save the new kit bleib shows you once outside this device.']);
  const remembered = legacy ? await recoveryKit(home, legacy).then(() => legacy, () => undefined) : undefined;
  return { rotate: true, cleanup: true, remembered };
}

async function unlockDetails(home: string, keyring: Keyring, exists: boolean, background: boolean) {
  if (background) return { passphrase: undefined, rotate: false, cleanup: false, saveSystemUnlock: false };
  const secured = await stat(join(home, 'desktop-security-v2')).then(() => true, () => false);
  const migration = exists && !secured ? await legacyMigration(home, keyring) : { rotate: false, cleanup: false };
  const remembered = secured && exists && process.platform === 'darwin' ? await keyring.read('unlock') : migration.remembered;
  const passphrase = remembered || await (exists ? desktopPassphrase() : initialize(home));
  if (!passphrase) throw new UserError('Enter your passphrase to unlock the wallet.');
  return { passphrase, rotate: migration.rotate, cleanup: migration.cleanup, saveSystemUnlock: !remembered || migration.rotate };
}

async function migrateWallet(home: string, oldPassphrase: string) {
  const newPassphrase = await desktopPassphrase();
  const kit = await replacementRecovery();
  await showRecovery(kit.contents);
  await callOwner(home, { action: 'migrate', identity: kit.identity, oldPassphrase, newPassphrase });
  await callOwner(home, { action: 'unlock', passphrase: newPassphrase });
  return newPassphrase;
}

export async function desktop(home: string, cli: string, background = false) {
  const keyring = new Keyring(home);
  const exists = await stat(join(home, 'identity.json')).then(() => true, error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  });
  if (background && !exists) return;
  const details = await unlockDetails(home, keyring, exists, background);
  const { rotate, cleanup, saveSystemUnlock } = details;
  let { passphrase } = details;
  const connection = passphrase ? callOwner(home, { action: 'unlock', passphrase }) : callBrowser(home, { action: 'wallet' });
  const connected = await connection.then(() => true, error => {
    if (error instanceof UserError && error.message.startsWith('Start bleib serve')) return false;
    throw error;
  });
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  if (!connected) {
    daemon = await startDaemon(home, { idleMs: 15 * 60_000 });
    if (passphrase) await daemon.wallet.unlock(passphrase);
  }
  try {
    if (rotate && passphrase) passphrase = await migrateWallet(home, passphrase);
    if (!background) {
      if (cleanup) {
        await callOwner(home, { action: 'finish-migration' });
        await keyring.clearLegacy();
      }
      if (process.platform === 'darwin' && saveSystemUnlock && passphrase) await keyring.store('unlock', passphrase);
      await writeFile(join(home, 'desktop-security-v2'), '2\n', { mode: 0o600 });
      await integrations(home, cli);
      const handoff = await callOwner(home, { action: 'ui', browserCode: true }) as BrowserCode;
      openBrowser(handoff.url);
      await showBrowserCode(browserCodeInstructions(handoff));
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
