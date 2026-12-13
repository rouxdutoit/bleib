import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { checkDesktopDesign, desktopChecksPassed, reviewSizes } from './design-check.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { chooseChatFeedback, skipFirstImport } from './first-import.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const root = await mkdtemp(join(tmpdir(), 'bleib-vault-test-'));
const artifacts = process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/vault');
const host = createServer((request, response) => response.end(fixture(new URL(request.url, 'http://127.0.0.1'))));
host.listen(Number(process.env.BLEIB_VAULT_PORT ?? 65420), '127.0.0.1');
await once(host, 'listening');
const origin = `http://127.0.0.1:${host.address().port}`;
const phrase = 'synthetic browser vault passphrase';
const suite = 'vault-' + randomBytes(6).toString('hex');
const unpacked = resolve(dir, 'dist', suite + '-chrome');
const flags = ['--disable-gpu', '--disable-software-rasterizer', '--disable-background-networking'];
const budgetOnly = process.argv.includes('--budget-only');
const hybridOnly = process.argv.includes('--hybrid-only');
const requireWallet = createRequire(new URL('../../wallet/package.json', import.meta.url));
const { Encrypter, generateHybridIdentity, generateX25519Identity, identityToRecipient } = requireWallet('age-encryption');
let age;
let files;

let cases = 0;
let scans = 0;
let context;
let auditLayout = true;

const owner = (page, message) => page.evaluate(message => window.bleibFixtureOwner(message), message);
async function command(page, cmd) {
  const response = await owner(page, { action: 'owner', command: cmd });
  assert.equal(response.state, 'owner_ok', cmd.action);
  return response.value;
}
async function launch(profile, locale = 'en-US', extension = true) {
  const args = extension ? [...flags, `--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`] : flags;
  const browser = await chromium.launchPersistentContext(profile, { channel: 'chromium', ...(process.env.BLEIB_CHROMIUM && { executablePath: process.env.BLEIB_CHROMIUM }), headless: true, locale, reducedMotion: 'reduce', args });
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
    kitFormat: 'Choose a recovery kit file from a bleib that uses hybrid encryption.',
    backupFormat: 'Choose a bleib backup file that uses hybrid encryption.',
    other: 'Other Options', back: 'Back', passkey: 'Continue with Passkey', fallback: 'Use a Passphrase Instead', passkeyError: /passkey wasn’t set up/u, passkeyUnlock: 'Unlock with Passkey', openKit: 'Open with Recovery Kit',
    passkeyHelp: 'Create a passkey, for example with your device PIN.', cancel: 'Cancel',
    create: 'Create Your bleib', kit: 'Save Recovery Kit',
    archive: 'Save Backup', ack: 'I saved both files', restore: 'Restore Your bleib',
    storage: 'Your browser protects your bleib when it frees up space.',
    chooseBackup: 'Choose Encrypted Backup…', chooseKit: 'Choose Recovery Kit…',
    unlock: 'Unlock', wrongKit: 'Choose the recovery kit that belongs to your bleib.', lock: 'Lock', use: 'Use from bleib',
    settings: 'Settings', replacePasskey: 'Replace Passkey',
  },
  'de-DE': {
    kitFormat: 'Wähle die Datei eines Wiederherstellungspakets für ein bleib mit hybrider Verschlüsselung aus.',
    backupFormat: 'Wähle eine bleib-Sicherungsdatei mit hybrider Verschlüsselung aus.',
    other: 'Weitere Optionen', back: 'Zurück', passkey: 'Mit Passkey fortfahren', fallback: 'Passphrase verwenden', passkeyError: /Passkey wurde nicht eingerichtet/u, passkeyUnlock: 'Mit Passkey entsperren', openKit: 'Mit Wiederherstellungspaket öffnen',
    passkeyHelp: 'Erstelle einen Passkey, zum Beispiel mit deiner Geräte‑PIN.', cancel: 'Abbrechen',
    create: 'Dein bleib erstellen',
    kit: 'Wiederherstellungspaket speichern', archive: 'Sicherung speichern',
    ack: 'Ich habe beide Dateien gespeichert', restore: 'Dein bleib wiederherstellen',
    storage: 'Dein Browser behält dein bleib, wenn er Speicherplatz freigibt.',
    chooseBackup: 'Verschlüsselte Sicherung auswählen …', chooseKit: 'Wiederherstellungspaket auswählen …',
    unlock: 'Entsperren', wrongKit: 'Wähle das Wiederherstellungspaket aus, das zu deinem bleib gehört.',
    lock: 'Sperren', use: 'Aus bleib einfügen', settings: 'Einstellungen', replacePasskey: 'Passkey ersetzen',
  },
};

async function scan(page) {
  if (!auditLayout) return;
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  scans++;
}
async function picture(page, locale, name) {
  if (!auditLayout) return;
  const previous = page.viewportSize();
  for (const [width, height] of reviewSizes) {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await scan(page);
      if (width !== 360) await checkDesktopDesign(page, `${name} ${locale} ${colorScheme} ${width}`);
      if (name.startsWith('first-') || name === 'restore') {
        const copy = page.locator('.setup-flow p:visible:not(.notification p)');
        assert.ok(await copy.count(), name);
        assert.deepEqual(await copy.evaluateAll(nodes => [...new Set(nodes.map(node => getComputedStyle(node).fontSize))]), ['15px'], name);
        assert.equal(await page.locator('body').evaluate(node => getComputedStyle(node).backgroundColor),
          colorScheme === 'light' ? 'rgb(247, 247, 247)' : 'rgb(27, 27, 27)');
      }
      const recoverySheet = name.startsWith('recovery-unlock') || name === 'settings-recovery-kit';
      if (width !== 360 && (name.includes('passkey') || recoverySheet)) {
        const selector = name === 'settings-recovery-kit' ? '.sheet-actions button' : recoverySheet ? '.lock-card .setup-actions button' : 'button:visible';
        const wrapped = await page.locator(selector).evaluateAll(controls => controls.filter(control => {
          const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
          const lines = new Set();
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) if (rect.width) lines.add(rect.top);
          }
          return lines.size > 1;
        }).map(control => control.textContent));
        assert.deepEqual(wrapped, [], name);
      }
      await page.screenshot({ animations: 'disabled', fullPage: name.startsWith('restore'),
        path: join(artifacts, `${locale}-${colorScheme}-${name}-${width}.png`) });
    }
  }
  if (previous) await page.setViewportSize(previous);
}

async function download(page, name, path, controls = page) {
  const [file] = await Promise.all([page.waitForEvent('download'), controls.getByRole('button', { name, exact: true }).click()]);
  await file.saveAs(path);
  return readFile(path);
}

async function chooseFile(control, file) {
  const [chooser] = await Promise.all([control.page().waitForEvent('filechooser'), control.press('Enter')]);
  await chooser.setFiles(file);
}

async function openSetupOption(page, labels, option) {
  await page.getByRole('button', { name: labels.other, exact: true }).press('Enter');
  await page.getByRole('menuitem', { name: option, exact: true }).press('Enter');
}

function fixtureFile(name, data) {
  return { name, mimeType: name.endsWith('.txt') ? 'text/plain' : 'application/octet-stream', buffer: Buffer.from(data) };
}

async function makeFormatFixtures() {
  const identity = await generateHybridIdentity();
  const classical = await generateX25519Identity();
  const hybridRecipient = await identityToRecipient(identity);
  const classicalRecipient = await identityToRecipient(classical);
  const encrypt = async (...recipients) => {
    const file = new Encrypter();
    for (const recipient of recipients) file.addRecipient(recipient);
    return file.encrypt('Synthetic encrypted format fixture.');
  };
  return {
    classicalRecipient,
    classicalKit: fixtureFile('classical-kit.txt', 'Recovery key\n' + classical + '\n'),
    hybridKit: locale => fixtureFile('hybrid-kit.txt', age.recoveryText(identity, '', locale === 'de-DE' ? 'de' : 'en').replaceAll('\n', '\r\n')),
    hybridBackup: fixtureFile('hybrid-backup.age', await encrypt(hybridRecipient)),
    classicalBackup: fixtureFile('classical-backup.age', await encrypt(classicalRecipient)),
    mixedBackup: fixtureFile('mixed-backup.age', await encrypt(hybridRecipient, classicalRecipient)),
  };
}

async function checkRestoreAtZoom(page, notice) {
  const size = page.viewportSize();
  const zoom = factor => page.evaluate(async factor => {
    const { id } = await chrome.tabs.getCurrent();
    await chrome.tabs.setZoom(id, factor);
    return chrome.tabs.getZoom(id);
  }, factor);
  await page.setViewportSize({ width: 720, height: 900 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  try {
    assert.equal(await zoom(2), 2);
    await notice.waitFor();
    await scan(page);
    cases++;
  } finally {
    await zoom(1);
    await page.emulateMedia({ forcedColors: 'none' });
    if (size) await page.setViewportSize(size);
  }
}

async function checkRestoreFiles(page, locale, checkFormats = false) {
  const t = labels[locale];
  await openSetupOption(page, t, t.restore);
  const phraseOption = page.getByRole('button', { name: t.fallback, exact: true });
  if (await phraseOption.isVisible()) await phraseOption.click();
  await picture(page, locale, 'restore');
  const pickers = page.locator('.restore-form .file-picker');
  const chooseBackup = page.getByRole('button', { name: t.chooseBackup, exact: true });
  const chooseKit = page.getByRole('button', { name: t.chooseKit, exact: true });
  const submit = page.getByRole('button', { name: t.restore, exact: true });
  const alert = page.getByRole('alert').filter({ hasText: /hybrid/u });
  assert.equal(await pickers.locator('input[type=file]:visible').count(), 0);
  if (checkFormats) {
    await chooseFile(chooseKit, files.classicalKit);
    await alert.filter({ hasText: t.kitFormat }).waitFor();
    assert.equal(await pickers.nth(1).locator('.tick').count(), 0);
    await picture(page, locale, 'restore-classical-kit-rejected');
    cases++;
  }
  await chooseFile(chooseKit, files.hybridKit(locale));
  await pickers.nth(1).getByText('hybrid-kit.txt', { exact: true }).waitFor();
  if (checkFormats) for (const [name, fixture] of [['classical', files.classicalBackup], ['mixed', files.mixedBackup]]) {
    await chooseFile(chooseBackup, fixture);
    await alert.filter({ hasText: t.backupFormat }).waitFor();
    assert.equal(await pickers.nth(0).locator('.tick').count(), 0);
    assert.equal(await submit.isDisabled(), true);
    await picture(page, locale, `restore-${name}-backup-rejected`);
    cases++;
  }
  if (checkFormats) await checkRestoreAtZoom(page, alert);
  await chooseFile(chooseBackup, files.hybridBackup);
  await pickers.nth(0).getByText('hybrid-backup.age', { exact: true }).waitFor();
  assert.deepEqual(await pickers.getByRole('status').allTextContents(), ['hybrid-backup.age', 'hybrid-kit.txt']);
  await picture(page, locale, 'restore-selected');
}

async function onboard(page, locale, checkFormats = false) {
  const t = labels[locale];
  await picture(page, locale, 'first-run');
  await checkRestoreFiles(page, locale, checkFormats);
  await page.getByRole('button', { name: t.back, exact: true }).press('Enter');
  if (await page.getByRole('button', { name: t.passkey, exact: true }).isVisible()) await openSetupOption(page, t, t.fallback);
  await chooseOwnPassphrase(page);
  await picture(page, locale, 'first-passphrase');
  await page.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await page.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
  await page.getByRole('button', { name: t.create, exact: true }).click();
  return finishBackup(page, locale, locale, locale === 'en-US');
}

async function finishBackup(page, locale, name, rejectFake = false) {
  const t = labels[locale];
  const kit = join(root, name + '.txt');
  await skipFirstImport(page);
  const before = (await owner(page, { action: 'vault-status' })).value;
  assert.equal(before.phase, 'ready');
  assert.equal(before.unlocked, true);
  assert.equal(before.kitSaved, false);
  assert.equal(before.backupAt, undefined);
  if (rejectFake) {
    assert.equal((await owner(page, { action: 'vault-recovery-confirm', ticket: 'fake', downloadId: 1 })).state, 'invalid');
    assert.equal((await owner(page, { action: 'vault-status' })).value.kitSaved, false);
    cases++;
  }
  await page.evaluate(() => { location.hash = 'protect'; });
  const recovery = page.getByRole('dialog', { name: locale === 'de-DE' ? 'Dein bleib schützen' : 'Protect your bleib' });
  await recovery.waitFor();
  if (before.passphrase) await recovery.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await picture(page, locale, 'protect-recovery-kit');
  const contents = await download(page, t.kit, kit, recovery);
  const text = contents.toString('utf8');
  assert.match(text, locale === 'de-DE' ? /^Wiederherstellungspaket für bleib\n/u : /^bleib recovery kit\n/u);
  const identity = age.parseRecoveryKit(text);
  assert.ok(identity && age.isHybridIdentity(identity), 'The downloaded kit carries a canonical hybrid identity');
  await page.waitForFunction(async () => (await window.bleibFixtureOwner({ action: 'vault-status' })).value.kitSaved);
  await page.keyboard.press('Escape');
  await recovery.waitFor({ state: 'hidden' });
  const status = (await owner(page, { action: 'vault-status' })).value;
  assert.equal(status.kitSaved, true);
  assert.equal(status.backupAt, undefined);
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  cases++;
  return { kit, identity };
}

async function consent(options) {
  await options.getByText('Your bleib is ready.').waitFor();
  await options.waitForFunction(async () => (await chrome.scripting.getRegisteredContentScripts()).length > 0);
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
  await options.goto(new URL('fixture-options.html', page.url()).href);
  await consent(options);
  await chooseChatFeedback(page, 'full');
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
        if (shadow.querySelector('aside .chat-ask-info .bleib-card-pills')) window.cardLatency = performance.now() - window.lastTyping;
      }).observe(shadow, { childList: true, subtree: true });
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await chat.goto(origin + '/claude/new');
  await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
  const adb = chat.getByRole('textbox', { name: 'Message' });
  await adb.pressSequentially('Plan a weekend in Lisbon');
  await chat.getByRole('heading', { name: 'Add to your message?' }).waitFor();
  const latency = await chat.evaluate(() => window.cardLatency);
  assert.ok(Number.isFinite(latency) && latency < 300, `Card took ${latency} ms`);
  const draft = await adb.innerText();
  await chat.getByRole('button', { name: 'Add', exact: true }).click();
  await chat.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  assert.match(await adb.innerText(), /^About me: .+\nPlan a weekend in Lisbon$/u);
  const receipt = (await command(page, { action: 'receipts', offset: 0 })).items[0];
  assert.match(receipt.purpose, /^Trip planning → /u);
  assert.equal(receipt.browser_site, 'claude');
  assert.equal(await chat.evaluate(() => window.events.some(event => event.type === 'submit')), false);
  const undo = chat.locator('.chat-tells .pill-remove');
  await undo.first().waitFor();
  while (await undo.count()) await undo.first().click();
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
  // LOOPFIX 6 P1-3: on a chat whose account bleib can't read, the Add tap is still the consent for an everyday detail,
  // with no approval window (a Private one's approval is covered by chrome-journey.mjs c14 and f16).
  await chat.getByRole('button', { name: 'Add', exact: true }).click();
  await chat.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  assert.match(await adb.innerText(), /^About me: /u);
  assert.equal((await command(page, { action: 'approvals', offset: 0 })).items.length, 0);
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 2);
  // An AI has seen an add only once its message is sent (loop 1 P1-8).
  assert.equal((await command(page, { action: 'summary' })).agents, 0);
  await chat.locator('#provider-send').click();
  for (let i = 0; i < 100 && (await command(page, { action: 'summary' })).agents !== 1; i++) await delay(50);
  assert.equal((await command(page, { action: 'summary' })).agents, 1);
  const latest = (await command(page, { action: 'receipts', offset: 0 })).items[0];
  await chat.goto(origin + '/claude/new');
  await adb.pressSequentially('Plan a weekend in Lisbon');
  await chat.getByRole('heading', { name: 'Add to your message?' }).waitFor();
  await adb.evaluate(editor => editor.addEventListener('focus', () => {
    document.querySelector('[data-fixture-recipient]').dataset.fixtureRecipient = 'account-after-authorization';
  }, { once: true }));
  // The write puts the caret back in the draft; start from outside it so that focus is the moment the account changes.
  await adb.evaluate(editor => editor.blur());
  await chat.getByRole('button', { name: 'Add', exact: true }).click();
  await chat.getByText('Your message changed while bleib was adding details, so it stopped. Check Activity.', { exact: true }).waitFor();
  assert.equal(await adb.innerText(), draft);
  const interrupted = (await command(page, { action: 'receipts', offset: 0 })).items[0];
  assert.equal(interrupted.insertion, 'unconfirmed');
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 3);
  assert.equal((await command(page, { action: 'receipts', id: latest.receipt_id, offset: 0 })).items[0].insertion, 'sent');

  cases += 5;
  end({ cardMilliseconds: latency });
  await chat.close();
  await options.close();
  return interrupted;
}

// prfAtCreate: the authenticator evaluates PRF during create (hasPrf, CTAP 2.2 hmac-secret-mc), so one prompt is enough.
// Otherwise it only reports PRF enabled (CTAP 2.1 hmac-secret) and bleib asks for one assertion after create.
async function authenticator(page, cdp, prf = true, prfAtCreate = false) {
  await page.bringToFront();
  await cdp.send('WebAuthn.enable');
  return (await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1',
    transport: 'usb', hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
    ...prfAtCreate ? { hasPrf: true } : { hasHmacSecret: prf }, automaticPresenceSimulation: true } })).authenticatorId;
}

function countAssertions(cdp) {
  const count = { value: 0 };
  cdp.on('WebAuthn.credentialAsserted', () => count.value++);
  return count;
}

async function passkey(page, cdp) {
  await authenticator(page, cdp, true, true);
  const assertions = countAssertions(cdp);
  await page.locator('nav').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.locator('[data-settings-link="unlockMethods"]').click();
  await page.getByRole('button', { name: 'Set Up a Passkey', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passphrase').fill(phrase);
  await dialog.getByRole('button', { name: 'Set Up a Passkey', exact: true }).click();
  await dialog.getByRole('heading', { name: 'Passkey ready.', exact: true }).waitFor().catch(async error => {
    throw new Error(await dialog.innerText(), { cause: error });
  });
  assert.equal(assertions.value, 0, 'Adding a passkey with PRF at create asks once');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  const inaccessibleFolder = await owner(page, { action: 'vault-folder-status' });
  assert.equal(inaccessibleFolder.state, 'owner_locked');
  assert.equal(inaccessibleFolder.value, undefined);
  await page.getByRole('button', { name: 'Unlock with Passkey', exact: true }).click();
  await page.getByRole('navigation').waitFor();
  assert.equal(assertions.value, 1);
  cases++;
}

async function rawRoot(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-vault');
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    try {
      if (db.version !== 2) throw new Error('Vault database has an unexpected version');
      return await new Promise((resolve, reject) => {
        const request = db.transaction('vault').objectStore('vault').get('root');
        request.onsuccess = () => resolve(request.result);
        request.onerror = reject;
      });
    } finally { db.close(); }
  });
}

async function assertSheetLayout(page, unlock, cancel) {
  for (const width of [320, 360, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const [primaryBox, secondaryBox] = await Promise.all([unlock.boundingBox(), cancel.boundingBox()]);
    assert.equal(primaryBox.height, secondaryBox.height);
    if (width >= 1280 || primaryBox.y === secondaryBox.y) {
      assert.equal(primaryBox.y, secondaryBox.y);
      assert.ok(secondaryBox.x + secondaryBox.width < primaryBox.x);
    } else {
      assert.ok(secondaryBox.y + secondaryBox.height < primaryBox.y);
    }
    for (const frame of [primaryBox, secondaryBox]) assert.ok(frame.x >= 0 && frame.x + frame.width < width);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function recoverySheet(page, locale, kit) {
  const t = labels[locale];
  const trigger = page.locator('.lock-card .menu-trigger');
  const openRecovery = async () => { await trigger.press('Enter'); await page.getByRole('menuitem', { name: t.openKit, exact: true }).click(); };
  // Recovery replaces the lock panel's contents (the Mac login window), so nothing stacks on the lock card.
  const sheet = page.getByRole('region', { name: t.openKit });
  const choose = sheet.getByRole('button', { name: t.chooseKit, exact: true });
  const unlock = sheet.getByRole('button', { name: t.unlock, exact: true });
  const cancel = sheet.getByRole('button', { name: t.back, exact: true });
  await openRecovery();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await choose.evaluate(button => document.activeElement === button), true);
  assert.equal(await unlock.isDisabled(), true);
  assert.equal(await sheet.locator('input[type=file]:visible').count(), 0);
  await picture(page, locale, 'recovery-unlock');

  const otherKit = { ...files.hybridKit(locale), name: '<wrong-kit>.txt' };
  await chooseFile(choose, otherKit);
  const selected = sheet.getByRole('status');
  await selected.getByText('<wrong-kit>.txt', { exact: true }).waitFor();
  assert.equal(await unlock.isEnabled(), true);
  await assertSheetLayout(page, unlock, cancel);
  await choose.focus();
  await page.keyboard.press('Tab');
  assert.equal(await cancel.evaluate(button => document.activeElement === button), true);
  await page.keyboard.press('Tab');
  assert.equal(await unlock.evaluate(button => document.activeElement === button), true);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await cancel.evaluate(button => document.activeElement === button), true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await sheet.getByRole('alert').filter({ hasText: t.wrongKit }).waitFor();
  assert.equal(await unlock.isDisabled(), true);
  assert.equal(await selected.textContent(), '');
  await picture(page, locale, 'recovery-unlock-error');

  await chooseFile(choose, kit);
  await selected.getByText(basename(kit), { exact: true }).waitFor();
  await selected.locator('.tick').waitFor();
  assert.equal(await sheet.locator('.file-notice').textContent(), '');
  await picture(page, locale, 'recovery-unlock-selected');
  await cancel.click();
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await trigger.evaluate(button => document.activeElement === button), true);
  await openRecovery();
  assert.equal(await unlock.isDisabled(), true);
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await trigger.evaluate(button => document.activeElement === button), true);
  await waitForProofThrottle(page);
  cases += 3;
}

async function recoverySettings(page, locale, kit) {
  const t = labels[locale];
  await page.locator('.lock-card .menu-trigger').click();
  await page.getByRole('menuitem', { name: t.openKit, exact: true }).click();
  const sheet = page.getByRole('region', { name: t.openKit });
  await chooseFile(sheet.getByRole('button', { name: t.chooseKit, exact: true }), kit);
  await sheet.getByRole('button', { name: t.unlock, exact: true }).click();
  await page.locator('nav').getByRole('link', { name: t.settings, exact: true }).and(page.locator('[aria-current=page]')).waitFor();
  assert.equal((await owner(page, { action: 'vault-status' })).value.viaRecovery, true);
  await page.getByRole('button', { name: t.replacePasskey, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: t.replacePasskey });
  assert.equal(await dialog.locator('input[type=file]:visible').count(), 0);
  await chooseFile(dialog.getByRole('button', { name: t.chooseKit, exact: true }), kit);
  assert.equal(await dialog.getByRole('status').innerText(), basename(kit));
  await assertSheetLayout(page, dialog.getByRole('button', { name: t.replacePasskey, exact: true }),
    dialog.getByRole('button', { name: t.cancel, exact: true }));
  await picture(page, locale, 'settings-recovery-kit');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: t.lock, exact: true }).click();
  cases++;
}

async function passkeyFirst(browser, locale) {
  const page = await browser.newPage();
  await page.goto(new URL('owner.html', (await background(browser)).url()).href);
  const cdp = await browser.newCDPSession(page);
  // English creates with PRF at create (one prompt), German with the hmac-secret fallback (two).
  const prfAtCreate = locale === 'en-US';
  const device = await authenticator(page, cdp, true, prfAtCreate);
  const assertions = countAssertions(cdp);
  const t = labels[locale];
  const create = page.getByRole('button', { name: t.passkey, exact: true });
  await create.waitFor();
  await page.getByText(t.passkeyHelp, { exact: true }).waitFor();
  assert.equal(await page.getByLabel('Passphrase', { exact: true }).filter({ visible: true }).count(), 0);
  await picture(page, locale, 'first-passkey');
  const other = page.getByRole('button', { name: t.other, exact: true });
  await other.press('Enter');
  await page.getByRole('menu', { name: t.other }).waitFor();
  await picture(page, locale, 'other-options');
  await page.keyboard.press('Escape');
  await page.bringToFront();
  await create.click();
  await page.getByRole('region', { name: /^(?:Bring your memories|Erinnerungen mitnehmen)$/u }).waitFor({ timeout: 15_000 });
  assert.equal(assertions.value, prfAtCreate ? 0 : 1, prfAtCreate ? 'One passkey prompt creates bleib' : 'PRF fallback');
  const files = await finishBackup(page, locale, 'passkey-' + locale);
  const record = await rawRoot(page);
  assert.equal(record.version, 3);
  assert.deepEqual(Object.keys(record.wrappers), ['passkey']);
  assert.equal(record.wrappers.passkey.envelope.version, 4);
  assert.equal(record.wrappers.passkey.envelope.ciphertext.length, 93);
  assert.ok(age.isHybridRecipient(record.recipient));
  assert.equal(record.wrappers.passkey.rpId, 'bleib.dev');
  await page.getByRole('button', { name: t.lock, exact: true }).click();
  const passkeyUnlock = page.getByRole('button', { name: t.passkeyUnlock, exact: true });
  await passkeyUnlock.waitFor();
  assert.equal(await page.getByLabel('Passphrase', { exact: true }).filter({ visible: true }).count(), 0);
  assert.deepEqual(await page.locator('.lock-card > p').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontSize)),
    ['15px']);
  await picture(page, locale, 'passkey-lock');
  await recoverySheet(page, locale, files.kit);
  await recoverySettings(page, locale, files.kit);
  await page.bringToFront();
  const before = assertions.value;
  await passkeyUnlock.click();
  await page.getByRole('navigation').waitFor();
  // The key wrapped with the PRF output from create opens with the output of a real unlock assertion.
  assert.equal(assertions.value, before + 1);
  cases++;
  return { page, cdp, device, files };
}

async function passkeyFallback(browser, locale, cancel = false) {
  const page = await browser.newPage();
  await page.addInitScript(dismissed => {
    // Exercise the two WebAuthn errors without depending on a headless system picker.
    const create = CredentialsContainer.prototype.create;
    CredentialsContainer.prototype.create = function (options) {
      if (!options?.publicKey) return create.call(this, options);
      const reason = dismissed ? 'NotAllowedError' : 'NotSupportedError';
      return Promise.reject(new DOMException('Test authenticator did not create a passkey', reason));
    };
  }, cancel);
  await page.goto(new URL('owner.html', (await background(browser)).url()).href);
  const t = labels[locale];
  await page.bringToFront();
  const method = page.getByRole('button', { name: t.passkey, exact: true });
  await method.click();
  if (cancel) {
    await page.waitForFunction(label => [...document.querySelectorAll('button')].some(control =>
      control.textContent.includes(label) && !control.hasAttribute('aria-busy')), t.passkey);
    assert.equal(await page.getByLabel('Passphrase', { exact: true }).count(), 0);
    assert.equal(await rawRoot(page), undefined);
    await picture(page, locale, 'passkey-cancelled');
    await openSetupOption(page, t, t.fallback);
  } else {
    await page.getByRole('alert').filter({ hasText: t.passkeyError }).waitFor().catch(async error => {
      throw new Error(await page.locator('main').innerText(), { cause: error });
    });
    assert.equal(await rawRoot(page), undefined);
    await picture(page, locale, 'passkey-fallback');
  }
  await page.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await page.getByRole('button', { name: t.create, exact: true }).click();
  await skipFirstImport(page);
  assert.equal((await owner(page, { action: 'vault-status' })).value.kitSaved, false);
  assert.deepEqual(Object.keys((await rawRoot(page)).wrappers), ['passphrase']);
  cases++;
}

async function provePasskeyAction(page, action, { afterChallenge, substitute, invalid, replay = false } = {}) {
  const { value: { passkey } } = await owner(page, { action: 'vault-status' });
  const digest = createHash('sha256').update(JSON.stringify(action)).digest('hex');
  const { state, value: challenge } = await owner(page, { action: 'vault-passkey-challenge', digest,
    unlock: action.action === 'vault-passkey-unlock' });
  assert.equal(state, 'owner_ok');
  await afterChallenge?.();
  return page.evaluate(async ({ action, challenge, passkey, substitute, invalid, replay }) => {
    const id = Uint8Array.from(atob(passkey.id.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    const credential = await navigator.credentials.get({ publicKey: {
      challenge: new Uint8Array(challenge), rpId: passkey.rpId, userVerification: 'required', allowCredentials: [{ type: 'public-key', id }],
      extensions: { prf: { eval: { first: new Uint8Array(passkey.evaluation) } } },
    } });
    const { clientDataJSON, authenticatorData, signature } = credential.response;
    const prf = new Uint8Array(credential.getClientExtensionResults().prf.results.first);
    try {
      const proof = { id: credential.id, clientData: [...new Uint8Array(clientDataJSON)],
        authenticatorData: [...new Uint8Array(authenticatorData)], signature: [...new Uint8Array(signature)], prf: [...prf] };
      try {
        if (invalid === 'origin') {
          const data = JSON.parse(new TextDecoder().decode(clientDataJSON));
          proof.clientData = [...new TextEncoder().encode(JSON.stringify({ ...data, origin: 'https://bleib.dev' }))];
        }
        if (invalid === 'rp') proof.authenticatorData[0] ^= 1;
        if (invalid === 'prf') proof.prf.length = 0;
        const first = await window.bleibFixtureOwner({ ...(substitute ?? action), proof });
        if (!replay) return [first.state];
        const retryAt = (await chrome.storage.session.get('vaultProofThrottle')).vaultProofThrottle?.retryAt ?? 0;
        await new Promise(resolve => setTimeout(resolve, Math.max(0, retryAt - Date.now() + 25)));
        const repeated = await window.bleibFixtureOwner({ ...action, proof });
        return [first.state, repeated.state];
      } finally { proof.prf.fill(0); }
    } finally { prf.fill(0); }
  }, { action, challenge, passkey, substitute, invalid, replay });
}

async function passkeyChallengesAcrossWake(page, cdp) {
  const action = { action: 'vault-passkey-unlock' };
  const worker = await background(page.context());
  await command(page, { action: 'lock' });
  await cdp.send('ServiceWorker.enable');
  const started = Date.now();
  assert.deepEqual(await provePasskeyAction(page, action, { afterChallenge: async () => {
    await worker.evaluate(() => { globalThis.bleibPasskeyWakeProbe = true; });
    await cdp.send('ServiceWorker.stopAllWorkers');
  } }), ['owner_ok']);
  assert.equal(await worker.evaluate(() => globalThis.bleibPasskeyWakeProbe), undefined);
  assert.equal((await owner(page, { action: 'vault-status' })).value.unlocked, true);
  cases++;

  await command(page, { action: 'lock' });
  assert.deepEqual(await provePasskeyAction(page, action, { afterChallenge: () => page.evaluate(async started => {
    const { vaultPasskeyChallenges } = await chrome.storage.session.get('vaultPasskeyChallenges');
    const [ticket] = Object.values(vaultPasskeyChallenges);
    if (ticket.expires < started + 120_000 || ticket.expires > Date.now() + 120_000) throw new Error('Unexpected challenge lifetime');
    ticket.expires = Date.now() - 1;
    await chrome.storage.session.set({ vaultPasskeyChallenges });
  }, started) }), ['passkey_failed']);
  assert.deepEqual(await page.evaluate(() => chrome.storage.session.get('vaultPasskeyChallenges')), {});
  await waitForProofThrottle(page);
  cases++;

  assert.deepEqual(await provePasskeyAction(page, action, { afterChallenge: async () => {
    await command(page, { action: 'lock' });
    assert.deepEqual(await page.evaluate(() => chrome.storage.session.get('vaultPasskeyChallenges')), {});
  } }), ['passkey_failed']);
  assert.equal((await owner(page, { action: 'vault-status' })).value.unlocked, false);
  await waitForProofThrottle(page);
  await page.reload();
  await page.getByRole('button', { name: labels['en-US'].passkeyUnlock, exact: true }).click();
  await page.getByRole('navigation').waitFor();
  cases++;
}

async function waitForProofThrottle(page) {
  const retryAt = await page.evaluate(async () => (await chrome.storage.session.get('vaultProofThrottle')).vaultProofThrottle?.retryAt ?? 0);
  await delay(Math.max(0, retryAt - Date.now() + 25));
}

async function sensitivePasskeyApproval(page) {
  const browser = page.context();
  const original = 'I have asthma.';
  await command(page, { action: 'paste', provider: 'Claude', body: original });
  const proposal = (await command(page, { action: 'proposals', offset: 0 })).items.find(item => item.content === original);
  await command(page, { action: 'decide-proposal', id: proposal.id, choice: 'save', edit: {
    title: original, content: original, kind: 'health',
  } });
  const entry = (await command(page, { action: 'entries', offset: 0 })).items.find(item => item.title === original);
  await command(page, { action: 'edit', id: entry.id, version: entry.version, title: original, body: original,
    kind: 'health', sensitive: true, ownerOnly: false });
  const options = await browser.newPage();
  await options.goto(new URL('fixture-options.html', page.url()).href);
  await consent(options);
  const chat = await browser.newPage();
  await chat.goto(origin + fixturePaths.claude.chat);
  await chat.bringToFront();
  await chat.getByRole('textbox', { name: 'Message' }).focus();
  const [panel] = await Promise.all([browser.waitForEvent('page'), page.evaluate(async href => {
    const tab = (await chrome.tabs.query({})).find(item => item.url === href);
    return chrome.tabs.sendMessage(tab.id, { action: 'manual-fill', href }, { frameId: 0 });
  }, chat.url())]);
  await panel.getByLabel('What are you asking your AI?').fill('Asthma');
  await panel.getByRole('button', { name: 'Preview', exact: true }).click();
  await panel.getByRole('button', { name: 'Review in Your bleib', exact: true }).waitFor();
  const approval = (await command(page, { action: 'approvals', offset: 0 })).items.find(item => item.sensitiveKinds.includes('health'));
  const commandWithoutProof = { action: 'approve', id: approval.id, choice: 'once' };
  assert.equal((await owner(page, { action: 'owner', command: commandWithoutProof })).state, 'passkey_failed');
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 0);
  await waitForProofThrottle(page);

  await page.bringToFront();
  await page.locator('nav').getByRole('link', { name: 'Review', exact: true }).click();
  await page.locator('.review-split .split-list .memory-choice').first().click();
  await page.getByRole('button', { name: 'Review Request', exact: true }).click();
  const prompt = page.getByRole('alertdialog');
  assert.equal(await prompt.getByLabel('Passphrase', { exact: true }).count(), 0);
  await scan(page);
  await prompt.getByRole('button', { name: 'Allow Once', exact: true }).click();
  // Allow is one step: the alert closes by itself (journey C P1-14).
  await prompt.waitFor({ state: 'detached' });
  await panel.bringToFront();
  await panel.getByRole('button', { name: 'Check Again', exact: true }).click();
  const exact = await panel.locator('pre').textContent();
  assert.match(exact, /^About me: I have asthma/u);
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await chat.waitForFunction(text => window.events.some(event => event.value === text), exact);
  const [receipt] = (await command(page, { action: 'receipts', offset: 0 })).items;
  assert.equal(receipt.content, exact.split('\n')[0]);
  assert.equal((await command(page, { action: 'verify-receipts' })).count, 1);
  for (const tab of [panel, chat, options]) await tab.close();
  await page.bringToFront();
  cases++;
}

async function passkeyOwnerActions(flow) {
  const { page, cdp, device, files } = flow;
  await passkeyChallengesAcrossWake(page, cdp);
  await sensitivePasskeyApproval(page);
  await page.locator('nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByText('Backup and Recovery', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  const kit = 'Save…';
  await page.getByRole('button', { name: 'Save Recovery Kit…', exact: true }).click();
  assert.equal(await dialog.getByLabel('Passphrase', { exact: true }).count(), 0);
  const savedKit = await download(page, kit, join(root, 'passkey-recheck.txt'), dialog);
  assert.ok(savedKit.includes(files.identity));
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText('Recovery kit saved', { exact: true }).waitFor();
  // The one export route: Backup and Recovery → Export Readable Copy…, the Passwords-style alert.
  await page.getByRole('button', { name: 'Export Readable Copy…', exact: true }).click();
  const readable = page.getByRole('dialog', { name: 'Export a readable copy', exact: true });
  assert.equal(await readable.getByLabel('Passphrase', { exact: true }).count(), 0);
  await readable.getByLabel('Format', { exact: true }).selectOption('markdown');
  const markdown = await download(page, 'Export…', join(root, 'passkey-export.md'), readable);
  assert.match(markdown.toString(), /^# /u);
  await readable.waitFor({ state: 'detached' });
  await page.mouse.click(1, 1);
  cases += 2;

  const action = { action: 'owner-file', file: 'export-all', language: 'en' };
  for (const invalid of ['origin', 'rp', 'prf']) {
    assert.deepEqual(await provePasskeyAction(page, action, { invalid }), ['passkey_failed'], invalid);
    await page.evaluate(() => chrome.storage.session.remove('vaultProofThrottle'));
    cases++;
  }
  assert.deepEqual(await provePasskeyAction(page, action, {
    afterChallenge: () => cdp.send('ServiceWorker.stopAllWorkers'), replay: true,
  }), ['owner_ok', 'passkey_failed']);
  await waitForProofThrottle(page);
  assert.deepEqual(await provePasskeyAction(page, action, {
    substitute: { ...action, file: 'export-receipts' }, replay: true,
  }), ['passkey_failed', 'passkey_failed']);
  await waitForProofThrottle(page);
  await page.locator('nav').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.locator('[data-settings-link="unlockMethods"]').click();
  assert.equal(await page.getByRole('button', { name: 'Remove Passkey', exact: true }).count(), 0);
  assert.equal((await owner(page, { action: 'vault-remove-passkey' })).state, 'last_unlock_method');
  cases += 3;

  await page.getByRole('button', { name: 'Add a Passphrase', exact: true }).click();
  await dialog.getByLabel('New passphrase', { exact: true }).fill(phrase);
  // The primary waits for a matching Confirm, and a mismatch says so under it.
  assert.equal(await dialog.getByRole('button', { name: 'Add a Passphrase', exact: true }).isDisabled(), true);
  await dialog.getByLabel('Confirm', { exact: true }).fill(phrase + 'x');
  await dialog.getByText('The passphrases don’t match.', { exact: true }).waitFor();
  await dialog.getByLabel('Confirm', { exact: true }).fill(phrase);
  await dialog.getByRole('button', { name: 'Add a Passphrase', exact: true }).click();
  await dialog.getByRole('button', { name: 'Passphrase added', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  // How your bleib opens lists each method once; both now say In use.
  await page.locator('[data-settings-pane="unlockMethods"]').getByText('In use', { exact: true }).nth(1).waitFor();
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlock(page);
  await page.locator('nav').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.locator('[data-settings-link="unlockMethods"]').click();
  await page.locator('.settings-form').getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Remove Passphrase', exact: true }).click();
  await dialog.getByRole('button', { name: 'Remove Passphrase', exact: true }).click();
  await dialog.getByRole('button', { name: 'Passphrase removed', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-settings-pane="unlockMethods"] .group-rows li').first()
    .getByText('Passkey', { exact: true }).waitFor();
  cases += 2;

  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: device });
  assert.equal((await owner(page, { action: 'vault-recovery-unlock', kit: 'synthetic wrong kit' })).state, 'recovery_kit_format');
  assert.equal((await owner(page, { action: 'vault-recovery-unlock', kit: await readFile(files.kit, 'utf8') })).state, 'try_later');
  await waitForProofThrottle(page);
  cases++;
  const { openKit, chooseKit } = labels['en-US'];
  const recovery = page.getByRole('region', { name: openKit });
  await page.locator('.lock-card .menu-trigger').click();
  await page.getByRole('menuitem', { name: openKit, exact: true }).click();
  await chooseFile(recovery.getByRole('button', { name: chooseKit, exact: true }), files.kit);
  await recovery.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.locator('nav').getByRole('link', { name: 'Settings', exact: true }).and(page.locator('[aria-current=page]')).waitFor();
  assert.equal((await owner(page, { action: 'vault-status' })).value.viaRecovery, true);
  await authenticator(page, cdp);
  await page.getByRole('button', { name: 'Replace Passkey', exact: true }).click();
  assert.equal(await dialog.locator('input[type=file]:visible').count(), 0);
  await chooseFile(dialog.getByRole('button', { name: chooseKit, exact: true }), files.kit);
  assert.equal(await dialog.getByRole('status').innerText(), basename(files.kit));
  await dialog.getByRole('button', { name: 'Replace Passkey', exact: true }).click();
  await dialog.getByRole('heading', { name: 'Passkey ready.', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByRole('button', { name: 'Unlock with Passkey', exact: true }).click();
  await page.getByRole('navigation').waitFor();
  assert.equal((await owner(page, { action: 'vault-status' })).value.viaRecovery, false);
  cases += 2;

  const recipient = (await rawRoot(page)).recipient;
  await page.getByRole('button', { name: 'Back to Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Everything', exact: true }).click();
  const erase = page.getByRole('alertdialog');
  // LOOPFIX 8: the passkey alone confirms it, and bleib starts over at Create, not at a lock screen for an empty bleib.
  assert.equal(await erase.getByLabel('Type DELETE EVERYTHING', { exact: true }).count(), 0);
  await erase.getByRole('button', { name: 'Delete Everything', exact: true }).click();
  await page.getByRole('button', { name: 'Continue with Passkey', exact: true }).waitFor({ timeout: 15_000 });
  assert.notEqual((await rawRoot(page))?.recipient, recipient);
  const reset = (await owner(page, { action: 'vault-status' })).value;
  assert.equal(reset.phase, 'new');
  cases++;
}

async function unlock(page) {
  const field = page.getByLabel('Passphrase', { exact: true });
  const alternatives = page.locator('.lock-card .menu-trigger');
  await field.or(alternatives).first().waitFor();
  if (!await field.isVisible()) {
    await alternatives.press('Enter');
    await page.getByRole('menuitem', { name: 'Passphrase', exact: true }).click();
  }
  await field.fill(phrase);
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

async function putRoot(page, record) {
  return page.evaluate(async ({ record, binary }) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-vault');
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    try {
      record.checkpoint = Uint8Array.from(binary.checkpoint);
      for (const [name, data] of Object.entries(binary.wrappers)) {
        const wrapper = name === 'passphrase' ? record.wrappers.passphrase : record.wrappers.passkey.envelope;
        for (const [key, bytes] of Object.entries(data)) wrapper[key] = Uint8Array.from(bytes);
      }
      await new Promise((resolve, reject) => {
        const tx = db.transaction('vault', 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        tx.objectStore('vault').put(record, 'root');
      });
    } finally { db.close(); }
  }, { record, binary: { checkpoint: [...record.checkpoint], wrappers: Object.fromEntries(
    Object.entries(record.wrappers).map(([name, value]) => [name, Object.fromEntries(
      ['salt', 'iv', 'ciphertext'].map(key => [key, [...(value.envelope ?? value)[key]]]))])) } });
}

async function rejectOldRoot(page, locale) {
  const original = await rawRoot(page);
  const { passphrase, ...wrappers } = original.wrappers;
  const old = [
    { ...original, version: 2 },
    { ...original, recipient: files.classicalRecipient },
    { ...original, wrappers: { ...wrappers, passphrase: { ...passphrase, version: 2, ciphertext: new Uint8Array(90) } } },
  ];
  try {
    for (const record of old) {
      await putRoot(page, record);
      assert.equal((await owner(page, { action: 'vault-status' })).state, 'wallet_format');
      assert.equal((await owner(page, { action: 'vault-create', passphrase: phrase })).state, 'wallet_format');
      assert.deepEqual(await rawRoot(page), record);
      cases++;
    }
    await page.reload();
    await page.getByText(locale === 'de-DE'
      ? 'Es wurde mit einer älteren Version von bleib erstellt.'
      : 'It was made by an older version of bleib.', { exact: true }).waitFor();
    assert.equal(await page.locator('input[type=password]').count(), 0);
    await picture(page, locale, 'wallet-format-rejected');
  } finally { await putRoot(page, original); }
}

async function protectTicket(browser) {
  const page = await browser.newPage();
  await page.goto(new URL('owner.html', (await background(browser)).url()).href);
  await page.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
  assert.equal((await owner(page, { action: 'vault-create', passphrase: phrase })).state, 'owner_ok');
  const { value: { kit, protectTicket } } = await owner(page, { action: 'vault-recovery-kit', passphrase: phrase, protect: true });
  // The Protect sheet's one-time ticket opens exactly one backup without a second proof, and never another.
  assert.notEqual((await owner(page, { action: 'owner-file', file: 'export-all', language: 'en', protectTicket })).state, 'owner_ok');
  const { value: { kit: again, protectTicket: fresh } } = await owner(page, { action: 'vault-recovery-kit', passphrase: phrase, protect: true });
  assert.equal(again, kit);
  assert.equal((await owner(page, { action: 'owner-file', file: 'backup', language: 'en', protectTicket: fresh })).state, 'owner_ok');
  assert.notEqual((await owner(page, { action: 'owner-file', file: 'backup', language: 'en', protectTicket: fresh })).state, 'owner_ok');
  cases++;
}

async function deferredProtection(browser, reason) {
  await browser.addInitScript(() => { globalThis.showDirectoryPicker = undefined; });
  const page = await browser.newPage();
  const url = new URL((await background(browser)).url());
  await page.goto(new URL('owner.html', url).href);
  await page.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
  assert.equal((await owner(page, { action: 'vault-create', passphrase: phrase })).state, 'owner_ok');
  await page.reload();
  await page.getByRole('navigation').waitFor();
  const notice = scope => owner(scope, { action: 'needs-protection' });
  assert.equal((await notice(page)).state, 'quiet');
  if (reason === 'import') {
    const result = await command(page, { action: 'import-provider-export', provider: 'ChatGPT',
      entries: [{ content: 'I prefer window seats.', source: 'memory' }] });
    assert.equal(result.kept, 1);
  } else if (reason === 'private') {
    await command(page, { action: 'new-memory', kind: 'health', sensitive: true, body: 'I have asthma.' });
  } else {
    for (const [index, body] of ['I prefer aisle seats.', 'I am vegetarian.', 'I prefer window seats.'].entries()) {
      await command(page, { action: 'new-memory', kind: 'preferences', sensitive: false, body });
      if (index < 2) assert.equal((await notice(page)).state, 'quiet');
    }
  }
  assert.deepEqual(await notice(page), { state: 'tip', value: 'passphrase' });
  // Asking never uses the offer up (loop 2 P1-4, chrome-journey p4); the window records it once its tip is on screen,
  // which the open library may already have done.
  assert.match((await owner(page, { action: 'protection-shown' })).state, /^(?:updated|quiet)$/u);
  assert.equal((await notice(page)).state, 'quiet');
  cases++;
  if (reason !== 'third') return;

  const popup = await browser.newPage();
  await popup.goto(new URL('popup.html', url).href);
  const popupNotice = () => popup.evaluate(() => chrome.runtime.sendMessage({ action: 'needs-protection' }));
  const clock = (noticeDays, popupDays) => page.evaluate(async ({ noticeDays, popupDays }) => {
    const { vaultRecovery } = await chrome.storage.local.get('vaultRecovery');
    const before = days => Date.now() - days * 86400_000;
    await chrome.storage.local.set({ vaultRecovery: {
      ...vaultRecovery, protectionNotice: before(noticeDays),
      protectionPopup: popupDays === null ? undefined : before(popupDays),
    } });
  }, { noticeDays, popupDays });
  assert.equal((await popupNotice()).state, 'quiet');
  await clock(2, null);
  assert.equal((await popupNotice()).state, 'quiet');
  await clock(7.1, null);
  assert.equal((await popupNotice()).state, 'tip');
  await clock(2, 6);
  assert.equal((await popupNotice()).state, 'quiet');
  await popup.close();
  await page.bringToFront();
  cases++;

  await page.locator('[data-owner-route="settings"]').click();
  await page.locator('[data-settings-link="backup"]').click();
  await page.getByRole('button', { name: 'Set Up Protection', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Protect your bleib' });
  const input = sheet.getByLabel('Passphrase', { exact: true });
  await input.fill(phrase);
  await picture(page, 'en-US', 'protection-kit');
  await download(page, 'Save Recovery Kit', join(root, 'protection-kit.txt'), sheet);
  await sheet.getByText('Recovery kit saved', { exact: true }).first().waitFor();
  // The kit's proof covers the backup step, so the sheet asks for the passphrase once. The finished button shows the
  // same words a moment before the sheet moves on, so this waits for the step rather than reading the count at once.
  await input.waitFor({ state: 'detached', timeout: 5000 });
  const bytes = await download(page, 'Create Encrypted Backup', join(root, 'protection-backup.age'), sheet);
  age.requireHybridAgeHeader(bytes);
  await sheet.getByRole('heading', { name: 'Backed up.', exact: true }).waitFor();
  await picture(page, 'en-US', 'protection-completed');
  await page.keyboard.press('Escape');
  const status = (await owner(page, { action: 'vault-status' })).value;
  assert.equal(status.kitSaved, true);
  assert.ok(status.backupAt > 0);
  await clock(8, 8);
  assert.equal((await notice(page)).state, 'quiet');
  cases++;
}

async function browserArchive(page, identity, receipt, run) {
  await page.locator('nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByText('Backup and Recovery', { exact: true }).click();
  const full = join(root, 'browser.age');
  // warmVault enrolled a passkey. Back Up Now asks for it before the download without opening a passphrase sheet.
  const bytes = await download(page, 'Back Up Now', full);
  age.requireHybridAgeHeader(bytes);
  await page.getByText(/^Last verified /u).waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  await settingsRecoveryKit(page, identity);
  await page.getByRole('button', { name: 'Export Readable Copy…', exact: true }).click();
  const readable = page.getByRole('dialog', { name: 'Export a readable copy', exact: true });
  await readable.getByRole('button', { name: 'Use a Passphrase Instead', exact: true }).click();
  await readable.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await readable.getByLabel('Format', { exact: true }).selectOption('markdown');
  const plaintext = await download(page, 'Export…', join(root, 'export.md'), readable);
  assert.match(plaintext.toString(), /aisle seats/i);
  await readable.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  cases++;
  const { Store } = await import('../../wallet/dist/store.js');
  const desktop = join(root, 'desktop-restore-' + run);
  await mkdir(desktop, { mode: 0o700 });
  await Store.restoreBackup(desktop, identity, phrase, await readFile(full));
  const store = await Store.unlock(desktop, phrase);
  try {
    assert.equal((await store.verifyReceipts()).head, receipt.hash);
    assert.equal(store.entries.size, 2);
    const desktopArchive = join(root, 'desktop.age');
    await writeFile(desktopArchive, await store.backup());
    cases++;
    return desktopArchive;
  } finally { store.close(); }
}

async function settingsRecoveryKit(page, identity) {
  const title = 'Save…';
  await page.getByRole('button', { name: 'Save Recovery Kit…', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Use a Passphrase Instead', exact: true }).click();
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
  assert.equal(age.parseRecoveryKit(await readFile(kit, 'utf8')), identity);
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText('Recovery kit saved', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.downloads.search({})), []);
  await scan(page);
  cases++;
}

async function restore(page, kit, backup, locale = 'de-DE', entries = 2) {
  const t = labels[locale];
  await openSetupOption(page, t, t.restore);
  const phraseOption = page.getByRole('button', { name: t.fallback, exact: true });
  if (await phraseOption.isVisible()) await phraseOption.click();
  await chooseFile(page.getByRole('button', { name: t.chooseBackup, exact: true }), backup);
  await chooseFile(page.getByRole('button', { name: t.chooseKit, exact: true }), kit);
  await page.locator('.restore-form').getByLabel('Passphrase', { exact: true }).fill(phrase);
  await page.getByRole('button', { name: t.restore, exact: true }).click();
  await page.getByRole('navigation').waitFor();
  assert.equal((await command(page, { action: 'entries' })).items.length, entries);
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
  // Give Chromium time to reclaim the closed document's allocations before sampling.
  await delay(7500);
  const samples = [];
  for (let count = 0; count < 3; count++) {
    samples.push(await pss(browser));
    await delay(200);
  }
  return median(samples);
}

const median = samples => [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];

async function calibrateKdf() {
  // The artificial main-thread WASM benchmark must not share the extension renderer.
  const browser = await launch(join(root, 'kdf-calibration'), 'en-US', false);
  try { return await timeKdf(await throttle(browser, await browser.newPage())); }
  finally { await browser.close(); }
}

async function warmVault(browser, run) {
  const versions = {};
  const worker = await background(browser);
  const page = await browser.newPage();
  const cdp = await throttle(browser, page);
  const open = performance.now();
  await page.goto(new URL('owner.html', worker.url()).href);
  await page.getByRole('button', { name: /^(Create Your bleib|Continue with Passkey)$/u }).waitFor();
  const first = performance.now() - open;
  assert.ok(first < 3000, `First run took ${first} ms to become usable`);
  const firstRun = await onboard(page, 'en-US');
  const receipt = await lowEndCard(browser, page, values => Object.assign(versions, values));
  const measured = { firstRun, receipt, firstRunMilliseconds: first, ...versions };
  if (budgetOnly) {
    assert.equal(await page.evaluate(() => localStorage.getItem('bleib-smarter-suggestions')), null);
    assert.equal(page.workers().some(worker => worker.url().endsWith('/picker-worker.js')), false);
    return measured;
  }
  await passkey(page, cdp);
  await workerLifecycle(page, cdp);
  await throttleAcrossWake(page, cdp);
  const desktopArchive = await browserArchive(page, firstRun.identity, receipt, run);
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get()), {});
  assert.equal(await page.evaluate(async () => 'vaultUnlock' in await chrome.storage.local.get()), false);
  return { ...measured, desktopArchive };
}

async function plainMemory(run) {
  const browser = await launch(join(root, 'baseline-' + run), 'en-US', false);
  try {
    const plainTab = await browser.newPage();
    await plainTab.goto(origin + '/claude/new');
    await plainTab.getByRole('textbox', { name: 'Message' }).pressSequentially('Plan a weekend in Lisbon');
    return await idleMemory(browser);
  } finally { await browser.close(); }
}

async function hybridFormats(locale) {
  const language = locale === 'de-DE' ? 'de' : 'en';
  context = await launch(join(root, 'hybrid-source-' + locale), locale);
  const source = await context.newPage();
  await source.goto(new URL('owner.html', (await background(context)).url()).href);
  const downloaded = await onboard(source, locale, true);
  await command(source, { action: 'new-memory', body: 'I prefer aisle seats.', kind: 'preferences', sensitive: false });
  const original = await rawRoot(source);
  assert.equal(original.version, 3);
  assert.equal(original.wrappers.passphrase.version, 4);
  assert.equal(original.wrappers.passphrase.ciphertext.length, 93);
  assert.equal(await age.identityToRecipient(downloaded.identity), original.recipient);
  cases++;
  const backup = await owner(source, { action: 'owner-file', file: 'backup', passphrase: phrase, language });
  assert.equal(backup.state, 'owner_ok');
  const bytes = Buffer.from(backup.value.data, 'base64');
  age.requireHybridAgeHeader(bytes);
  const path = join(root, 'hybrid-source-' + locale + '.age');
  await writeFile(path, bytes);
  await rejectOldRoot(source, locale);
  await context.close();

  context = await launch(join(root, 'hybrid-destination-' + locale), locale);
  const fresh = await context.newPage();
  await fresh.goto(new URL('owner.html', (await background(context)).url()).href);
  const restoreInput = { action: 'owner-restore', passphrase: phrase };
  const kitText = await readFile(downloaded.kit, 'utf8');
  for (const fixture of [files.classicalBackup, files.mixedBackup]) {
    const reply = await owner(fresh, { ...restoreInput, kit: kitText, backup: fixture.buffer.toString('base64') });
    assert.equal(reply.state, 'backup_format');
    cases++;
  }
  assert.equal((await owner(fresh, { ...restoreInput, kit: files.classicalKit.buffer.toString('utf8'),
    backup: backup.value.data })).state, 'recovery_kit_format');
  assert.equal(await rawRoot(fresh), undefined);
  cases++;
  await restore(fresh, downloaded.kit, path, locale, 1);
  assert.equal((await rawRoot(fresh)).recipient, original.recipient);
  await command(fresh, { action: 'lock' });
  assert.equal((await owner(fresh, { action: 'vault-recovery-unlock', kit: kitText })).state, 'owner_ok');
  cases++;
  await command(fresh, { action: 'delete-all', confirmation: language === 'de' ? 'ALLES LÖSCHEN' : 'DELETE EVERYTHING', passphrase: phrase });
  const rotated = await rawRoot(fresh);
  assert.ok(age.isHybridRecipient(rotated.recipient));
  assert.notEqual(rotated.recipient, original.recipient);
  await command(fresh, { action: 'unlock', passphrase: phrase });
  assert.equal((await command(fresh, { action: 'entries' })).items.length, 0);
  cases++;
  await context.close();
}

async function verify() {
  await mkdir(artifacts, { recursive: true });
  execFileSync('npm', ['run', 'build'], { cwd: resolve(dir, '../wallet'), stdio: 'inherit' });
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: suite }, stdio: 'inherit' });
  age = await import('../../wallet/dist/age.js');
  files = await makeFormatFixtures();
  if (!budgetOnly) for (const locale of Object.keys(labels)) await hybridFormats(locale);
  if (hybridOnly) {
    for (const locale of Object.keys(labels)) {
      context = await launch(join(root, 'hybrid-passkey-' + locale), locale);
      await passkeyFirst(context, locale);
      await context.close();
    }
    console.log(JSON.stringify({ cases, scans, desktopDesignChecks: desktopChecksPassed() }, null, 2));
    return;
  }
  const argon2id4xMilliseconds = await calibrateKdf();
  if (!budgetOnly) {
    context = await launch(join(root, 'layout-audit'));
    await warmVault(context, 'audit');
    await context.close();
  }

  // Keep DevTools screenshots and axe's injected scripts out of the measured renderer.
  // Each fresh browser below still runs the same setup, chat, proof and backup checks.
  auditLayout = false;
  const runs = [];
  for (let run = 1; run <= 3; run++) {
    const profile = join(root, 'chromium-' + run);
    context = await launch(profile);
    const chromium = context.browser().version();
    const result = await warmVault(context, run);
    const active = await idleMemory(context);
    assert.ok(context.serviceWorkers().some(worker => worker.url().endsWith('/background.js')), 'Budget sample needs the active extension worker');
    const suspended = await idleMemory(context, true);
    await context.close();
    const baseline = await plainMemory(run);
    const sample = { activeMiB: active - baseline, suspendedMiB: suspended - baseline, suspended, baseline,
      firstRunMilliseconds: result.firstRunMilliseconds, cardMilliseconds: result.cardMilliseconds };
    runs.push({ profile, result, chromium, sample });
    console.log(JSON.stringify({ memoryRun: run, ...sample }));
  }
  auditLayout = true;
  const { profile, chromium, result: { firstRun, desktopArchive, receipt } } = runs.at(-1);
  const samples = runs.map(run => run.sample);
  const beforeSuspensionMiB = median(samples.map(run => run.activeMiB));
  const memory = median(samples.map(run => run.suspendedMiB));
  const metrics = { chromium, firstRunMilliseconds: median(samples.map(run => run.firstRunMilliseconds)),
    cardMilliseconds: median(samples.map(run => run.cardMilliseconds)), argon2id4xMilliseconds, beforeSuspensionMiB,
    idleExtensionMiB: memory, idleBrowserMiB: median(samples.map(run => run.suspended)),
    idleBaselineMiB: median(samples.map(run => run.baseline)), samples };
  await writeFile(join(artifacts, 'memory-budget.json'), JSON.stringify(metrics, null, 2) + '\n');
  const idleBudgetMiB = 150;
  assert.ok(beforeSuspensionMiB < idleBudgetMiB,
    `Median idle memory with the service worker running increased by ${beforeSuspensionMiB} MiB`);
  assert.ok(memory < idleBudgetMiB, `Idle memory increased by ${memory} MiB`);
  if (budgetOnly) {
    console.log(JSON.stringify({ ...metrics, cases }, null, 2));
    return;
  }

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
  const restored = (await command(fresh, { action: 'receipts', offset: 0 })).items;
  assert.equal(restored.find(item => item.receipt_id === receipt.receipt_id).insertion, 'unconfirmed');
  assert.equal(restored.some(item => ['unsent', 'sent'].includes(item.insertion)), true);
  await command(fresh, { action: 'delete-all', confirmation: 'ALLES LÖSCHEN', passphrase: phrase });
  assert.equal((await owner(fresh, { action: 'vault-status' })).value.phase, 'ready');
  await unlock(fresh);
  assert.equal((await command(fresh, { action: 'verify-receipts' })).count, 0);
  cases++;
  await context.close();

  context = await launch(join(root, 'german-first-run'), 'de-DE');
  const german = await context.newPage();
  await german.goto(new URL('owner.html', (await background(context)).url()).href);
  await onboard(german, 'de-DE');
  await context.close();

  const testingProfiles = [
    ['en-US', 'protection-import', browser => deferredProtection(browser, 'import')],
    ['en-US', 'protection-private', browser => deferredProtection(browser, 'private')],
    ['en-US', 'protection-third', browser => deferredProtection(browser, 'third')],
    ['en-US', 'protect-ticket', protectTicket],
    ['en-US', 'passkey-first-en', async browser => passkeyOwnerActions(await passkeyFirst(browser, 'en-US'))],
    ['de-DE', 'passkey-first-de', browser => passkeyFirst(browser, 'de-DE')],
    ['en-US', 'passkey-no-prf', browser => passkeyFallback(browser, 'en-US')],
    ['de-DE', 'passkey-cancelled', browser => passkeyFallback(browser, 'de-DE', true)],
  ];
  for (const [locale, name, run] of testingProfiles) {
    context = await launch(join(root, name), locale);
    await run(context);
    await context.close();
  }

  console.log(JSON.stringify({ ...metrics, cases, scans, desktopDesignChecks: desktopChecksPassed() }, null, 2));
}

try {
  await verify();
} finally {
  await context?.close();
  host.closeAllConnections();
  await new Promise(done => host.close(done));
  await rm(root, { recursive: true, force: true });
  await rm(unpacked, { recursive: true, force: true });
}
