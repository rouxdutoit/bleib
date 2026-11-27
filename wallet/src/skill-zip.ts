import { UserError } from './domain.js';

// Limits for an uploaded skill zip. Only SKILL.md files are inflated, each into a bounded buffer.
export const skillZipLimits = { archive: 8 * 1024 * 1024, entries: 500, skillFile: 24_576, ratio: 200, skills: 32 } as const;
const encoder = new TextEncoder();
const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

type ZipEntry = { path: string; method: number; flags: number; crc: number; compressed: number; size: number; offset: number };
const invalid = () => new UserError('Choose a skill zip without unsafe paths, encryption or oversized files.');

// Reject the whole archive on any path that could leave the extraction folder, even though nothing is written to disk.
function safePath(path: string) {
  const parts = path.replace(/\/$/u, '').split('/');
  return path.length > 0 && path.length <= 512 && !path.startsWith('/') && !path.includes('\\') && !/^[A-Za-z]:/u.test(path) &&
    !/[\u0000-\u001f\u007f]/u.test(path) && parts.every(part => part !== '' && part !== '.' && part !== '..');
}

function centralDirectory(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1;
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 22 - 0xffff); at--) {
    if (view.getUint32(at, true) === 0x06054b50) { end = at; break; }
  }
  if (end < 0) throw new UserError('Choose a valid zip file.');
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true) || count === 0xffff || at === 0xffffffff) throw invalid();
  if (count > skillZipLimits.entries) throw new UserError('Choose a skill zip with fewer files.');
  if (at + size > end) throw new UserError('Choose a valid zip file.');
  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw new UserError('Choose a valid zip file.');
    const nameLength = view.getUint16(at + 28, true);
    const skip = nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    let path: string;
    try { path = decoder.decode(zip.subarray(at + 46, at + 46 + nameLength)); } catch { throw invalid(); }
    const entry = { path, flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true), crc: view.getUint32(at + 16, true),
      compressed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true) };
    if (!safePath(path) || entry.flags & 1 || [entry.compressed, entry.size, entry.offset].includes(0xffffffff)) throw invalid();
    entries.push(entry);
    at += 46 + skip;
  }
  const declared = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (declared > skillZipLimits.archive * skillZipLimits.ratio) throw invalid();
  return entries;
}

async function inflate(data: Uint8Array, limit: number) {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const output = new Uint8Array(limit + 1);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > limit) throw invalid();
      output.set(value, length);
      length += value.length;
    }
  } catch (error) {
    throw error instanceof UserError ? error : new UserError('Choose a valid zip file.');
  } finally {
    await reader.cancel().catch(() => {});
  }
  return output.subarray(0, length);
}

async function entryBytes(zip: Uint8Array, entry: ZipEntry) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  if (entry.offset + 30 > zip.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw new UserError('Choose a valid zip file.');
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  if (start + entry.compressed > zip.length) throw new UserError('Choose a valid zip file.');
  const data = zip.subarray(start, start + entry.compressed);
  const bytes = entry.method === 0 ? data : entry.method === 8 ? await inflate(data, skillZipLimits.skillFile) : undefined;
  if (!bytes || bytes.length !== entry.size || bytes.length > skillZipLimits.skillFile || crc32(bytes) !== entry.crc) throw invalid();
  return bytes;
}

export type ZippedSkill = { folder?: string; text: string };

// Returns each top-level `<folder>/SKILL.md` in the archive. A zip of a single skill may also hold SKILL.md at its root.
export async function readSkillZip(zip: Uint8Array): Promise<ZippedSkill[]> {
  if (zip.length > skillZipLimits.archive) throw new UserError('Choose a skill zip up to 8 MB.');
  const entries = centralDirectory(zip).filter(entry => /(?:^|\/)SKILL\.md$/u.test(entry.path) && entry.path.split('/').length <= 2);
  if (entries.length > skillZipLimits.skills) throw new UserError('Choose a skill zip with fewer skills.');
  const skills: ZippedSkill[] = [];
  for (const entry of entries) {
    const folder = entry.path.includes('/') ? entry.path.split('/')[0] : undefined;
    const bytes = await entryBytes(zip, entry);
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new UserError('Choose a skill saved as UTF-8 text.'); }
    skills.push({ folder, text });
  }
  if (!skills.length) throw new UserError('This zip has no SKILL.md.');
  return skills;
}

// Writes a stored (uncompressed) zip. Skill files are small text, so compression gains little.
export function writeSkillZip(files: { path: string; text: string }[], modified = new Date(Date.UTC(2026, 0, 1))) {
  const time = (modified.getUTCHours() << 11) | (modified.getUTCMinutes() << 5) | Math.floor(modified.getUTCSeconds() / 2);
  const date = ((modified.getUTCFullYear() - 1980) << 9) | ((modified.getUTCMonth() + 1) << 5) | modified.getUTCDate();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    if (!safePath(file.path)) throw invalid();
    const name = encoder.encode(file.path);
    const data = encoder.encode(file.text);
    const crc = crc32(data);
    const header = new Uint8Array(30 + name.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(10, time, true);
    view.setUint16(12, date, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, name.length, true);
    header.set(name, 30);
    const record = new Uint8Array(46 + name.length);
    const entry = new DataView(record.buffer);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 0x0314, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, date, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(38, 0o100644 << 16, true);
    entry.setUint32(42, offset, true);
    record.set(name, 46);
    local.push(header, data);
    central.push(record);
    offset += header.length + data.length;
  }
  const directory = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, files.length, true);
  view.setUint16(10, files.length, true);
  view.setUint32(12, directory, true);
  view.setUint32(16, offset, true);
  const parts = [...local, ...central, end];
  const zip = new Uint8Array(offset + directory + 22);
  let at = 0;
  for (const part of parts) { zip.set(part, at); at += part.length; }
  return zip;
}
