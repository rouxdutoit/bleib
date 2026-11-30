import { backupNow, configureFolder, folderStatus, stopFolderBackup } from './folder-backup';
import { backupLimit, openBackup, unverifiedBackup } from '../../wallet/src/backup';
import { parseBackup, type BackupContents } from '../../wallet/src/backup-records';
import { splitMarkdown } from '../../wallet/src/memory';
import { privateMemory } from '../../wallet/src/memory-assistance';
import { UserError } from '../../wallet/src/domain';
import { ownerCommand, runOwnerCore } from '../../wallet/src/owner-core';
import { secret } from '../../wallet/src/primitives';
import type { WalletCore } from '../../wallet/src/wallet-core';
import { reply, type Reply } from './messages';
import { completedDownload, localDownloadUrl, validDownloadId } from './vault-download';
import { passkeyBytes } from './passkey-proof';
import { readRoot, type VaultRoot } from './vault-db';
import { passkeyAccess, passphraseAccess } from './vault-store';
import { clearPasskeyProof, registeredPasskey } from './vault-passkey-actions';
import { memoryStorage, ProofWait, recoveryIdentity, type BrowserVault } from './vault-session';
import { lockSettings } from './lock-settings';

import { strongPassphrase } from './passphrase-strength';

const phrase = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 1024) throw new UserError('invalid');
  return value;
};
// A passphrase the person chooses now (Create, Add a Passphrase, Change Passphrase…) must be hard to guess, the same bar
// the bleib window holds Create to (LOOPFIX 8). Passphrases chosen before keep working.
const newPhrase = (value: unknown) => {
  const chosen = phrase(value);
  if (!strongPassphrase(chosen)) throw new UserError('passphrase_weak');
  return chosen;
};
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
    case 'backup':
      // The wallet restores the bytes it just wrote before handing them out; one that would not restore is never saved.
      await wallet.backup(verify, async bytes => save(encode(bytes))).catch(error => {
        throw error instanceof UserError && error.message === unverifiedBackup ? new UserError('backup_unverified') : error;
      });
      break;
    case 'export-all': await wallet.exportEverything(verify, save); break;
    case 'export-readable': await save(JSON.stringify(await wallet.readableExport(verify))); break;
    case 'export-receipts':
      await wallet.exportReceipts(undefined, verify, async receipts => save(JSON.stringify(receipts, null, 2) + '\n'));
      break;
    default: throw new UserError('invalid');
  }
  return data;
}

function restoreData(backup: unknown, kit: unknown) {
  const identity = recoveryIdentity(kit);
  if (!identity || typeof backup !== 'string' || backup.length > Math.ceil(backupLimit / 3) * 4) throw new UserError('restore_failed');
  try {
    return { identity, bytes: Uint8Array.from(atob(backup), character => character.charCodeAt(0)) };
  } catch {
    throw new UserError('restore_failed');
  }
}

// The backup's current memories (not working rules or earlier versions), within what the import review accepts, and
// which of them the backup kept Private, so the review keeps them Private too.
function backupMemories(contents: BackupContents) {
  const kinds = new Set(contents.privateKinds);
  const facts = contents.entries.filter(({ entry }) => !entry.supersededBy && !entry.workingRule)
    .map(({ entry, markdown }) => ({ text: (splitMarkdown(markdown).body.trim() || entry.title).trim(), private: privateMemory(entry, kinds) }))
    .filter(({ text }) => text.length >= 2 && text.length <= 500 && !/[<>\p{Cc}\p{Cf}]|(?:https?:\/\/|javascript:|data:text\/html|www\.)/iu.test(text));
  const chosen: string[] = [];
  const kept = new Set<number>();
  let bytes = 2;
  for (const fact of facts) {
    const known = chosen.indexOf(fact.text);
    if (known < 0) {
      bytes += new TextEncoder().encode(JSON.stringify(fact.text)).length + 1;
      if (chosen.length === 200 || bytes > 96 * 1024) break;
      chosen.push(fact.text);
    }
    if (fact.private) kept.add(known < 0 ? chosen.length - 1 : known);
  }
  return { facts: chosen, private: [...kept].sort((a, b) => a - b) };
}

const backupKey = 'vaultBackupDownload';
const recoveryDownloadKey = 'vaultRecoveryDownload';
// One proof in Protect your bleib covers the backup step that follows the recovery kit.
const protectKey = 'vaultProtectTicket';
type ProtectTicket = { ticket: string; caller: string; generation: string; expires: number };
type PendingDownload = { ticket: string; caller: string; expires: number; generation: string; url?: string };

export class VaultOwner {
  constructor(private readonly vault: BrowserVault) {}

  private async root() {
    const root = await readRoot();
    if (!root) throw new UserError('storage_lost');
    return root;
  }

  private async unlockedRoot() {
    if (!await this.vault.ready()) throw new UserError('owner_locked');
    return this.root();
  }

  private signedProof(root: VaultRoot, message: Record<string, unknown>, caller: string, unlock = false) {
    const generation = unlock ? undefined : this.vault.backupGeneration();
    return () => this.vault.passkeys.consume(caller, root, message, generation);
  }

  private provePasskey(root: VaultRoot, message: Record<string, unknown>, caller: string) {
    return this.vault.provePasskey(root, this.signedProof(root, message, caller));
  }

  // A vault with both a passkey and a passphrase accepts either one: a passkey proof is checked
  // as on a passkey-only vault, bound to this action, and the passphrase stays the fallback.
  private passkeyProof(root: VaultRoot, message: Record<string, unknown>) {
    return Boolean(root.wrappers.passkey && message.proof !== undefined && message.passphrase === undefined);
  }

  private async verifyOwner(root: VaultRoot, message: Record<string, unknown>, caller: string, allowRecovery = false) {
    if (allowRecovery && this.vault.recovered() && message.kit !== undefined) return this.vault.proveRecovery(root, message.kit);
    if (root.wrappers.passphrase && !this.passkeyProof(root, message)) return (await this.vault.provePassphrase(phrase(message.passphrase))).identity;
    return this.provePasskey(root, message, caller);
  }

  private async changeAccess(message: Record<string, unknown>, caller: string) {
    const root = await this.unlockedRoot();
    const { passphrase, passkey } = root.wrappers;
    const migrating = message.action === 'vault-passkey-migrate';
    if (migrating && (!passkey?.publicKey || passkey.rpId)) return reply('invalid');
    if (message.action === 'vault-remove-passkey' && !passphrase ||
        message.action === 'vault-remove-passphrase' && !passkey?.publicKey) return reply('last_unlock_method');
    const identity = migrating || message.action === 'vault-remove-passphrase'
      ? await this.provePasskey(root, message, caller) : await this.verifyOwner(root, message, caller, true);
    if (!this.vault.activeNow()) throw new UserError('owner_locked');
    switch (message.action) {
      case 'vault-passkey-enroll': {
        return this.enroll(root, identity, message);
      }
      case 'vault-passkey-migrate': return this.enroll(root, identity, message);
      case 'vault-set-passphrase':
      // Change Passphrase… (LOOPFIX 8): the current passphrase, the passkey or, after Forgot Passphrase?, the recovery
      // kit proves it is the owner; only the passphrase's wrapper changes, so the kit and the passkey keep working.
      case 'vault-change-passphrase':
        if (message.action === 'vault-set-passphrase' ? passphrase : !passphrase) return reply('invalid');
        await this.vault.changeAccess(root, identity, async current => ({
          ...current.wrappers, ...await passphraseAccess(newPhrase(message.newPassphrase))(identity, current.recipient, current.id),
        }));
        break;
      case 'vault-remove-passkey':
        if (!passphrase) return reply('last_unlock_method');
        await this.vault.changeAccess(root, identity, async () => ({ passphrase }));
        break;
      case 'vault-remove-passphrase':
        if (!passkey?.publicKey) return reply('last_unlock_method');
        await this.vault.changeAccess(root, identity, async () => ({ passkey }));
    }
    return ok();
  }

  private async enroll(root: VaultRoot, identity: string, message: Record<string, unknown>) {
    const { key, prf } = await registeredPasskey(message);
    try {
      if (!this.vault.activeNow()) return reply('owner_locked');
      await this.vault.changeAccess(root, identity, async current => ({
        ...current.wrappers, ...await passkeyAccess(key, prf)(identity, current.recipient, current.id),
      }));
      return ok();
    } finally { prf.fill(0); }
  }

  private async passkeyUnlock(message: Record<string, unknown>, caller: string) {
    const root = await this.root();
    const passkey = root.wrappers.passkey;
    const legacy = passkey?.envelope.version === undefined && !passkey?.publicKey && root.wrappers.passphrase;
    await this.vault.unlockPasskey(root, legacy ? async () => {
      const proof = message.proof as { id?: unknown; prf?: unknown } | undefined;
      if (proof?.id !== passkey?.id) throw new UserError('passkey_failed');
      return passkeyBytes(proof?.prf, 32);
    } : this.signedProof(root, message, caller, true));
    return ok();
  }

  private async file(message: Record<string, unknown>, wallet: WalletCore, caller: string) {
    const root = await this.root();
    const verify = async () => {
      if (message.file !== 'backup' || !await this.usedProtectTicket(message, caller)) await this.verifyOwner(root, message, caller, true);
        return this.vault.activeNow();
      };
    const data = await exportFile(wallet, message.file, verify);
    if (message.file !== 'backup') return ok({ data });
    const ticket = await this.downloadTicket(backupKey, caller);
    return ok({ data, ticket });
  }

  private async protectTicket(caller: string) {
    const generation = this.vault.backupGeneration();
    if (!generation) throw new UserError('owner_locked');
    const ticket = secret();
    await memoryStorage.set({ [protectKey]: { ticket, caller, generation, expires: Date.now() + 5 * 60_000 } satisfies ProtectTicket });
    return ticket;
  }

  // Single use: any presented ticket, right or wrong, retires the stored one.
  private async usedProtectTicket(message: Record<string, unknown>, caller: string) {
    if (typeof message.protectTicket !== 'string') return false;
    const saved = (await memoryStorage.get(protectKey))[protectKey] as ProtectTicket | undefined;
    await memoryStorage.remove(protectKey);
    return Boolean(saved && saved.ticket === message.protectTicket && saved.caller === caller && saved.expires > Date.now() &&
      this.vault.activeNow() && this.vault.backupGeneration() === saved.generation);
  }

  private async downloadTicket(key: string, caller: string) {
    const generation = this.vault.backupGeneration();
    if (!generation) throw new UserError('owner_locked');
    const ticket = secret();
    await memoryStorage.set({ [key]: { ticket, caller, expires: Date.now() + 15 * 60_000, generation } satisfies PendingDownload });
    return ticket;
  }

  private async confirmDownload(message: Record<string, unknown>, caller: string, recovery: boolean) {
    const key = recovery ? recoveryDownloadKey : backupKey;
    const pending = (await memoryStorage.get(key))[key] as PendingDownload | undefined;
    if (!pending || pending.expires <= Date.now() || pending.caller !== caller || message.ticket !== pending.ticket ||
        !await this.vault.ready() || this.vault.backupGeneration() !== pending.generation) return reply('invalid');
    if (message.action === 'vault-backup-bind' || message.action === 'vault-recovery-bind') {
      if (pending.url || !localDownloadUrl(message.url)) return reply('invalid');
      await memoryStorage.set({ [key]: { ...pending, url: message.url } satisfies PendingDownload });
      return ok();
    }
    const { downloadId } = message;
    if (!pending.url || !validDownloadId(downloadId) || !await completedDownload(downloadId, pending.url)) return reply('invalid');
    if (recovery) await this.vault.confirmRecovery(pending.generation);
    else await this.vault.confirmBackup(pending.generation);
    await memoryStorage.remove(key);
    await chrome.downloads.erase({ id: downloadId }).catch(() => {});
    return ok();
  }

  async handle(message: Record<string, unknown>, caller: string): Promise<Reply> {
    try { return await this.route(message, caller); }
    finally {
      clearPasskeyProof(message.proof);
      clearPasskeyProof(message.registration);
      clearPasskeyProof(message.creation);
    }
  }

  private async route(message: Record<string, unknown>, caller: string): Promise<Reply> {
    switch (message.action) {
      case 'vault-folder-status':
        await this.unlockedRoot();
        return ok(await folderStatus());
      case 'vault-folder-backup-now':
        await this.unlockedRoot();
        return await backupNow(this.vault) ? ok(await folderStatus()) : reply('folder_backup_failed');
      case 'vault-folder-stop':
        await this.unlockedRoot();
        await stopFolderBackup();
        return ok();
      case 'vault-folder-configure': {
        const root = await this.unlockedRoot();
        if (!await this.usedProtectTicket(message, caller)) await this.verifyOwner(root, message, caller, true);
        return await configureFolder(this.vault, message.token) ? ok() : reply('folder_backup_failed');
      }
      case 'vault-status': return ok(await this.vault.status());
      case 'lock-settings': return ok(await this.vault.lockSettings());
      // Only an unlocked owner changes how bleib locks; Never then seals the open identity for the next restart.
      case 'lock-settings-change':
        await this.unlockedRoot();
        return ok(await this.vault.changeLockSettings(lockSettings(message.settings)));
      case 'vault-create':
        await memoryStorage.remove([backupKey, recoveryDownloadKey, protectKey]);
        return ok(await this.vault.setup(passphraseAccess(newPhrase(message.passphrase))));
      case 'vault-passkey-create': {
        const { key, prf } = await registeredPasskey(message);
        try {
          await memoryStorage.remove([backupKey, recoveryDownloadKey, protectKey]);
          return ok(await this.vault.setup(passkeyAccess(key, prf)));
        } finally { prf.fill(0); }
      }
      case 'owner-restore': {
        await memoryStorage.remove([backupKey, recoveryDownloadKey, protectKey]);
        try {
          await this.vault.setup(passphraseAccess(phrase(message.passphrase)), restoreData(message.backup, message.kit));
        } catch (error) {
          if (error instanceof UserError && ['passphrase_length', 'passphrase_too_long', 'storage_full', 'vault_exists'].includes(error.message)) throw error;
          throw new UserError('restore_failed');
        }
        return ok();
      }
      // Restore into the open bleib: the kit opens the backup on this device and its memories come back for the owner's
      // review, which saves them as an import (Undo included). Nothing is written here.
      case 'vault-backup-read': {
        await this.unlockedRoot();
        const { identity, bytes } = restoreData(message.backup, message.kit);
        try {
          return ok(backupMemories(parseBackup(await openBackup(identity, bytes))));
        } catch {
          throw new UserError('restore_failed');
        }
      }
      case 'vault-recovery-bind':
      case 'vault-recovery-confirm': return this.confirmDownload(message, caller, true);
      case 'vault-backup-bind':
      case 'vault-backup-confirm': return this.confirmDownload(message, caller, false);
      case 'vault-recovery-kit': {
        const root = await this.unlockedRoot();
        const kit = await this.vault.recoveryKit(await this.verifyOwner(root, message, caller, true), message.language === 'de' ? 'de' : 'en');
        return ok({ kit, ticket: await this.downloadTicket(recoveryDownloadKey, caller),
          ...(message.protect === true && { protectTicket: await this.protectTicket(caller) }) });
      }
      case 'vault-recovery-unlock':
        await this.vault.unlockRecovery(message.kit);
        return ok();
      case 'vault-passkey-challenge': {
        const unlock = message.unlock === true;
        const root = unlock ? await this.root() : await this.unlockedRoot();
        return ok(await this.vault.passkeys.start(caller, message.digest, root, unlock ? undefined : this.vault.backupGeneration()));
      }
      case 'vault-passkey-unlock': return this.passkeyUnlock(message, caller);
      case 'vault-passkey-enroll':
      case 'vault-passkey-migrate':
      case 'vault-set-passphrase':
      case 'vault-change-passphrase':
      case 'vault-remove-passkey':
      case 'vault-remove-passphrase': return this.changeAccess(message, caller);
      case 'vault-delete-all': {
        const root = await this.unlockedRoot();
        if (root.wrappers.passphrase || message.confirmation !== 'DELETE EVERYTHING' && message.confirmation !== 'ALLES LÖSCHEN') {
          return reply('invalid');
        }
        await this.vault.eraseWithPasskey(root, this.signedProof(root, message, caller));
        await stopFolderBackup();
        await memoryStorage.remove([backupKey, recoveryDownloadKey, protectKey]);
        return ok();
      }
      case 'owner-file': {
        const wallet = await this.vault.ready();
        return wallet ? this.file(message, wallet, caller) : reply('owner_locked');
      }
      case 'owner': return this.command(message, caller);
      default: return reply('denied');
    }
  }

  private async command(message: Record<string, unknown>, caller: string): Promise<Reply> {
    const parsed = ownerCommand.safeParse(message.command);
    if (!parsed.success) return reply('invalid');
    const cmd = parsed.data;
    if (cmd.action === 'unlock') {
      try { await this.vault.unlock(cmd.passphrase); }
      catch (error) {
        if (error instanceof ProofWait) return { state: error.message, value: { retryAt: error.retryAt } };
        throw error;
      }
      return ok();
    }
    if (cmd.action === 'lock') {
      await memoryStorage.remove([backupKey, recoveryDownloadKey, protectKey]);
      await this.vault.lock();
      return ok();
    }
    const wallet = await this.vault.ready();
    if (cmd.action === 'owner-status') return ok({ unlocked: Boolean(wallet) });
    if (!wallet) return reply('owner_locked');
    if (cmd.action === 'approve' && cmd.choice === 'always' &&
        !(await wallet.approvals()).some(item => item.id === cmd.id && item.mcp)) return reply('denied');
    if (cmd.action === 'approve' && !cmd.passphrase && cmd.choice !== 'no') {
      const root = await this.root();
      if (!root.wrappers.passphrase || this.passkeyProof(root, message)) {
        const value = await wallet.approve(cmd.id, cmd.choice, false, undefined, async () => {
          await this.provePasskey(root, message, caller);
          return this.vault.activeNow();
        });
        return ok(value);
      }
    }
    const value = await runOwnerCore(wallet, cmd, { paginate: true });
    if (cmd.action === 'delete-all') {
      await memoryStorage.remove([backupKey, recoveryDownloadKey, protectKey]);
      await stopFolderBackup();
      await this.vault.resetRecovery();
    }
    return ok(value);
  }
}
