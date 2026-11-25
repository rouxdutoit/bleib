import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { attachPopup, brandedChrome } from './chrome-session.mjs';
import { checkPopup, popupMetrics } from './popup-design.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/phase07/aq/chrome'));
const passkey = ['Continue with passkey', 'Mit Passkey fortfahren'];
const backup = ['Save Backup', 'Sicherung speichern'];

export async function waitFor(read, message, timeout = 6000) {
  const expires = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(30);
  } while (performance.now() < expires);
  throw new Error(message);
}

async function nativePopup(browser, worker, base, name) {
  await worker.evaluate(() => chrome.action.openPopup());
  const command = await attachPopup(browser.protocol, base + '/popup.html');
  const read = async expression => (await command('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true,
  })).result.value;
  await waitFor(() => read('Boolean(document.querySelector("h1"))'), 'Popup heading');
  const metrics = await waitFor(async () => {
    const box = await read('(' + popupMetrics.toString() + ')()');
    return box?.viewport === box?.width && box;
  }, 'Native popup did not settle');
  checkPopup(metrics, true);
  const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(resolve(output, name + '.png'), Buffer.from(screenshot.data, 'base64'));
  return { metrics, read };
}

execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
await mkdir(output, { recursive: true });
for (const [i, locale] of ['en-US', 'de-DE'].entries()) for (const color of ['light', 'dark']) {
  const browser = await brandedChrome(locale, color);
  try {
    const version = await browser.protocol.send('Browser.getVersion');
    assert.match(version.product, /^Chrome\//u);
    const id = await browser.install(resolve(dir, 'dist/chrome'));
    const base = 'chrome-extension://' + id;
    const owner = await waitFor(() => browser.context.pages().find(page => page.url() === base + '/owner.html'), 'Setup tab did not open after installation');
    const worker = browser.context.serviceWorkers()[0] ?? await browser.context.waitForEvent('serviceworker');
    await owner.waitForLoadState();
    const prefix = locale + '-' + color;
    const opened = await nativePopup(browser, worker, base, prefix + '-popup-setup');
    assert.equal(await opened.read('document.documentElement.lang'), i ? 'de' : 'en');
    assert.ok(await opened.read(`Array.from(document.querySelectorAll('button')).some(item => /Set up bleib|bleib einrichten/u.test(item.textContent))`));
    await opened.read('window.close()');
    await owner.bringToFront();
    const cdp = await browser.context.newCDPSession(owner);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1',
      transport: 'usb', hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
      hasHmacSecret: true, automaticPresenceSimulation: true } });
    const create = owner.getByRole('button', { name: passkey[i], exact: true });
    if (!await create.isVisible()) await owner.reload();
    await create.click({ timeout: 10000 });
    await owner.getByRole('button', { name: backup[i], exact: true }).waitFor({ timeout: 12000 });
    await owner.screenshot({ path: resolve(output, prefix + '-passkey.png') });
    console.log(JSON.stringify({ browser: version.product, locale, color, popup: opened.metrics, install: true, passkey: true }));
  } finally { await browser.close(); }
}
