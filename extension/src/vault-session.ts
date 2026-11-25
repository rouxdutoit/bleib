import { closeModels } from './model-client';
import { canonical, UserError } from '../../wallet/src/domain';
import { LocalPicker } from '../../wallet/src/picker';
import { authenticate, base64url, sha256 } from '../../wallet/src/primitives';
import { WalletCore } from '../../wallet/src/wallet-core';
import { openPicker } from './browser-picker';
import { BrowserStore } from './vault-store';
import { readRoot, vaultPersistence } from './vault-db';
import { unwrap } from './vault-crypto';
import type { Site } from './providers';

type Session = { id: string; identity: string; expires: number; generation: string };
const sessionKey = 'vaultUnlock';
const throttleKey = 'vaultProofThrottle';
const markersKey = 'vaultRecovery';
const life = 15 * 60_000;
type Recovery = { id: string; ready: boolean; backupAt?: number; consentScope?: string };
type ProofThrottle = { attempts: number; retryAt: number };

export const memoryStorage = chrome.storage.session;
// Firefox exposes storage.session to extension pages and the background only.
const trusted = FIREFOX ? Promise.resolve() : memoryStorage.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }) ?? Promise.resolve();

export class BrowserVault {
  private active?: Session;
  private wallet = new WalletCore('', {
    unlock: async () => { throw new UserError('proof_failed'); },
    verify: async passphrase => { await this.verify(() => BrowserStore.verify(passphrase)); },
    recoveryKit: async () => { throw new UserError('unavailable'); },
  }, { idleMs: life, absoluteMs: life, picker: new LocalPicker(openPicker), onLock: () => {
    if (!this.active) return;
    closeModels();
    this.active = undefined;
    void memoryStorage.remove(sessionKey).catch(() => {});
  } });

  async recovery() {
    return (await chrome.storage.local.get(markersKey))[markersKey] as Recovery | undefined;
  }

  private async saveRecovery(value: Recovery) {
    await chrome.storage.local.set({ [markersKey]: value });
  }

  async status() {
    const [root, marker, storagePersistence] = await Promise.all([readRoot(), this.recovery(), vaultPersistence()]);
    if (!root || (marker && root.id !== marker.id)) await this.lock();
    if (!root) return { phase: marker ? 'storage_lost' : 'new', unlocked: false, storagePersistence };
    if (marker && root.id !== marker.id) return { phase: 'storage_lost', unlocked: false, storagePersistence };
    const unlocked = await this.ready();
    return { phase: marker?.ready ? 'ready' : 'recovery', unlocked: Boolean(unlocked),
      storagePersistence, backupAt: marker?.backupAt, passkey: root.passkey && { id: root.passkey.id, evaluation: root.passkey.evaluation } };
  }

  private async activate(id: string, identity: string, expires = Date.now() + life, generation: string = crypto.randomUUID()) {
    await this.lock();
    const store = await BrowserStore.resume(identity, id);
    await this.wallet.resume(store, expires);
    if (!(await this.wallet.ownerStatus()).unlocked) throw new UserError('owner_locked');
    this.active = { id, identity, expires, generation };
    try {
      await trusted;
      await memoryStorage.set({ [sessionKey]: this.active });
    } catch (error) {
      await this.lock();
      throw error;
    }
    return this.wallet;
  }

  activeNow() {
    return (this.active?.expires ?? 0) > Date.now();
  }

  async ready() {
    await trusted;
    if (this.active?.expires && this.active.expires > Date.now() && (await this.wallet.ownerStatus()).unlocked) {
      const root = await readRoot();
      if (root?.id === this.active?.id) return this.wallet;
      await this.lock();
      throw new UserError('storage_lost');
    }
    const saved = (await memoryStorage.get(sessionKey))[sessionKey] as Session | undefined;
    if (!saved) return;
    if (saved.expires <= Date.now()) {
      await this.lock();
      return;
    }
    try {
      return await this.activate(saved.id, saved.identity, saved.expires, saved.generation);
    } catch (error) {
      await this.lock();
      throw error;
    }
  }

  async lock() {
    this.active = undefined;
    closeModels();
    await memoryStorage.remove(sessionKey);
    await this.wallet.lock();
  }

  private async verify<T>(work: () => Promise<T>) {
    await trusted;
    const previous = (await memoryStorage.get(throttleKey))[throttleKey] as ProofThrottle | undefined;
    if (previous && Date.now() < previous.retryAt) throw new UserError('try_later');
    const count = Math.min(previous?.attempts ?? 0, 6);
    const delay = Math.min(60_000, 1000 * 2 ** count);
    const attempts = Math.min(count + 1, 6);
    // Record an attempt before running the derivation so a stopped worker cannot drop it.
    await memoryStorage.set({ [throttleKey]: { attempts, retryAt: Date.now() + delay } satisfies ProofThrottle });
    let result: T;
    try {
      result = await work();
    } catch (error) {
      await memoryStorage.set({ [throttleKey]: { attempts, retryAt: Date.now() + delay } satisfies ProofThrottle });
      throw error;
    }
    await memoryStorage.remove(throttleKey);
    return result;
  }

  async unlock(passphrase: string) {
    const { root, identity } = await this.verify(() => BrowserStore.verify(passphrase, true));
    if (this.active?.id !== root.id || !await this.ready()) await this.activate(root.id, identity);
  }

  async unlockPasskey(id: string, prf: Uint8Array<ArrayBuffer>) {
    const root = await readRoot();
    if (!root?.passkey || root.passkey.id !== id) throw new UserError('proof_failed');
    const identity = await this.verify(() => unwrap(root.recipient, root.passkey!.envelope, prf, id));
    if (this.active?.id !== root.id || !await this.ready()) await this.activate(root.id, identity);
  }

  async enrollPasskey(passphrase: string, id: string, evaluation: number[], prf: Uint8Array<ArrayBuffer>) {
    if (!await this.ready()) throw new UserError('owner_locked');
    const { root, identity } = await this.verify(() => BrowserStore.verify(passphrase));
    await BrowserStore.setPasskey(root, identity, id, evaluation, prf);
    await this.activate(root.id, identity);
  }

  async setup(passphrase: string, backup?: { identity: string; bytes: Uint8Array }) {
    if (!backup && (await this.recovery()) && !await readRoot()) throw new UserError('storage_lost');
    const { id, identity, kit } = await BrowserStore.setup(passphrase, backup);
    await this.saveRecovery({ id, ready: Boolean(backup), backupAt: backup ? Date.now() : undefined });
    await this.activate(id, identity);
    return { kit };
  }

  async recoveryKit(passphrase: string) {
    const { identity } = await this.verify(() => BrowserStore.verify(passphrase));
    const { recoveryText } = await import('../../wallet/src/age');
    return recoveryText(identity);
  }

  backupGeneration() {
    return this.active?.generation;
  }

  async confirmBackup(generation: string) {
    if (!await this.ready() || this.active?.generation !== generation) throw new UserError('owner_locked');
    const marker = await this.recovery();
    await this.saveRecovery({ ...marker, id: this.active.id, ready: true, backupAt: Date.now() });
  }

  async resetRecovery() {
    const root = await readRoot();
    if (root) await this.saveRecovery({ id: root.id, ready: false });
    await this.lock();
  }

  async renewConsent() {
    const marker = await this.recovery();
    if (marker) await this.saveRecovery({ ...marker, consentScope: crypto.randomUUID() });
    const wallet = await this.ready();
    if (wallet) await wallet.withdrawBrowserConsent(() => {});
  }

  async credential(site: Site, recipient?: string, container?: string) {
    if (!await this.ready() || !this.active) return { state: 'locked' } as const;
    const marker = await this.recovery();
    if (!marker?.ready) return { state: 'backup_required' } as const;
    const account = recipient && sha256(canonical([recipient, container])).slice(0, 32);
    const credential = base64url(authenticate(this.active.identity, canonical([site, account, container, marker.consentScope])));
    const result = await this.wallet.browserCredentialFor(site, credential, account);
    if (result.state !== 'ready') return { state: result.state };
    return { state: 'ready' as const, credential, generation: this.active.generation, wallet: this.wallet };
  }
}
