import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { brandedChrome } from './chrome-session.mjs';
import { giveChatAccess } from './policy-keys.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const out = process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/vault-format');
const phrase = 'synthetic passphrase for an older vault';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const message = (page, request) => page.evaluate(request => window.bleibFixtureOwner(request), request);
const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function oldRoot(owner) {
  await owner.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-vault');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('vault', 'readwrite');
        const vault = tx.objectStore('vault');
        const request = vault.get('root');
        request.onsuccess = () => vault.put({ ...request.result, version: 2 }, 'root');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
}

async function run(locale) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  const { context, install, close } = await brandedChrome(locale);
  try {
    await context.route(/^https?:\/\//u, route => route.abort());
    const id = await install(join(dir, 'dist/fixture-chrome'));
    const address = `chrome-extension://${id}/owner.html`;
    const owner = context.pages().find(page => page.url() === address)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === address });
    await owner.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
    assert.equal((await message(owner, { action: 'vault-create', passphrase: phrase })).state, 'owner_ok');
    await giveChatAccess(owner);
    assert.equal((await message(owner, { action: 'owner', command: { action: 'lock' } })).state, 'owner_ok');
    await oldRoot(owner);
    await owner.reload();
    const title = t('This bleib can’t be opened', 'Dieses bleib lässt sich nicht öffnen');
    const line = t('It was made by an older version of bleib.', 'Es wurde mit einer älteren Version von bleib erstellt.');
    const erase = button(owner, t('Erase and Start Over', 'Löschen und neu beginnen'));
    await owner.getByRole('heading', { name: title, exact: true }).waitFor();
    assert.equal(await owner.getByText(line, { exact: true }).count(), 1);
    assert.equal(await owner.locator('input').count(), 0);
    assert.equal(await owner.locator('.lock-card button').count(), 1);
    for (const width of [360, 1280, 1440]) for (const color of ['light', 'dark']) {
      await owner.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
      await owner.emulateMedia({ colorScheme: color, reducedMotion: 'reduce' });
      const fits = await owner.locator('.lock-card').evaluate(node => node.scrollWidth <= node.clientWidth + 1);
      assert.equal(fits, true);
      const result = await new AxeBuilder({ page: owner }).withTags(tags).analyze();
      assert.deepEqual(result.violations.map(item => item.id), []);
      if (width !== 1440) await owner.screenshot({ path: join(out, `N1-owner-${locale}-${color}-${width}.png`), animations: 'disabled' });
    }
    await owner.setViewportSize({ width: 360, height: 800 });
    await owner.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    assert.ok(await erase.isVisible());
    await owner.setViewportSize({ width: 1280, height: 800 });
    await owner.evaluate(() => { document.documentElement.style.zoom = '2'; });
    const box = await erase.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 1280);
    await owner.evaluate(() => { document.documentElement.style.removeProperty('zoom'); });
    await owner.emulateMedia({ forcedColors: 'none', colorScheme: 'light', reducedMotion: 'reduce' });

    const popup = await context.newPage();
    await popup.setViewportSize({ width: 360, height: 560 });
    await popup.goto(new URL('popup.html', address).href);
    await popup.getByRole('heading', { name: title, exact: true }).waitFor();
    assert.equal(await popup.getByText(line, { exact: true }).count(), 1);
    assert.equal(await popup.locator('input').count(), 0);
    const startOver = button(popup, t('Start Over in bleib', 'In bleib neu beginnen'));
    for (const width of [360, 1280, 1440]) for (const color of ['light', 'dark']) {
      await popup.setViewportSize({ width, height: 560 });
      await popup.emulateMedia({ colorScheme: color, reducedMotion: 'reduce' });
      await startOver.waitFor();
      assert.equal(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const result = await new AxeBuilder({ page: popup }).withTags(tags).analyze();
      assert.deepEqual(result.violations.map(item => item.id), []);
      if (width === 360) await popup.screenshot({ path: join(out, `N1-popup-${locale}-${color}-360.png`), animations: 'disabled' });
    }
    await popup.setViewportSize({ width: 360, height: 560 });
    await popup.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    assert.ok(await startOver.isVisible());
    await popup.setViewportSize({ width: 1280, height: 560 });
    await popup.evaluate(() => { document.documentElement.style.zoom = '2'; });
    const popupBox = await startOver.boundingBox();
    assert.ok(popupBox.x >= 0 && popupBox.x + popupBox.width <= 1280);
    assert.equal(await startOver.evaluate(node => node === document.activeElement), true);
    await Promise.all([popup.waitForEvent('close'), popup.keyboard.press('Enter')]);
    await owner.bringToFront();
    assert.equal(await erase.evaluate(node => node === document.activeElement), true);
    await owner.keyboard.press('Enter');
    const confirm = owner.getByRole('alertdialog', { name: t('Erase bleib and start over?', 'bleib löschen und neu beginnen?') });
    await confirm.waitFor();
    await owner.keyboard.press('Escape');
    await confirm.waitFor({ state: 'detached' });
    assert.equal(await erase.evaluate(node => node === document.activeElement), true);
    assert.equal((await message(owner, { action: 'vault-status' })).state, 'wallet_format');
    await erase.click();
    await button(confirm, t('Erase bleib and Start Over', 'bleib löschen und neu beginnen')).click();
    await owner.getByRole('heading', { name: t('Create your bleib', 'Erstelle dein bleib'), exact: true }).waitFor();
    await button(owner, t('Other Options', 'Weitere Optionen')).click();
    await owner.getByRole('menuitem', { name: t('Restore Your bleib', 'Dein bleib wiederherstellen'), exact: true }).waitFor();
    console.log(`PASS ${locale} legacy vault, popup handoff, cancel, confirmed reset and backup entry`);
  } finally { await close(); }
}

await mkdir(out, { recursive: true });
execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
  BLEIB_FIXTURE_ORIGIN: 'http://127.0.0.1:1', BLEIB_FIXTURE_SUITE: 'fixture' } });
let failures = 0;
for (const locale of ['en-US', 'de-DE']) {
  try { await run(locale); }
  catch (error) { failures++; console.error(`FAIL ${locale}`, error); }
}
console.log(`Unsupported vault: ${2 - failures} passed, ${failures} failed`);
if (failures) process.exitCode = 1;
