import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVault, downloadRecoveryFiles, profile, restoreFromSetup, shareTravelMemory, snapshot, virtualAuthenticator } from './chrome-restore.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const fixtures = join(dir, 'test/fixtures/cross-build-0.10.0');
const phrase = 'synthetic cross build 0.10.0 passphrase';
const everyday = 'I prefer aisle seats.';
const privateMemory = 'I prefer quiet hotels.';
const methods = ['passphrase', 'passkey'];

// Replay the old profile's encrypted IndexedDB values, using the same store as chrome-vault-format.mjs.
// JSON preserves the store keys and tags byte arrays so Chrome can reconstruct their structured-clone types.
function vaultStorage(owner, stored) {
  return owner.evaluate(async stored => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-vault');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const names = [...db.objectStoreNames];
      const records = stored && JSON.parse(stored, (_key, value) => value?.bytes ? Uint8Array.fromBase64(value.bytes) : value);
      const tx = db.transaction(names, records ? 'readwrite' : 'readonly');
      const done = new Promise((resolve, reject) => {
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve();
      });
      if (records) {
        for (const [name, rows] of Object.entries(records)) {
          const store = tx.objectStore(name);
          for (const [key, value] of rows) store.add(value, key);
        }
        await done;
        return;
      }
      const readers = names.map(name => [name, tx.objectStore(name).getAllKeys(), tx.objectStore(name).getAll()]);
      await done;
      const rows = readers.map(([name, keys, values]) => [name, keys.result.map((key, index) => [key, values.result[index]])]);
      return JSON.stringify(Object.fromEntries(rows),
        (_key, value) => value instanceof Uint8Array ? { bytes: value.toBase64() } : value);
    } finally { db.close(); }
  }, stored);
}

async function writeJson(path, value) {
  await writeFile(path, JSON.stringify(value, null, 2) + '\n');
}

async function observePrf(owner) {
  await owner.evaluate(() => {
    const get = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async options => {
      const credential = await get(options);
      const input = options.publicKey?.extensions?.prf?.eval?.first;
      const output = credential?.getClientExtensionResults().prf?.results?.first;
      if (input && output) window.crossBuildPrf = {
        id: credential.id, input: new Uint8Array(input).toBase64(), output: new Uint8Array(output).toBase64(),
      };
      return credential;
    };
  });
}

async function saveAuthenticator(owner, { cdp, authenticatorId }, folder) {
  const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  assert.equal(credentials.length, 1);
  const [{ userName: _userName, userDisplayName: _userDisplayName, ...credential }] = credentials;
  const prf = await owner.evaluate(() => window.crossBuildPrf);
  assert.equal(prf?.id, Buffer.from(credential.credentialId, 'base64').toString('base64url'));
  assert.equal(Buffer.from(prf.input, 'base64').length, 32);
  assert.equal(Buffer.from(prf.output, 'base64').length, 32);
  await writeJson(join(folder, 'authenticator.json'), { credential, prf });
}

async function captureMethod(dist, output, method) {
  const { browser, owner, command } = await profile(dist);
  try {
    const authenticator = await createVault(browser, owner, method, phrase);
    await command({ action: 'new-memory', body: everyday, kind: 'preferences', category: 'travel', sensitive: false });
    // Both are ordinary words. Only the flag makes the hotel preference Private.
    await command({ action: 'new-memory', body: privateMemory, kind: 'preferences', sensitive: true });
    await shareTravelMemory(browser, owner, command);
    const expected = await snapshot(command);
    assert.equal(expected.entries.length, 2);
    assert.deepEqual(expected.privacy, { [everyday]: false, [privateMemory]: true });
    assert.equal(expected.receipts.length, 1);
    const [receipt] = expected.receipts;
    assert.equal(receipt.insertion, 'sent');
    assert.match(receipt.content, /aisle seats/u);
    assert.equal(receipt.browser_account_hint, undefined);

    const folder = join(output, method);
    await mkdir(folder, { recursive: true });
    if (authenticator) await observePrf(owner);
    await downloadRecoveryFiles(owner, method, folder, phrase);
    if (authenticator) await saveAuthenticator(owner, authenticator, folder);
    await command({ action: 'lock' });
    await writeFile(join(folder, 'vault.json'), await vaultStorage(owner) + '\n');
    await writeJson(join(folder, 'expected.json'), expected);
    console.log(`Captured OLD ${method} in Chrome ${browser.context.browser().version()}: ${expected.entries.length} memories and ${expected.receipts.length} sent receipt`);
  } finally { await browser.close(); }
}

async function capture(dist, output) {
  const work = await mkdtemp(join(tmpdir(), 'bleib-cross-build-'));
  try {
    const path = join(work, 'old-chrome');
    await cp(dist, path, { recursive: true });
    // The local provider fixture uses the same pregranted host access as chrome-restore.mjs.
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.host_permissions.push('https://chatgpt.com/*');
    await writeJson(manifestPath, manifest);
    for (const method of methods) {
      try { await captureMethod(path, output, method); }
      catch (error) { throw new Error(`Could not capture OLD ${method} fixture`, { cause: error }); }
    }
  } finally { await rm(work, { recursive: true, force: true }); }
}

async function unlock(owner, method, label) {
  const card = owner.locator('.lock-card');
  if (method === 'passphrase') await card.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await card.getByRole('button', { name: method === 'passkey' ? 'Unlock with Passkey' : 'Unlock', exact: true }).click();
  await owner.locator('.owner-nav').waitFor({ timeout: 15_000 }).catch(async error => {
    throw new Error(`${label}: unlock did not open the library (${await card.innerText({ timeout: 1000 }).catch(() => '')})`, { cause: error });
  });
}

async function replayAuthenticator(browser, owner, folder) {
  const { credential, prf } = JSON.parse(await readFile(join(folder, 'authenticator.json'), 'utf8'));
  const { cdp, authenticatorId } = await virtualAuthenticator(browser, owner);
  await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
  // CDP imports the signing key. Replay the PRF result that Chrome returned to OLD for this credential and salt.
  await owner.evaluate(({ rpId, prf }) => {
    const get = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async options => {
      const assertion = await get(options);
      const request = options.publicKey;
      const input = request?.extensions?.prf?.eval?.first;
      if (request?.rpId === rpId && assertion?.id === prf.id && input && new Uint8Array(input).toBase64() === prf.input) {
        const results = assertion.getClientExtensionResults();
        assertion.getClientExtensionResults = () => ({ ...results, prf: { results: { first: Uint8Array.fromBase64(prf.output).buffer } } });
      }
      return assertion;
    };
  }, { rpId: credential.rpId, prf });
}

async function upgrade(owner, browser, method, folder, label) {
  await owner.getByRole('button', { name: 'Other Options', exact: true }).waitFor();
  await vaultStorage(owner, await readFile(join(folder, 'vault.json'), 'utf8'));
  await owner.reload();
  if (method === 'passkey') await replayAuthenticator(browser, owner, folder);
  await unlock(owner, method, label);
}

async function checkPath(dist, method, path, folder, expected, label) {
  const { browser, owner, command } = await profile(dist);
  try {
    if (path === 'upgrade') await upgrade(owner, browser, method, folder, label);
    else await restoreFromSetup(owner, join(folder, 'backup.age'), join(folder, 'kit.txt'), phrase, label);
    assert.deepEqual(await snapshot(command), expected, label);
  } finally { await browser.close(); }
}

export async function checkCrossBuild(dist) {
  for (const method of methods) {
    const folder = join(fixtures, method);
    const expected = JSON.parse(await readFile(join(folder, 'expected.json'), 'utf8'));
    for (const path of ['upgrade', 'restore']) {
      const label = `0.10.0 ${method} ${path}`;
      try {
        await checkPath(dist, method, path, folder, expected, label);
        console.log(`PASS ${label}: ${expected.entries.length} memories, Private flags and ${expected.receipts.length} sent receipt`);
      } catch (error) {
        throw new Error(`FAIL ${label}`, { cause: error });
      }
    }
  }
  console.log('Cross-build 0.10.0: 4 passed, 0 failed');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--capture') {
    const [, , , dist, output] = process.argv;
    assert.ok(dist && output, 'Usage: node test/chrome-cross-build.mjs --capture OLD_DIST OUTPUT');
    console.log('Capturing synthetic fixtures from the 0.10.0 build');
    await capture(resolve(dist), resolve(output));
  } else {
    if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
    await checkCrossBuild(join(dir, 'dist/chrome'));
  }
}
