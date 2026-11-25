import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { startDaemon } from '../src/daemon.js';
import { prepareRecovery } from '../src/store.js';

it('takes the private writer lock before opening transports and releases it on shutdown', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-writer-'));
  const home = join(root, 'wallet');
  try {
    const setup = await prepareRecovery(home);
    await setup.confirm(/Confirmation word: (\S+)/.exec(setup.contents)![1]!, 'synthetic wallet passphrase');
    const attempts = await Promise.allSettled([0, 1].map(() => startDaemon(home, { idleMs: 30_000 })));
    const started = attempts.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    try {
      expect(started).toHaveLength(1);
      expect(attempts.find(result => result.status === 'rejected')).toMatchObject({ reason: { message: expect.stringContaining('already in use') } });
      expect((await stat(join(home, 'writer.lock'))).mode & 0o777).toBe(0o700);
    } finally {
      await Promise.all(started.map(daemon => daemon.close()));
    }
    const restarted = await startDaemon(home, { idleMs: 30_000 });
    await Promise.all([restarted.close(), restarted.close()]);
    await expect(stat(join(home, 'writer.lock'))).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
