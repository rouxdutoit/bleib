import { chmod, cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { parseRecoveryKit } from '../src/age.js';
import { openBackup } from '../src/backup.js';
import { parseBackup, parseBackupV2 } from '../src/backup-records.js';
import type { ReleaseReceipt } from '../src/domain.js';
import { Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

const fixture = fileURLToPath(new URL('fixtures/release-receipts', import.meta.url));
const passphrase = 'synthetic compat fixture';

it('opens release records byte for byte and exports their original device and server positions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bl-release-compat-'));
  const home = join(root, 'wallet');
  const wallet = new Wallet(home, 'http://127.0.0.1:8847', { idleMs: 120_000 });
  try {
    await cp(join(fixture, 'wallet'), home, { recursive: true });
    await chmod(home, 0o700);
    const expected = JSON.parse(await readFile(join(fixture, 'expected.json'), 'utf8')) as {
      receipts: ReleaseReceipt[]; serverReceipts: ReleaseReceipt[]; lastReceipt: string; lastServerReceipt: string;
      proof: { count: number; head: string | null }; ids: Record<'first' | 'second' | 'other' | 'doomed', string>;
    };
    const store = await Store.unlock(home, passphrase);
    const install = store.installId;
    try {
      expect(JSON.stringify([...store.receipts.values()])).toBe(JSON.stringify(expected.receipts));
      expect(JSON.stringify([...store.serverReceipts.values()])).toBe(JSON.stringify(expected.serverReceipts));
      expect(await store.verifyReceipts()).toEqual(expected.proof);
      expect(store.lastReceipt).toBe(expected.lastReceipt);
      expect(store.lastServerReceipt).toBe(expected.lastServerReceipt);
      expect(store.receiptHeads().v1).toEqual([]);
      expect(install).toMatch(/^[a-f0-9-]{36}$/u);
      const { first, second, other, doomed } = expected.ids;
      expect([first, second, other].map(id => store.entries.get(id)?.memoryId)).toEqual([first, first, other]);
      expect(store.entries.has(doomed)).toBe(false);
    } finally { store.close(); }
    const reopened = await Store.unlock(home, passphrase);
    try { expect(reopened.installId).toBe(install); } finally { reopened.close(); }

    await wallet.unlock(passphrase);
    const exported = await wallet.exportReceipts();
    expect(exported?.receipts.map(({ receipt_id, chain, index }) => [receipt_id, chain, index])).toEqual([
      ...expected.receipts.map(({ receipt_id }, i) => [receipt_id, 'device', i + 1]),
      ...expected.serverReceipts.map(({ receipt_id }, i) => [receipt_id, 'server', i + 1]),
    ]);
    expect(exported?.chains).toMatchObject([
      { chain: 'device', count: expected.receipts.length }, { chain: 'server', count: expected.serverReceipts.length },
    ]);

    expect(exported?.chain).toEqual({ count: expected.receipts.length + expected.serverReceipts.length, head: expected.lastReceipt });

    const identity = parseRecoveryKit(await readFile(join(fixture, 'kit'), 'utf8'))!;
    const encrypted = await readFile(join(fixture, 'backup-v2.age'));
    const v2Text = await openBackup(identity, encrypted);
    const v2 = parseBackupV2(v2Text);
    expect(parseBackup(v2Text)).toMatchObject({ receipts: v2.receipts, serverReceipts: v2.serverReceipts });
    const restoredHome = join(root, 'restored');
    await mkdir(restoredHome);
    await Store.restoreBackup(restoredHome, identity, passphrase, encrypted);
    const restored = await Store.unlock(restoredHome, passphrase);
    try {
      expect([...restored.receipts.values()]).toEqual(v2.receipts);
      expect([...restored.serverReceipts.values()]).toEqual(v2.serverReceipts);
      expect(restored.syncEligibleReceipts()).toEqual([]);
    } finally { restored.close(); }
  } finally {
    await wallet.lock();
    await rm(root, { recursive: true, force: true });
  }
});
