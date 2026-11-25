import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, open, readFile, readdir, rename, rm, rmdir } from 'node:fs/promises';
import { connect } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { UserError } from './domain.js';

const exec = (file: string, args: string[]) => promisify(execFile)(file, args, { env: { LC_ALL: 'C' } });
const owner = z.strictObject({ pid: z.number().int().positive(), boot: z.string().min(1), start: z.string().min(1) });
const ownerName = /^owner-[a-f0-9-]{36}\.json$/u;
const code = (error: unknown) => (error as NodeJS.ErrnoException).code;
const busy = () => new UserError('Another copy of bleib is already using this wallet.');
const unknownOwner = () => new UserError('bleib could not verify who is using your wallet.');

function processExists(pid: number) {
  try { process.kill(pid, 0); return true; } catch (error) {
    if (code(error) === 'ESRCH') return false;
    if (code(error) === 'EPERM') return true;
    throw error;
  }
}

async function bootId() {
  if (process.platform === 'linux') return (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim();
  return (await exec('/usr/sbin/sysctl', ['-n', 'kern.bootsessionuuid'])).stdout.trim();
}

async function processStart(pid: number) {
  if (process.platform === 'linux') {
    const status = await readFile(`/proc/${pid}/stat`, 'utf8').catch(error => {
      if (code(error) !== 'ENOENT') throw error;
    });
    if (!status && !processExists(pid)) return;
    if (!status) throw unknownOwner();
    // comm may contain spaces and parentheses. Numeric fields follow its final parenthesis.
    const fields = status.slice(status.lastIndexOf(')') + 2).split(' ');
    if (fields[0] === 'Z' || fields[0] === 'X') return;
    if (!fields[19]) throw unknownOwner();
    return fields[19];
  }
  try {
    return (await exec('/bin/ps', ['-p', String(pid), '-o', 'lstart='])).stdout.trim();
  } catch {
    // If ps failed for a live or inaccessible process, leave the lock alone.
    if (processExists(pid)) throw unknownOwner();
  }
}

function ownerListening(home: string) {
  // Older versions used an empty directory and leave their socket behind after a crash.
  return new Promise<boolean>((resolve, reject) => {
    const socket = connect(join(home, 'owner.sock'));
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', error => {
      if (['ENOENT', 'ECONNREFUSED'].includes(code(error) ?? '')) resolve(false);
      else reject(error);
    });
  });
}

async function reclaim(home: string, path: string, boot: string) {
  const names = await readdir(path).catch(error => {
    if (code(error) !== 'ENOENT') throw error;
    return [];
  });
  if (!names.length) {
    if (await ownerListening(home)) throw busy();
    return;
  }
  const name = names[0]!;
  if (names.length !== 1 || !ownerName.test(name)) throw unknownOwner();
  const file = join(path, name);
  const raw = await readFile(file, 'utf8').catch(error => {
    if (code(error) !== 'ENOENT') throw error;
  });
  if (!raw) return;
  const holder = parseOwner(raw);
  if (holder.boot === boot && await processStart(holder.pid) === holder.start) throw busy();
  // Only remove the file we inspected. A replacement lock has a different owner file.
  await rm(file, { force: true });
}

function parseOwner(raw: string) {
  try { return owner.parse(JSON.parse(raw)); } catch { throw unknownOwner(); }
}

async function writeOwner(directory: string, name: string, holder: z.infer<typeof owner>) {
  const file = await open(join(directory, name), 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify(holder));
    await file.sync();
  } finally {
    await file.close();
  }
  const folder = await open(directory, 'r');
  try {
    await folder.sync();
  } finally {
    await folder.close();
  }
}

export async function acquireWriterLock(home: string) {
  const path = join(home, 'writer.lock');
  const [boot, start] = await Promise.all([bootId(), processStart(process.pid)]);
  if (!boot || !start) throw new UserError('bleib could not identify the running process.');
  const staged = await mkdtemp(join(home, '.writer-'));
  const name = `owner-${randomUUID()}.json`;
  try {
    await writeOwner(staged, name, { pid: process.pid, boot, start });
    if (await readdir(path).then(names => !names.length, error => {
      if (code(error) !== 'ENOENT') throw error;
      return false;
    }) && await ownerListening(home)) throw busy();
    for (;;) {
      try {
        // Rename publishes the complete lock and can only replace an empty directory.
        await rename(staged, path);
        break;
      } catch (error) {
        if (code(error) !== 'EEXIST' && code(error) !== 'ENOTEMPTY') throw error;
        await reclaim(home, path, boot);
      }
    }
  } finally {
    await rm(staged, { recursive: true, force: true });
  }
  return async () => {
    await rm(join(path, name), { force: true });
    await rmdir(path).catch(error => {
      if (!['ENOENT', 'EEXIST', 'ENOTEMPTY'].includes(code(error) ?? '')) throw error;
    });
  };
}
