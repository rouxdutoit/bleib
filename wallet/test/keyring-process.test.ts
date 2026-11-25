import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { desktopChoice, Keyring } from '../src/keyring.js';

const control = vi.hoisted(() => ({ code: 0, output: '', error: '', inputs: [] as string[], args: [] as string[][] }));
vi.mock('node:child_process', async () => {
  const { EventEmitter } = await import('node:events');
  const { PassThrough } = await import('node:stream');
  return { spawn: (_exe: string, args: string[]) => {
    control.args.push(args);
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
    const buffers: Buffer[] = [];
    child.stdin.on('data', chunk => buffers.push(chunk));
    child.stdin.on('end', () => {
      control.inputs.push(Buffer.concat(buffers).toString('utf8'));
      child.stdout.write(control.output);
      child.stderr.write(control.error);
      child.emit('close', control.code);
    });
    return child;
  } };
});
beforeEach(() => { Object.assign(control, { code: 0, output: '', error: '', inputs: [], args: [] }); vi.stubEnv('BLEIB_DESKTOP_RESOURCES', '/Applications/bleib.app/Contents/Resources'); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('preserves exact unlock bytes through stdin and stdout without argument exposure', async () => {
  control.output = 'synthetic secret with trailing space ';
  const ring = new Keyring('/wallet', 'darwin');
  await ring.store('unlock', control.output);
  expect(control.args.map(args => args[0])).toEqual(['store']);
  expect(await ring.read('unlock')).toBe(control.output);
  expect(control.inputs).toContain(control.output);
  expect(control.args.flat()).not.toContain(control.output);
});

it('surfaces cancelled macOS Keychain mutations without trying a fallback', async () => {
  const ring = new Keyring('/wallet', 'darwin');
  control.code = 1;
  await expect(ring.store('unlock', 'synthetic secret')).rejects.toThrow('could not finish');
  await expect(ring.clearLegacy()).rejects.toThrow('could not finish');
  expect(control.args.map(args => args[0])).toEqual(['store', 'delete']);
});

it('distinguishes a missing macOS unlock item from cancelled user presence', async () => {
  const ring = new Keyring('/wallet', 'darwin');
  control.code = 3;
  expect(await ring.read('unlock')).toBe('');
  control.code = 1;
  await expect(ring.read('unlock')).rejects.toThrow('could not finish');
});

it('checks for a legacy macOS recovery item without reading its secret', async () => {
  const ring = new Keyring('/wallet', 'darwin');
  control.output = 'yes';
  expect(await ring.legacyRecoveryExists()).toBe(true);
  control.output = '';
  control.code = 3;
  expect(await ring.legacyRecoveryExists()).toBe(false);
  control.code = 1;
  await expect(ring.legacyRecoveryExists()).rejects.toThrow('could not finish');
  expect(control.args.map(args => [args[0], args.at(-1)])).toEqual(Array(3).fill(['has-recovery', 'recovery']));
});

it('does not report unavailable legacy Secret Service as a missing item', async () => {
  const ring = new Keyring('/wallet', 'linux');
  control.code = 1;
  expect(await ring.legacyUnlock()).toBe('');
  control.error = 'Secret Service is unavailable';
  await expect(ring.legacyUnlock()).rejects.toThrow('could not finish');
  await expect(ring.legacyRecoveryExists()).rejects.toThrow('could not finish');
});

it('can resume legacy cleanup when an item has already been removed', async () => {
  const ring = new Keyring('/wallet', 'linux');
  control.code = 1;
  await expect(ring.clearLegacy()).resolves.toBeUndefined();
  expect(control.args.map(args => args.at(-1))).toEqual(['recovery', 'unlock']);
  control.error = 'Secret Service is unavailable';
  await expect(ring.clearLegacy()).rejects.toThrow('could not finish');
});


it.each(['linux', 'darwin'])('uses a native choice with a distinct terminal setup and cancel path on %s', async platform => {
  vi.stubGlobal('process', new Proxy(process, { get(target, key) { return key === 'platform' ? platform : Reflect.get(target, key); } }));
  const choices = ['In the old app', 'Another way'];
  control.output = choices[1] + '\n';
  expect(await desktopChoice('How did you set up your bleib?', choices)).toBe(choices[1]);
  expect(control.args[0]?.slice(-2)).toEqual(choices);
  control.output = '';
  expect(await desktopChoice('How did you set up your bleib?', choices)).toBe('');
});
