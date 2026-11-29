// A provider export can include large attachments. Inspect the directory and read only selected text files.
const MiB = 1024 * 1024;
export const maxArchive = 512 * MiB;
export const maxDocument = 24 * MiB;
const maxExpanded = 64 * MiB;
const utf8 = new TextDecoder('utf-8', { fatal: true });

const fail = () => { throw new Error('Unsupported or oversized export'); };
const bytes = async (file: Blob, offset: number, length: number) =>
  new DataView(await file.slice(offset, offset + length).arrayBuffer());
const u16 = (view: DataView, offset: number) => view.getUint16(offset, true);
const u32 = (view: DataView, offset: number) => view.getUint32(offset, true);

function directoryEnd(tail: DataView) {
  for (let offset = tail.byteLength - 22; offset >= 0; offset--) {
    if (u32(tail, offset) === 0x06054b50 && offset + 22 + u16(tail, offset + 20) === tail.byteLength) return offset;
  }
  return fail();
}

type Member = { name: string; method: number; flags: number; crc: number; compressed: number; size: number; offset: number };

function directoryMembers(directory: DataView, count: number, select: (path: string) => boolean) {
  const members: Member[] = [];
  const names = new Set<string>();
  let cursor = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > directory.byteLength || u32(directory, cursor) !== 0x02014b50) return fail();
    const nameSize = u16(directory, cursor + 28);
    const next = cursor + 46 + nameSize + u16(directory, cursor + 30) + u16(directory, cursor + 32);
    if (!nameSize || nameSize > 1024 || next > directory.byteLength || u16(directory, cursor + 34)) return fail();
    const name = utf8.decode(new Uint8Array(directory.buffer, cursor + 46, nameSize));
    const components = name.replace(/\/$/u, '').split('/');
    if (/[:\\\p{Cc}\p{Cf}]/u.test(name) || components.some(part => !part || part === '.' || part === '..') ||
      names.has(name) || (u32(directory, cursor + 38) >>> 28) === 0xa) return fail();
    names.add(name);
    if (select(name)) members.push({ name, flags: u16(directory, cursor + 8), method: u16(directory, cursor + 10),
      crc: u32(directory, cursor + 16), compressed: u32(directory, cursor + 20),
      size: u32(directory, cursor + 24), offset: u32(directory, cursor + 42) });
    cursor = next;
  }
  if (cursor !== directory.byteLength) return fail();
  return members;
}

export async function readArchive(file: Blob, select: (path: string) => boolean) {
  if (file.size > maxArchive) return fail();
  const tailOffset = Math.max(0, file.size - 65_557);
  const tail = await bytes(file, tailOffset, file.size - tailOffset);
  const end = directoryEnd(tail);
  const count = u16(tail, end + 10);
  const size = u32(tail, end + 12);
  const start = u32(tail, end + 16);
  if (u16(tail, end + 4) || u16(tail, end + 6) || count !== u16(tail, end + 8) || count > 8192 ||
    size > 2 * MiB || start + size !== tailOffset + end) return fail();
  const members = directoryMembers(await bytes(file, start, size), count, select);
  if (members.length > 64 || members.reduce((total, member) => total + member.size, 0) > maxExpanded) return fail();
  return members.map(member => ({ name: member.name, read: () => readMember(file, member, start) }));
}

async function* readMember(file: Blob, member: Member, end: number) {
  const { name, offset, flags, method, compressed, size, crc } = member;
  // ZIP64, encryption and split files are outside the supported export format.
  if (size > maxDocument || compressed > maxDocument || size > 1024 * Math.max(1, compressed) ||
    (flags & ~0x80e) || (method !== 0 && method !== 8) || (method === 0 && compressed !== size) ||
    offset + 30 > end) return fail();
  const header = await bytes(file, offset, 30);
  const nameSize = u16(header, 26);
  const start = offset + 30 + nameSize + u16(header, 28);
  if (u32(header, 0) !== 0x04034b50 || u16(header, 6) !== flags || u16(header, 8) !== method ||
    nameSize > 1024 || start + compressed > end) return fail();
  if (!(flags & 8) && (u32(header, 14) !== crc || u32(header, 18) !== compressed || u32(header, 22) !== size)) return fail();
  const localName = await file.slice(offset + 30, offset + 30 + nameSize).arrayBuffer();
  if (utf8.decode(localName) !== name) return fail();
  const raw = file.slice(start, start + compressed).stream();
  const stream = method === 8 ? raw.pipeThrough(new DecompressionStream('deflate-raw')) : raw;
  yield* decodeText(stream, size, crc);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

export async function* decodeText(stream: ReadableStream<Uint8Array>, limit = maxDocument, checksum?: number) {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let crc = 0xffffffff;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) return fail();
      if (checksum !== undefined) for (const byte of value) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!;
      yield decoder.decode(value, { stream: true });
    }
    if (checksum !== undefined && (size !== limit || ((crc ^ 0xffffffff) >>> 0) !== checksum)) return fail();
    yield decoder.decode();
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

export async function readText(chunks: AsyncIterable<string>) {
  const parts = [];
  for await (const chunk of chunks) parts.push(chunk);
  return parts.join('');
}
