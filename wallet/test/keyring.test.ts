import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { Keyring } from '../src/keyring.js';

it('never stores recovery material or offers Linux login-keyring unlock', async () => {
  const run = vi.fn(async () => '');
  const linux = new Keyring('/wallet', 'linux', run);
  await expect(linux.store('unlock', 'secret')).rejects.toThrow('passphrase');
  await expect(linux.read('unlock')).rejects.toThrow('passphrase');
  for (const platform of ['linux', 'darwin'] as const) {
    await expect(new Keyring('/wallet', platform, run).store('recovery', 'kit')).rejects.toThrow('outside this device');
    await expect(new Keyring('/wallet', platform, run).read('recovery')).rejects.toThrow('outside this device');
  }
  expect(run).not.toHaveBeenCalled();
});

it('uses only an absolute signed-companion path and pipes the unlock secret', async () => {
  const run = vi.fn(async (_exe: string, _args: string[], input?: string) => input ?? 'synthetic secret ');
  const ring = new Keyring('/wallet', 'darwin', run);
  vi.stubEnv('BLEIB_DESKTOP_RESOURCES', 'relative');
  await expect(ring.read('unlock')).rejects.toThrow('signed');
  vi.stubEnv('BLEIB_DESKTOP_RESOURCES', '/Applications/bleib.app/Contents/Resources');
  await ring.store('unlock', 'synthetic secret ');
  expect(run.mock.calls.every(([exe, args]) => exe.startsWith('/') && !args.includes('synthetic secret '))).toBe(true);
  expect(await ring.read('unlock')).toBe('synthetic secret ');
  vi.unstubAllEnvs();
});

it('removes the prototype recovery and Linux unlock items without reading them', async () => {
  const run = vi.fn(async () => '');
  await new Keyring('/wallet', 'linux', run).clearLegacy();
  expect(run.mock.calls).toHaveLength(2);
  expect(run.mock.calls.every(call => (call as unknown as [string, string[]])[1][0] === 'clear')).toBe(true);
});

it('gates macOS Keychain writes on device-owner authentication before mutation', async () => {
  const source = await readFile(new URL('../desktop/keychain.swift', import.meta.url), 'utf8');
  expect(source).toMatch(/guard try await context\.evaluatePolicy\(\.deviceOwnerAuthentication[\s\S]*?else \{\s*throw/);
  const gate = /if args\[1\] == "store" \|\| args\[1\] == "delete" \{\s+query\[kSecUseAuthenticationContext as String\] = try await authenticateMutation\(args\[1\]\)/.exec(source);
  expect(gate).not.toBeNull();
  expect(gate!.index).toBeLessThan(source.search(/SecItem(?:Add|Delete|Update)\(/));
});
