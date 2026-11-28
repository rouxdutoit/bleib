import { constants } from 'node:fs';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { recoveryKeyLine } from './age.js';
import { backupLimit } from './backup.js';
import { UserError } from './domain.js';
import { hasWallet, missing, publish, requirePrivateHome, Store } from './store.js';
import { acquireWriterLock } from './writer-lock.js';
import { desktopFile, desktopPassphrase } from './keyring.js';

export async function writeOwnerFile(home: string, path: string, data: Uint8Array | string) {
  const folder = await realpath(dirname(resolve(path)));
  const separation = relative(home, folder);
  if (separation !== '..' && !separation.startsWith('../') && !isAbsolute(separation)) {
    throw new UserError('Choose a file outside your bleib.');
  }
  try {
    await publish(resolve(folder, basename(path)), data);
  } catch {
    throw new UserError('Choose a new file that bleib can write.');
  }
}

async function readLocalFile(path: string, limit: number) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new UserError('Choose a valid bleib file.');
    const bytes = Buffer.alloc(info.size + 1);
    let bytesRead = 0;
    while (bytesRead < bytes.length) {
      const result = await file.read(bytes, bytesRead, bytes.length - bytesRead, bytesRead);
      if (!result.bytesRead) break;
      bytesRead += result.bytesRead;
    }
    if (bytesRead !== info.size) throw new UserError('Choose a file that has finished copying.');
    return bytes.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

export async function restoreBackupFile(home: string, backup: string, kit: string, passphrase: string) {
  if (await hasWallet(home)) throw new UserError('Restore your backup in a new bleib.');
  const kitText = (await readLocalFile(kit, 8192)).toString('utf8');
  const identity = recoveryKeyLine.exec(kitText)?.[1];
  if (!identity) throw new UserError('Choose your bleib recovery kit.');
  const ciphertext = await readLocalFile(backup, backupLimit);
  await mkdir(home, { mode: 0o700, recursive: true });
  await requirePrivateHome(home);
  const release = await acquireWriterLock(await realpath(home));
  try {
    await Store.restoreBackup(home, identity, passphrase, ciphertext);
  } finally {
    await release();
  }
}

export async function restoreWithDialogs(home: string, language: 'en' | 'de') {
  if (await hasWallet(home)) throw new UserError('Restore your backup in a new bleib.');
  const de = language === 'de';
  const backup = await desktopFile(de ? 'Verschlüsselte Sicherung auswählen' : 'Choose your encrypted backup').catch(() => '');
  if (!backup) return;
  const kit = await desktopFile(de ? 'Wiederherstellungspaket auswählen' : 'Choose your recovery kit').catch(() => '');
  if (!kit) return;
  const passphrase = await desktopPassphrase(de ? 'Wähle eine Passphrase für dieses Gerät.' : 'Choose a passphrase for this device.').catch(() => '');
  if (!passphrase) return;
  const repeated = await desktopPassphrase(de ? 'Gib deine neue Passphrase noch einmal ein.' : 'Enter your new passphrase again.').catch(() => '');
  if (!repeated) return;
  if (passphrase !== repeated) throw new UserError('The passphrases did not match.');
  await restoreBackupFile(home, backup, kit, passphrase);
  return passphrase;
}

export async function ownerLanguage(home: string) {
  const value = await readFile(join(home, 'owner-language'), 'utf8').catch(error => {
    if (missing(error)) return '';
    throw error;
  });
  return value === 'en' || value === 'de' ? value : null;
}

export function saveOwnerLanguage(home: string, value: 'en' | 'de' | null) {
  return publish(join(home, 'owner-language'), value ?? '', true);
}
