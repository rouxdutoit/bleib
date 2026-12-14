// 0.10.2 review S5: on a 5,000-memory bleib, export, delete-many, restore and erase each finish inside the background
// queue's 30 s watchdog (serial-queue.ts taskLimit), in real Chrome. node test/chrome-scale.mjs [count]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createVault, profile } from './chrome-restore.mjs';
import { taskLimit } from '../src/serial-queue.ts';

const dir = fileURLToPath(new URL('..', import.meta.url));
const count = Number(process.argv[2] ?? 5000);
const phrase = 'offline restore round trip passphrase';

// The fixture build exposes the window's own transport, which derives a passphrase proof in the page as Settings does.
execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
  BLEIB_FIXTURE_ORIGIN: 'http://127.0.0.1:1', BLEIB_FIXTURE_SUITE: 'fixture' } });
const path = await mkdtemp(join(tmpdir(), 'bleib-scale-'));
await cp(resolve(dir, 'dist/fixture-chrome'), path, { recursive: true });
const { browser, owner, command } = await profile(path);
const send = message => owner.evaluate(message => window.bleibFixtureOwner(message), message);
const timed = async (name, run) => {
  const start = performance.now();
  const value = await run();
  const seconds = (performance.now() - start) / 1000;
  console.log(`${name}: ${seconds.toFixed(1)} s`);
  assert.ok(seconds * 1000 < taskLimit, `${name} took ${seconds.toFixed(1)} s, over the ${taskLimit / 1000} s watchdog`);
  return value;
};
const index = async () => {
  const items = [];
  for (let offset = 0; offset !== null;) {
    const page = await command({ action: 'memory-index', offset });
    items.push(...page.items);
    offset = page.next;
  }
  return items;
};
try {
  await createVault(browser, owner, 'passphrase');
  for (let start = 0; start < count; start += 500) {
    const entries = Array.from({ length: Math.min(500, count - start) }, (_, offset) =>
      ({ content: `I like reading book number ${start + offset + 1} on Sundays.`, source: 'memory' }));
    await command({ action: 'import-provider-export', provider: 'ChatGPT', entries });
  }
  const all = await index();
  console.log(`memories: ${all.length}`);
  assert.ok(all.length >= count * 0.95, `only ${all.length} memories were added`);
  const backup = await timed('export backup', async () => {
    const reply = await send({ action: 'owner-file', file: 'backup' });
    assert.equal(reply.state, 'owner_ok', JSON.stringify(reply).slice(0, 200));
    return reply.value.data;
  });
  await timed('export everything', async () => {
    const reply = await send({ action: 'owner-file', file: 'export-all', passphrase: phrase });
    assert.equal(reply.state, 'owner_ok', JSON.stringify(reply).slice(0, 200));
  });
  const kit = await send({ action: 'vault-recovery-kit', passphrase: phrase, language: 'en' });
  assert.equal(kit.state, 'owner_ok', JSON.stringify(kit).slice(0, 200));
  await timed(`delete-many ${all.length}`, () => command({ action: 'delete-many', items: all.map(({ id, version }) => ({ id, version })) }));
  assert.equal((await index()).length, 0);
  // Deleted memories stay in the vault for their 10-minute Undo. Since 2c24cf0a a Settings restore adds every new
  // memory, not 200, so 5,000 kept deletions plus 5,000 restored ones exceed the vault's size. Locking writes the
  // deletions out first, as the Undo window ending would.
  await command({ action: 'lock' });
  assert.equal((await send({ action: 'owner', command: { action: 'unlock', passphrase: phrase } })).state, 'owner_ok');
  await timed('restore (read and merge)', async () => {
    const read = await send({ action: 'vault-backup-read', backup, kit: kit.value.kit });
    assert.equal(read.state, 'owner_ok', JSON.stringify(read).slice(0, 200));
    const merged = await send({ action: 'vault-backup-merge', backup, kit: kit.value.kit, revision: read.value.revision });
    assert.equal(merged.state, 'owner_ok', JSON.stringify(merged).slice(0, 200));
  });
  // Settings → Restore adds every memory the bleib doesn't have (2c24cf0a).
  const restored = (await index()).length;
  console.log(`after a Settings restore: ${restored}`);
  assert.equal(restored, all.length);
  await timed('erase (delete everything)', async () => {
    const erased = await send({ action: 'owner', command: { action: 'delete-all', confirmation: 'DELETE EVERYTHING', passphrase: phrase } });
    assert.equal(erased.state, 'owner_ok', JSON.stringify(erased).slice(0, 200));
  });
  // Setup's Restore in a fresh profile brings the whole backup back in one task.
  const fresh = await mkdtemp(join(tmpdir(), 'bleib-scale-'));
  await cp(resolve(dir, 'dist/fixture-chrome'), fresh, { recursive: true });
  const second = await profile(fresh);
  try {
    await timed('setup restore (passphrase)', async () => {
      const restored = await second.owner.evaluate(message => window.bleibFixtureOwner(message),
        { action: 'owner-restore', backup, kit: kit.value.kit, passphrase: phrase });
      assert.equal(restored.state, 'owner_ok', JSON.stringify(restored).slice(0, 200));
    });
  } finally {
    await second.browser.close();
    await rm(fresh, { recursive: true, force: true });
  }
  console.log('scale: every task finished inside the watchdog');
} finally {
  await browser.close();
  await rm(path, { recursive: true, force: true });
}
