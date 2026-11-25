import { backupLimit } from '../../wallet/src/backup';
import { UserError } from '../../wallet/src/domain';
import { ownerCommand, runOwnerCore } from '../../wallet/src/owner-core';
import { secret } from '../../wallet/src/primitives';
import type { WalletCore } from '../../wallet/src/wallet-core';
import { reply, type Reply } from './messages';
import { completedDownload, localDownloadUrl } from './vault-download';
import { memoryStorage, type BrowserVault } from './vault-session';

const phrase = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 1024) throw new UserError('invalid');
  return value;
};
const credentialId = /^[A-Za-z0-9_-]{1,1366}$/u;
const kitKey = /^Recovery key: (AGE-SECRET-KEY-1[A-Z0-9]{58})\r?$/mu;

function proofBytes(value: unknown) {
  if (!Array.isArray(value) || value.length !== 32 || value.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
    throw new UserError('proof_failed');
  }
  return new Uint8Array(value);
}

const ok = (value?: unknown): Reply => ({ state: 'owner_ok', value });

function encode(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}

async function exportFile(wallet: WalletCore, file: unknown, verify: ReturnType<WalletCore['fresh']>) {
  let data: string | undefined;
  const save = async (contents: string) => { data = contents; };
  switch (file) {
    case 'backup': await wallet.backup(verify, async bytes => save(encode(bytes))); break;
    case 'export-all': await wallet.exportEverything(verify, save); break;
    case 'export-receipts':
      await wallet.exportReceipts(undefined, verify, async receipts => save(JSON.stringify(receipts, null, 2) + '\n'));
      break;
    default: throw new UserError('invalid');
  }
  return data;
}

function restoreData(backup: unknown, kit: unknown) {
  const identity = typeof kit === 'string' && kit.length <= 8192 ? kitKey.exec(kit)?.[1] : undefined;
  if (!identity || typeof backup !== 'string' || backup.length > Math.ceil(backupLimit / 3) * 4) throw new UserError('restore_failed');
  try {
    return { identity, bytes: Uint8Array.from(atob(backup), character => character.charCodeAt(0)) };
  } catch {
    throw new UserError('restore_failed');
  }
}

const backupKey = 'vaultBackupDownload';
type PendingBackup = { ticket: string; caller: string; expires: number; generation: string; url?: string };

export class VaultOwner {
  constructor(private readonly vault: BrowserVault) {}

  private async file(message: Record<string, unknown>, wallet: WalletCore, caller: string) {
    const onboarding = (await this.vault.status()).phase === 'recovery';
    const verify = message.file === 'backup' && onboarding ? async () => true : wallet.fresh(phrase(message.passphrase));
    const data = await exportFile(wallet, message.file, verify);
    if (message.file !== 'backup') return ok({ data });
    const generation = this.vault.backupGeneration();
    if (!generation) return reply('owner_locked');
    const ticket = secret();
    await memoryStorage.set({ [backupKey]: { ticket, caller, expires: Date.now() + 15 * 60_000, generation } satisfies PendingBackup });
    return ok({ data, ticket });
  }

  private async backup(message: Record<string, unknown>, caller: string) {
    const pending = (await memoryStorage.get(backupKey))[backupKey] as PendingBackup | undefined;
    if (!pending || pending.expires <= Date.now() || pending.caller !== caller || message.ticket !== pending.ticket ||
        !await this.vault.ready() || this.vault.backupGeneration() !== pending.generation) return reply('invalid');
    if (message.action === 'vault-backup-bind') {
      if (pending.url || !localDownloadUrl(message.url)) return reply('invalid');
      await memoryStorage.set({ [backupKey]: { ...pending, url: message.url } satisfies PendingBackup });
      return ok();
    }
    const { downloadId } = message;
    if (!pending.url || typeof downloadId !== 'number' || !Number.isSafeInteger(downloadId) ||
        !await completedDownload(downloadId, pending.url)) return reply('invalid');
    await this.vault.confirmBackup(pending.generation);
    await chrome.downloads.erase({ id: downloadId });
    await memoryStorage.remove(backupKey);
    return ok();
  }

  async handle(message: Record<string, unknown>, caller: string): Promise<Reply> {
    switch (message.action) {
      case 'vault-status': return ok(await this.vault.status());
      case 'vault-create':
        await memoryStorage.remove(backupKey);
        return ok(await this.vault.setup(phrase(message.passphrase)));
      case 'owner-restore': {
        await memoryStorage.remove(backupKey);
        try {
          await this.vault.setup(phrase(message.passphrase), restoreData(message.backup, message.kit));
        } catch (error) {
          if (error instanceof UserError && ['passphrase_length', 'storage_full', 'vault_exists'].includes(error.message)) throw error;
          throw new UserError('restore_failed');
        }
        return ok();
      }
      case 'vault-backup-bind':
      case 'vault-backup-confirm': return this.backup(message, caller);
      case 'vault-recovery-kit': return ok({ kit: await this.vault.recoveryKit(phrase(message.passphrase)) });
      case 'vault-passkey-unlock':
      case 'vault-passkey-enroll': {
        if (FIREFOX || typeof message.id !== 'string' || !credentialId.test(message.id)) return reply('invalid');
        const bytes = proofBytes(message.prf);
        try {
          if (message.action === 'vault-passkey-unlock') await this.vault.unlockPasskey(message.id, bytes);
          else {
            const evaluation = proofBytes(message.evaluation);
            await this.vault.enrollPasskey(phrase(message.passphrase), message.id, Array.from(evaluation), bytes);
          }
          return ok();
        } finally { bytes.fill(0); }
      }
      case 'owner-file': {
        const wallet = await this.vault.ready();
        return wallet ? this.file(message, wallet, caller) : reply('owner_locked');
      }
      case 'owner': return this.command(message.command);
      default: return reply('denied');
    }
  }

  private async command(input: unknown): Promise<Reply> {
    const parsed = ownerCommand.safeParse(input);
    if (!parsed.success) return reply('invalid');
    const cmd = parsed.data;
    if (cmd.action === 'unlock') {
      await this.vault.unlock(cmd.passphrase);
      return ok();
    }
    if (cmd.action === 'lock') {
      await memoryStorage.remove(backupKey);
      await this.vault.lock();
      return ok();
    }
    const wallet = await this.vault.ready();
    if (cmd.action === 'owner-status') return ok({ unlocked: Boolean(wallet) });
    if (!wallet) return reply('owner_locked');
    const value = await runOwnerCore(wallet, cmd, { paginate: true });
    if (cmd.action === 'delete-all') {
      await memoryStorage.remove(backupKey);
      await this.vault.resetRecovery();
    }
    return ok(value);
  }
}
