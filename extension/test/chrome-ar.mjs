import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import AxeBuilder from '@axe-core/playwright';
import { brandedChrome } from './chrome-session.mjs';
import { fixture } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

export async function instrumentPasskeysAndFolder(context) {
  await context.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:') return;
    window.arOptions = [];
    for (const operation of ['create', 'get']) {
      const run = navigator.credentials[operation].bind(navigator.credentials);
      navigator.credentials[operation] = options => {
        const key = options.publicKey;
        if (key) window.arOptions.push({ operation, hints: key.hints, rp: key.rp, rpId: key.rpId,
          user: key.user?.displayName, attachment: key.authenticatorSelection?.authenticatorAttachment,
          prf: key.extensions?.prf?.eval?.first?.byteLength });
        return run(options);
      };
    }
    // Use Chrome's real handle, persistence, write and read-back APIs. Substitute
    // the destination for the system picker, which is outside the headless DOM.
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('ar-test', { create: true });
  });
}

// An authenticator that evaluates PRF during create (Chrome's hasPrf, like Google Password Manager) gives bleib its key
// in one prompt. One that only reports PRF enabled (CTAP 2.1 hmac-secret) gets the follow-up assertion.
export async function checkPasskeyMetrics(page, cdp, authenticatorId, german, prfAtCreate = false) {
  const recorded = await page.evaluate(() => window.arOptions);
  assert.deepEqual(recorded.map(item => [item.operation, item.hints, item.prf]), [['create', ['client-device'], 32],
    ...prfAtCreate ? [] : [['get', ['client-device'], 32]]], prfAtCreate ? 'One passkey prompt creates bleib' : 'PRF fallback');
  assert.deepEqual(recorded[0].rp, { name: 'bleib', id: 'bleib.dev' });
  assert.equal(recorded[0].user, german ? 'Dein bleib' : 'Your bleib');
  assert.equal(recorded[0].attachment, undefined);
  if (!prfAtCreate) assert.equal(recorded[1].rpId, 'bleib.dev');
  const keys = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  assert.equal(keys.credentials.length, 1);
  assert.equal(keys.credentials[0].rpId, 'bleib.dev');
}

export async function checkStoredPasskey(browser, output, prefix) {
  const manager = await browser.context.newPage();
  try {
    await manager.goto('chrome://password-manager/passwords');
    await manager.locator('password-manager-app').getByRole('heading', { level: 2 }).first().waitFor();
    const passkeys = await manager.evaluate(() => new Promise(resolve => {
      chrome.passwordsPrivate.getSavedPasswordList(entries => resolve(entries.filter(entry => entry.isPasskey).length));
    }));
    assert.equal(passkeys, 0, 'CDP virtual credentials live in the virtual authenticator, separately from the profile store');
    await manager.setViewportSize({ width: 1280, height: 800 });
    await manager.screenshot({ path: join(output, prefix + '-chrome-passkeys-1280.png'), animations: 'disabled' });
    console.log(JSON.stringify({ chromePasswordManager: prefix, virtualCredentialListed: false, profilePasskeys: passkeys }));
  } finally { await manager.close(); }
}

export async function automaticFolder(page, worker, german, picture) {
  const t = (en, de) => german ? de : en;
  const nav = page.locator('.owner-nav');
  const backup = page.locator('[data-settings-pane="backup"]');
  await nav.getByRole('link', { name: t('Settings', 'Einstellungen'), exact: true }).click();
  await page.getByRole('button', { name: t('Backup and Recovery', 'Sicherung und Wiederherstellung'), exact: true }).click();
  const toggle = backup.getByRole('switch', { name: t('Automatic backups', 'Automatische Sicherungen') });
  await toggle.waitFor();
  await picture('backup-folder-off');
  await backup.getByRole('button', { name: t('Set Up Protection', 'Schutz einrichten'), exact: true }).click();
  const protection = page.getByRole('dialog', { name: t('Protect your bleib', 'Dein bleib schützen') });
  await protection.waitFor();
  await picture('protection-kit');
  const footer = protection.locator('.sheet-actions');
  const kit = footer.getByRole('button', { name: t('Save Recovery Kit', 'Wiederherstellungspaket speichern'), exact: true });
  const [download] = await Promise.all([page.waitForEvent('download'), kit.click()]);
  assert.match(await readFile(await download.path(), 'utf8'), t(/^bleib recovery kit/u, /^Wiederherstellungspaket für bleib/u));
  await protection.getByText(t('Recovery kit saved', 'Wiederherstellungspaket gespeichert'), { exact: true }).waitFor();
  // Time Machine's Choose Disk: no switch, the chosen folder is the Folder row's value with Choose Again… beside it.
  assert.equal(await protection.getByRole('switch').count(), 0);
  await protection.getByRole('button', { name: t('Choose…', 'Auswählen …'), exact: true }).click();
  await protection.getByRole('button', { name: t('Choose Again…', 'Erneut auswählen …'), exact: true }).waitFor();
  await protection.locator('.owner-cell').getByText('ar-test', { exact: true }).waitFor();
  assert.deepEqual(await footer.locator('button .action-label, button:not(:has(.action-label))').allTextContents(),
    [t('Not Now', 'Später'), t('Back Up Automatically', 'Automatisch sichern')]);
  await picture('backup-folder-confirm');
  // The kit's passkey proof covers the folder backup, so backing up needs no second ceremony.
  await footer.getByRole('button', { name: t('Back Up Automatically', 'Automatisch sichern'), exact: true }).click();
  const label = t('Back Up Automatically', 'Automatisch sichern');
  // A finished sheet is the founder's success moment with one Done (decision 4).
  await protection.getByRole('heading', { name: t('Backed up.', 'Gesichert.'), exact: true }).waitFor();
  assert.deepEqual(await protection.locator('.sheet-actions button').allTextContents(), [t('Done', 'Fertig')]);
  await picture('protection-completed');
  const protectionAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(protectionAudit.violations.map(item => item.id), []);
  await page.keyboard.press('Escape');
  await protection.waitFor({ state: 'hidden' });
  const sheet = page.getByRole('dialog', { name: label });
  const files = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('ar-test');
    const files = [];
    for await (const handle of dir.values()) {
      const file = await handle.getFile();
      files.push({ name: file.name, header: await file.slice(0, 64).text() });
    }
    return files;
  });
  assert.equal(files.length, 1);
  assert.match(files[0].name, /^bleib-.*\.age$/u);
  assert.match(files[0].header, /^age-encryption\.org\/v1\n-> mlkem768x25519 /u);
  await page.reload();
  await backup.getByText('ar-test', { exact: true }).waitFor();
  const timestamp = backup.getByText(german ? /^Letzte Sicherung/u : /^Last backup/u);
  await timestamp.waitFor();
  assert.equal(await toggle.isChecked(), true);
  await picture('backup-folder-active');
  await backup.getByRole('button', { name: t('Choose…', 'Auswählen …'), exact: true }).click();
  await sheet.waitFor();
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await toggle.isChecked(), true);
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(audit.violations.map(item => item.id), []);
  await worker.evaluate(() => {
    globalThis.restoreFolderPermissionCheck = FileSystemHandle.prototype.queryPermission;
    FileSystemHandle.prototype.queryPermission = async () => 'prompt';
  });
  try {
    await page.reload();
    await backup.getByText(t('Backup paused. Choose the folder again.', 'Sicherung pausiert. Wähle den Ordner erneut.'), { exact: true }).waitFor();
    await picture('backup-folder-paused');
  } finally {
    await worker.evaluate(() => { FileSystemHandle.prototype.queryPermission = globalThis.restoreFolderPermissionCheck; });
  }
  await toggle.click();
  await backup.getByText(t('No folder chosen', 'Kein Ordner ausgewählt'), { exact: true }).waitFor();
  assert.equal(await toggle.isChecked(), false);
  const restoreLabel = t('Restore from Backup…', 'Aus Sicherung wiederherstellen …');
  await backup.getByRole('button', { name: restoreLabel, exact: true }).click();
  // Restore starts here (journey C P1-7): the backup and its kit, then Open Backup, never directions to another profile.
  const restore = page.getByRole('dialog', { name: t('Restore a backup', 'Sicherung wiederherstellen'), exact: true });
  await restore.getByRole('button', { name: t('Choose Encrypted Backup…', 'Verschlüsselte Sicherung auswählen …'), exact: true }).waitFor();
  await restore.getByRole('button', { name: t('Choose Recovery Kit…', 'Wiederherstellungspaket auswählen …'), exact: true }).waitFor();
  assert.equal(await restore.getByRole('button', { name: t('Open Backup', 'Sicherung öffnen'), exact: true }).isDisabled(), true);
  assert.equal(await restore.getByText(german ? /Browserprofil/u : /browser profile/u).count(), 0);
  await picture('backup-restore');
  await page.keyboard.press('Escape');
}

const hosts = ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'];
const warningTexts = (page, manifest) => page.evaluate(value =>
  chrome.management.getPermissionWarningsByManifest(JSON.stringify(value)), manifest);

export async function checkFreshGrants(page) {
  const result = await page.evaluate(async () => ({
    origins: (await chrome.permissions.getAll()).origins ?? [],
    scripts: await chrome.scripting.getRegisteredContentScripts(),
  }));
  // Passkeys need bleib.dev from install; every AI site stays optional until asked for.
  assert.deepEqual(result, { origins: ['https://bleib.dev/*'], scripts: [] });
}

export async function checkPermissionUpgrade(dist, output, waitFor) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-permission-upgrade-'));
  const browser = await brandedChrome();
  try {
    await cp(dist, path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const next = JSON.parse(await readFile(manifestPath, 'utf8'));
    const last = { ...next, version: '0.0.99', host_permissions: hosts, permissions: next.permissions.filter(p => p !== 'alarms') };
    delete last.optional_host_permissions;
    await writeFile(manifestPath, JSON.stringify(last));
    const id = await browser.install(path);
    const owner = 'chrome-extension://' + id + '/owner.html';
    const legacy = await browser.context.newPage();
    await legacy.goto(owner);
    const before = await warningTexts(legacy, last);
    const after = await warningTexts(legacy, next);
    assert.deepEqual(before, ['Read and change your data on chatgpt.com, claude.ai, and gemini.google.com', 'Manage your downloads']);
    assert.deepEqual(after, ['Read and change your data on bleib.dev', 'Manage your downloads']);
    await giveChatAccess(legacy);
    await writeFile(manifestPath, JSON.stringify(next));
    assert.equal(await browser.install(path), id);
    const page = await browser.context.newPage();
    await page.goto(owner);
    const scope = () => page.evaluate(async () => {
      const scripts = await chrome.scripting.getRegisteredContentScripts({ ids: ['bleib-providers'] });
      return { grants: (await chrome.permissions.getAll()).origins ?? [], matches: scripts.flatMap(script => script.matches ?? []) };
    });
    const matches = async expected => {
      const state = await scope();
      // The required bleib.dev grant stays alongside whichever AI sites are approved.
      return state.grants.sort().join() === [...expected, 'https://bleib.dev/*'].sort().join() &&
        state.matches.sort().join() === [...expected].sort().join();
    };
    await waitFor(() => matches(hosts), 'Upgrade did not keep approved hosts');
    // Serve the real production origins from local fixtures. Browser network stays offline.
    const siteHosts = hosts.map(pattern => new URL(pattern).host);
    const chats = ['/chatgpt/', '/claude/new', '/gemini/app'];
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      const index = siteHosts.indexOf(url.host);
      return index < 0 ? route.abort() : route.fulfill({ contentType: 'text/html', body: fixture(new URL(chats[index], url.origin)) });
    });
    const chat = await browser.context.newPage();
    await chat.goto('https://chatgpt.com/');
    await chat.locator('html > div[popover=manual]').waitFor({ state: 'attached' });
    for (const [origin, remaining] of [[hosts[0], hosts.slice(1)], [hosts[1], hosts.slice(2)], [hosts[2], []]]) {
      assert.equal(await page.evaluate(origin => chrome.permissions.remove({ origins: [origin] }), origin), true);
      await waitFor(() => matches(remaining), 'Revocation did not unregister the removed origin');
      if (origin === hosts[0]) {
        await chat.locator('html > div[popover=manual]').waitFor({ state: 'detached' });
        await chat.reload();
        assert.equal(await chat.locator('html > div[popover=manual]').count(), 0);
      }
    }
    const result = { version: (await browser.protocol.send('Browser.getVersion')).product, before, after, upgraded: hosts.length, revoked: hosts.length };
    await writeFile(join(output, 'permission-warnings.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result));
  } finally { await browser.close(); await rm(path, { recursive: true, force: true }); }
}

// The browser-owned prompt needs a real window and OS input. The driver is
// supplied only on an isolated test display and receives no browser data.
export async function checkNativeSitePrompts(dist, output, waitFor, driver) {
  if (!driver) return;
  const browser = await brandedChrome('en-US', 'light', false);
  try {
    const id = await browser.install(dist);
    const base = 'chrome-extension://' + id;
    const state = await waitFor(() => browser.context.pages().find(page => page.url() === base + '/owner.html'), 'No setup window');
    await browser.context.route(/^https?:\/\//u, route => route.fulfill({ contentType: 'text/html', body: '<title>Offline provider fixture</title>' }));
    await state.getByRole('button', { name: 'Other Options', exact: true }).click();
    await state.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
    await chooseOwnPassphrase(state);
    await state.getByLabel('Passphrase', { exact: true }).first().fill('Synthetic permission fixture passphrase');
    await state.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill('Synthetic permission fixture passphrase');
    await state.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
    await skipFirstImport(state);
    const panel = await browser.context.newPage();
    await panel.goto(base + '/popup.html');
    await panel.getByRole('button', { name: 'Use bleib with an AI', exact: true }).click();
    let grants = [];
    const act = async (provider, decision) => {
      await panel.bringToFront();
      await panel.getByRole('button', { name: provider, exact: true }).click();
      await panel.getByText(`Let bleib check your ${provider} drafts on this device.`, { exact: true }).waitFor();
      await panel.getByRole('button', { name: 'Allow Access', exact: true }).click();
      await delay(750);
      await promisify(execFile)(driver, [decision]);
    };
    await act('ChatGPT', 'deny');
    await panel.getByText('You can allow access later.', { exact: true }).waitFor();
    await checkFreshGrants(panel);
    for (const [index, provider] of ['ChatGPT', 'Claude', 'Gemini'].entries()) {
      await act(provider, 'allow');
      grants = hosts.slice(0, index + 1);
      await waitFor(async () => {
        const result = await state.evaluate(async () => ({
          origins: (await chrome.permissions.getAll()).origins ?? [],
          registered: (await chrome.scripting.getRegisteredContentScripts()).flatMap(item => item.matches ?? []),
        }));
        return [result.origins, result.registered].every(set => set.sort().join() === [...grants].sort().join());
      }, 'Native prompt did not grant or register exactly the selected sites after ' + provider);
    }
    await writeFile(join(output, 'native-site-prompts.json'), JSON.stringify({ denial: 1, siteGrants: grants }, null, 2) + '\n');
    console.log(JSON.stringify({ nativeSitePrompts: { denials: 1, grants: grants.length } }));
  } finally { await browser.close(); }
}

export async function checkLowEndDetector(browser, output) {
  const page = await browser.context.newPage();
  try {
    const cdp = await browser.context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const code = (await build({ entryPoints: [new URL('../src/draft-secrets.ts', import.meta.url).pathname],
      bundle: true, format: 'iife', globalName: 'detector', write: false })).outputFiles[0].text;
    await page.addScriptTag({ content: code });
    const result = await page.evaluate(() => {
      const samples = [
        '-----BEGIN PRIVATE KEY-----\n'.repeat(640),
        ('Contact: sharon@paperlake-mail.com. IBAN: DE89 3704 0044 0532 0130 00. ').repeat(400),
        ('Ordinary text about dinner and 2026-11-26. Please use metric units. ').repeat(400),
      ];
      return samples.map(text => {
        window.detector.inspectDraft(text);
        const times = Array.from({ length: 30 }, () => {
          const at = performance.now();
          window.detector.inspectDraft(text);
          return performance.now() - at;
        }).sort((a, b) => a - b);
        return { p95: times[28], max: times.at(-1) };
      });
    });
    assert.ok(result.every(({ p95 }) => p95 < 20), JSON.stringify(result));
    await writeFile(join(output, 'detector-low-end.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ detectorChrome4x: result }));
  } finally { await page.close(); }
}

export async function checkWebRPEvaluation(dist, output) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-web-rp-evaluation-'));
  const browser = await brandedChrome();
  try {
    await cp(dist, path, { recursive: true });
    const id = await browser.install(path);
    const origin = 'chrome-extension://' + id;
    const page = await browser.context.newPage();
    await page.goto(origin + '/owner.html');
    const cdp = await browser.context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
    } });
    const results = await cdp.send('Runtime.evaluate', { userGesture: true, awaitPromise: true, returnByValue: true,
      expression: `(async () => {
        const credential = await navigator.credentials.create({ publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: 'bleib', id: 'bleib.dev' },
          user: { id: crypto.getRandomValues(new Uint8Array(32)), name: 'bleib', displayName: 'Your bleib' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }], hints: ['client-device'],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        } });
        return JSON.parse(new TextDecoder().decode(credential.response.clientDataJSON)).origin;
      })()` });
    assert.equal(results.result.value, origin, results.exceptionDetails?.exception?.description);
    const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
    assert.equal(credentials[0]?.rpId, 'bleib.dev');
    const metrics = { rp: 'bleib.dev', clientOrigin: 'chrome-extension', credentialCount: credentials.length };
    await writeFile(join(output, 'web-rp-evaluation.json'), JSON.stringify(metrics, null, 2) + '\n');
    console.log(JSON.stringify({ webRPEvaluation: metrics }));
  } finally { await browser.close(); await rm(path, { recursive: true, force: true }); }
}
