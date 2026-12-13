import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFile, cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { serveKey } from './passkey-site.mjs';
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
      // A completed ceremony closes its popup between Marionette calls.
      if (driver.owner && handle !== driver.owner) continue;
      if (!driver.owner) await driver.call('WebDriver:SwitchToWindow', { handle });
      const url = new URL((await driver.call('WebDriver:GetCurrentURL')).value);
      const value = url.searchParams.get('passkey');
      if (!value) continue;
      driver.owner = handle;
      const result = JSON.parse(value);
      assert.equal(result.error, undefined, JSON.stringify(result));
      if (wanted.includes(result.stage)) return result;
    }
    await delay(125);
  }
  throw new Error('Firefox did not reach ' + wanted.join(' or '));
}

async function manager(context, syntheticPrf) {
  const calls = { assertions: 0 };
  let publicKey;
  await serveKey(context);
  await context.exposeBinding('setFixturePublicKey', (_, value) => { publicKey = value; });
  await context.exposeBinding('getFixturePublicKey', () => publicKey);
  await context.exposeBinding('recordFixture', (_, { assertion, ...evidence }) => {
    if (assertion) calls.assertions++;
    Object.assign(calls, evidence);
  });
  await context.addInitScript(syntheticPrf => {
    if (location.origin !== 'https://bleib.dev' || location.pathname !== '/key/') return;
    const create = navigator.credentials.create.bind(navigator.credentials);
    const get = navigator.credentials.get.bind(navigator.credentials);
    const evidence = {};
    // Which part of the authenticator data the ES256 signature covers: all of it, as WebAuthn requires, or only the
    // 37 bytes before the extension output.
    const signedData = async response => {
      const key = await crypto.subtle.importKey('spki', Uint8Array.from(await window.getFixturePublicKey()), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const client = new Uint8Array(await crypto.subtle.digest('SHA-256', response.clientDataJSON));
      const der = new Uint8Array(response.signature);
      const signature = new Uint8Array(64);
      for (let index = 2, offset = 0; offset < 64; offset += 32, index += 2 + der[index + 1]) {
        const scalar = der.slice(index + 2, index + 2 + der[index + 1]).slice(-32);
        signature.set(scalar, offset + 32 - scalar.length);
      }
      const data = new Uint8Array(response.authenticatorData);
      const verifies = bytes => crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, new Uint8Array([...bytes, ...client]));
      if (await verifies(data)) return 'all';
      return await verifies(data.slice(0, 37)) ? 'first 37 bytes' : 'none';
    };
    navigator.credentials.create = async options => {
      const credential = await create(options);
      await window.setFixturePublicKey([...new Uint8Array(credential.response.getPublicKey())]);
      evidence.origin = JSON.parse(new TextDecoder().decode(credential.response.clientDataJSON)).origin;
      evidence.rp = options.publicKey.rp.id;
      evidence.rpHash = [...new Uint8Array(credential.response.getAuthenticatorData()).slice(0, 32)]
        .map(byte => byte.toString(16).padStart(2, '0')).join('');
      evidence.registrationPRF = credential.getClientExtensionResults().prf?.enabled === true;
      await window.recordFixture(evidence);
      return credential;
    };
    navigator.credentials.get = async options => {
      const { extensions, ...publicKey } = options.publicKey;
      // Gecko's virtual authenticator (Firefox 153 and 159) appends the
      // hmac-secret output to the authenticator data after signing it, without
      // the extension flag. Keep Gecko's real signature, and supply a test-only
      // PRF result separately in the positive case. The native response is also
      // tested unchanged to ensure that the app rejects the invalid signature.
      const credential = await get(syntheticPrf ? { ...options, publicKey } : options);
      if (syntheticPrf) {
        const first = await crypto.subtle.digest('SHA-256', extensions.prf.eval.first);
        Object.defineProperty(credential, 'getClientExtensionResults', { value: () => ({ prf: { results: { first } } }) });
      }
      evidence.assertion = true;
      evidence.assertionPRFBytes = credential.getClientExtensionResults().prf?.results?.first?.byteLength ?? 0;
      evidence.nonzero = new Uint8Array(credential.getClientExtensionResults().prf?.results?.first).some(byte => byte !== 0);
      evidence.signedData = await signedData(credential.response);
      await window.recordFixture(evidence);
      return credential;
    };
  }, syntheticPrf);
  return calls;
}

async function exercise(syntheticPrf) {
  const name = syntheticPrf ? 'fixture-prf' : 'native-prf';
  const addon = join(temp, name);
  await cp(join(dir, 'dist/firefox-firefox'), addon, { recursive: true });
  await cp(join(dir, 'test/firefox-passkey-fixture.js'), join(addon, 'fixture-passkey.js'));
  await appendFile(join(addon, 'owner.html'), '<script defer src="fixture-passkey.js"></script>');
  const { context, driver, authenticator } = await launchFirefox(join(temp, name + '-profile'), addon, {
    // Marionette needs privileged document access to click the extension UI.
    env: { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
    prefs: { 'security.webauth.webauthn_enable_softtoken': true, 'security.webauth.webauthn_enable_usbtoken': false },
    authenticator: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserConsenting: true, isUserVerified: true },
  });
  try {
    const calls = await manager(context, syntheticPrf);
    async function click(stage) {
      const [using, selector] = elements[stage];
      const { value } = await driver.call('WebDriver:FindElement', { using, value: selector });
      await driver.call('WebDriver:ElementClick', { id: Object.values(value)[0] });
    }
    await readStage(driver, ['create']);
    await click('create');
    let result = await readStage(driver, ['skip', 'lock', 'fallback']);
    if (result.stage !== 'fallback') {
      if (result.stage === 'skip') {
        await click('skip');
        await readStage(driver, ['lock']);
      }
      await click('lock');
      await readStage(driver, ['unlock']);
      await click('unlock');
      result = await readStage(driver, ['done']);
      assert.equal(calls.assertions, 2);
      assert.deepEqual(result.wallet, { ready: true, unlocked: true, passkey: true });
      assert.equal(calls.signedData, 'all');
    } else {
      assert.equal(syntheticPrf, false, 'A signed response must open and unlock the wallet');
      assert.equal(calls.assertions, 1);
      // The passphrase fallback is caused by the virtual authenticator's unsigned PRF output, not by bleib.
      assert.equal(calls.signedData, 'first 37 bytes', 'Native rejection reason');
      assert.deepEqual(result.wallet, { ready: false, unlocked: false, passkey: false });
    }
    assert.equal(calls.nonzero, true, 'Manager returned a PRF output');
    assert.equal(result.replies, calls.assertions, 'Owner saw the hosted reply');
    assert.equal(result.outputs, calls.assertions, 'PRF bytes must survive Firefox runtime delivery');
    assert.equal(calls.rp, 'bleib.dev');
    assert.equal(calls.rpHash, hash('bleib.dev'));
    assert.equal(calls.origin, 'https://bleib.dev');
    const stored = await driver.call('WebAuthn:GetCredentials', { authenticatorId: authenticator.value ?? authenticator });
    assert.ok((stored.value ?? stored).some(credential => (credential.rpId ?? credential.rpID) === 'bleib.dev'), 'Stored RP');
    assert.equal(calls.registrationPRF, true);
    assert.equal(calls.assertionPRFBytes, 32);
    if (syntheticPrf) {
      const site = await context.newPage();
      const landing = 'https://bleib.dev/installation-fixture';
      await site.route(landing, route => route.fulfill({ contentType: 'text/html', body: '<title>Installation fixture</title>' }));
      await site.goto(landing);
      await site.waitForFunction(() => document.documentElement.dataset.bleibInstalled === 'true');
      await site.close();
    }
    console.log(JSON.stringify({ browser: 'Firefox ' + context.browser().version(), syntheticPrf, ...calls, ...result }));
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
