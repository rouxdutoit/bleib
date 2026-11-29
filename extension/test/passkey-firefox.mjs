import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFile, cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { launchFirefox } from './firefox.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const temp = await mkdtemp(join(tmpdir(), 'bleib-firefox-passkey-'));
const hash = text => createHash('sha256').update(text).digest('hex');
const elements = {
  create: ['css selector', '.setup-actions .primary'],
  skip: ['xpath', '//button[normalize-space()="Not Now"]'],
  lock: ['css selector', '.toolbar-lock'],
  unlock: ['css selector', '.lock-card button.primary'],
};

async function readStage(driver, wanted) {
  for (let attempt = 0; attempt < 100; attempt++) {
    for (const handle of await driver.call('WebDriver:GetWindowHandles')) {
      await driver.call('WebDriver:SwitchToWindow', { handle });
      const url = new URL((await driver.call('WebDriver:GetCurrentURL')).value);
      const value = url.searchParams.get('passkey');
      if (!value) continue;
      const result = JSON.parse(value);
      assert.equal(result.error, undefined, JSON.stringify(result));
      if (wanted.includes(result.stage)) return result;
    }
    await delay(125);
  }
  throw new Error('Firefox did not reach ' + wanted.join(' or '));
}

async function exercise(syntheticPrf) {
  const name = syntheticPrf ? 'fixture-prf' : 'native-prf';
  const addon = join(temp, name);
  await cp(join(dir, 'dist/firefox-firefox'), addon, { recursive: true });
  await cp(join(dir, 'test/firefox-passkey-fixture.js'), join(addon, 'fixture-passkey.js'));
  await writeFile(join(addon, 'fixture-config.js'), 'globalThis.bleibFixturePrf = ' + syntheticPrf);
  await appendFile(join(addon, 'owner.html'), '<script defer src="fixture-config.js"></script><script defer src="fixture-passkey.js"></script>');
  const { context, driver, authenticator } = await launchFirefox(join(temp, name + '-profile'), addon, {
    // Marionette needs privileged document access to click the extension UI.
    env: { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
    prefs: { 'security.webauth.webauthn_enable_softtoken': true, 'security.webauth.webauthn_enable_usbtoken': false },
    authenticator: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserConsenting: true, isUserVerified: true },
  });
  try {
    async function click(stage) {
      const [using, selector] = elements[stage];
      const { value } = await driver.call('WebDriver:FindElement', { using, value: selector });
      await driver.call('WebDriver:ElementClick', { id: Object.values(value)[0] });
    }
    await readStage(driver, ['create']);
    await click('create');
    let result = await readStage(driver, ['skip', 'fallback']);
    if (result.stage === 'skip') {
      await click('skip');
      await readStage(driver, ['lock']);
      await click('lock');
      await readStage(driver, ['unlock']);
      await click('unlock');
      result = await readStage(driver, ['done']);
      assert.equal(result.assertions, 2);
      assert.deepEqual(result.wallet, { ready: true, unlocked: true, passkey: true });
      assert.equal(result.signedData, 'all');
    } else {
      assert.equal(syntheticPrf, false, 'A signed response must open and unlock the wallet');
      assert.equal(result.assertions, 1);
      // The passphrase fallback is caused by the virtual authenticator's unsigned PRF output, not by bleib.
      assert.equal(result.signedData, 'first 37 bytes', 'Native rejection reason');
      assert.deepEqual(result.wallet, { ready: false, unlocked: false, passkey: false });
    }
    assert.equal(result.rp, 'bleib.dev');
    assert.equal(result.rpHash, hash('bleib.dev'));
    assert.equal(result.origin, 'moz-extension://' + hash('bleib@bleib.dev').replace(/./gu, digit =>
      String.fromCharCode(97 + Number.parseInt(digit, 16))));
    const stored = await driver.call('WebAuthn:GetCredentials', { authenticatorId: authenticator.value ?? authenticator });
    assert.ok((stored.value ?? stored).some(credential => (credential.rpId ?? credential.rpID) === 'bleib.dev'), 'Stored RP');
    assert.equal(result.registrationPRF, true);
    assert.equal(result.assertionPRFBytes, 32);
    if (syntheticPrf) {
      const site = await context.newPage();
      const landing = 'https://bleib.dev/installation-fixture';
      await site.route(landing, route => route.fulfill({ contentType: 'text/html', body: '<title>Installation fixture</title>' }));
      await site.goto(landing);
      await site.waitForFunction(() => document.documentElement.dataset.bleibInstalled === 'true');
      await site.close();
    }
    console.log(JSON.stringify({ browser: 'Firefox ' + context.browser().version(), syntheticPrf, ...result }));
  } finally {
    driver.close();
    await context.close();
  }
}

try {
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: {
    ...process.env, BLEIB_FIXTURE_SUITE: 'firefox', BLEIB_FIXTURE_ORIGIN: 'http://127.0.0.1:1',
  } });
  await exercise(false);
  await exercise(true);
} finally {
  await rm(temp, { recursive: true, force: true });
}
