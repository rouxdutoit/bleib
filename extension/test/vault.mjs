import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { fixture } from './fixtures.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const root = await mkdtemp(join(tmpdir(), 'bleib-vault-test-'));
const artifacts = process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/vault');
const host = createServer((request, response) => response.end(fixture(new URL(request.url, 'http://127.0.0.1'))));
host.listen(0, '127.0.0.1');
await once(host, 'listening');
const origin = `http://127.0.0.1:${host.address().port}`;
const phrase = 'synthetic browser vault passphrase';
const unpacked = resolve(dir, 'dist/vault-chrome');
const flags = ['--disable-gpu', '--disable-software-rasterizer', '--disable-background-networking'];
let cases = 0;
let scans = 0;
let context;

const owner = (page, message) => page.evaluate(message => window.bleibFixtureOwner(message), message);
async function command(page, cmd) {
  const response = await owner(page, { action: 'owner', command: cmd });
  assert.equal(response.state, 'owner_ok', cmd.action);
  return response.value;
}
async function launch(profile, locale = 'en-US', extension = true) {
  const args = extension ? [...flags, `--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`] : flags;
  const browser = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, locale, reducedMotion: 'reduce', args });
  browser.setDefaultTimeout(8000);
  await browser.route(/^https?:\/\//, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  return browser;
}
async function background(browser) {
  return browser.serviceWorkers()[0] ?? browser.waitForEvent('serviceworker', { timeout: 10_000 });
}
async function throttle(browser, page) {
  const cdp = await browser.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  return cdp;
}

async function timeKdf(cdp) {
  // Chromium's CPU throttling command supports page targets. Run the same bundled
  // WASM in a throttled owner document and exercise real worker unlock separately.
  const { outputFiles } = await build({ entryPoints: [resolve(dir, 'src/vault-argon2.ts')], bundle: true,
    format: 'iife', target: 'chrome116', globalName: 'Bench', loader: { '.wasm': 'binary' }, write: false });
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    expression: outputFiles[0].text + `(async () => {
      const samples = [];
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        await Bench.argon2id(new Uint8Array(35), new Uint8Array(16));
        samples.push(Math.round(performance.now() - start));
      }
      return samples;
    })()`, awaitPromise: true, returnByValue: true,
  });
  assert.equal(exceptionDetails, undefined);
  const median = result.value.sort((a, b) => a - b)[1];
  assert.ok(median < 1500, `Throttled Argon2id median was ${median} ms`);
  cases++;
  return median;
}
const labels = {
  'en-US': {
    create: 'Create your bleib', recovery: 'Save your backup', kit: 'Save Recovery Kit',
    archive: 'Save Backup', ack: 'I saved both files', restore: 'Restore your bleib',
    storage: 'Your browser protects your bleib when it frees up space.',
    archiveFile: 'Encrypted backup file', kitFile: 'Recovery kit file', lock: 'Lock', use: 'Use from bleib',
  },
  'de-DE': {
    create: 'Dein bleib erstellen', recovery: 'Sichere dein bleib',
    kit: 'Paket speichern', archive: 'Sicherung speichern',
    ack: 'Ich habe beide Dateien gespeichert', restore: 'Dein bleib wiederherstellen',
    storage: 'Dein Browser behält dein bleib, wenn er Speicherplatz freigibt.',
    archiveFile: 'Verschlüsselte Sicherungsdatei', kitFile: 'Datei mit dem Wiederherstellungspaket',
    lock: 'Sperren', use: 'Aus bleib einfügen',
  },
};

async function scan(page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  scans++;
}
async function picture(page, locale, name) {
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await scan(page);
      if (name.startsWith('first-') || name === 'restore') {
        const copy = page.locator('.setup-flow :is(p, .feature-list .secondary):visible');
        assert.ok(await copy.count(), name);
        assert.deepEqual(await copy.evaluateAll(nodes => [...new Set(nodes.map(node => getComputedStyle(node).fontSize))]), ['17px'], name);
        assert.equal(await page.locator('body').evaluate(node => getComputedStyle(node).backgroundColor),
          colorScheme === 'light' ? 'rgb(246, 231, 154)' : 'rgb(10, 10, 10)');
      }
      await page.screenshot({ animations: 'disabled', path: join(artifacts, `${locale}-${colorScheme}-${name}-${width}.png`) });
    }
  }
}

async function download(page, name, path, controls = page) {
  const [file] = await Promise.all([page.waitForEvent('download'), controls.getByRole('button', { name, exact: true }).click()]);
  await file.saveAs(path);
  return readFile(path);
}

async function onboard(page, locale) {
  const t = labels[locale];
  const kit = join(root, locale + '.txt');
  const archive = join(root, locale + '.age');
  await picture(page, locale, 'first-run');
  const restore = page.locator('summary').filter({ hasText: t.restore });
  await restore.press('Enter');
  await picture(page, locale, 'restore');
  await restore.press('Enter');
  await page.getByRole('button', { name: locale === 'de-DE' ? 'Weiter' : 'Continue', exact: true }).click();
  await picture(page, locale, 'first-passphrase');
  await page.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await page.getByRole('button', { name: t.create, exact: true }).click();
  await page.getByRole('heading', { name: t.recovery, exact: true }).waitFor();
  await page.getByText(t.storage, { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: t.ack }).count(), 0);
  await picture(page, locale, 'first-backup');
  const ciphertext = await download(page, t.archive, archive);
  await picture(page, locale, 'first-recovery-kit');
  const contents = await download(page, t.kit, kit);
  await picture(page, locale, 'first-confirmation');
  assert.match(contents.toString(), /^bleib recovery kit[\s\S]+Recovery key: AGE-SECRET-KEY-1/u);
  assert.match(ciphertext.subarray(0, 23).toString(), /^age-encryption\.org\/v1/u);
  if (locale === 'en-US') {
    // Issuing another archive invalidates the first tab's confirmation ticket.
    assert.equal((await owner(page, { action: 'owner-file', file: 'backup' })).state, 'owner_ok');
    await page.getByRole('button', { name: t.ack, exact: true }).click();
    assert.equal((await owner(page, { action: 'vault-status' })).value.phase, 'recovery');
    await page.getByRole('button', { name: 'Save a fresh backup', exact: true }).click();
    await download(page, t.archive, archive);
    await download(page, t.kit, kit);
    cases++;
  }
  assert.equal((await owner(page, { action: 'vault-status' })).value.backupAt, undefined);
  assert.deepEqual(await page.evaluate(async () => (await chrome.downloads.search({})).map(item => item.state)), ['complete']);
  await page.getByRole('button', { name: t.ack, exact: true }).click();
  await picture(page, locale, 'first-ready');
  await page.getByRole('button', { name: locale === 'de-DE' ? 'bleib jetzt nutzen' : 'Start using bleib', exact: true }).click();
  await page.getByRole('navigation').waitFor();
  assert.ok((await owner(page, { action: 'vault-status' })).value.backupAt);
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  cases++;
  return { kit, archive, identity: /Recovery key: (\S+)/u.exec(contents.toString())[1] };
}

async function consent(options) {
  await options.getByRole('button', { name: 'Allow bleib to read drafts' }).click();
  await options.getByText('Your bleib is ready.').waitFor();
  assert.equal(await options.evaluate(() => new Promise(resolve => {
    const port = chrome.runtime.connect({ name: 'vault-passphrase' });
    const timer = setTimeout(() => resolve('timeout'), 3000);
    port.onDisconnect.addListener(() => {
      clearTimeout(timer);
      void chrome.runtime.lastError;
      resolve('disconnected');
    });
    port.onMessage.addListener(() => { clearTimeout(timer); resolve('reply'); });
    port.postMessage({ request: { action: 'vault-status' } });
  })), 'disconnected');
  cases++;
}

async function lowEndCard(browser, page, end) {
  await command(page, { action: 'import-provider-export', provider: 'ChatGPT',
    entries: [{ content: 'I prefer aisle seats.', source: 'memory' }, { content: 'I am vegetarian.', source: 'memory' }] });
  const options = await browser.newPage();
  await options.goto(new URL('options.html', page.url()).href);
  await consent(options);
  const chat = await browser.newPage();
  await throttle(browser, chat);
  await chat.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 8 });
    window.addEventListener('input', event => { if (event.isTrusted) window.lastTyping = performance.now(); });
    const observer = new MutationObserver(() => {
      const shadow = document.querySelector('html > div')?.shadowRoot;
      if (!shadow) return;
      observer.disconnect();
      new MutationObserver(() => {
        if (shadow.querySelector('aside .share-details')) window.cardLatency = performance.now() - window.lastTyping;
      }).observe(shadow, { childList: true, subtree: true });
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await chat.goto(origin + '/claude/new');
  await chat.getByRole('button', { name: 'Use from bleib' }).waitFor();
  const adb = chat.getByRole('textbox', { name: 'Message' });
  await adb.pressSequentially('Plan a weekend in Lisbon');
  await chat.getByRole('heading', { name: 'Add to your message?' }).waitFor();
  const latency = await chat.evaluate(() => window.cardLatency);
  assert.ok(Number.isFinite(latency) && latency < 300, `Card took ${latency} ms`);
  const draft = await adb.innerText();
  await chat.getByRole('button', { name: 'Just this once', exact: true }).click();
  await chat.getByRole('button', { name: 'Added', exact: true }).waitFor();
  assert.match(await adb.innerText(), /^About me: .+\nPlan a weekend in Lisbon$/u);
  const receipt = (await command(page, { action: 'receipts', offset: 0 })).items[0];
  assert.equal(receipt.purpose, 'Lisbon weekend');
  assert.equal(receipt.browser_site, 'claude');
  assert.equal(await chat.evaluate(() => window.events.some(event => event.type === 'submit')), false);
  await chat.getByRole('button', { name: 'Remove About me from draft' }).click();
  assert.equal(await adb.innerText(), draft);

  await chat.goto(origin + '/claude/new');
  await adb.pressSequentially('Plan a weekend in Lisbon');
  await chat.getByRole('heading', { name: 'Add to your message?' }).waitFor();
  await chat.locator('[data-fixture-recipient]').evaluate(el => { el.dataset.fixtureRecipient = 'account-b'; });
  await chat.getByRole('button', { name: 'Add', exact: true }).click();
  assert.equal(await adb.innerText(), draft);
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 1);

  await chat.goto(origin + '/claude/new?unknownAccount=1');
  await adb.pressSequentially('Plan a weekend in Lisbon');
  await chat.getByRole('button', { name: 'Add', exact: true }).click();
  await chat.getByRole('button', { name: 'Review in your bleib', exact: true }).waitFor();
  assert.equal(await adb.innerText(), draft);
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 1);
  const approval = (await command(page, { action: 'approvals', offset: 0 })).items[0];
  assert.match(approval.content, /^About me: /u);
  await command(page, { action: 'unlock', passphrase: phrase });
  await command(page, { action: 'approve', id: approval.id, choice: 'once' });
  await chat.getByRole('button', { name: 'Check Again', exact: true }).click();
  await chat.getByRole('button', { name: 'Added', exact: true }).waitFor();
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 2);
  assert.equal((await command(page, { action: 'summary' })).agents, 1);
  const latest = (await command(page, { action: 'receipts', offset: 0 })).items[0];
  cases += 4;
  end({ cardMilliseconds: latency });
  await chat.close();
  await options.close();
  return latest;
}

async function passkey(page, cdp) {
  await page.bringToFront();
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1',
    transport: 'usb', hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
    hasHmacSecret: true, automaticPresenceSimulation: true } });
  await page.locator('nav').getByRole('button', { name: 'Settings' }).click();
  await page.getByText('Unlock with a passkey', { exact: true }).click();
  await page.getByRole('button', { name: 'Set up a passkey', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passphrase').fill(phrase);
  await dialog.getByRole('button', { name: 'Set up a passkey', exact: true }).click();
  await dialog.getByRole('button', { name: 'Passkey ready', exact: true }).waitFor().catch(async error => {
    throw new Error(await dialog.innerText(), { cause: error });
  });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByRole('button', { name: 'Unlock with a passkey', exact: true }).click();
  await page.getByRole('navigation').waitFor();
  cases++;
}

async function unlock(page) {
  await page.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await page.getByRole('button', { name: /^(Unlock|Entsperren)$/ }).click();
  await page.getByRole('navigation').waitFor();
}

async function workerLifecycle(page, cdp) {
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');
  assert.equal((await owner(page, { action: 'vault-status' })).value.unlocked, true);
  await page.evaluate(async () => {
    const state = (await chrome.storage.session.get('vaultUnlock')).vaultUnlock;
    await chrome.storage.session.set({ vaultUnlock: { ...state, expires: Date.now() - 1 } });
  });
  await cdp.send('ServiceWorker.stopAllWorkers');
  assert.equal((await owner(page, { action: 'vault-status' })).value.unlocked, false);
  assert.deepEqual(await page.evaluate(() => chrome.storage.session.get('vaultUnlock')), {});
  await page.reload();
  await unlock(page);
  cases++;
}

async function throttleAcrossWake(page, cdp) {
  const unlock = passphrase => owner(page, { action: 'owner', command: { action: 'unlock', passphrase } });
  const read = () => page.evaluate(async () => (await chrome.storage.session.get('vaultProofThrottle')).vaultProofThrottle);
  await command(page, { action: 'lock' });
  assert.equal((await unlock('synthetic wrong passphrase')).state, 'proof_failed');
  const first = await read();
  assert.equal(first.attempts, 1);
  await cdp.send('ServiceWorker.stopAllWorkers');
  assert.equal((await unlock(phrase)).state, 'try_later');
  assert.deepEqual(await read(), first);
  await delay(Math.max(0, first.retryAt - Date.now()));
  assert.equal((await unlock('synthetic wrong passphrase')).state, 'proof_failed');
  const second = await read();
  assert.equal(second.attempts, 2);
  assert.ok(second.retryAt - Date.now() > 1000);
  await delay(Math.max(0, second.retryAt - Date.now()));
  assert.equal((await unlock(phrase)).state, 'owner_ok');
  assert.equal(await read(), undefined);
  await page.reload();
  await page.getByRole('navigation').waitFor();
  cases++;
}

async function upgradePassphrase(page, identity, receipt) {
  const rootState = expected => page.evaluate(async ({ identity, phrase, expected }) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-vault', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    try {
      const read = db.transaction('vault').objectStore('vault').get('root');
      const root = await new Promise(resolve => { read.onsuccess = () => resolve(read.result); });
      if (expected !== 'seed') return root.envelope.version ?? null;
      if (root.envelope.version !== 2) throw new Error('Setup did not use Argon2id');
      const text = new TextEncoder();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const material = await crypto.subtle.importKey('raw', text.encode(phrase), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
        material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
      const additionalData = text.encode(['bleib extension identity v1', root.recipient, 'phrase', ''].join('\0'));
      const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, text.encode(identity)));
      await new Promise((resolve, reject) => {
        const tx = db.transaction('vault', 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = reject;
        tx.objectStore('vault').put({ ...root, envelope: { salt, iv, ciphertext } }, 'root');
      });
    } finally { db.close(); }
  }, { identity, phrase, expected });
  // Passkey has already unlocked this vault. An in-memory journal write must preserve the upgraded wrapping.
  await rootState('seed');
  await command(page, { action: 'unlock', passphrase: phrase });
  assert.equal(await rootState(), 2);
  await command(page, { action: 'mark-private', kinds: [] });
  assert.equal(await rootState(), 2);
  await command(page, { action: 'lock' });
  await command(page, { action: 'unlock', passphrase: phrase });
  assert.equal((await command(page, { action: 'verify-receipts' })).head, receipt.hash);
  assert.ok((await owner(page, { action: 'vault-status' })).value.passkey);
  cases++;
}

async function browserArchive(page, identity, receipt) {
  await page.locator('nav').getByRole('button', { name: 'Settings' }).click();
  await page.getByText('Backup and recovery', { exact: true }).click();
  const title = 'Create encrypted backup';
  await page.getByRole('button', { name: title, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase);
  const full = join(root, 'browser.age');
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: title, exact: true }).click()]);
  await file.saveAs(full);
  await dialog.getByRole('button', { name: 'Backup verified', exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  await page.keyboard.press('Escape');
  await settingsRecoveryKit(page, identity);
  await page.getByText('Export', { exact: true }).click();
  const exportTitle = 'Export everything';
  await page.getByRole('button', { name: exportTitle, exact: true }).click();
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase);
  const plaintext = await download(page, exportTitle, join(root, 'export.md'), dialog);
  assert.match(plaintext.toString(), /aisle seats/i);
  await dialog.getByRole('button', { name: 'Exported', exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  cases++;
  const { Store } = await import('../../wallet/dist/store.js');
  const desktop = join(root, 'desktop-restore');
  await mkdir(desktop, { mode: 0o700 });
  await Store.restoreBackup(desktop, identity, phrase, await readFile(full));
  const store = await Store.unlock(desktop, phrase);
  try {
    assert.equal((await store.verifyReceipts()).head, receipt.hash);
    assert.equal(store.entries.size, 2);
    const desktopArchive = join(root, 'desktop.age');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(desktopArchive, await store.backup());
    cases++;
    return desktopArchive;
  } finally { store.close(); }
}

async function settingsRecoveryKit(page, identity) {
  const title = 'Download recovery kit';
  await page.getByRole('button', { name: title, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await page.evaluate(() => {
    const original = chrome.downloads.download;
    chrome.downloads.download = async options => {
      chrome.downloads.download = original;
      await new Promise(resolve => { window.allowKitDownload = resolve; });
      return original(options);
    };
  });
  await dialog.getByRole('button', { name: title, exact: true }).click();
  await page.waitForFunction(() => typeof window.allowKitDownload === 'function');
  const saved = dialog.getByRole('button', { name: 'Recovery kit saved', exact: true });
  assert.equal(await saved.count(), 0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.allowKitDownload())]);
  const kit = join(root, 'settings-kit.txt');
  await file.saveAs(kit);
  assert.ok((await readFile(kit, 'utf8')).includes('Recovery key: ' + identity));
  await saved.locator('svg').waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  await scan(page);
  await page.keyboard.press('Escape');
  cases++;
}

async function restore(page, kit, backup) {
  await page.locator('summary').filter({ hasText: 'Dein bleib wiederherstellen' }).click();
  await page.getByLabel('Verschlüsselte Sicherungsdatei').setInputFiles(backup);
  await page.getByLabel('Datei mit dem Wiederherstellungspaket').setInputFiles(kit);
  await page.locator('details').getByLabel('Passphrase', { exact: true }).fill(phrase);
  await page.getByRole('button', { name: 'Dein bleib wiederherstellen', exact: true }).click();
  await page.getByRole('navigation').waitFor();
  assert.equal((await command(page, { action: 'entries' })).items.length, 2);
  assert.equal((await command(page, { action: 'grants' })).agents.length, 0);
  cases++;
}

async function pss(browser) {
  // Linux PSS splits shared mappings among Chromium's browser and renderer processes.
  const session = await browser.browser().newBrowserCDPSession();
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    assert.ok(processInfo.some(process => process.type === 'browser'));
    const values = await Promise.all(processInfo.map(async ({ id }) => {
      const stats = await readFile(`/proc/${id}/smaps_rollup`, 'utf8');
      const reading = /^Pss:\s+(\d+)/mu.exec(stats);
      assert.ok(reading, `PSS for Chromium process ${id}`);
      return Number(reading[1]);
    }));
    return values.reduce((sum, value) => sum + value, 0) / 1024;
  } finally { await session.detach(); }
}

async function idleMemory(browser, suspendWorker = false) {
  const blank = await browser.newPage();
  for (const tab of browser.pages()) if (tab !== blank) await tab.close();
  if (suspendWorker) {
    // Measure settled MV3 idle even when Playwright's DevTools attachment keeps the worker alive.
    const cdp = await browser.newCDPSession(blank);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await cdp.detach();
  }
  await delay(2500);
  const samples = [];
  for (let count = 0; count < 3; count++) {
    samples.push(await pss(browser));
    await delay(200);
  }
  return samples.sort((a, b) => a - b)[1];
}

try {
  await mkdir(artifacts, { recursive: true });
  execFileSync('npm', ['run', 'build'], { cwd: resolve(dir, '../wallet'), stdio: 'inherit' });
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'vault' }, stdio: 'inherit' });
  const versions = {};
  const profile = join(root, 'chromium');
  context = await launch(profile);
  const worker = await background(context);
  const page = await context.newPage();
  const cdp = await throttle(context, page);
  const open = performance.now();
  await page.goto(new URL('owner.html', worker.url()).href);
  await page.getByRole('button', { name: 'Continue', exact: true }).waitFor();
  const first = performance.now() - open;
  assert.ok(first < 3000, `First run took ${first} ms to become usable`);
  versions.argon2id4xMilliseconds = await timeKdf(cdp);
  const firstRun = await onboard(page, 'en-US');
  const receipt = await lowEndCard(context, page, values => Object.assign(versions, values));
  await passkey(page, cdp);
  await upgradePassphrase(page, firstRun.identity, receipt);
  await workerLifecycle(page, cdp);
  await throttleAcrossWake(page, cdp);
  const desktopArchive = await browserArchive(page, firstRun.identity, receipt);
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get()), {});
  assert.equal(await page.evaluate(async () => 'vaultUnlock' in await chrome.storage.local.get()), false);
  const beforeSuspension = await idleMemory(context);
  const enabled = await idleMemory(context, true);
  await context.close();

  const baseline = join(root, 'baseline');
  context = await launch(baseline, 'en-US', false);
  const plainTab = await context.newPage();
  await plainTab.goto(origin + '/claude/new');
  await plainTab.getByRole('textbox', { name: 'Message' }).pressSequentially('Plan a weekend in Lisbon');
  const plain = await idleMemory(context);
  await context.close();
  const memory = enabled - plain;
  assert.ok((beforeSuspension - plain) * 1024 ** 2 < 150_000_000,
    `Idle memory with the service worker running increased by ${beforeSuspension - plain} MiB`);
  assert.ok(memory * 1024 ** 2 < 150_000_000, `Idle memory increased by ${memory} MiB`);

  context = await launch(profile);
  const reopened = await context.newPage();
  await reopened.goto(new URL('owner.html', (await background(context)).url()).href);
  const beforeLoss = (await owner(reopened, { action: 'vault-status' })).value;
  assert.equal(beforeLoss.unlocked, false);
  assert.equal(beforeLoss.storagePersistence, 'persistent');
  await unlock(reopened);
  assert.equal((await command(reopened, { action: 'verify-receipts' })).head, receipt.hash);
  await reopened.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('bleib-vault');
    request.onsuccess = resolve;
    request.onerror = reject;
  }));
  await reopened.reload();
  await reopened.getByText(/storage is missing or damaged/u).waitFor();
  assert.deepEqual((await owner(reopened, { action: 'vault-status' })).value, {
    phase: 'storage_lost', unlocked: false, storagePersistence: 'persistent',
  });
  assert.deepEqual(await reopened.evaluate(() => chrome.storage.session.get('vaultUnlock')), {});
  assert.equal((await owner(reopened, { action: 'vault-create', passphrase: phrase })).state, 'storage_lost');
  cases += 2;
  await context.close();

  context = await launch(join(root, 'new-profile'), 'de-DE');
  const fresh = await context.newPage();
  await fresh.goto(new URL('owner.html', (await background(context)).url()).href);
  await restore(fresh, firstRun.kit, desktopArchive);
  assert.equal((await command(fresh, { action: 'verify-receipts' })).head, receipt.hash);
  await command(fresh, { action: 'delete-all', confirmation: 'ALLES LÖSCHEN', passphrase: phrase });
  assert.equal((await owner(fresh, { action: 'vault-status' })).value.phase, 'recovery');
  await unlock(fresh).catch(async () => fresh.getByRole('heading', { name: labels['de-DE'].recovery }).waitFor());
  assert.equal((await command(fresh, { action: 'verify-receipts' })).count, 0);
  cases++;
  await context.close();

  context = await launch(join(root, 'german-first-run'), 'de-DE');
  const german = await context.newPage();
  await german.goto(new URL('owner.html', (await background(context)).url()).href);
  await onboard(german, 'de-DE');

  console.log(JSON.stringify({ chromium: context.browser().version(), cases, scans, firstRunMilliseconds: first,
    ...versions, idleExtensionMiB: memory, beforeSuspensionMiB: beforeSuspension - plain,
    idleBrowserMiB: enabled, idleBaselineMiB: plain }, null, 2));
} finally {
  await context?.close();
  host.closeAllConnections();
  await new Promise(done => host.close(done));
  await rm(root, { recursive: true, force: true });
}
