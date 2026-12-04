import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Keyring } from '../src/keyring.js';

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
  expect(control.args.map(args => args[0])).toEqual(['store']);
});

it('distinguishes a missing macOS unlock item from cancelled user presence', async () => {
  const ring = new Keyring('/wallet', 'darwin');
  control.code = 3;
  expect(await ring.read('unlock')).toBe('');
  control.code = 1;
  await expect(ring.read('unlock')).rejects.toThrow('could not finish');
});
