import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { areas, readCctv, verifyVectors, type Cctv, type Corpus } from './support/vectors.js';

// The reviewed bleib-sync/1 corpus, copied byte for byte. The checksums are verified before any case runs.
const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (name: string) => readFileSync(path.join(fixtures, name));

function checkedFiles() {
  const sums = read('SHA256SUMS').toString('utf8').trimEnd().split('\n').map(line => {
    const match = /^([0-9a-f]{64}) {2}(\S+)$/u.exec(line);
    if (!match) throw new Error('Malformed SHA256SUMS line: ' + line);
    return { digest: match[1]!, name: match[2]! };
  });
  const present = [
    ...readdirSync(fixtures).filter(name => name.endsWith('.json')),
    ...readdirSync(path.join(fixtures, 'cctv')).map(name => 'cctv/' + name),
  ].sort();
  expect(sums.map(item => item.name).sort()).toEqual(present);
  for (const { digest, name } of sums) expect(createHash('sha256').update(read(name)).digest('hex'), name).toBe(digest);
  return sums;
}

describe('bleib-sync/1 frozen vectors', () => {
  it('matches the fixture checksums', () => {
    const sums = checkedFiles();
    expect(sums).toHaveLength(16);
    expect(sums.reduce((total, { name }) => total + read(name).length, 0)).toBe(999498);
  });

  it('replays every case, relay step and seeded permutation', async () => {
    checkedFiles();
    const files: Corpus = Object.fromEntries(areas.map(area => [area, JSON.parse(read(area + '.json').toString('utf8'))]));
    const cctv: Record<string, Cctv> = Object.fromEntries(readdirSync(path.join(fixtures, 'cctv')).sort()
      .map(name => [name, readCctv(new Uint8Array(read('cctv/' + name)))]));
    const lines: string[] = [];
    const counts = await verifyVectors(files, cctv, line => lines.push(line));
    expect(counts).toEqual({ passed: 208, traces: 190, runs: 2304 });
    expect(lines.filter(line => line.startsWith('PASS '))).toHaveLength(208);
  }, 600_000);
});
