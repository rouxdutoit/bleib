import { mkdir, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { UserError } from './domain.js';

export async function acquireWriterLock(home: string) {
  const path = join(home, 'writer.lock');
  try {
    await mkdir(path, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new UserError('This wallet is already in use or has a lock left by an interrupted shutdown.');
  }
  return () => rmdir(path);
}
