import { createHmac } from 'node:crypto';
import { seal, unseal, journalKey } from './crypto.js';
import { equal, UserError } from './domain.js';

export const backupLimit = 32 * 1024 ** 2;

function fingerprint(identity: string, data: string) {
  const key = journalKey(identity);
  try {
    return createHmac('sha256', key).update('bleib backup v1\0').update(data).digest('hex');
  } finally {
    key.fill(0);
  }
}

export async function openBackup(identity: string, ciphertext: Uint8Array) {
  try {
    if (ciphertext.byteLength > backupLimit) throw new Error('Backup size limit');
    const wrapper = JSON.parse(await unseal(identity, ciphertext)) as { format: unknown; data: string; mac: string };
    if (wrapper.format !== 'bleib-backup/1' || typeof wrapper.data !== 'string' ||
        typeof wrapper.mac !== 'string' || !equal(wrapper.mac, fingerprint(identity, wrapper.data))) {
      throw new Error('Backup authentication failed');
    }
    return wrapper.data;
  } catch {
    throw new UserError('This backup could not be opened with your recovery kit.');
  }
}

export async function createBackup(identity: string, recipient: string, data: string) {
  if (Buffer.byteLength(data) > backupLimit) throw new UserError('Your bleib is too large for one backup file.');
  const ciphertext = await seal(recipient, JSON.stringify({ format: 'bleib-backup/1', data, mac: fingerprint(identity, data) }));
  if (ciphertext.byteLength > backupLimit) throw new UserError('Your bleib is too large for one backup file.');
  if (await openBackup(identity, ciphertext) !== data) throw new UserError('The backup could not be verified.');
  return ciphertext;
}
