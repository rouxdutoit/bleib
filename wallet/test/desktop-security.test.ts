import { mkdir, mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareKit, prepareRecovery, Store } from '../src/store.js';
import { callOwner, startDaemon } from '../src/daemon.js';
import { desktop } from '../src/desktop.js';
import { unseal, wrapIdentity } from '../src/crypto.js';

const mocks = vi.hoisted(() => ({ choice: vi.fn(), dialog: vi.fn(), phrase: vi.fn(), recovery: vi.fn(), view: vi.fn(), clear: vi.fn(), legacy: vi.fn(), legacyRecovery: vi.fn(), host: vi.fn(), startup: vi.fn(), spawn: vi.fn() }));
vi.mock('../src/keyring.js', () => ({ desktopChoice: mocks.choice, desktopDialog: mocks.dialog, desktopPassphrase: mocks.phrase, showRecovery: mocks.recovery, desktopFile: vi.fn(),
  Keyring: class { clearLegacy = mocks.clear; legacyUnlock = mocks.legacy; legacyRecoveryExists = mocks.legacyRecovery; read = mocks.legacy; store = vi.fn(); } }));
vi.mock('../src/native-host.js', () => ({ installBrowserHost: mocks.host }));
vi.mock('../src/desktop-startup.js', () => ({ installStartup: mocks.startup }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));
vi.mock('../src/desktop-view.js', () => ({ desktopView: mocks.view }));
let root: string;
let home: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
const oldPhrase = 'synthetic prototype generated secret';
const newPhrase = 'synthetic chosen migration passphrase';
const oldGeneratedPhrase = 'dy7fM1wkU5rRRGxoNv_qcS6tss3ZEFi1lDyCCcrJzis';

async function walletIdentity() {
  return /Recovery key: (\S+)/u.exec(await readFile(join(root, 'kit'), 'utf8'))![1]!;
}

async function reproducePrototypeEnvelope(passphrase: string) {
  await writeFile(join(home, 'identity.json'), JSON.stringify(await wrapIdentity(await walletIdentity(), passphrase)));
}

async function legacyWrapper() {
  await mkdir(join(home, 'browser-connection'), { mode: 0o700 });
  await writeFile(join(home, 'browser-connection', 'firefox'),
    "#!/bin/sh\nexec '/synthetic/node' '/synthetic/cli.js' '--home' '/synthetic/wallet' 'browser-host' 'bleib@bleib.dev' \"$@\"\n");
}
beforeEach(async () => {
  vi.resetAllMocks();
  mocks.dialog.mockResolvedValue('');
  mocks.choice.mockImplementation(async (_text, choices: string[]) => choices[0]);
  for (let attempt = 0; ; attempt++) {
    root = await mkdtemp(join(tmpdir(), 'bleib-desktop-security-'));
    home = join(root, 'wallet');
    const setup = await prepareKit(home, join(root, 'kit'));
    await setup.confirm(/Confirmation word: (\S+)/.exec(setup.contents)![1]!, oldPhrase);
    await reproducePrototypeEnvelope(oldPhrase);
    try { daemon = await startDaemon(home, { idleMs: 3600_000 }); break; }
    catch (error) {
      await rm(root, { recursive: true, force: true });
      if (attempt >= 3 || !(error instanceof Error && error.message.includes('address is busy'))) throw error;
    }
  }
  mocks.phrase.mockResolvedValue(newPhrase);
  mocks.legacy.mockResolvedValue(oldPhrase);
  mocks.spawn.mockReturnValue({ on() {}, unref() {} });
});
afterEach(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); await daemon.close(); await rm(root, { recursive: true, force: true }); });

it('holds recovery only in memory before the person confirms an external backup', async () => {
  const empty = join(root, 'new-wallet');
  const before = await readdir(root);
  const recovery = await prepareRecovery(empty);
  expect(await readdir(root)).toEqual(before);
  expect(recovery.contents).toContain('Recovery key:');
  await expect(recovery.confirm('wrong', newPhrase)).rejects.toThrow('confirmation');
  expect(await readdir(root)).toEqual(before);
});

it('migrates an old wallet before deleting its only legacy unlock and recovery items', async () => {
  vi.stubEnv('LANG', 'en_US.UTF-8');
  const oldIdentity = /Recovery key: (\S+)/.exec(await readFile(join(root, 'kit'), 'utf8'))![1]!;
  await daemon.wallet.unlock(oldPhrase);
  await daemon.wallet.importWorkspace(fileURLToPath(new URL('fixtures/openclaw', import.meta.url)), 'openclaw');
  const { code } = await daemon.wallet.pair('Test AI', 'local');
  const { credential } = await daemon.wallet.redeem(code);
  const question = { purpose: 'Choose tea', question: 'Which tea?', kinds: ['preferences' as const] };
  const pending = await daemon.wallet.ask(credential, question);
  if (pending.state !== 'approval_required') throw new Error('Expected one approval');
  await daemon.wallet.approve(pending.grant_request_id, 'once', false);
  await daemon.wallet.ask(credential, question);
  const notes = await daemon.wallet.entries();
  const receipts = await daemon.wallet.receipts();
  expect(receipts).toHaveLength(1);
  mocks.clear.mockImplementation(async () => {
    expect(mocks.recovery).toHaveBeenCalledOnce();
    expect(await daemon.wallet.receipts()).toEqual(receipts);
    expect(await daemon.wallet.verifyReceipts()).toMatchObject({ count: 1, head: receipts[0]!.hash });
    expect((await daemon.wallet.entries()).map(note => note.id)).toEqual(notes.map(note => note.id));
    await expect(readdir(join(home, 'journal'))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(readdir(join(home, 'entries'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.dialog.mock.calls[0]![0].at(-1)).toMatch(/old recovery kit will stop working.*shows you once/);
  expect(mocks.dialog.mock.invocationCallOrder[0]).toBeLessThan(mocks.recovery.mock.invocationCallOrder[0]!);
  expect(mocks.clear).toHaveBeenCalledOnce();
  expect(await readFile(join(home, 'desktop-security-v2'), 'utf8')).toBe('2\n');
  const newIdentity = /Recovery key: (\S+)/.exec(mocks.recovery.mock.calls[0]![0])![1]!;
  expect(newIdentity).not.toBe(oldIdentity);
  const data = join(home, 'rotated-data');
  for (const folder of ['entries', 'journal']) {
    for (const file of await readdir(join(data, folder))) {
      const ciphertext = await readFile(join(data, folder, file));
      await expect(unseal(oldIdentity, ciphertext)).rejects.toThrow();
      expect(await unseal(newIdentity, ciphertext)).toBeTruthy();
    }
  }
  const head = await readFile(join(data, 'receipt-head.age'));
  await expect(unseal(oldIdentity, head)).rejects.toThrow();
  await expect(callOwner(home, { action: 'recover', identity: oldIdentity, passphrase: oldPhrase })).rejects.toThrow('does not belong');
  await callOwner(home, { action: 'recover', identity: newIdentity, passphrase: oldPhrase });
  await daemon.wallet.unlock(oldPhrase);
  expect(await daemon.wallet.receipts()).toEqual(receipts);
}, 15_000);

it('resumes legacy cleanup after rotation without displaying a second recovery kit', async () => {
  mocks.clear.mockRejectedValueOnce(new Error('Keyring unavailable'));
  await expect(desktop(home, '/synthetic/cli.js')).rejects.toThrow('Keyring unavailable');
  expect(mocks.recovery).toHaveBeenCalledOnce();
  mocks.legacy.mockClear();
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.legacy).not.toHaveBeenCalled();
  expect(mocks.clear).toHaveBeenCalledTimes(2);
  expect(mocks.recovery).toHaveBeenCalledOnce();
});

it('keeps the original generation and keyring when re-encryption fails before publication', async () => {
  await daemon.wallet.unlock(oldPhrase);
  await daemon.wallet.importWorkspace(fileURLToPath(new URL('fixtures/openclaw', import.meta.url)), 'openclaw');
  const path = join(home, 'entries', (await readdir(join(home, 'entries')))[0]!);
  const original = await readFile(path);
  const envelope = await readFile(join(home, 'identity.json'), 'utf8');
  await writeFile(path, 'damaged');
  await expect(desktop(home, '/synthetic/cli.js')).rejects.toThrow('could not complete');
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(await readFile(join(home, 'identity.json'), 'utf8')).toBe(envelope);
  await writeFile(path, original);
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.clear).toHaveBeenCalledOnce();
});

it('preserves legacy keys and disk access when migration is cancelled', async () => {
  mocks.recovery.mockRejectedValue(new Error('Cancelled by the person'));
  await expect(desktop(home, '/synthetic/cli.js')).rejects.toThrow('Cancelled');
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.host).not.toHaveBeenCalled();
  const verified = await Store.unlock(home, oldPhrase);
  verified.close();
});

it('warns in German before changing an exposed wallet and leaves its kit valid if declined', async () => {
  vi.stubEnv('LANG', 'de_DE.UTF-8');
  mocks.dialog.mockRejectedValueOnce(new Error('Declined migration'));
  await expect(desktop(home, '/synthetic/cli.js')).rejects.toThrow('Declined migration');
  expect(mocks.dialog.mock.calls[0]![0].at(-1)).toMatch(/Wiederherstellungspaket funktioniert nach der Umstellung nicht mehr.*einmal zeigt/);
  expect(mocks.recovery).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  const identity = /Recovery key: (\S+)/.exec(await readFile(join(root, 'kit'), 'utf8'))![1]!;
  await expect(callOwner(home, { action: 'recover', identity, passphrase: oldPhrase })).resolves.toBeNull();
});

it('does not install browser hosts or login startup without desktop consent', async () => {
  await writeFile(join(home, 'desktop-security-v2'), '2\n');
  mocks.phrase.mockResolvedValue(oldPhrase);
  mocks.dialog.mockRejectedValue(new Error('Declined integration'));
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.host).not.toHaveBeenCalled();
  expect(mocks.startup).not.toHaveBeenCalled();
  expect(mocks.view).toHaveBeenCalledWith(home);
});

it('starts in the background without reading secrets or installing integrations', async () => {
  await desktop(home, '/synthetic/cli.js', true);
  expect(mocks.legacy).not.toHaveBeenCalled();
  expect(mocks.phrase).not.toHaveBeenCalled();
  expect(mocks.host).not.toHaveBeenCalled();
  expect(mocks.startup).not.toHaveBeenCalled();
});


it.each(['linux', 'darwin'])('keeps the recovery kit for a CLI wallet without legacy %s keyring entries', async platform => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? platform : Reflect.get(target, key); } }));
  mocks.legacy.mockResolvedValue('');
  mocks.legacyRecovery.mockResolvedValue(false);
  mocks.phrase.mockResolvedValue(oldPhrase);
  const envelope = await readFile(join(home, 'identity.json'), 'utf8');
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.phrase).toHaveBeenCalledOnce();
  expect(mocks.dialog).toHaveBeenCalledOnce(); // Browser and startup integration consent only.
  expect(mocks.recovery).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(await readFile(join(home, 'identity.json'), 'utf8')).toBe(envelope);
  const identity = /Recovery key: (\S+)/.exec(await readFile(join(root, 'kit'), 'utf8'))![1]!;
  await expect(callOwner(home, { action: 'recover', identity, passphrase: oldPhrase })).resolves.toBeNull();
});

it('does not require Secret Service for an already migrated Linux wallet', async () => {
  await writeFile(join(home, 'desktop-security-v2'), '2\n');
  mocks.phrase.mockResolvedValue(oldPhrase);
  mocks.clear.mockRejectedValue(new Error('Secret Service is unavailable'));
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.legacy).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.host).toHaveBeenCalledOnce();
});

it.each(['linux', 'darwin'])('opens the %s owner view after native unlock without a browser window', async platform => {
  vi.stubGlobal('process', { ...process, platform });
  await writeFile(join(home, 'desktop-security-v2'), '2\n');
  mocks.phrase.mockResolvedValue(oldPhrase);
  mocks.legacy.mockResolvedValue(oldPhrase);
  mocks.view.mockImplementation(async () => {
    expect(await callOwner(home, { action: 'owner-status' })).toEqual({ unlocked: true });
  });
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.view).toHaveBeenCalledExactlyOnceWith(home);
  expect(mocks.spawn).not.toHaveBeenCalled();
});

it('cleans up an orphaned prototype recovery item only after verified off-device migration', async () => {
  mocks.legacy.mockResolvedValue('');
  mocks.legacyRecovery.mockResolvedValue(true);
  mocks.phrase.mockResolvedValue(oldPhrase);
  mocks.clear.mockImplementation(async () => {
    expect(mocks.recovery).toHaveBeenCalledOnce();
    const verified = await Store.unlock(home, oldPhrase);
    verified.close();
  });
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.clear).toHaveBeenCalledOnce();
});


it('rotates a prototype wallet with its original launcher after its keyring items have been removed', async () => {
  await reproducePrototypeEnvelope(oldGeneratedPhrase);
  await legacyWrapper();
  mocks.legacy.mockResolvedValue(undefined);
  mocks.legacyRecovery.mockResolvedValue(false);
  mocks.phrase.mockResolvedValueOnce(oldGeneratedPhrase).mockResolvedValue(newPhrase);
  const identity = await walletIdentity();
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.choice).toHaveBeenCalledOnce();
  expect(mocks.recovery).toHaveBeenCalledOnce();
  expect(mocks.clear).toHaveBeenCalledOnce();
  await expect(callOwner(home, { action: 'recover', identity, passphrase: oldGeneratedPhrase })).rejects.toThrow('does not belong');
});

it('keeps a marked CLI wallet with a generated passphrase and a Firefox launcher', async () => {
  const identity = await walletIdentity();
  const envelope = await wrapIdentity(identity, oldGeneratedPhrase, undefined, 'local');
  await writeFile(join(home, 'identity.json'), JSON.stringify(envelope));
  await legacyWrapper();
  mocks.phrase.mockResolvedValue(oldGeneratedPhrase);
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.legacy).not.toHaveBeenCalled();
  expect(mocks.recovery).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(join(home, 'identity.json'), 'utf8'))).toEqual(JSON.parse(JSON.stringify(envelope)));
  await expect(callOwner(home, { action: 'recover', identity, passphrase: oldGeneratedPhrase })).resolves.toBeNull();
});


it('keeps the kit for an unmarked CLI wallet whose passphrase and launcher match the prototype clues', async () => {
  await reproducePrototypeEnvelope(oldGeneratedPhrase);
  await legacyWrapper();
  mocks.legacy.mockResolvedValue(undefined);
  mocks.legacyRecovery.mockResolvedValue(false);
  mocks.phrase.mockResolvedValue(oldGeneratedPhrase);
  mocks.choice.mockImplementation(async (_text, choices: string[]) => choices[1]);
  const before = await readFile(join(home, 'identity.json'), 'utf8');
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.recovery).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(await readFile(join(home, 'identity.json'), 'utf8')).toBe(before);
});
