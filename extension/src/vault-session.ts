import { erasePending } from './erase-state';
import { identityToRecipient, parseRecoveryKit, recoveryText } from '../../wallet/src/age';
import { closeModels } from './model-client';
import { canonical, UserError } from '../../wallet/src/domain';
import { LocalPicker } from '../../wallet/src/picker';
import { authenticate, base64url, sha256 } from '../../wallet/src/primitives';
import { WalletCore } from '../../wallet/src/wallet-core';
import { openPicker } from './browser-picker';
import { BrowserStore, passkeyAccess, type WrapAccess } from './vault-store';
import { queueCapture, replayCapture, type CaptureSource } from './locked-chat-saves';
import { readRoot, removeCapture, vaultPersistence, type VaultRoot } from './vault-db';
import { unwrap, type Wrappers } from './vault-crypto';
import { PasskeyActions } from './vault-passkey-actions';
import type { Site } from './providers';
import { lockDeadline, noTimer, type LockSettings } from './lock-settings';
import { forgetIdentity, keepIdentity, keptIdentity, readLockSettings, readPolicy, saveLockSettings, writePolicy } from './lock-store';
import { cancelLock, scheduleLock } from './lock-alarm';
import { recentChatSavesKey } from './recent-chat-saves';

type Session = { id: string; recipient: string; identity: string; expires: number; generation: string; viaRecovery?: boolean };
const sessionKey = 'vaultUnlock';
const phrasePreferred = 'passphrasePreferredFor';
// The moving idle deadline has its own key, so pages that watch unlock and lock never see ordinary use.
const idleKey = 'vaultIdle';
type IdleDeadline = { generation: string; expires: number };
const throttleKey = 'vaultProofThrottle';
const markersKey = 'vaultRecovery';
// bleib locks after an optional idle time, when the device locks, and
// when the browser quits; "Never" alone survives a restart (lock-store.ts).
export function recoveryIdentity(kit: unknown) {
  const identity = typeof kit === 'string' ? parseRecoveryKit(kit) : undefined;
  if (!identity) throw new UserError('recovery_kit_format');
  return identity;
}

// The persisted ready flag records a verified recovery kit in older installs.
type Recovery = { id: string; ready: boolean; backupAt?: number; consentScope?: string;
  protectionNotice?: number; protectionPopup?: number; protectionContextShown?: true };
const protectionDeferredKey = 'protectionDeferredMemoryCount';
const day = 24 * 60 * 60_000;
type ProofThrottle = { attempts: number; retryAt: number };
// A proof refused for the throttle says until when, so the lock card can say how long and dim Unlock until then.
export class ProofWait extends UserError {
  constructor(readonly retryAt: number) { super('try_later'); }
}
type RecoveryIdentity = { id: string; consentScope?: string };

export const memoryStorage = chrome.storage.session;
// Firefox exposes storage.session to extension pages and the background only.
const trusted = FIREFOX ? Promise.resolve() : memoryStorage.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }) ?? Promise.resolve();

// A new scope each time an AI's access is withdrawn, so a credential from before never works again.
const legacyScope = (site: Site) => `providerScope:${site}`;
// The first read after the update adopts a scope kept in storage.local before 0.9.9 ('' records that there was none).
export async function providerScope(site: Site) {
  let owned = await readPolicy<string>(`scope:${site}`);
  if (owned === undefined) {
    const legacy = (await chrome.storage.local.get(legacyScope(site)))[legacyScope(site)];
    owned = typeof legacy === 'string' ? legacy : '';
    await writePolicy(`scope:${site}`, owned);
    await chrome.storage.local.remove(legacyScope(site));
  }
  return owned || undefined;
}

export async function renewProviderScope(site: Site) {
  await writePolicy(`scope:${site}`, crypto.randomUUID());
  await chrome.storage.local.remove(legacyScope(site));
}

export class BrowserVault {
  constructor(private readonly onLocked: () => void = () => {}, private readonly beforeLock = async () => {},
    private readonly onActivated: () => void = () => {}) {}

  readonly passkeys = new PasskeyActions(trusted.then(() => memoryStorage));
  private active?: Session;
  private readonly picker = new LocalPicker(openPicker);
  // The browser owns the deadline: the wallet locks exactly when the deadline it was last given passes.
  private wallet = new WalletCore('', {
    unlock: async () => { throw new UserError('proof_failed'); },
    verify: async passphrase => { await this.provePassphrase(passphrase); },
    recoveryKit: async () => { throw new UserError('unavailable'); },
  }, { idleMs: noTimer, absoluteMs: noTimer, picker: this.picker, acknowledgeBrowserWrites: true, kindScopedBrowserAutomatic: true, browserAutomaticDefault: true, onLock: () => {
    if (!this.active) return;
    closeModels();
    this.picker.release();
    this.active = undefined;
    this.onLocked();
    void this.beforeLock().finally(() => Promise.all([memoryStorage.remove([sessionKey, idleKey, recentChatSavesKey]), this.passkeys.clear(), forgetIdentity(), cancelLock()])).catch(() => {});
  } });
  private policy?: LockSettings;
  private restoreTried = false;

  // After Erase bleib and Start Over, nothing read from the old bleib's storage is kept in memory.
  forgetSettings() {
    this.policy = undefined;
    this.restoreTried = false;
  }

  async lockSettings() {
    return this.policy ??= await readLockSettings();
  }

  // A new choice applies at once: a shorter timer counts from now, and Never keeps or forgets the sealed identity.
  async changeLockSettings(next: LockSettings) {
    await saveLockSettings(next);
    this.policy = next;
    const unlocked = Boolean(await this.ready()) && this.active;
    if (!unlocked) {
      await forgetIdentity();
      return next;
    }
    const expires = lockDeadline(next.after, Date.now());
    this.active = { ...unlocked, expires };
    await memoryStorage.set({ [sessionKey]: this.active, [idleKey]: { generation: unlocked.generation, expires } satisfies IdleDeadline });
    await Promise.all([this.wallet.extend(expires), scheduleLock(expires)]);
    if (next.after === 'never') await keepIdentity(unlocked.id, unlocked.recipient, unlocked.identity, unlocked.viaRecovery === true);
    else await forgetIdentity();
    return next;
  }

  // The vault's id and consent scope come from the extension's own database, so a page that rewrites storage.local
  // can neither fake "storage lost" nor move the credential scope; the rest of the marker is reminders only.
  async recovery() {
    const [stored, owned] = await Promise.all([chrome.storage.local.get(markersKey), readPolicy<RecoveryIdentity>('recovery')]);
    const marker = stored[markersKey] as Recovery | undefined;
    if (!owned) {
      // Installs from before 0.9.9 kept the id in storage.local only: adopt it once.
      if (marker) await writePolicy<RecoveryIdentity>('recovery', { id: marker.id, consentScope: marker.consentScope });
      return marker;
    }
    return { ready: false, ...marker, id: owned.id, consentScope: owned.consentScope } satisfies Recovery;
  }

  private async saveRecovery(value: Recovery) {
    await writePolicy<RecoveryIdentity>('recovery', { id: value.id, consentScope: value.consentScope });
    await chrome.storage.local.set({ [markersKey]: value });
  }

  private async checkedRoot() {
    try { return await readRoot(); }
    catch (error) {
      await this.lock();
      throw error;
    }
  }

  async status() {
    const [root, marker, storagePersistence] = await Promise.all([this.checkedRoot(), this.recovery(), vaultPersistence()]);
    if (!root || (marker && root.id !== marker.id)) await this.lock();
    if (!root) return { phase: marker ? 'storage_lost' : 'new', unlocked: false, storagePersistence };
    if (marker && root.id !== marker.id) return { phase: 'storage_lost', unlocked: false, storagePersistence };
    const unlocked = await this.ready();
    const { passkey, passphrase } = root.wrappers;
    return { phase: 'ready', unlocked: Boolean(unlocked),
      storagePersistence, kitSaved: marker?.ready === true, backupAt: marker?.backupAt, protectionOffered: marker?.protectionNotice !== undefined, protectionOfferedAt: marker?.protectionNotice,
      preferPassphrase: Boolean(passphrase && passkey && await readPolicy(phrasePreferred).catch(() => undefined) === root.id),
      passphrase: Boolean(passphrase), viaRecovery: this.recovered(),
      passkey: passkey && { id: passkey.id, rpId: passkey.rpId, evaluation: passkey.evaluation, algorithm: passkey.algorithm, publicKey: passkey.publicKey } };
  }

  private async activate(id: string, identity: string, deadline?: number, generation?: string, viaRecovery = false) {
    // Resuming after a worker restart preserves the generation and its outstanding proof.
    if (generation === undefined) await this.lock();
    else await this.closeSession();
    const { after } = await this.lockSettings();
    const expires = deadline ?? lockDeadline(after, Date.now());
    const store = await BrowserStore.resume(identity, id);
    await this.wallet.resume(store, expires);
    if (!(await this.wallet.ownerStatus()).unlocked) throw new UserError('owner_locked');
    this.active = { id, recipient: store.vaultRecipient, identity, expires, generation: generation ?? crypto.randomUUID(), viaRecovery };
    try {
      await trusted;
      // Have the built-in picker ready for the first draft after unlock or a background restart.
      await Promise.all([memoryStorage.set({ [sessionKey]: this.active }), scheduleLock(expires), this.picker.load()]);
      if (generation === undefined && after === 'never') await keepIdentity(id, store.vaultRecipient, identity, viaRecovery);
    } catch (error) {
      await this.lock();
      throw error;
    }
    this.onActivated();
    return this.wallet;
  }

  // Moves the idle deadline after trusted input on a bleib surface.
  async touch() {
    if (!await this.ready() || !this.active) return false;
    const expires = lockDeadline((await this.lockSettings()).after, Date.now());
    if (expires - this.active.expires < 1000) return true;
    this.active = { ...this.active, expires };
    await memoryStorage.set({ [idleKey]: { generation: this.active.generation, expires } satisfies IdleDeadline });
    await Promise.all([this.wallet.extend(expires), scheduleLock(expires)]);
    return true;
  }

  activeNow() {
    return this.unlockDeadline() > Date.now();
  }

  sessionGeneration() {
    return this.active?.generation;
  }

  unlockDeadline() {
    return this.active?.expires ?? 0;
  }

  async ready() {
    await trusted;
    if (await erasePending()) return;
    const stored = await memoryStorage.get([sessionKey, idleKey]);
    const session = stored[sessionKey] as Session | undefined;
    if (!session) {
      if (this.active) await this.lock();
      return this.restoreKept();
    }
    if (this.active?.generation === session.generation && this.active.expires > Date.now() &&
        (await this.wallet.ownerStatus()).unlocked) {
      const root = await this.checkedRoot();
      if (root?.id === this.active.id && root.recipient === this.active.recipient) return this.wallet;
      await this.lock();
      throw new UserError('storage_lost');
    }
    const idle = stored[idleKey] as IdleDeadline | undefined;
    const saved = idle?.generation === session.generation ? { ...session, expires: Math.max(session.expires, idle.expires) } : session;
    if (saved.expires <= Date.now()) {
      await this.lock();
      return;
    }
    try {
      return await this.activate(saved.id, saved.identity, saved.expires, saved.generation, saved.viaRecovery);
    } catch (error) {
      await this.lock();
      throw error;
    }
  }

  // After a browser restart with Never chosen, the sealed identity opens bleib again, once per worker start.
  private async restoreKept() {
    if (this.restoreTried) return;
    this.restoreTried = true;
    if ((await this.lockSettings()).after !== 'never') return;
    const root = await this.checkedRoot();
    const kept = await keptIdentity(root);
    if (!kept || !root) return;
    try { return await this.activate(root.id, kept.identity, undefined, undefined, kept.viaRecovery); }
    catch {
      await this.lock();
      return undefined;
    }
  }

  private async closeSession() {
    if (this.active) this.onLocked();
    this.active = undefined;
    closeModels();
    this.picker.release();
    await Promise.all([memoryStorage.remove([sessionKey, idleKey]), cancelLock()]);
    await this.wallet.lock();
  }

  // Locking ends the session Recently Saved's references belong to. A resume after a worker restart (activate) closes
  // the old session too but keeps them, so their Undo still works (recent-chat-saves.ts).
  async lock() {
    try {
      try { await this.beforeLock(); } finally { await this.closeSession(); }
    } finally { await Promise.all([this.passkeys.clear(), forgetIdentity(), memoryStorage.remove(recentChatSavesKey)]); }
  }

  private async verify<T>(work: () => Promise<T>) {
    await trusted;
    const previous = (await memoryStorage.get(throttleKey))[throttleKey] as ProofThrottle | undefined;
    if (previous && Date.now() < previous.retryAt) throw new ProofWait(previous.retryAt);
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

  provePassphrase(passphrase: string) {
    return this.verify(() => BrowserStore.verify(passphrase));
  }

  async unlock(passphrase: string) {
    const { root, identity } = await this.verify(() => BrowserStore.verify(passphrase));
    await this.finishUnlock(root, identity, 'phrase');
  }

  private async finishUnlock(root: VaultRoot, identity: string, method: 'phrase' | 'key') {
    if (this.active?.id === root.id && await this.ready()) return;
    await this.activate(root.id, identity);
    // Remember only a successful unlock, never a proof for another action. A preference failure cannot undo an unlock.
    await writePolicy(phrasePreferred, method === 'phrase' ? root.id : null).catch(() => {});
  }

  async provePasskey(root: VaultRoot, readProof: () => Promise<Uint8Array<ArrayBuffer>>, use?: (access: WrapAccess) => Promise<void>) {
    return this.verify(async () => {
      const key = root.wrappers.passkey;
      if (!key) throw new UserError('passkey_failed');
      const prf = await readProof();
      try {
        const identity = await unwrap(root.recipient, root.id, key.envelope, prf.slice(), key).catch(error => {
          if (error instanceof UserError && error.message === 'wallet_format') throw error;
          throw new UserError('passkey_failed');
        });
        if (use) {
          const { id, rpId, evaluation, algorithm, publicKey } = key;
          await use(passkeyAccess({ id, rpId, evaluation, algorithm, publicKey }, prf));
        }
        return identity;
      } finally { prf.fill(0); }
    });
  }

  async unlockPasskey(root: VaultRoot, readProof: () => Promise<Uint8Array<ArrayBuffer>>) {
    const identity = await this.provePasskey(root, readProof);
    await this.finishUnlock(root, identity, 'key');
  }

  recovered() {
    return this.activeNow() && this.active?.viaRecovery === true;
  }

  async proveRecovery(root: VaultRoot | undefined, kit: unknown) {
    return this.verify(async () => {
      const identity = recoveryIdentity(kit);
      if (!root || await identityToRecipient(identity) !== root.recipient) {
        throw new UserError('recovery_proof_failed');
      }
      return identity;
    });
  }

  async unlockRecovery(kit: unknown) {
    const root = await readRoot();
    const identity = await this.proveRecovery(root, kit);
    await this.activate(root!.id, identity, undefined, undefined, true);
  }

  async changeAccess(root: VaultRoot, identity: string, update: (root: VaultRoot) => Promise<Wrappers>) {
    await this.wallet.settleDeletions();
    await BrowserStore.updateWrappers(root, identity, update);
    await this.activate(root.id, identity);
  }

  async eraseWithPasskey(root: VaultRoot, readProof: () => Promise<Uint8Array<ArrayBuffer>>) {
    const current = this.active;
    if (!current || current.id !== root.id) throw new UserError('owner_locked');
    await this.provePasskey(root, readProof, async access => {
      if (!this.activeNow()) throw new UserError('owner_locked');
      const store = await BrowserStore.resume(current.identity, root.id);
      try { await store.eraseWith(access); }
      finally { store.close(); }
    });
    await this.resetRecovery();
  }

  async setup(access: WrapAccess, backup?: { identity: string; bytes: Uint8Array }) {
    if (!backup && (await this.recovery()) && !await readRoot()) throw new UserError('storage_lost');
    const { id, identity } = await BrowserStore.setup(access, backup);
    await this.saveRecovery({ id, ready: Boolean(backup), backupAt: backup ? Date.now() : undefined });
    await this.activate(id, identity);
  }

  async deferProtection() {
    const wallet = await this.ready();
    if (wallet) await memoryStorage.set({ [protectionDeferredKey]: (await wallet.entries()).length });
  }

  private async protectionDeferred(wallet: WalletCore) {
    const { [protectionDeferredKey]: count } = await memoryStorage.get(protectionDeferredKey);
    return typeof count === 'number' && (await wallet.entries()).length <= count;
  }

  async protectionAfterImport() {
    const marker = await this.recovery();
    if (!marker || marker.ready && marker.backupAt) return false;
    const wallet = await this.ready();
    return Boolean(wallet && !await this.protectionDeferred(wallet));
  }

  // Whether the Protect offer is due on this surface. `record` marks it offered; the window asks without it and records
  // only once its tip is actually on screen, so an offer the person never saw is never used up.
  async protectionNotice(surface: 'owner' | 'popup' | 'chat', record = true) {
    const marker = await this.recovery();
    if (!marker || marker.ready && marker.backupAt) return;
    const now = Date.now();
    const lastPopup = marker.protectionPopup ?? marker.protectionNotice ?? 0;
    if (now - (marker.protectionNotice ?? 0) < day ||
        (surface === 'popup' ? now - lastPopup < 7 * day : marker.protectionContextShown)) return;
    const wallet = await this.ready();
    if (!wallet || await this.protectionDeferred(wallet) || !await wallet.needsProtectionNotice() || !this.activeNow()) return;
    const root = await readRoot();
    if (root?.id !== marker.id || this.active?.id !== root.id) return;
    if (record) await this.saveRecovery({ ...marker, protectionNotice: now, protectionContextShown: true,
      ...(surface === 'popup' && { protectionPopup: now }) });
    return !root.wrappers.passkey && root.wrappers.passphrase ? 'passphrase' : 'unlock';
  }

  async recoveryKit(identity: string, language: 'en' | 'de') {
    if (!await this.ready()) throw new UserError('owner_locked');
    return recoveryText(identity, '', language);
  }

  backupGeneration() {
    return this.active?.generation;
  }

  async confirmRecovery(generation: string) {
    if (!await this.ready() || this.active?.generation !== generation) throw new UserError('owner_locked');
    const marker = await this.recovery();
    await this.saveRecovery({ ...marker, id: this.active.id, ready: true });
  }

  async confirmBackup(generation: string) {
    if (!await this.ready() || this.active?.generation !== generation) throw new UserError('owner_locked');
    const marker = await this.recovery();
    await this.saveRecovery({ ...marker, id: this.active.id, ready: marker?.ready === true, backupAt: Date.now() });
  }

  async resetRecovery() {
    const root = await readRoot();
    if (root) await this.saveRecovery({ id: root.id, ready: false });
    await this.lock();
  }

  async queueChatSave(source: CaptureSource, note: string) {
    const [root, marker] = await Promise.all([this.checkedRoot(), this.recovery()]);
    if (!root || marker?.id !== root.id) return false;
    const scope = canonical([marker.consentScope, await providerScope(source.site)]);
    return queueCapture(root, source, note, scope);
  }

  async replayChatSave(apply: (source: CaptureSource, note: string) => Promise<boolean>) {
    const session = this.active;
    if (!session || !this.activeNow() || await erasePending()) return false;
    return replayCapture(session.id, session.identity, async item => {
      const marker = await this.recovery();
      if (marker?.id !== session.id || item.scope !== canonical([marker.consentScope, await providerScope(item.site)])) return true;
      if (this.active !== session || !this.activeNow()) return false;
      return apply(item, item.note);
    });
  }

  async renewConsent() {
    await removeCapture('all');
    const marker = await this.recovery();
    if (marker) await this.saveRecovery({ ...marker, consentScope: crypto.randomUUID() });
    const wallet = await this.ready();
    if (wallet) await wallet.withdrawBrowserConsent(() => {});
  }

  private async siteCredential(site: Site, recipient?: string, container?: string) {
    if (!await this.ready() || !this.active) return;
    const marker = await this.recovery();
    const account = recipient && sha256(canonical([recipient, container])).slice(0, 32);
    const siteScope = await providerScope(site);
    const scope = siteScope ? [site, account, container, marker?.consentScope, siteScope] : [site, account, container, marker?.consentScope];
    if (!this.active) return;
    return { account, credential: base64url(authenticate(this.active.identity, canonical(scope))), generation: this.active.generation };
  }

  async credential(site: Site, recipient?: string, container?: string) {
    const found = await this.siteCredential(site, recipient, container);
    if (!found) return { state: 'locked' } as const;
    const { account, credential, generation } = found;
    const result = await this.wallet.browserCredentialFor(site, credential, account);
    if (result.state !== 'ready') return { state: result.state };
    return { state: 'ready' as const, credential, generation, wallet: this.wallet };
  }

  async disconnected(site: Site, recipient?: string, container?: string) {
    const found = await this.siteCredential(site, recipient, container);
    return found ? this.wallet.browserDisconnected(site, found.credential) : false;
  }

  // "Turn On" in a chat reconnects that chat's own account.
  async reconnect(site: Site, recipient?: string, container?: string) {
    const found = await this.siteCredential(site, recipient, container);
    return found ? this.wallet.reconnectBrowser(site, found.credential) : { state: 'locked' } as const;
  }
}
