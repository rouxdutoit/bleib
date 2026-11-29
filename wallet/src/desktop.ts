import { readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { callOwner, startDaemon } from './daemon.js';
import { hasLocalKeyOrigin, hasRotatedIdentity, prepareRecovery, recoveryKit, replacementRecovery } from './store.js';
import { credentialPattern, UserError } from './domain.js';
import { desktopChoice, desktopDialog, desktopPassphrase, showRecovery, Keyring } from './keyring.js';
import { installBrowserHost } from './native-host.js';
import { installStartup } from './desktop-startup.js';
import { desktopView } from './desktop-view.js';
import { restoreWithDialogs } from './owner-files.js';

async function initialize(home: string) {
  const de = /^de/i.test(process.env.LANG || '');
  const restore = await desktopDialog(['--question', '--title', 'bleib', '--text',
    de ? 'Möchtest du eine verschlüsselte Sicherung wiederherstellen?' : 'Do you want to restore an encrypted backup?',
    '--ok-label', de ? 'Wiederherstellen' : 'Restore', '--cancel-label', de ? 'Neues bleib einrichten' : 'Set up a new bleib'])
    .then(() => true, () => false);
  if (restore) {
    const passphrase = await restoreWithDialogs(home, de ? 'de' : 'en');
    if (!passphrase) throw new UserError(de ? 'Die Wiederherstellung wurde abgebrochen.' : 'You cancelled the restore.');
    return passphrase;
  }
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
    const consent = await desktopDialog(['--question', '--title', 'bleib', '--text', german
      ? 'bleib mit deinem Browser verbinden' + (process.platform === 'linux' ? ' und bei deiner Anmeldung starten?' : '?')
      : 'Connect bleib to your browser' + (process.platform === 'linux' ? ' and start it when you sign in?' : '?')])
      .then(() => true, () => false);
    if (!consent) return;
    await writeFile(path, 'accepted\n', { flag: 'wx', mode: 0o600 });
  }
  await installBrowserHost(home, 'firefox', 'bleib@bleib.dev', cli);
  const chromeId = process.env.BLEIB_CHROME_EXTENSION_ID;
  if (chromeId) await installBrowserHost(home, 'chrome', chromeId, cli);
  if (process.platform === 'linux') await installStartup(home, cli);
}

async function legacyBrowserInstall(home: string) {
  // The keyring-storing desktop prototype installed this Firefox wrapper before opening the wallet.
  const path = join(home, 'browser-connection', 'firefox');
  const wrapper = await readFile(path, 'utf8').catch(error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return '';
  });
  return wrapper.startsWith('#!/bin/sh\nexec ') && wrapper.includes("'browser-host' 'bleib@bleib.dev'");
}

async function ownerConfirmsPrototype() {
  const de = /^de/i.test(process.env.LANG || '');
  const choices = de ? ['In der alten App', 'Auf einem anderen Weg'] : ['In the old app', 'Another way'];
  const selected = await desktopChoice(de
    ? 'Hast du dein bleib mit der alten App eingerichtet, die den Wiederherstellungsschlüssel im System-Schlüsselbund gespeichert hat?'
    : 'Did you set up your bleib with the old app that saved the recovery key in your system keyring?', choices).catch(() => '');
  if (!choices.includes(selected)) throw new UserError(de ? 'Du hast die Einrichtung abgebrochen.' : 'You cancelled setup.');
  return selected === choices[0];
}

async function legacyMigration(home: string, keyring: Keyring) {
  if (await hasRotatedIdentity(home)) return { rotate: false, cleanup: true };
  if (await hasLocalKeyOrigin(home)) return { rotate: false, cleanup: false };
  const legacy = await keyring.legacyUnlock();
  const remembered = legacy ? await recoveryKit(home, legacy).then(() => legacy, () => undefined) : undefined;
  const recoveryExposed = !remembered && await keyring.legacyRecoveryExists();
  let entered: string | undefined;
  let rotate = Boolean(remembered || recoveryExposed);
  if (!rotate) {
    entered = await desktopPassphrase();
    // The CLI and prototype shared the v1 format. Either clue warrants asking how it was set up.
    if (credentialPattern.test(entered) || await legacyBrowserInstall(home)) rotate = await ownerConfirmsPrototype();
  }
  if (!rotate) return { rotate, cleanup: false, entered };
  await desktopDialog(['--question', '--title', 'bleib', '--text', /^de/i.test(process.env.LANG || '')
    ? 'Dein bisheriges Wiederherstellungspaket funktioniert nach der Umstellung nicht mehr. Wähle eine neue Passphrase und sichere das neue Paket, das bleib dir einmal zeigt, außerhalb dieses Geräts.'
    : 'Your old recovery kit will stop working after this upgrade. Choose a new passphrase and save the new kit bleib shows you once outside this device.']);
  return { rotate, cleanup: true, remembered, entered };
}

async function unlockDetails(home: string, keyring: Keyring, exists: boolean, background: boolean) {
  if (background) return { passphrase: undefined, rotate: false, cleanup: false, saveSystemUnlock: false };
  const secured = await stat(join(home, 'desktop-security-v2')).then(() => true, () => false);
  const migration = exists && !secured ? await legacyMigration(home, keyring) : { rotate: false, cleanup: false };
  const remembered = secured && exists && process.platform === 'darwin' ? await keyring.read('unlock') : migration.remembered;
  const passphrase = remembered || migration.entered || await (exists ? desktopPassphrase() : initialize(home));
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
  const { rotate, cleanup, saveSystemUnlock, ...secrets } = await unlockDetails(home, keyring, exists, background);
  let { passphrase } = secrets;
  secrets.passphrase = undefined;
  const connection = passphrase ? callOwner(home, { action: 'unlock', passphrase }) : callOwner(home, { action: 'owner-status' });
  const connected = await connection.then(() => true, error => {
    if (error instanceof UserError && error.message.startsWith('Start bleib serve')) return false;
    throw error;
  });
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  if (!connected) {
    daemon = await startDaemon(home, { idleMs: 15 * 60_000, localOnly: true });
    const stop = () => { void daemon!.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
  try {
    if (!connected && passphrase) await callOwner(home, { action: 'unlock', passphrase });
    if (rotate && passphrase) passphrase = await migrateWallet(home, passphrase);
    if (!background) {
      if (cleanup) {
        await callOwner(home, { action: 'finish-migration' });
        await keyring.clearLegacy();
      }
      if (process.platform === 'darwin' && saveSystemUnlock && passphrase) await keyring.store('unlock', passphrase);
      passphrase = undefined;
      await writeFile(join(home, 'desktop-security-v2'), '2\n', { mode: 0o600 });
      await integrations(home, cli);
      await desktopView(home);
    }
  } catch (error) {
    await daemon?.close();
    throw error;
  }

}
