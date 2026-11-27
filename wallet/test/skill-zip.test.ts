import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { deflateRawSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { instructionCaps, rulesSkillZip, trimmedInstructions } from '../src/skill-export.js';
import { parseSkill } from '../src/skill-file.js';
import { crc32, readSkillZip, skillZipLimits, writeSkillZip } from '../src/skill-zip.js';

const skillText = (name: string) => '---\nname: ' + name + '\ndescription: d\n---\n- Use plain words.\n';

// Builds a zip by hand so tests can declare sizes and paths a normal tool would refuse.
function zipWith(entries: { path: string; data: Uint8Array; method?: 0 | 8; size?: number; crc?: number; flags?: number }[]) {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const method = entry.method ?? 8;
    const body = method === 8 ? deflateRawSync(entry.data) : Buffer.from(entry.data);
    const name = Buffer.from(entry.path);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(method, 8);
    head.writeUInt16LE(name.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(entry.flags ?? 0, 8);
    record.writeUInt16LE(method, 10);
    record.writeUInt32LE(entry.crc ?? crc32(entry.data), 16);
    record.writeUInt32LE(body.length, 20);
    record.writeUInt32LE(entry.size ?? entry.data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(offset, 42);
    local.push(head, name, body);
    central.push(record, name);
    offset += head.length + name.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, directory, end]));
}

it('reads skills from a zip like the vendors download, skipping other files', async () => {
  const text = new TextEncoder().encode(skillText('house-style'));
  const zip = zipWith([
    { path: 'house-style/', data: new Uint8Array(), method: 0 },
    { path: 'house-style/SKILL.md', data: text },
    { path: 'house-style/references/SKILL.md', data: text },
    { path: 'house-style/assets/logo.png', data: new Uint8Array(4096) },
    { path: 'second/SKILL.md', data: new TextEncoder().encode(skillText('second')), method: 0 },
  ]);
  expect(await readSkillZip(zip)).toEqual([
    { folder: 'house-style', text: skillText('house-style') },
    { folder: 'second', text: skillText('second') },
  ]);
  expect(await readSkillZip(zipWith([{ path: 'SKILL.md', data: text }]))).toEqual([{ folder: undefined, text: skillText('house-style') }]);
});

it.each([
  ['parent traversal', '../evil/SKILL.md'],
  ['nested traversal', 'skill/../../SKILL.md'],
  ['absolute path', '/etc/skill/SKILL.md'],
  ['drive letter', 'C:/skill/SKILL.md'],
  ['backslash', 'skill\\..\\SKILL.md'],
  ['dot segment', './skill/SKILL.md'],
  ['control character', 'skill\n/SKILL.md'],
])('rejects a zip with a %s', async (_case, path) => {
  const zip = zipWith([{ path: 'ok/SKILL.md', data: new TextEncoder().encode(skillText('ok')) }, { path, data: new Uint8Array(1) }]);
  await expect(readSkillZip(zip)).rejects.toThrow('unsafe');
});

it('stops zip bombs, oversized and tampered entries before inflating them fully', async () => {
  const bomb = new Uint8Array(50 * 1024 * 1024);
  const compressed = zipWith([{ path: 'bomb/SKILL.md', data: bomb, size: 1000 }]);
  expect(compressed.length).toBeLessThan(200_000);
  await expect(readSkillZip(compressed)).rejects.toThrow('oversized');
  const declared = zipWith([{ path: 'big/SKILL.md', data: new Uint8Array(10), size: 0xfffffff0 }, ...Array.from({ length: 600 },
    (_, index) => ({ path: 'big/f' + index, data: new Uint8Array(1), size: 0xfffffff0 }))]);
  await expect(readSkillZip(declared)).rejects.toThrow('fewer files');
  const ratio = zipWith(Array.from({ length: 2 }, (_, index) => ({ path: 'r/f' + index, data: new Uint8Array(1), size: 0xfffffff0 })));
  await expect(readSkillZip(ratio)).rejects.toThrow('oversized');
  const large = zipWith([{ path: 'large/SKILL.md', data: new Uint8Array(skillZipLimits.skillFile + 1).fill(97) }]);
  await expect(readSkillZip(large)).rejects.toThrow('oversized');
  const data = new TextEncoder().encode(skillText('crc'));
  await expect(readSkillZip(zipWith([{ path: 'crc/SKILL.md', data, crc: 1 }]))).rejects.toThrow('oversized');
  await expect(readSkillZip(zipWith([{ path: 'enc/SKILL.md', data, flags: 1 }]))).rejects.toThrow('encryption');
  await expect(readSkillZip(new Uint8Array(skillZipLimits.archive + 1))).rejects.toThrow('8 MB');
  await expect(readSkillZip(new TextEncoder().encode('not a zip'))).rejects.toThrow('valid zip');
  await expect(readSkillZip(zipWith([{ path: 'a/readme.md', data }]))).rejects.toThrow('no SKILL.md');
});

it('writes a zip with one bleib-rules folder that unzip and the reader accept', async () => {
  const zip = rulesSkillZip(['Use plain words.', 'Testing: Run the focused tests.'], 4);
  const [skill] = await readSkillZip(zip);
  expect(skill!.folder).toBe('bleib-rules');
  expect(parseSkill(skill!.text, 'bleib-rules')).toMatchObject({ metadata: { 'bleib-revision': '4' } });
  const root = await mkdtemp(join(tmpdir(), 'bleib-skill-zip-'));
  try {
    await writeFile(join(root, 'bleib-rules.zip'), zip);
    await mkdir(join(root, 'out'));
    const listing = await promisify(execFile)('unzip', ['-Z1', join(root, 'bleib-rules.zip')]).catch(() => undefined);
    if (listing) {
      expect(listing.stdout.trim().split('\n')).toEqual(['bleib-rules/SKILL.md']);
      await promisify(execFile)('unzip', ['-q', join(root, 'bleib-rules.zip'), '-d', join(root, 'out')]);
      expect(await readFile(join(root, 'out', 'bleib-rules', 'SKILL.md'), 'utf8')).toBe(skill!.text);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
  expect(() => rulesSkillZip([])).toThrow('Add a working rule');
  expect(() => writeSkillZip([{ path: '../x', text: '' }])).toThrow();
});

it('trims instructions to each vendor cap with whole rules only', () => {
  const rules = Array.from({ length: 40 }, (_, index) => 'Rule ' + index + ' ' + 'ü'.repeat(150));
  for (const vendor of Object.keys(instructionCaps) as (keyof typeof instructionCaps)[]) {
    const result = trimmedInstructions(rules, vendor);
    expect([...result.text].length).toBeLessThanOrEqual(instructionCaps[vendor]);
    expect(result.included + result.omitted).toBe(40);
    expect(result.text.split('\n').slice(1).every(line => /^- Rule \d+ ü{150}$/u.test(line))).toBe(true);
  }
  expect(trimmedInstructions(rules, 'chatgpt-free')).toMatchObject({ included: 9, omitted: 31, cap: 1500 });
  expect(trimmedInstructions(rules, 'chatgpt').included).toBe(30);
  expect(trimmedInstructions(['x'.repeat(1600), 'Short rule.'], 'chatgpt-free'))
    .toEqual({ text: 'Follow these standing working rules on every task:\n- Short rule.', included: 1, omitted: 1, cap: 1500 });
  expect(trimmedInstructions([], 'claude')).toMatchObject({ text: '', included: 0 });
});
