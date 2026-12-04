import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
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
    const previousHandoff = join(home, '.owner-open-44d019c7-ca8b-4ef3-a0a1-312931730fa0.html');
    await writeFile(previousHandoff, 'retired browser handoff');
    const attempts = await Promise.allSettled([0, 1].map(() => startDaemon(home, { localOnly: true, idleMs: 30_000 })));
    const started = attempts.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    try {
      expect(started).toHaveLength(1);
      expect(attempts.find(result => result.status === 'rejected')).toMatchObject({ reason: { message: expect.stringContaining('already using this wallet') } });
      expect((await stat(join(home, 'writer.lock'))).mode & 0o777).toBe(0o700);
      await expect(stat(previousHandoff)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await Promise.all(started.map(daemon => daemon.close()));
    }
    const restarted = await startDaemon(home, { localOnly: true, idleMs: 30_000 });
    await Promise.all([restarted.close(), restarted.close()]);
    await expect(stat(join(home, 'writer.lock'))).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('reclaims a lock after SIGKILL with only one winner, and ignores PID reuse across boots', async () => {
  const home = await mkdtemp(join(tmpdir(), 'bleib-writer-crash-'));
  const module = new URL('../dist/writer-lock.js', import.meta.url).href;
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    const { acquireWriterLock } = await import(${JSON.stringify(module)});
    await acquireWriterLock(process.argv[1]);
    console.log('ready');
    setInterval(() => {}, 60_000);
  `, home], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  const { acquireWriterLock } = await import('../src/writer-lock.js');
  try {
    await Promise.race([
      once(child.stdout!, 'data'),
      exited.then(() => { throw new Error('Writer exited before acquiring the lock'); }),
    ]);
    await expect(acquireWriterLock(home)).rejects.toThrow('already using this wallet');
    child.kill('SIGKILL');
    await exited;
    const attempts = await Promise.allSettled([0, 1, 2, 3].map(() => acquireWriterLock(home)));
    const releases = attempts.flatMap(attempt => attempt.status === 'fulfilled' ? [attempt.value] : []);
    try {
      expect(releases).toHaveLength(1);
      const directory = join(home, 'writer.lock');
      const [name] = await readdir(directory);
      const path = join(directory, name!);
      const holder = JSON.parse(await readFile(path, 'utf8')) as { pid: number; boot: string; start: string };
      expect(holder).toMatchObject({ pid: process.pid, boot: expect.any(String), start: expect.any(String) });
      await writeFile(path, JSON.stringify({ ...holder, boot: 'previous-boot' }));
      const release = await acquireWriterLock(home);
      try {
        await releases[0]!();
        await expect(acquireWriterLock(home)).rejects.toThrow('already using this wallet');
      } finally {
        await release();
      }
    } finally {
      await Promise.all(releases.map(release => release()));
    }
  } finally {
    child.kill('SIGKILL');
    await exited;
    await rm(home, { recursive: true, force: true });
  }
});


it('reclaims an earlier same-boot PID incarnation and leaves a live legacy owner alone', async () => {
  const home = await mkdtemp(join(tmpdir(), 'bleib-writer-legacy-'));
  const path = join(home, 'writer.lock');
  const socket = createServer();
  const { acquireWriterLock } = await import('../src/writer-lock.js');
  try {
    await mkdir(path, { mode: 0o700 });
    socket.listen(join(home, 'owner.sock'));
    await once(socket, 'listening');
    await expect(acquireWriterLock(home)).rejects.toThrow('already using this wallet');
    await new Promise<void>((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
    const release = await acquireWriterLock(home);
    const [name] = await readdir(path);
    const file = join(path, name!);
    const holder = JSON.parse(await readFile(file, 'utf8')) as { pid: number; boot: string; start: string };
    await writeFile(file, JSON.stringify({ ...holder, start: 'earlier-process' }));
    const replacement = await acquireWriterLock(home);
    try {
      await release();
      await expect(acquireWriterLock(home)).rejects.toThrow('already using this wallet');
    } finally {
      await replacement();
    }
  } finally {
    if (socket.listening) await new Promise<void>(resolve => socket.close(() => resolve()));
    await rm(home, { recursive: true, force: true });
  }
});
