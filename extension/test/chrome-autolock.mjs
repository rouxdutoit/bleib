// Lock Automatically in Google Chrome with the service worker stopped (loop 4 security P1-1): after unlocking and
// choosing After 1 Minute, every bleib page closes and the worker is stopped, so nothing messages it again. Once the
// deadline has passed, a plain extension document (one that runs no bleib script) finds no key in storage.session:
// the deadline alarm woke the worker and it locked on its own.
// node test/chrome-autolock.mjs (chrome.mjs runs it in the gate).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { skipFirstImport } from './first-import.mjs';

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(100);
  } while (performance.now() < expires);
  throw new Error(message);
}

const sessionState = () => chrome.storage.session.get().then(stored => ({
  unlocked: Boolean(stored.vaultUnlock), identity: /AGE-SECRET-KEY-PQ-1/u.test(JSON.stringify(stored)),
  expires: stored.vaultUnlock?.expires, idle: stored.vaultIdle?.expires, now: Date.now(),
}));

export async function checkAutoLock(path) {
  const browser = await brandedChrome();
  try {
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    const owner = await waitFor(() => browser.context.pages().find(item => item.url() === base + '/owner.html'), 'Setup did not open');
    await owner.waitForLoadState();
    const cdp = await browser.context.newCDPSession(owner);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'usb',
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } });
    await owner.getByRole('button', { name: 'Continue with Passkey', exact: true }).click({ timeout: 15_000 });
    await skipFirstImport(owner);
    const settings = await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'lock-settings-change', settings: { after: '1', withDevice: true } }));
    assert.equal(settings?.value?.after, '1', `After 1 Minute was not accepted: ${JSON.stringify(settings)}`);
    const before = await owner.evaluate(sessionState);
    assert.ok(before.unlocked && before.identity, 'bleib is unlocked before the deadline');
    assert.ok(before.expires - before.now <= 60_000 && before.expires - before.now > 50_000, `the deadline is a minute away: ${JSON.stringify(before)}`);
    const alarm = await owner.evaluate(() => chrome.alarms?.get('vault-lock') ?? 'no alarms API');
    assert.ok(Math.abs(alarm?.scheduledTime - before.expires) < 1000, `the lock alarm sits at the deadline: ${JSON.stringify(alarm)}`);

    // Nothing of bleib's stays open, and the worker stops, as Chrome stops it after half a minute of quiet.
    for (const page of browser.context.pages()) if (page.url().startsWith(base)) await page.close();
    const workers = async () => (await browser.protocol.send('Target.getTargets')).targetInfos
      .filter(target => target.type === 'service_worker' && target.url === base + '/background.js');
    for (const worker of await workers()) await browser.protocol.send('Target.closeTarget', { targetId: worker.targetId });
    await waitFor(async () => (await workers()).length === 0, 'the service worker did not stop');

    await delay(Math.max(0, before.expires - Date.now()) + 15_000);
    const probe = await browser.context.newPage();
    await probe.goto(base + '/manifest.json');
    const after = await waitFor(async () => {
      const state = await probe.evaluate(sessionState);
      return !state.unlocked && state;
    }, 'the key is still in storage.session after the deadline', 30_000).catch(async error => {
      throw new Error(`${error.message}: ${JSON.stringify(await probe.evaluate(sessionState))}`);
    });
    assert.equal(after.identity, false, 'no age identity is left anywhere in storage.session');
    assert.equal(after.idle, undefined, 'the idle deadline went with the key');
    assert.equal(await probe.evaluate(() => chrome.alarms.get('vault-lock').then(Boolean)), false, 'no lock alarm is left over');
  } finally { await browser.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  await checkAutoLock(resolve(dir, 'dist/chrome'));
  console.log(JSON.stringify({ autoLock: 'green' }));
}
