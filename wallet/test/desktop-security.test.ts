import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareKit, prepareRecovery, Store } from '../src/store.js';
import { startDaemon } from '../src/daemon.js';
import { desktop } from '../src/desktop.js';

const mocks = vi.hoisted(() => ({ dialog: vi.fn(), phrase: vi.fn(), recovery: vi.fn(), clear: vi.fn(), legacy: vi.fn(), legacyRecovery: vi.fn(), host: vi.fn(), startup: vi.fn(), spawn: vi.fn() }));
vi.mock('../src/keyring.js', () => ({ desktopDialog: mocks.dialog, desktopPassphrase: mocks.phrase, showRecovery: mocks.recovery,
  Keyring: class { clearLegacy = mocks.clear; legacyUnlock = mocks.legacy; legacyRecoveryExists = mocks.legacyRecovery; read = mocks.legacy; store = vi.fn(); } }));
vi.mock('../src/native-host.js', () => ({ installBrowserHost: mocks.host }));
vi.mock('../src/desktop-startup.js', () => ({ installStartup: mocks.startup }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));
let root: string;
let home: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
const oldPhrase = 'synthetic prototype generated secret';
const newPhrase = 'synthetic chosen migration passphrase';
beforeEach(async () => {
  vi.resetAllMocks();
  for (let attempt = 0; ; attempt++) {
    root = await mkdtemp(join(tmpdir(), 'bleib-desktop-security-'));
    home = join(root, 'wallet');
    const setup = await prepareKit(home, join(root, 'kit'));
    await setup.confirm(/Confirmation word: (\S+)/.exec(setup.contents)![1]!, oldPhrase);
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
afterEach(async () => { vi.unstubAllGlobals(); await daemon.close(); await rm(root, { recursive: true, force: true }); });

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
  mocks.clear.mockImplementation(async () => {
    expect(mocks.recovery).toHaveBeenCalledOnce();
    const verified = await Store.unlock(home, newPhrase);
    verified.close();
  });
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.clear).toHaveBeenCalledOnce();
  expect(await readFile(join(home, 'desktop-security-v2'), 'utf8')).toBe('2\n');
});

it('preserves legacy keys and disk access when migration is cancelled', async () => {
  mocks.recovery.mockRejectedValue(new Error('Cancelled by the person'));
  await expect(desktop(home, '/synthetic/cli.js')).rejects.toThrow('Cancelled');
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.host).not.toHaveBeenCalled();
  const verified = await Store.unlock(home, oldPhrase);
  verified.close();
});

it('does not install browser hosts or login startup without desktop consent', async () => {
  await writeFile(join(home, 'desktop-security-v2'), '2\n');
  mocks.phrase.mockResolvedValue(oldPhrase);
  mocks.dialog.mockRejectedValue(new Error('Declined integration'));
  await expect(desktop(home, '/synthetic/cli.js')).rejects.toThrow('Declined integration');
  expect(mocks.host).not.toHaveBeenCalled();
  expect(mocks.startup).not.toHaveBeenCalled();
});

it('starts in the background without reading secrets or installing integrations', async () => {
  await desktop(home, '/synthetic/cli.js', true);
  expect(mocks.legacy).not.toHaveBeenCalled();
  expect(mocks.phrase).not.toHaveBeenCalled();
  expect(mocks.host).not.toHaveBeenCalled();
  expect(mocks.startup).not.toHaveBeenCalled();
});


it('opens an existing macOS CLI wallet by passphrase when no Keychain item exists', async () => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? 'darwin' : Reflect.get(target, key); } }));
  mocks.legacy.mockResolvedValue('');
  mocks.phrase.mockResolvedValue(oldPhrase);
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.phrase).toHaveBeenCalled();
  expect(mocks.host).toHaveBeenCalledOnce();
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

it('passes only a private file address to the browser opener', async () => {
  await writeFile(join(home, 'desktop-security-v2'), '2\n');
  mocks.phrase.mockResolvedValue(oldPhrase);
  await desktop(home, '/synthetic/cli.js');
  expect(mocks.spawn).toHaveBeenCalledOnce();
  const [file] = mocks.spawn.mock.calls[0]![1] as string[];
  const html = await readFile(new URL(file!), 'utf8');
  expect(file).toMatch(/^file:.*\/\.owner-open-[a-f0-9-]+\.html$/);
  expect(file).not.toContain(/\/open#([\w-]{43})/.exec(html)![1]);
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
