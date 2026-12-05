import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Encrypter, generateX25519Identity, identityToRecipient as ageRecipient } from 'age-encryption';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { generateHybridIdentity, hybridFileRequired, hybridIdentityRequired, hybridWalletRequired, parseRecoveryKit, unseal } from '../src/age.js';
import { parseEnvelope } from '../src/crypto.js';
import { callOwner, startDaemon } from '../src/daemon.js';
import { desktop, temporaryAppLocation } from '../src/desktop.js';
import { restoreWithDialogs } from '../src/owner-files.js';
import { prepareKit, prepareRecovery, Store } from '../src/store.js';

const mocks = vi.hoisted(() => ({ dialog: vi.fn(), phrase: vi.fn(), file: vi.fn(), view: vi.fn(), read: vi.fn(), store: vi.fn(), host: vi.fn(), startup: vi.fn() }));
vi.mock('../src/keyring.js', () => ({ desktopDialog: mocks.dialog, desktopPassphrase: mocks.phrase, desktopFile: mocks.file,
  Keyring: class { read = mocks.read; store = mocks.store; } }));
vi.mock('../src/native-host.js', () => ({ installBrowserHost: mocks.host }));
vi.mock('../src/desktop-startup.js', () => ({ installStartup: mocks.startup }));
vi.mock('../src/desktop-view.js', () => ({ desktopView: mocks.view }));
let root: string;
let home: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
const oldPhrase = 'synthetic original wallet passphrase';
const newPhrase = 'synthetic replacement passphrase';
const cli = '/synthetic/cli.js';

const walletIdentity = async () => parseRecoveryKit(await readFile(join(root, 'kit'), 'utf8'))!;
const readEnvelope = async () => parseEnvelope(await readFile(join(home, 'identity.json'), 'utf8'));

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv('LANG', 'en_US.UTF-8');
  mocks.dialog.mockResolvedValue('');
  mocks.phrase.mockResolvedValue(oldPhrase);
  root = await mkdtemp(join(tmpdir(), 'bl-desktop-'));
  home = join(root, 'wallet');
  const setup = await prepareKit(home, join(root, 'kit'));
  await setup.confirm(setup.word, oldPhrase);
  daemon = await startDaemon(home, { idleMs: 3600_000, localOnly: true });
});
afterEach(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); await daemon?.close(); await rm(root, { recursive: true, force: true }); });

it('holds recovery only in memory until a person confirms setup', async () => {
  const before = await readdir(root);
  const recovery = await prepareRecovery(join(root, 'new-wallet'));
  expect(await readdir(root)).toEqual(before);
  expect(parseRecoveryKit(recovery.contents)).toMatch(/^AGE-SECRET-KEY-PQ-1/u);
  await expect(recovery.confirm('wrong', newPhrase)).rejects.toThrow('confirmation');
  expect(await readdir(root)).toEqual(before);
});

it('requires a saved file before a new desktop wallet can be created', async () => {
  const fresh = join(root, 'new-wallet');
  mocks.dialog.mockRejectedValue(new Error('Set up a new bleib'));
  mocks.file.mockResolvedValue('');
  await expect(desktop(fresh, cli)).rejects.toThrow('Save your recovery kit');
  expect(mocks.phrase).not.toHaveBeenCalled();
  await expect(stat(fresh)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('saves a German desktop kit to a private file before unlocking a fresh wallet', async () => {
  const fresh = join(root, 'new-wallet');
  const kit = join(root, 'de-kit.txt');
  const stop = new Error('Test closes its desktop daemon');
  vi.stubEnv('LANG', 'de_DE.UTF-8');
  mocks.dialog.mockRejectedValue(new Error('Set up a new bleib'));
  mocks.file.mockResolvedValue(kit);
  mocks.view.mockImplementation(async () => {
    expect(await callOwner(fresh, { action: 'owner-status' })).toEqual({ unlocked: true });
    throw stop;
  });
  await expect(desktop(fresh, cli)).rejects.toThrow(stop);
  const contents = await readFile(kit, 'utf8');
  expect(contents).toContain('Wiederherstellungsschlüssel\nAGE-SECRET-KEY-PQ-1');
  expect((await stat(kit)).mode & 0o777).toBe(0o600);
  expect(mocks.file.mock.invocationCallOrder[0]).toBeLessThan(mocks.phrase.mock.invocationCallOrder[0]!);
  expect(parseRecoveryKit(contents)).toBeTruthy();
});

it('restores a hybrid backup from the native file dialogs and rejects the wrong kit format in German', async () => {
  await daemon.wallet.unlock(oldPhrase);
  await daemon.wallet.newMemory('I prefer mint tea.', 'preferences', false, undefined);
  const backup = join(root, 'wallet.age');
  const kit = join(root, 'kit');
  await callOwner(home, { action: 'backup', path: backup, passphrase: oldPhrase });
  const classicalKit = join(root, 'classical-kit');
  await writeFile(classicalKit, `Wiederherstellungsschlüssel\n${await generateX25519Identity()}\n`);
  const restored = join(root, 'restored');
  mocks.phrase.mockResolvedValue(newPhrase);
  mocks.file.mockResolvedValueOnce(backup).mockResolvedValueOnce(classicalKit);
  await expect(restoreWithDialogs(restored, 'de')).rejects.toThrow(hybridIdentityRequired.de);
  await expect(stat(restored)).rejects.toMatchObject({ code: 'ENOENT' });
  mocks.file.mockResolvedValueOnce(backup).mockResolvedValueOnce(kit);
  await expect(restoreWithDialogs(restored, 'de')).resolves.toBe(newPhrase);
  const store = await Store.unlock(restored, newPhrase);
  try { expect(store.entries.size).toBe(1); } finally { store.close(); }
});

it.each([false, true])('rejects a classical desktop wallet before prompts, background=%s', async background => {
  const recipient = await ageRecipient(await generateX25519Identity());
  const path = join(home, 'identity.json');
  const classicalEnvelope = { ...await readEnvelope(), version: 1, recipient, identity: '00'.repeat(74) };
  await writeFile(path, JSON.stringify(classicalEnvelope));
  await expect(desktop(home, cli, background)).rejects.toThrow(hybridWalletRequired);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.phrase).not.toHaveBeenCalled();
  expect(mocks.host).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(classicalEnvelope);
});

it('rotates hybrid history and receipts under a new key and can rotate again', async () => {
  const oldIdentity = await walletIdentity();
  await daemon.wallet.unlock(oldPhrase);
  await daemon.wallet.newMemory('I prefer mint tea.', 'preferences', false, undefined);
  const { code } = await daemon.wallet.pair('Test AI', 'local');
  const { credential } = await daemon.wallet.redeem(code);
  const question = { purpose: 'Choose tea', question: 'Which tea?', kinds: ['preferences' as const] };
  const pending = await daemon.wallet.ask(credential, question);
  if (pending.state !== 'approval_required') throw new Error('Expected one approval');
  await daemon.wallet.approve(pending.grant_request_id, 'once', false);
  await daemon.wallet.ask(credential, question);
  const receipts = await daemon.wallet.receipts();
  expect(receipts).toHaveLength(1);
  const identity = await generateHybridIdentity();
  await expect(callOwner(home, { action: 'migrate', identity: await generateX25519Identity(), oldPassphrase: oldPhrase,
    newPassphrase: newPhrase })).rejects.toThrow(hybridIdentityRequired.en);
  await callOwner(home, { action: 'migrate', identity, oldPassphrase: oldPhrase, newPassphrase: newPhrase });
  const data = join(home, (await readEnvelope()).storage!);
  for (const folder of ['entries', 'journal']) {
    for (const file of await readdir(join(data, folder))) {
      const ciphertext = await readFile(join(data, folder, file));
      await expect(unseal(oldIdentity, ciphertext)).rejects.toThrow();
      expect(await unseal(identity, ciphertext)).toBeTruthy();
    }
  }
  const head = await readFile(join(data, 'receipt-head.age'));
  await expect(unseal(oldIdentity, head)).rejects.toThrow();
  expect(await unseal(identity, head)).toContain(receipts[0]!.hash);
  await expect(callOwner(home, { action: 'recover', identity: oldIdentity, passphrase: oldPhrase })).rejects.toThrow('does not belong');
  await callOwner(home, { action: 'unlock', passphrase: newPhrase });
  expect(await daemon.wallet.receipts()).toEqual(receipts);
  await callOwner(home, { action: 'migrate', identity: await generateHybridIdentity(), oldPassphrase: newPhrase, newPassphrase: oldPhrase });
  await callOwner(home, { action: 'unlock', passphrase: oldPhrase });
  await callOwner(home, { action: 'finish-migration' });
  expect(await daemon.wallet.receipts()).toEqual(receipts);
  await expect(stat(data)).rejects.toMatchObject({ code: 'ENOENT' });
}, 30_000);

it('leaves the active generation intact if a classical journal prevents re-encryption', async () => {
  const before = await readFile(join(home, 'identity.json'), 'utf8');
  await daemon.wallet.unlock(oldPhrase);
  await daemon.wallet.newMemory('I prefer mint tea.', 'preferences', false, undefined);
  const path = join(home, 'journal', (await readdir(join(home, 'journal')))[0]!);
  const original = await readFile(path);
  const classical = new Encrypter();
  classical.addRecipient(await ageRecipient(await generateX25519Identity()));
  await writeFile(path, await classical.encrypt(await unseal(await walletIdentity(), original)));
  await expect(callOwner(home, { action: 'migrate', oldPassphrase: oldPhrase, identity: await generateHybridIdentity(),
    newPassphrase: newPhrase })).rejects.toThrow(hybridFileRequired);
  expect(await readFile(join(home, 'identity.json'), 'utf8')).toBe(before);
  expect((await readdir(home)).filter(name => name.startsWith('data-'))).toEqual([]);
  await writeFile(path, original);
  const verified = await Store.unlock(home, oldPhrase);
  verified.close();
});

it('does not install browser hosts or login startup without desktop consent', async () => {
  mocks.dialog.mockRejectedValue(new Error('Declined integration'));
  await desktop(home, cli);
  expect(mocks.host).not.toHaveBeenCalled();
  expect(mocks.startup).not.toHaveBeenCalled();
  expect(mocks.view).toHaveBeenCalledWith(home);
});

it('starts in the background without reading secrets or installing integrations', async () => {
  await desktop(home, cli, true);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.phrase).not.toHaveBeenCalled();
  expect(mocks.host).not.toHaveBeenCalled();
  expect(mocks.startup).not.toHaveBeenCalled();
});

it.each(['linux', 'darwin'])('opens the %s owner view after unlocking without replacing its hybrid kit', async platform => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? platform : Reflect.get(target, key); } }));
  const envelope = await readEnvelope();
  mocks.view.mockImplementation(async () => {
    expect(await callOwner(home, { action: 'owner-status' })).toEqual({ unlocked: true });
  });
  await desktop(home, cli);
  expect(mocks.view).toHaveBeenCalledExactlyOnceWith(home);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.store.mock.calls).toHaveLength(platform === 'darwin' ? 1 : 0);
  expect(await readEnvelope()).toEqual(envelope);
  await expect(callOwner(home, { action: 'recover', identity: await walletIdentity(), passphrase: oldPhrase })).resolves.toBeNull();
});

it('opens the Mac wallet without remembering the unlock when the Keychain refuses it', async () => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? 'darwin' : Reflect.get(target, key); } }));
  mocks.store.mockRejectedValue(new Error('Your system keyring could not finish that step.'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await desktop(home, cli);
    expect(mocks.store).toHaveBeenCalledOnce();
    expect(mocks.view).toHaveBeenCalledExactlyOnceWith(home);
    expect(warn).toHaveBeenCalledExactlyOnceWith('bleib could not save your unlock in the Keychain, so it will ask for your passphrase next time.');
    await expect(stat(join(home, 'desktop-security-v3'))).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    warn.mockRestore();
  }
});

it('stops asking the Keychain to save the unlock after it refused, until the app is updated', async () => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? 'darwin' : Reflect.get(target, key); } }));
  const resources = join(root, 'Resources');
  await mkdir(resources);
  await writeFile(join(resources, 'package.json'), '{"version":"0.10.1"}');
  vi.stubEnv('BLEIB_DESKTOP_RESOURCES', resources);
  mocks.store.mockRejectedValue(new Error('Your system keyring could not finish that step.'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await desktop(home, cli);
    expect(await readFile(join(home, 'desktop-keychain-refused'), 'utf8')).toBe('0.10.1\n');
    await desktop(home, cli);
    expect(mocks.store).toHaveBeenCalledOnce();
    expect(mocks.phrase).toHaveBeenCalledTimes(2);
    await writeFile(join(resources, 'package.json'), '{"version":"0.10.2"}');
    mocks.store.mockResolvedValue(undefined);
    await desktop(home, cli);
    expect(mocks.store).toHaveBeenCalledTimes(2);
    expect(await readFile(join(home, 'desktop-security-v3'), 'utf8')).toBe('3\n');
    await expect(stat(join(home, 'desktop-keychain-refused'))).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    warn.mockRestore();
  }
});

it('asks for the passphrase when Touch ID is cancelled, and keeps the saved unlock as it is', async () => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? 'darwin' : Reflect.get(target, key); } }));
  await writeFile(join(home, 'desktop-security-v3'), '3\n', { mode: 0o600 });
  mocks.read.mockRejectedValue(new Error('Your system keyring could not finish that step.'));
  await desktop(home, cli);
  expect(mocks.read).toHaveBeenCalledOnce();
  expect(mocks.phrase).toHaveBeenCalledOnce();
  expect(mocks.store).not.toHaveBeenCalled();
  expect(mocks.view).toHaveBeenCalledExactlyOnceWith(home);
  expect(await readFile(join(home, 'desktop-security-v3'), 'utf8')).toBe('3\n');
});

const dmg = '/Volumes/bleib/bleib.app/Contents/Resources';
const translocated = '/private/var/folders/x1/k2/T/AppTranslocation/6F1C2A9E-1B3D-4E5F-8A7B-0C9D8E7F6A5B/d/bleib.app/Contents/Resources';

it.each([
  [dmg, 'en_US.UTF-8', 'Move bleib to your Applications folder, then open it again.'],
  [translocated, 'de_DE.UTF-8', 'Ziehe bleib in den Ordner „Programme“ und öffne es dann erneut.'],
])('asks to move the Mac app to Applications before anything else when it runs from %s', async (resources, language, message) => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? 'darwin' : Reflect.get(target, key); } }));
  vi.stubEnv('BLEIB_DESKTOP_RESOURCES', resources);
  vi.stubEnv('LANG', language);
  await expect(desktop(home, cli)).rejects.toThrow(message);
  for (const mock of [mocks.dialog, mocks.phrase, mocks.read, mocks.store, mocks.host, mocks.view]) expect(mock).not.toHaveBeenCalled();
});

it('keeps the browser connection in lasting Mac folders and on Linux', () => {
  for (const resources of ['/Applications/bleib.app/Contents/Resources', '/Users/sam/Applications/bleib.app/Contents/Resources',
    '/Volumes/Work/Applications/bleib.app/Contents/Resources', undefined]) {
    expect(temporaryAppLocation(resources, 'darwin')).toBe(false);
  }
  expect(temporaryAppLocation('/Volumes/bleib 1/bleib.app/Contents/Resources', 'darwin')).toBe(true);
  expect(temporaryAppLocation(dmg, 'linux')).toBe(false);
});
