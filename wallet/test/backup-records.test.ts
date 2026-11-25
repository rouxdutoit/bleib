import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createBackup } from '../src/backup.js';
import { parseBackup } from '../src/backup-records.js';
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
