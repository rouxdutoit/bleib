import { expect, it, vi } from 'vitest';
import { Keyring } from '../src/keyring.js';

vi.mock('node:child_process', async () => {
  const { EventEmitter } = await import('node:events');
  const { PassThrough } = await import('node:stream');
  const values = new Map<string, string>();
  return { spawn: (_executable: string, args: string[]) => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() });
    const buffers: Buffer[] = [];
    child.stdin.on('data', chunk => buffers.push(chunk));
    child.stdin.on('end', () => {
      const key = args.at(-1)!;
      if (args.includes('store')) values.set(key, Buffer.concat(buffers).toString('utf8'));
      else child.stdout.write(values.get(key) ?? '');
      child.emit('close', 0);
    });
    return child;
  } };
});

it('preserves multiline recovery bytes through the real subprocess wrapper on both OS paths', async () => {
  const recovery = 'Recovery key: synthetic\nConfirmation word: test\n';
  for (const platform of ['linux', 'darwin'] as const) {
    const ring = new Keyring('/synthetic/wallet', platform);
    await ring.store('recovery', recovery);
    expect(await ring.read('recovery')).toBe(recovery);
    await ring.store('unlock', 'synthetic secret with trailing space ');
    expect(await ring.read('unlock')).toBe('synthetic secret with trailing space ');
  }
});
