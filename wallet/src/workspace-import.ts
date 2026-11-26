import { constants } from 'node:fs';
import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { kindSchema } from './request-schema.js';
import { sensitiveKind, sha256, UserError } from './domain.js';
import { missing } from './store.js';
import { maxMemoryBytes, splitMarkdown, type ImportDialect } from './memory.js';


async function safeImportFile(path: string) {
  try {
    const info = await lstat(path);
    if (!info.isFile()) return;
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const details = await file.stat();
      if (!details.isFile() || details.size > maxMemoryBytes) {
        throw new UserError('A workspace note is larger than 128 KiB or is not a regular file.');
      }
      const buffer = Buffer.alloc(maxMemoryBytes + 1);
      let size = 0;
      while (size < buffer.length) {
        const { bytesRead } = await file.read(buffer, size, buffer.length - size);
        if (!bytesRead) break;
        size += bytesRead;
      }
      if (size > maxMemoryBytes) throw new UserError('A workspace note is larger than 128 KiB.');
      try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, size));
      } catch {
        throw new UserError('Workspace notes must use UTF-8.');
      }
    } finally {
      await file.close();
    }
  } catch (error) {
    if (missing(error) || (error as NodeJS.ErrnoException).code === 'ELOOP') return;
    if (error instanceof UserError) throw error;
    throw new UserError('A workspace note could not be read.');
  }
}

async function workspaceFiles(root: string, dialect: ImportDialect) {
  const paths = [join(root, 'USER.md'), join(root, 'MEMORY.md')];
  for (const subdir of dialect === 'hermes' ? ['memories', 'memory'] : ['memory']) {
    const directory = join(root, subdir);
    if (!await lstat(directory).then(info => info.isDirectory(), error => {
      if (missing(error)) return false;
      throw error;
    })) continue;
    if (subdir === 'memories') paths.push(join(directory, 'USER.md'), join(directory, 'MEMORY.md'));
    const daily = (await readdir(directory)).filter(name => /^\d{4}-\d{2}-\d{2}\.md$/.test(name)).sort();
    if (daily.length > 366) throw new UserError('Import up to 366 daily notes at a time.');
    paths.push(...daily.map(file => join(directory, file)));
  }
  return paths;
}

export async function readWorkspace(path: string, dialect: ImportDialect) {
  const root = await realpath(path).catch(() => { throw new UserError('That workspace could not be opened.'); });
  if (!(await stat(root)).isDirectory()) throw new UserError('Choose a workspace directory.');
  const files = [];
  for (const file of await workspaceFiles(root, dialect)) {
    const markdown = await safeImportFile(file);
    if (!markdown?.trim()) continue;
    let parsed;
    try {
      parsed = splitMarkdown(markdown);
    } catch {
      throw new UserError(`The frontmatter in ${basename(file)} is invalid.`);
    }
    const { body, metadata } = parsed;
    const category = kindSchema.safeParse(metadata.x_category ?? metadata.category);
    const kind = category.data ?? 'private';
    const name = relative(root, file).replaceAll('\\', '/');
    files.push({
      body, metadata, kind,
      sensitive: sensitiveKind(kind) || metadata.sensitivity === 'sensitive',
      sourceId: sha256(`${dialect}\0${root}\0${name}`), sourceDigest: sha256(markdown),
      title: typeof metadata.title === 'string' && metadata.title.trim() ? metadata.title.trim().slice(0, 120) : name,
      name,
    });
  }
  if (!files.length) throw new UserError('No supported workspace notes were found.');
  return files;
}
