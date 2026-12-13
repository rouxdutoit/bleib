import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { attachPopup, brandedChrome } from './chrome-session.mjs';
import { skipFirstImport } from './first-import.mjs';
import { virtualManager } from './passkey-site.mjs';

async function exercise(mode) {
  const browser = await brandedChrome('en-US', mode === 'manager' ? 'dark' : 'light');
  const { context } = browser;
  try {
    context.setDefaultTimeout(12_000);
    await context.route(/^https?:/u, route => route.abort());
    const hosted = mode === 'native' || mode === 'manager';
    const manager = hosted && await virtualManager(context, { native: mode === 'native' });
    let count = 0;
    context.on('request', request => {
      if (request.url() === 'https://bleib.dev/key/') count++;
    });
    if (mode === 'manager') {
      // Intercept the first two attempts before the virtual manager runs.
      let attempt = 0;
      await context.exposeBinding('attempt', () => ++attempt);
      await context.addInitScript(() => {
        if (location.origin !== 'https://bleib.dev') return;
        const create = navigator.credentials.create.bind(navigator.credentials);
        navigator.credentials.create = async options => {
          const n = await window.attempt();
          if (n === 1) throw new DOMException('Cancelled', 'NotAllowedError');
          const credential = await create(options);
          if (n === 2) Object.defineProperty(credential, 'getClientExtensionResults', { value: () => ({}) });
          return credential;
        };
      });
    }
    const id = await browser.install(resolve('dist/chrome'));
    const setup = 'chrome-extension://' + id + '/owner.html';
    const page = context.pages().find(item => item.url() === setup) ?? await context.waitForEvent('page');
    await page.waitForURL(setup);
    const create = page.getByRole('button', { name: 'Continue with Passkey' });
    await create.waitFor();
    if (mode === 'withheld') {
      // Model the extension seeing a withdrawn grant. The test browser itself
      // still has the grant so the local authenticator can exercise this RP.
      await page.evaluate(() => {
        const contains = chrome.permissions.contains.bind(chrome.permissions);
        chrome.permissions.contains = grant => grant.origins?.includes('https://bleib.dev/*') ? Promise.resolve(false) : contains(grant);
        chrome.permissions.request = async () => false;
      });
    }
    if (!hosted) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('WebAuthn.enable');
      await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
        protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'usb', hasResidentKey: true,
        hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true,
      } });
    }
    const closed = () => assert.equal(context.pages().some(item => item.url().startsWith('https://bleib.dev/key/')), false);
    await create.click();
    if (mode === 'manager') {
      const retry = page.getByRole('button', { name: 'Try Again' });
      await retry.waitFor();
      closed();
      await retry.click();
      await page.getByText('This passkey doesn’t support the encryption bleib needs.').waitFor();
      closed();
      await page.getByRole('button', { name: 'Other Options' }).click();
      await page.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).waitFor();
      await page.keyboard.press('Escape');
      await retry.click();
    }
    await skipFirstImport(page);
    closed();
    if (mode !== 'native') {
      await page.locator('.toolbar-lock').click();
      await page.getByRole('button', { name: 'Unlock with Passkey' }).click();
      await page.locator('.owner-nav').waitFor();
      closed();
    }
    if (mode === 'manager') {
      // A settings step-up and the native toolbar popup have different callers.
      await page.locator('.owner-nav').getByRole('link', { name: 'Settings', exact: true }).click();
      await page.locator('[data-settings-link="unlockMethods"]').click();
      const add = 'Add a Passphrase';
      await page.getByRole('button', { name: add, exact: true }).click();
      const dialog = page.getByRole('dialog');
      for (const name of ['New passphrase', 'Confirm']) {
        await dialog.getByLabel(name, { exact: true }).fill('offline synthetic manager fixture phrase');
      }
      await dialog.getByRole('button', { name: add, exact: true }).click();
      await dialog.getByRole('button', { name: 'Passphrase added', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.locator('.toolbar-lock').click();
      await page.getByRole('button', { name: 'Unlock with Passkey' }).waitFor();
      const worker = context.serviceWorkers().find(item => item.url().startsWith('chrome-extension://' + id));
      await worker.evaluate(() => chrome.action.openPopup());
      const popup = await attachPopup(browser.protocol, 'chrome-extension://' + id + '/popup.html');
      const { result } = await popup('Runtime.evaluate', { expression: `(async () => {
        while (!document.querySelector('.lock-card button.primary')) await new Promise(resolve => setTimeout(resolve, 20));
        const box = document.querySelector('.lock-card button.primary').getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      })()`, awaitPromise: true, returnByValue: true });
      for (const type of ['mousePressed', 'mouseReleased']) {
        await popup('Input.dispatchMouseEvent', { type, ...result.value, button: 'left', clickCount: 1 });
      }
      const unlocked = () => page.evaluate(async () => (await chrome.runtime.sendMessage({ action: 'vault-status' })).value.unlocked);
      for (let i = 0; i < 100 && !await unlocked(); i++) await page.waitForTimeout(60);
      assert.equal(await unlocked(), true);
      closed();
    }
    if (hosted) {
      assert.deepEqual(manager.calls.map(call => call.operation), mode === 'native' ? ['create'] : ['create', 'create', 'get', 'get', 'get']);
      assert.equal(count, mode === 'native' ? 1 : 6);
      assert.ok(manager.calls.every(call => !call.hints && call.prf === 32 && (call.rp?.id ?? call.rpId) === 'bleib.dev'));
      assert.equal(manager.calls[0].output, 32);
      assert.ok(manager.calls.every(call => call.centred && call.empty));
    } else assert.equal(count, mode === 'offline' ? 2 : 0);
    console.log(mode, 'passed', context.browser().version());
  } finally { await browser.close(); }
}

for (const mode of ['native', 'manager', 'offline', 'withheld']) await exercise(mode);
