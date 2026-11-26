export type Directory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
};
export type Folder = {
  directory: Directory;
  vault: string;
  files: string[];
  pending?: string;
  written?: { time: number; revision: number };
  issue?: 'permission' | 'space' | 'write';
};

async function remove(directory: Directory, name: string) {
  try { await directory.removeEntry(name); }
  catch (error) { if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error; }
}

export async function rotateFolder(folder: Folder, persist: (next: Folder) => Promise<void>) {
  while (folder.files.length > 5) {
    const [oldest, ...kept] = folder.files;
    await remove(folder.directory, oldest!);
    folder.files = kept;
    await persist(folder);
  }
}

export async function verifiedFolderWrite(folder: Folder, bytes: Uint8Array<ArrayBuffer>, revision: number,
  now: number, persist: (next: Folder) => Promise<void>, active: () => boolean) {
  if (!active()) return false;
  if (await folder.directory.queryPermission({ mode: 'readwrite' }) !== 'granted') throw new DOMException('', 'NotAllowedError');
  if (folder.pending) await remove(folder.directory, folder.pending);
  const name = `bleib-${new Date(now).toISOString().slice(0, 10)}-${crypto.randomUUID()}.age`;
  folder.pending = name;
  await persist(folder);
  if (!active()) return false;
  try {
    const handle = await folder.directory.getFileHandle(name, { create: true });
    const writer = await handle.createWritable();
    try {
      await writer.write(bytes);
      if (!active()) { await writer.abort(); throw new DOMException('', 'AbortError'); }
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    const file = await handle.getFile();
    if (file.size !== bytes.length || !new Uint8Array(await file.arrayBuffer()).every((byte, index) => byte === bytes[index])) {
      throw new Error('Backup read-back mismatch');
    }
    if (!active()) throw new DOMException('', 'AbortError');
  } catch (error) {
    try { await remove(folder.directory, name); folder.pending = undefined; await persist(folder); }
    catch { /* Keep the exact pending filename for recovery on the next attempt. */ }
    throw error;
  }
  folder.pending = undefined;
  folder.files = [...folder.files, name];
  folder.written = { time: now, revision };
  folder.issue = undefined;
  await persist(folder);
  return true;
}
