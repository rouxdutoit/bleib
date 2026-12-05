import { readFile, rm, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { callOwner, startDaemon } from './daemon.js';
import { hasWallet, prepareRecovery, verifyHome } from './store.js';
import { UserError } from './domain.js';
import { desktopDialog, desktopPassphrase, Keyring } from './keyring.js';
import { installBrowserHost } from './native-host.js';
import { installStartup } from './desktop-startup.js';
import { desktopView } from './desktop-view.js';
import { restoreWithDialogs, saveRecoveryKitFile } from './owner-files.js';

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
  const language = de ? 'de' : 'en';
  const setup = await prepareRecovery(home, language);
  if (!await saveRecoveryKitFile(home, setup.contents, language)) {
    throw new UserError(de ? 'Sichere dein Wiederherstellungspaket, um fortzufahren.' : 'Save your recovery kit to continue.');
  }
  const passphrase = await desktopPassphrase();
  await setup.confirm(setup.word, passphrase);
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

// The browser connection records the folder the app runs from. A Mac app opened from its disk image, or moved
// to a random read-only folder by Gatekeeper's app translocation, runs from a folder that later disappears.
// The volume name is the one desktop/macos/sign.sh gives the disk image.
export function temporaryAppLocation(resources: string | undefined, platform: NodeJS.Platform = process.platform) {
  return platform === 'darwin' && resources !== undefined
    && (/^\/Volumes\/bleib(?: \d+)?\/bleib\.app\//u.test(resources) || resources.includes('/AppTranslocation/'));
}

const rememberedUnlock = 'desktop-security-v3';
// Records the app version whose Keychain refused the unlock, so that version stops asking for Touch ID to save it.
// A new version of the app tries once more.
const refusedUnlock = 'desktop-keychain-refused';

async function appVersion() {
  const resources = process.env.BLEIB_DESKTOP_RESOURCES;
  if (!resources) return '';
  return readFile(join(resources, 'package.json'), 'utf8')
    .then(text => String((JSON.parse(text) as { version?: unknown }).version ?? ''), () => '');
}

async function refusedBefore(home: string) {
  const recorded = await readFile(join(home, refusedUnlock), 'utf8').then(text => text.trim(), () => undefined);
  return recorded !== undefined && recorded === await appVersion();
}

// The wallet stays usable when the Keychain refuses the item: the person types the passphrase next time.
async function rememberUnlock(home: string, keyring: Keyring, passphrase: string) {
  try {
    await keyring.store('unlock', passphrase);
  } catch {
    await writeFile(join(home, refusedUnlock), `${await appVersion()}\n`, { mode: 0o600 });
    console.warn('bleib could not save your unlock in the Keychain, so it will ask for your passphrase next time.');
    return;
  }
  await writeFile(join(home, rememberedUnlock), '3\n', { mode: 0o600 });
  await rm(join(home, refusedUnlock), { force: true });
}

async function unlockDetails(home: string, keyring: Keyring, exists: boolean) {
  const mac = process.platform === 'darwin';
  const secured = exists && mac && await stat(join(home, rememberedUnlock)).then(() => true, () => false);
  // Cancelling Touch ID, or a Keychain that won't answer, falls back to the passphrase. The saved unlock stays as it is.
  let unanswered = false;
  const remembered = secured ? await keyring.read('unlock').catch(() => { unanswered = true; return ''; }) : '';
  const passphrase = remembered || await (exists ? desktopPassphrase() : initialize(home));
  if (!passphrase) throw new UserError('Enter your passphrase to unlock the wallet.');
  return { passphrase, saveSystemUnlock: mac && !remembered && !unanswered && !await refusedBefore(home) };
}

export async function desktop(home: string, cli: string, background = false) {
  if (temporaryAppLocation(process.env.BLEIB_DESKTOP_RESOURCES)) {
    throw new UserError(/^de/i.test(process.env.LANG || '')
      ? 'Ziehe bleib in den Ordner „Programme“ und öffne es dann erneut.'
      : 'Move bleib to your Applications folder, then open it again.');
  }
  const keyring = new Keyring(home);
  const exists = await hasWallet(home);
  if (background && !exists) return;
  if (exists) await verifyHome(home);
  const secrets = background ? { passphrase: undefined, saveSystemUnlock: false } : await unlockDetails(home, keyring, exists);
  const { saveSystemUnlock } = secrets;
  let { passphrase } = secrets;
  secrets.passphrase = undefined;
  const connection = passphrase ? callOwner(home, { action: 'unlock', passphrase }) : callOwner(home, { action: 'owner-status' });
  const connected = await connection.then(() => true, error => {
    if (error instanceof UserError && error.message.startsWith('Start bleib serve')) return false;
    throw error;
  });
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  const stop = () => { void daemon?.close(); };
  if (!connected) {
    daemon = await startDaemon(home, { idleMs: 15 * 60_000, localOnly: true });
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
  try {
    if (!connected && passphrase) await callOwner(home, { action: 'unlock', passphrase });
    if (!background) {
      if (saveSystemUnlock && passphrase) await rememberUnlock(home, keyring, passphrase);
      passphrase = undefined;
      await integrations(home, cli);
      await desktopView(home);
    }
  } catch (error) {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    await daemon?.close();
    throw error;
  }
}
