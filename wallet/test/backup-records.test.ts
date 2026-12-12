import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createBackup } from '../src/backup.js';
import { backupVersion, parseBackup } from '../src/backup-records.js';
import { generateIdentity, identityToRecipient } from '../src/crypto.js';
import { Store } from '../src/store.js';

const id = randomUUID();
const entry = { id, version: 1, title: 'Tea', kind: 'preferences', sensitive: false,
  file: `${id}.1.${randomUUID()}.md.age`, digest: 'a'.repeat(64) };
const backup = { entries: [{ entry, markdown: 'I prefer mint tea.' }],
  rules: [], proposals: [], receipts: [], privateKinds: [] };

it('accepts canonical backup records and rejects invalid entry identifiers and versions', () => {
  expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  for (const fields of [{ id: '../invalid-id' }, { version: 1.5 }, { kind: 'unknown' }, { title: 'a'.repeat(121) }]) {
    const data = { ...backup, entries: [{ ...backup.entries[0], entry: { ...entry, ...fields } }] };
    expect(() => parseBackup(JSON.stringify(data))).toThrow('invalid bleib data');
  }
});

it('accepts a memory the owner told bleib, so a backup with one restores', () => {
  const told = { ...backup, entries: [{ ...backup.entries[0], entry: { ...entry, automaticCapture: true, captureAgentId: 'owner' } }] };
  expect(parseBackup(JSON.stringify(told))).toEqual(told);
  const other = { ...backup, entries: [{ ...backup.entries[0], entry: { ...entry, captureAgentId: 'someone' } }] };
  expect(() => parseBackup(JSON.stringify(other))).toThrow('invalid bleib data');
});

it('rejects authenticated malformed records of every category before creating a storage generation', async () => {
  const home = await mkdtemp(join(tmpdir(), 'bleib-backup-records-'));
  const identity = await generateIdentity();
  const recipient = await identityToRecipient(identity);
  try {
    for (const invalid of [
      { entries: [...backup.entries, ...backup.entries] },
      { entries: [{ entry, markdown: 'a'.repeat(128 * 1024 + 1) }] },
      { entries: [{ entry, markdown: '---\ninvalid: [\n---\nMemory' }] },
      { rules: [{ id, text: 'unknown', policy: { type: 'unrecognized' } }] },
      { proposals: [{ id, content: [] }] },
      { receipts: [{ receipt_id: id, content: 'missing integrity evidence' }] },
      { privateKinds: ['unknown'] },
    ]) {
      const ciphertext = await createBackup(identity, recipient, JSON.stringify({ ...backup, ...invalid }));
      await expect(Store.restoreBackup(home, identity, 'synthetic backup passphrase', ciphertext)).rejects.toThrow('invalid bleib data');
      expect(await readdir(home)).toEqual([]);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

it('preserves history rooted in an active memory, and rejects missing or cyclic links', () => {
  const olderId = randomUUID();
  const older = { ...entry, id: olderId, file: `${olderId}.1.${randomUUID()}.md.age`, supersededBy: id };
  const history = { ...backup, entries: [...backup.entries, { entry: older, markdown: 'I prefer black tea.' }] };
  expect(parseBackup(JSON.stringify(history))).toEqual(history);
  expect(() => parseBackup(JSON.stringify({ ...backup, entries: history.entries.slice(1) }))).toThrow('invalid bleib data');
  expect(() => parseBackup(JSON.stringify({ ...history, entries: [
    { ...backup.entries[0], entry: { ...entry, supersededBy: olderId } }, history.entries[1],
  ] }))).toThrow('invalid bleib data');
});

it('reads legacy version 2 and identifies the version that carries draft removals', () => {
  const legacy = { ...backup, formatVersion: 2 };
  expect(parseBackup(JSON.stringify(legacy))).toEqual(legacy);
  const current = { ...backup, formatVersion: backupVersion, removedBrowserReceipts: [] };
  expect(current.formatVersion).toBe(3);
  expect(parseBackup(JSON.stringify(current))).toEqual(current);
  expect(() => parseBackup(JSON.stringify({ ...current, formatVersion: 4 }))).toThrow('invalid bleib data');
});
