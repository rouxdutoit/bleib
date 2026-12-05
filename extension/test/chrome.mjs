import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { componentBounds } from './component-bounds.mjs';
import { checkDesktopDesign } from './design-check.mjs';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { attachPopup, brandedChrome, developerMode, extensionErrors } from './chrome-session.mjs';
import { automaticFolder, checkFreshGrants, checkLowEndDetector, checkNativeSitePrompts, checkPasskeyMetrics, checkStoredPasskey, checkPermissionUpgrade, checkWebRPEvaluation, instrumentPasskeysAndFolder } from './chrome-ar.mjs';
import { checkPopup, popupMetrics } from './popup-design.mjs';
import { checkChatSheet } from './chrome-av.mjs';
import { checkAlwaysAddScope, checkStableAutomatic } from './chrome-fin4.mjs';
import { checkRestoreRoundTrip } from './chrome-restore.mjs';
import { checkCrossBuild } from './chrome-cross-build.mjs';
import { checkLockSurfaces } from './chrome-lock.mjs';
import { checkAutoLock } from './chrome-autolock.mjs';
import { checkClickjacking, checkPrivateClickjack } from './chrome-clickjack.mjs';
import { checkChatLanguage, checkPrivateAskFit, checkPrivateAskLeaks, checkPrivateAskLook, checkPrivateFirstSession, checkPrivateUnpaired } from './chrome-private-ask.mjs';
import { checkChatGptScope } from './chrome-chatgpt-scope.mjs';
import { checkPrivateTap, checkDeclinePrivate, checkPasskeyVaultTap, checkGermanTaskFacts, checkImportRead, checkPopupTell, checkUnlockFailStates, checkBringSheet, checkPageChange, checkPasskeyFailStates, checkImportTabClosed, checkImportVolume, checkEmptyAnswer, checkSwitchOffFails, checkSuggestedPassphrase, checkTourSwitchOff, checkTourSwitchOffFallback, checkSignedOutAndHidden, checkPasteMemories, checkReloadOneCard, checkBackupNeedsFolder, checkWeakPassphrase, checkChangePassphrase, checkUnlockReusesWindow } from './chrome-loop5.mjs';
import { checkWorkingRules } from './chrome-dev.mjs';
import { checkComposerSearch, checkLibrarySelect } from './chrome-library-select.mjs';
import { skipFirstImport } from './first-import.mjs';
import { checkGeminiComposer } from './gemini-composer.mjs';
import { checkClaudeIncognito } from './claude-incognito.mjs';
import { checkPillPreviews } from './pill-preview.mjs';
import { checkComposerPlacement } from './composer-placement.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const { version: releaseVersion } = JSON.parse(await readFile(resolve(dir, 'package.json'), 'utf8'));
const { version: walletVersion } = JSON.parse(await readFile(resolve(dir, '../wallet/package.json'), 'utf8'));
const output = resolve(process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/phase07/av/chrome'));
const passkey = ['Continue with Passkey', 'Mit Passkey fortfahren'];
const permissionDriver = process.env.BLEIB_NATIVE_PERMISSION_DRIVER;

if (process.argv.includes('--store')) {
  execFileSync(process.execPath, ['tools/store-screenshots.mjs', ...(process.env.BLEIB_ARTIFACTS ? [output] : [])],
    { cwd: dir, stdio: 'inherit' });
  process.exit(0);
}

async function waitFor(read, message, timeout = 6000) {
  const expires = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(30);
  } while (performance.now() < expires);
  throw new Error(message);
}

function watchExtensionConsole(context) {
  const messages = [];
  context.on('console', message => {
    if (['error', 'warning'].includes(message.type())) messages.push({
      url: message.location().url || message.page()?.url(), text: message.text(),
    });
  });
  context.on('page', page => page.on('pageerror', error => messages.push({ url: page.url(), text: error.message })));
  return base => messages.filter(item => item.url?.startsWith(base + '/'));
}

async function checkExtensionPages(browser, base, consoleProblems) {
  for (const file of ['owner', 'popup', 'options', 'fill']) {
    const page = await browser.context.newPage();
    try {
      await page.goto(base + '/' + file + '.html');
      await page.locator('main#app > *').first().waitFor();
    } finally { await page.close(); }
  }
  assert.deepEqual(consoleProblems(base), [], 'Extension pages and service worker report no warnings or errors');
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
    return box?.expected && box.viewport === box.width && box;
  }, 'Native popup did not settle');
  checkPopup(metrics, true);
  assert.deepEqual(await read('(' + componentBounds.toString() + ')()'), [], name + ' component bounds');
  const interactive = await read('performance.getEntriesByName("bleib-popup-interactive")[0]?.startTime');
  assert.ok(interactive > 0 && interactive < 150, `Native popup interactive at ${interactive} ms`);
  const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(resolve(output, name + '.png'), Buffer.from(screenshot.data, 'base64'));
  return { metrics, interactive, read };
}

async function workerDescription(context, id) {
  const worker = context.serviceWorkers().find(item => item.url().startsWith('chrome-extension://' + id)) ??
    await context.waitForEvent('serviceworker');
  return worker.evaluate(() => chrome.i18n.getMessage('extensionDescription'));
}

// The toolbar sizes are hand-hinted to keep the mark's stem, bar and eyes open. Count charcoal tile pixels
// enclosed by the white mark in all four directions, as Chrome decodes the shipped files.
async function checkToolbarIcons(context, base) {
  const page = await context.newPage();
  try {
    await page.goto(base + '/popup.html');
    const icons = await page.evaluate(async () => Object.fromEntries(await Promise.all([16, 19, 32].map(async size => {
      const image = new Image();
      image.src = `icons/${size}.png`;
      await image.decode();
      const canvas = new OffscreenCanvas(size, size);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, size, size);
      const pixel = (x, y) => [...data.slice((y * size + x) * 4, (y * size + x) * 4 + 4)];
      const light = (x, y) => {
        const [r, g, b, a] = pixel(x, y);
        return a < 250 ? 0 : (0.2126 * r + 0.7152 * g + 0.0722 * b - 10) / 245;
      };
      const inkToward = (x, y, dx, dy) => {
        for (let a = x + dx, b = y + dy; a >= 0 && b >= 0 && a < size && b < size; a += dx, b += dy) if (light(a, b) > 0.85) return true;
        return false;
      };
      let open = 0;
      for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
        if (pixel(x, y)[3] === 255 && light(x, y) < 0.15 && inkToward(x, y, -1, 0) && inkToward(x, y, 1, 0) && inkToward(x, y, 0, -1) && inkToward(x, y, 0, 1)) open++;
      }
      return [size, { width: image.naturalWidth, open, tile: pixel(size >> 1, 0), centre: pixel(1, size >> 1) }];
    }))));
    for (const [size, minimum] of [[16, 10], [19, 14], [32, 30]]) {
      const icon = icons[size];
      assert.equal(icon.width, size);
      assert.ok(icon.open >= minimum, `The ${size} px icon keeps the mark's counter open (${icon.open} open pixels)`);
      assert.deepEqual(icon.tile, [10, 10, 10, 255], `The ${size} px icon uses the charcoal tile`);
      assert.deepEqual(icon.centre, [10, 10, 10, 255]);
    }
    return icons;
  } finally { await page.close(); }
}

async function setupMetrics(owner, primary) {
  const bounds = await owner.locator('.setup-flow').boundingBox();
  const action = await primary.boundingBox();
  return { width: bounds.width, height: bounds.height, actionWidth: action.width, actionHeight: action.height,
    trailing: bounds.x + bounds.width - action.x - action.width,
    bottom: bounds.y + bounds.height - action.y - action.height };
}

async function setupMenu(owner, prefix, german) {
  const trigger = owner.getByRole('button', { name: german ? 'Weitere Optionen' : 'Other Options', exact: true });
  await trigger.click();
  const menu = owner.getByRole('menu', { name: german ? 'Weitere Optionen' : 'Other Options', exact: true });
  await menu.waitFor();
  const anchor = await trigger.boundingBox();
  const bounds = await menu.boundingBox();
  const primary = await owner.locator('.setup-actions > .primary').boundingBox();
  assert.ok(Math.abs(anchor.y + anchor.height / 2 - primary.y - primary.height / 2) <= 0.5,
    'Both Setup Assistant actions share the same centre line');
  assert.ok(bounds.width >= anchor.width && Math.abs(bounds.x - anchor.x) < 1 && bounds.y >= anchor.y + anchor.height,
    JSON.stringify({ bounds, anchor }));
  assert.equal(await menu.evaluate(node => getComputedStyle(node).outlineStyle), 'none');
  // macOS 27 menus are text-led: commands carry no leading symbols, and every label starts on the same inset.
  assert.equal(await menu.locator('svg').count(), 0);
  const starts = await menu.locator('[role=menuitem] .menu-label').evaluateAll(labels => labels.map(label => label.getBoundingClientRect().left));
  assert.ok(starts.length >= 1 && starts.every(left => left === starts[0]), JSON.stringify(starts));
  await ownerPictures(owner, prefix, 'other-options');
  await owner.keyboard.press('Escape');
}

async function checkEmptyActivity(owner, prefix, german) {
  const nav = owner.getByRole('navigation');
  await nav.getByRole('link', { name: german ? 'Aktivität' : 'Activity', exact: true }).click();
  // Loop 1 P2-19: with no receipt there is nothing to filter, so the filter row stays hidden (chrome-journey p19 measures it with data).
  await owner.locator('.activity-inspector .empty-state').waitFor();
  assert.equal(await owner.locator('.receipt-filters').isHidden(), true, 'Activity shows its filters with no receipts');
  assert.equal(await owner.locator('.activity-inspector .empty-state:visible').count(), 1);
  assert.equal(await owner.locator('.weekly-widget .widget-privacy').count(), 0);
  await ownerPictures(owner, prefix, 'activity-empty');
  await nav.getByRole('link', { name: german ? 'Dein bleib' : 'Your bleib', exact: true }).click();
}

async function ownerPictures(page, prefix, state) {
  for (const [width, height] of [[1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: resolve(output, `${prefix}-${state}-${width}.png`), animations: 'disabled' });
  }
}

async function siteInstallation(browser, id) {
  const site = await browser.context.newPage();
  await site.route('https://bleib.dev/fin-fixture', route => route.fulfill({ contentType: 'text/html', body: '<title>Installation fixture</title>' }));
  try {
    await site.goto('https://bleib.dev/fin-fixture');
    const responses = await site.evaluate(async extensionId => {
      const request = message => new Promise(resolve => {
        chrome.runtime.sendMessage(extensionId, message, result => {
          void chrome.runtime.lastError;
          resolve(result ?? null);
        });
      });
      return Promise.all([
        request({ type: 'bleib-installed' }), request({ type: 'wallet' }),
        request({ type: 'bleib-installed', action: 'open' }), request({ action: 'setup-status' }),
      ]);
    }, id);
    assert.deepEqual(responses, [{ installed: true, version: releaseVersion }, null, null, null]);
  } finally { await site.close(); }
}

async function appCommand(owner, locale, id, prefix) {
  const de = locale.startsWith('de');
  const group = owner.locator('.grouped-list').filter({ has: owner.getByRole('heading', { name: de ? 'App verbinden' : 'Connect an app', exact: true }) });
  const apps = [['Claude Desktop', 'claude-desktop'], ['Claude Code', 'claude-code'], ['Codex CLI', 'codex'], ['Cursor', 'cursor'], ['Gemini CLI', 'gemini']];
  // Each app is a navigation row: its name, then its state (journey C P1-21).
  assert.deepEqual(await group.getByRole('button').allTextContents(), apps.map(([name]) => name + (de ? 'Nicht verbunden' : 'Not Connected')));
  for (const [name, app] of apps) {
    await group.getByRole('button').filter({ hasText: name }).first().click();
    const sheet = owner.getByRole('dialog', { name, exact: true });
    assert.equal(await sheet.locator('[data-copy-command]').first().textContent(),
      `npx @bleib/wallet@${walletVersion} connect ${app} --browser chrome --extension-id ${id}`);
    assert.equal(await sheet.getByText('Pilot', { exact: true }).count(), 0, 'the app sheet carries no Pilot badge');
    if (app !== 'claude-desktop') {
      const learning = sheet.getByRole('checkbox', { name: de ? 'Wiederholte Arbeitsregeln erkennen' : 'Notice repeated working rules' });
      assert.equal(await learning.isChecked(), false);
      assert.equal(await sheet.getByRole('checkbox', { name: de ? 'Alltagsregeln in der lokalen Datei und im Skill aktuell halten' : 'Keep everyday rules current in the local file and skill' }).isChecked(), true);
      await learning.check();
      assert.match(await sheet.locator('[data-copy-command]').textContent(), / --learn-rules$/u);
      await learning.uncheck();
      if (app === 'claude-code') await ownerPictures(owner, prefix, 'working-rules-connect');
    }
    if (app === 'claude-desktop') {
      await ownerPictures(owner, prefix, 'connect-app');
      await checkDesktopDesign(owner, 'Connect an app ' + locale);
      await owner.setViewportSize({ width: 360, height: 800 });
      assert.ok(await sheet.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      const { violations } = await new AxeBuilder({ page: owner }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(violations.map(item => item.id), []);
      await owner.setViewportSize({ width: 1280, height: 800 });
    }
    await owner.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
  }
}

async function settingsPanes(owner, locale, prefix) {
  const german = locale.startsWith('de');
  const name = german ? 'Einstellungen' : 'Settings';
  const nav = owner.locator('.owner-nav').getByRole('link', { name, exact: true });
  const form = owner.locator('.settings-form');
  await nav.click();
  await form.locator('[data-settings-link="backup"]').waitFor();
  assert.equal(await owner.title(), name + ' — bleib');
  await ownerPictures(owner, prefix, 'settings-overview');
  for (const route of ['suggestions', 'backup', 'providerMemory', 'unlockMethods', 'chatAccess']) {
    const row = form.locator(`[data-settings-link="${route}"]`);
    await row.press('Enter');
    const pane = owner.locator(`[data-settings-pane="${route}"]`);
    await pane.locator('.grouped-list').first().waitFor();
    assert.equal(await nav.getAttribute('aria-current'), 'page');
    assert.equal(await pane.locator('details:not([data-provider-steps])').count(), 0);
    assert.equal(await owner.locator('h1.pane-title').evaluate(node => node === document.activeElement), true);
    await ownerPictures(owner, prefix, 'settings-' + route);
    await checkDesktopDesign(owner, `Settings ${locale} ${route}`);
    await owner.setViewportSize({ width: 360, height: 800 });
    const wide = await pane.evaluate(node => node.scrollWidth <= node.clientWidth + 1 ? [] : [...node.querySelectorAll('*')]
      .filter(item => item.getBoundingClientRect().right > node.getBoundingClientRect().right + 1)
      .map(item => `${item.tagName.toLowerCase()}.${item.className} “${item.textContent.slice(0, 40)}” ${Math.round(item.getBoundingClientRect().width)}px ${getComputedStyle(item).whiteSpace} in ${Math.round(node.clientWidth)}px ` + (() => { const out = []; for (let at = item; at && at !== node; at = at.parentElement) { const r = at.getBoundingClientRect(); out.push(`${at.tagName}.${at.className}[${Math.round(r.left)},${Math.round(r.width)}]`); } return out.join(' < '); })()).slice(0, 6));
    assert.deepEqual(wide, [], route + ' should fit at 360 px');
    const audit = await new AxeBuilder({ page: owner }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) })), [], route + ' accessibility');
    await owner.setViewportSize({ width: 1280, height: 800 });
    if (route === 'suggestions') await owner.goBack();
    else await owner.getByRole('button', { name: german ? 'Zurück zu den Einstellungen' : 'Back to Settings', exact: true }).click();
    await row.waitFor();
    await row.evaluate(node => new Promise((resolve, reject) => {
      const deadline = performance.now() + 2000;
      function check() {
        if (document.activeElement === node) resolve();
        else if (performance.now() > deadline) reject(new Error('Settings did not restore row focus'));
        else requestAnimationFrame(check);
      }
      check();
    }));
  }
}

async function libraryRepairs(owner, locale, prefix) {
  const de = locale.startsWith('de');
  const samples = [
    ['I like dark chocolate.', 'preferences', 'food'], ['I like dark chocolate', 'preferences', 'food'],
    ['I prefer green tea.', 'preferences', 'food'], ['I prefer green tea.', 'preferences', 'food', true],
    ['I like rail travel.', 'preferences', 'travel'], ['I prefer short answers.', 'preferences'],
    ['I work as an editor.', 'work'], ['I have asthma.', 'health'], ['I cycle on weekends.', 'activities'],
  ];
  for (const [body, kind, category, sensitive = kind === 'health'] of samples) {
    const written = await owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }),
      { action: 'new-memory', body, kind, category, sensitive });
    assert.equal(written.state, 'owner_ok');
  }
  const nav = owner.locator('.owner-nav');
  await nav.getByRole('link', { name: de ? 'Dein bleib' : 'Your bleib', exact: true }).click();
  // The categories are sidebar rows under Your bleib (Passwords): All first with every count, each represented category once.
  const group = nav.getByRole('group', { name: de ? 'Kategorien' : 'Categories', exact: true });
  const all = group.locator('[data-key=all]');
  await all.waitFor();
  // The writes above come from outside this window's own requests, so the library redraws once; read it after that.
  await owner.waitForFunction(() => {
    const count = document.querySelector('.owner-nav [data-key=all] .nav-count')?.textContent;
    return Number(count) > 0 && document.querySelectorAll('.memory-choice').length === Number(count);
  });
  await owner.waitForTimeout(500);
  const actual = await group.locator('.nav-item').evaluateAll(items => items.map(item => item.dataset.key));
  const rows = await owner.locator('.memory-choice').evaluateAll(items => Array.from(new Set(items.map(item => item.dataset.kind))));
  assert.equal(actual[0], 'all');
  assert.deepEqual([...actual].sort(), ['all', 'private', ...rows].sort());
  assert.ok(rows.includes('travel') && rows.includes('food') && rows.includes('work'));
  assert.equal(await all.locator('.nav-count').textContent(), String(await owner.locator('.memory-choice').count()));
  assert.equal(await all.getAttribute('aria-current'), 'page');
  // No pill row is left in the list column: it starts with search, then the duplicates line, then the list.
  assert.equal(await owner.locator('.split-list .category-pill, .category-pills').count(), 0);
  await ownerPictures(owner, prefix, 'au-sidebar-categories');
  // Choosing a category filters in place, keeps it in the URL across a reload, and Up and Down move through the rows.
  const food = group.locator('[data-key=food]');
  await food.click();
  await owner.waitForFunction(() => location.hash === '#your/food');
  assert.deepEqual(await owner.locator('.memory-choice').evaluateAll(items => [...new Set(items.map(item => item.dataset.kind))]), ['food']);
  await owner.reload();
  await group.locator('[data-key=food][aria-current=page]').waitFor();
  assert.deepEqual(await owner.locator('.memory-choice').evaluateAll(items => [...new Set(items.map(item => item.dataset.kind))]), ['food']);
  await food.focus();
  await owner.keyboard.press('ArrowUp');
  assert.equal(await owner.evaluate(() => document.activeElement?.getAttribute('data-key')), actual[actual.indexOf('food') - 1]);
  await all.click();
  await owner.waitForFunction(() => !location.hash);
  await owner.waitForFunction(() => [...document.querySelectorAll('.memory-choice')].filter(row => row.textContent.includes('dark chocolate')).length === 1);
  const suggestion = owner.locator('.nudge-row').getByRole('button', { name: de ? 'Prüfen' : 'Review', exact: true });
  await suggestion.waitFor();
  await suggestion.click();
  const duplicates = owner.locator('.review-split .split-list .memory-choice').filter({
    hasText: de ? 'Kopien' : 'copies',
  });
  // Identical copies are merged for the person (journey C P1-5), also when they differ only in closing punctuation
  // (review P2-15, the library above keeps one chocolate row); only copies that need a decision, such as one kept
  // Private, wait here.
  await duplicates.first().waitFor();
  assert.equal(await duplicates.filter({ hasText: 'dark chocolate' }).count(), 0);
  const groups = await duplicates.count();
  assert.ok(groups >= 1);
  const merge = owner.locator('.review-split .split-detail').getByRole('button', {
    name: de ? /^\d+ Objekte zusammenführen$/u : /^Merge \d+ Items$/u,
  });
  for (const row of await duplicates.all()) {
    await row.click();
    await merge.waitFor();
  }
  await ownerPictures(owner, prefix, 'as-duplicate-review');
  await merge.click();
  await owner.waitForFunction(([text, count]) => [...document.querySelectorAll('.review-split .split-list .memory-choice')]
    .filter(row => row.textContent.includes(text)).length < count, [de ? 'Kopien' : 'copies', groups]);
}

execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
await mkdir(output, { recursive: true });
await checkGeminiComposer(resolve(dir, 'dist/chrome'));
await checkClaudeIncognito(resolve(dir, 'dist/chrome'));
await checkPillPreviews(resolve(dir, 'dist/chrome'));
await checkComposerPlacement(resolve(dir, 'dist/chrome'));
await checkStableAutomatic(resolve(dir, 'dist/chrome'), output, waitFor);
// Promise audit P46/X07: backup and kit restore everything in a brand-new profile, passkey and passphrase, both files.
await checkRestoreRoundTrip(resolve(dir, 'dist/chrome'));
await checkCrossBuild(resolve(dir, 'dist/chrome'));
// Loop 2 P1-6, P2-4 to P2-6: the mark, one row and a calm waiting state on every lock surface; the popup unlocks in place.
await checkLockSurfaces(resolve(dir, 'dist/chrome'), resolve(output, 'lock'));
// Loop 4 security P1-1: Lock Automatically removes the key at the deadline with the worker stopped.
await checkAutoLock(resolve(dir, 'dist/chrome'));
// Loop 4 security P2-1, P2-2: a covered ask takes no click, and window.find cannot test its pills.
await checkClickjacking(resolve(dir, 'dist/chrome'));
// The private ask (founder, 30 Nov): bleib's own frame, its look in EN and DE, one tap, no leak of the words to the page,
// and only the person's own press on Share.
await checkPrivateAskLook(resolve(dir, 'dist/chrome'));
await checkPrivateAskLook(resolve(dir, 'dist/chrome'), 'de-DE');
await checkPrivateAskLeaks(resolve(dir, 'dist/chrome'));
await checkPrivateFirstSession(resolve(dir, 'dist/chrome'));
await checkPrivateUnpaired(resolve(dir, 'dist/chrome'));
await checkChatLanguage(resolve(dir, 'dist/chrome'));
await checkPrivateAskFit(resolve(dir, 'dist/chrome'));
await checkPrivateClickjack(resolve(dir, 'dist/chrome'));
// 30 Nov 2026: Always Add in ChatGPT keeps to the account its page draws, or asks once whether it is personal or work.
await checkChatGptScope(resolve(dir, 'dist/chrome'));
await checkImportRead(resolve(dir, 'dist/chrome'));
await checkPasskeyVaultTap(resolve(dir, 'dist/chrome'));
await checkPopupTell(resolve(dir, 'dist/chrome'));
await checkPrivateTap(resolve(dir, 'dist/chrome'));
await checkReloadOneCard(resolve(dir, 'dist/chrome'));
await checkBackupNeedsFolder(resolve(dir, 'dist/chrome'));
await checkWeakPassphrase(resolve(dir, 'dist/chrome'));
await checkChangePassphrase(resolve(dir, 'dist/chrome'));
await checkUnlockReusesWindow(resolve(dir, 'dist/chrome'));
await checkDeclinePrivate(resolve(dir, 'dist/chrome'));
await checkGermanTaskFacts(resolve(dir, 'dist/chrome'));
await checkUnlockFailStates(resolve(dir, 'dist/chrome'));
await checkUnlockFailStates(resolve(dir, 'dist/chrome'), 'de-DE');
await checkBringSheet(resolve(dir, 'dist/chrome'));
await checkBringSheet(resolve(dir, 'dist/chrome'), 'de-DE');
await checkPasteMemories(resolve(dir, 'dist/chrome'));
await checkPasteMemories(resolve(dir, 'dist/chrome'), 'de-DE');
await checkPageChange(resolve(dir, 'dist/chrome'));
await checkPasskeyFailStates(resolve(dir, 'dist/chrome'));
await checkImportTabClosed(resolve(dir, 'dist/chrome'));
await checkImportVolume(resolve(dir, 'dist/chrome'));
for (const memory of ['off', 'on', 'none']) await checkEmptyAnswer(resolve(dir, 'dist/chrome'), memory);
await checkSwitchOffFails(resolve(dir, 'dist/chrome'));
for (const locale of ['en-US', 'de-DE']) await checkSuggestedPassphrase(resolve(dir, 'dist/chrome'), locale);
await checkTourSwitchOff(resolve(dir, 'dist/chrome'));
await checkTourSwitchOffFallback(resolve(dir, 'dist/chrome'));
await checkSignedOutAndHidden(resolve(dir, 'dist/chrome'));
await checkAlwaysAddScope(resolve(dir, 'dist/chrome'), output, waitFor);
// LOOPFIX 6 findings 27 and 31: Search Your bleib searches in place at the composer; Your bleib selects, deletes and
// undoes many memories, and one AI's whole import, EN and DE.
for (const locale of ['en-US', 'de-DE']) {
  await checkComposerSearch(resolve(dir, 'dist/chrome'), locale);
  await checkLibrarySelect(resolve(dir, 'dist/chrome'), locale);
}
for (const [i, locale] of ['en-US', 'de-DE'].entries()) for (const color of ['light', 'dark']) {
  const browser = await brandedChrome(locale, color, !permissionDriver);
  const consoleProblems = watchExtensionConsole(browser.context);
  try {
    const version = await browser.protocol.send('Browser.getVersion');
    assert.match(version.product, /^Chrome\//u);
    await instrumentPasskeysAndFolder(browser.context);
    await developerMode(browser.context);
    const id = await browser.install(resolve(dir, 'dist/chrome'));
    const base = 'chrome-extension://' + id;
    {
      const extensions = await browser.context.newPage();
      await extensions.goto('chrome://extensions/?id=' + id);
      await extensions.getByRole('heading', { name: 'bleib', exact: true, level: 1 }).waitFor();
      const field = await extensions.locator('extensions-detail-view #description').innerText();
      const expected = await workerDescription(browser.context, id);
      assert.equal(field, expected);
      assert.match(field, i ? /^Dein KI-Gedächtnis/u : /^Own your AI memory/u);
      await extensions.screenshot({ path: resolve(output, locale + '-' + color + '-chrome-extensions.png') });
      await extensions.close();
      await checkToolbarIcons(browser.context, base);
    }
    const owner = await waitFor(() => browser.context.pages().find(page => page.url() === base + '/owner.html'), 'Setup tab did not open after installation');
    const worker = browser.context.serviceWorkers()[0] ?? await browser.context.waitForEvent('serviceworker');
    await owner.waitForLoadState();
    await checkFreshGrants(owner);
    const prefix = locale + '-' + color;
    if (i === 0 && color === 'light') await siteInstallation(browser, id);
    const opened = await nativePopup(browser, worker, base, prefix + '-popup-setup');
    assert.equal(await opened.read('document.documentElement.lang'), i ? 'de' : 'en');
    // Before setup the popup is one line and one primary, Set Up bleib; nothing asks to read drafts yet (journey loop 4 P2-1).
    assert.deepEqual(JSON.parse(await opened.read(`JSON.stringify([...document.querySelectorAll('#app button')].map(item => [item.textContent.trim(), item.classList.contains('primary')]))`)),
      [[i ? 'bleib einrichten' : 'Set Up bleib', true]]);
    assert.equal(await opened.read(`document.querySelector('#app p')?.textContent`), i
      ? 'Richte bleib ein, damit dein KI-Gedächtnis auf diesem Gerät bleibt.' : 'Set up bleib to keep your AI memory on this device.');
    await opened.read('window.close()');
    await owner.bringToFront();
    const cdp = await browser.context.newCDPSession(owner);
    await cdp.send('WebAuthn.enable');
    // Light runs create with PRF evaluated during create (one prompt); dark runs keep the hmac-secret fallback (two).
    const prfAtCreate = color === 'light';
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1',
      transport: 'usb', hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
      ...prfAtCreate ? { hasPrf: true } : { hasHmacSecret: true }, automaticPresenceSimulation: true } });
    const create = owner.getByRole('button', { name: passkey[i], exact: true });
    if (!await create.isVisible()) await owner.reload();
    await setupMenu(owner, prefix, i === 1);
    const expected = await setupMetrics(owner, create);
    assert.equal(expected.actionHeight, 36);
    // bleib.dev is granted at install, so creating the passkey opens no browser prompt.
    await create.click({ timeout: 10000 });
    await skipFirstImport(owner);
    await checkPasskeyMetrics(owner, cdp, authenticatorId, i === 1, prfAtCreate);
    const health = await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }));
    assert.equal(health.value.kitSaved, false);
    assert.equal(health.value.backupAt, undefined);
    const scope = await owner.evaluate(async () => ({
      origins: (await chrome.permissions.getAll()).origins ?? [],
      scripts: await chrome.scripting.getRegisteredContentScripts(),
    }));
    assert.deepEqual(scope, { origins: ['https://bleib.dev/*'], scripts: [] });
    await checkStoredPasskey(browser, output, prefix);
    await owner.bringToFront();
    await ownerPictures(owner, prefix, 'setup-complete');
    await owner.goto(base + '/owner.html#bring');
    const skip = owner.getByRole('button', { name: i ? 'Nicht jetzt' : 'Not Now', exact: true });
    await skip.waitFor();
    await ownerPictures(owner, prefix, 'ready');
    await owner.getByRole('checkbox', { name: 'ChatGPT', exact: true }).check();
    // The browser-owned site prompt has no driver on a headless display. Stand in for
    // a person who declines it once, which exercises the "Allow chat access" fallback.
    await owner.evaluate(() => {
      const request = chrome.permissions.request;
      chrome.permissions.request = async () => { chrome.permissions.request = request; return false; };
    });
    await owner.getByRole('button', { name: i ? 'Weiter' : 'Continue', exact: true }).click();
    await owner.getByRole('button', { name: i ? 'Zugriff auf Chats erlauben' : 'Allow Chat Access', exact: true }).waitFor();
    await ownerPictures(owner, prefix, 'site-permission');
    await skip.click();
    await owner.locator('.owner-window .owner-nav').waitFor();
    await ownerPictures(owner, prefix, 'owner');
    await checkEmptyActivity(owner, prefix, i === 1);
    await automaticFolder(owner, worker, i === 1, name => ownerPictures(owner, prefix, name));
    await settingsPanes(owner, locale, prefix);
    const panel = await browser.context.newPage();
    await panel.goto(base + '/popup.html');
    const consent = panel.getByRole('button', { name: i ? 'Lesen von Entwürfen erlauben' : 'Allow bleib to Read Drafts', exact: true }).first();
    await consent.or(panel.getByRole('searchbox')).waitFor();
    if (await consent.isVisible()) {
      await consent.click();
      await panel.getByRole('searchbox').waitFor();
    }
    await panel.close();
    await owner.bringToFront();
    const active = await nativePopup(browser, worker, base, prefix + '-popup-ready');
    assert.ok(await active.read('document.querySelector("input[type=search]") === document.activeElement'));
    assert.equal(await active.read('getComputedStyle(document.activeElement).outlineStyle'), 'none',
      'Automatic search focus has no keyboard ring');
    await active.read('window.close()');
    await owner.locator('.toolbar-lock').click();
    await owner.locator('.owner-window').waitFor({ state: 'detached' });
    await ownerPictures(owner, prefix, 'lock-passkey');
    await checkDesktopDesign(owner, prefix + ' passkey lock');
    const alternative = owner.locator('.lock-card .menu-trigger');
    await alternative.press('Enter');
    const recoveryItem = owner.getByRole('menuitem', { name: i ? 'Mit Wiederherstellungspaket öffnen' : 'Open with Recovery Kit', exact: true });
    await recoveryItem.press('Enter');
    // Recovery replaces the lock panel's contents (login window), with Escape or Back to return.
    const recovery = owner.locator('.lock-card .lock-recovery');
    await recovery.waitFor();
    await ownerPictures(owner, prefix, 'lock-recovery');
    await owner.keyboard.press('Escape');
    await recovery.waitFor({ state: 'detached' });
    const locked = await nativePopup(browser, worker, base, prefix + '-popup-locked');
    assert.ok(await locked.read('!document.querySelector("input[type=search]")'));
    await locked.read('window.close()');
    const unlock = owner.getByRole('button', { name: i ? 'Mit Passkey entsperren' : 'Unlock with Passkey', exact: true });
    await unlock.click();
    await owner.locator('.owner-window .owner-nav').waitFor();
    // Unlock is a real assertion: the key wrapped with the output from create opens with the output from get.
    assert.equal((await owner.evaluate(() => window.arOptions)).at(-1).operation, 'get');
    if (i === 0 && color === 'light') await checkLowEndDetector(browser, output);
    await owner.locator('.owner-nav').getByRole('link', { name: i ? 'Einstellungen' : 'Settings', exact: true }).click();
    // Per-site access lives only in Settings → Chat Access, one switch per AI (loop 1 P1-11); nothing is granted yet.
    await owner.getByRole('button', { name: i ? 'Chat-Zugriff' : 'Chat Access', exact: true }).click();
    const chatgptAccess = owner.locator('[data-settings-pane="chatAccess"]').getByRole('switch', { name: 'ChatGPT', exact: true });
    await chatgptAccess.waitFor();
    assert.equal(await chatgptAccess.isChecked(), false);
    await ownerPictures(owner, prefix, 'site-settings');
    await owner.getByRole('button', { name: i ? 'Zurück zu den Einstellungen' : 'Back to Settings', exact: true }).click();
    await owner.getByRole('button', { name: i ? 'KIs und Programme' : 'AIs and Tools', exact: true }).click();
    await owner.getByRole('heading', { name: i ? 'App verbinden' : 'Connect an app', exact: true }).waitFor();
    // The privacy promise names the kinds that ask each time, and a home city is an everyday detail (review P1-9).
    const promise = await owner.locator('.group-footer').filter({ hasText: i ? 'fragt bleib jedes Mal' : 'always asks before sharing' }).innerText();
    assert.match(promise, i ? /Gesundheit, Geld, anderen Personen, Kontakt, Ausweisen, Anmeldedaten/u : /health, money, people, contact, IDs, sign-in/u);
    assert.doesNotMatch(promise, i ? /Orte/u : /places|location/u);
    await appCommand(owner, locale, id, prefix);
    const sitePanel = await browser.context.newPage();
    await sitePanel.goto(base + '/popup.html');
    await sitePanel.setViewportSize({ width: 344, height: 600 });
    const sites = sitePanel.getByRole('button', { name: i ? 'bleib mit einer KI nutzen' : 'Use bleib with an AI', exact: true });
    assert.equal(await sitePanel.locator('details, summary').count(), 0);
    // The site-access subview replaces the main rows with Back in the header (Passwords menu bar), and Escape returns.
    const back = sitePanel.getByRole('button', { name: i ? 'Zurück' : 'Back', exact: true });
    await sites.press('Enter');
    await back.waitFor();
    assert.equal(await sites.isVisible(), false);
    await sitePanel.keyboard.press('Escape');
    await sites.waitFor();
    assert.ok(await sites.evaluate(node => node === document.activeElement));
    await sites.click();
    await sitePanel.getByRole('button', { name: 'ChatGPT', exact: true }).click();
    await sitePanel.getByRole('button', { name: i ? 'Zugriff erlauben' : 'Allow Access', exact: true }).waitFor();
    assert.equal(await sitePanel.locator('.popup-provider-rows [aria-pressed=true]').innerText(), 'ChatGPT');
    await sitePanel.getByRole('button', { name: 'ChatGPT', exact: true }).press('ArrowDown');
    assert.equal(await sitePanel.locator('.popup-provider-rows :focus').innerText(), 'Claude');
    checkPopup(await sitePanel.evaluate(popupMetrics));
    assert.deepEqual(await sitePanel.locator('body').evaluate(componentBounds), []);
    await sitePanel.screenshot({ path: resolve(output, prefix + '-popup-site-permission.png') });
    await sitePanel.close();
    await libraryRepairs(owner, locale, prefix);
    await checkChatSheet(owner, locale, state => ownerPictures(owner, prefix, state));
    await checkWorkingRules(owner, locale, state => ownerPictures(owner, prefix, state));
    await checkExtensionPages(browser, base, consoleProblems);
    assert.deepEqual(await extensionErrors(browser.context, id), [], 'chrome://extensions shows no Errors button after a full run');
    console.log(JSON.stringify({ locale, color, popupInteractiveMs: active.interactive, lockedPopupInteractiveMs: locked.interactive }));
    console.log(JSON.stringify({ browser: version.product, locale, color, popup: opened.metrics, install: true, passkey: true }));
  } finally { await browser.close(); }
}

await checkPermissionUpgrade(resolve(dir, 'dist/chrome'), output, waitFor);
await checkWebRPEvaluation(resolve(dir, 'dist/chrome'), output);
await checkNativeSitePrompts(resolve(dir, 'dist/chrome'), output, waitFor, process.env.BLEIB_NATIVE_PERMISSION_DRIVER);
if (process.env.BLEIB_CHROME_PERMISSIONS_ONLY === '1') process.exit(0);

// Measured spacing and centring of every key row, toolbar, menu, button and pill, light and dark.
execFileSync(process.execPath, ['test/chrome-geometry.mjs'], { cwd: dir, stdio: 'inherit',
  env: { ...process.env, BLEIB_SKIP_BUILD: '1', BLEIB_ARTIFACTS: resolve(output, 'geometry') } });
execFileSync(process.execPath, ['test/import-tour.mjs'], { cwd: dir, stdio: 'inherit',
  env: { ...process.env, BLEIB_PORT_BASE: process.env.BLEIB_PORT_BASE ?? '65400', BLEIB_REAL_CHROME: '1', BLEIB_ARTIFACTS: output } });
// The run's reveal survives a redraw or reload of the bleib window (real-site P0, 0.9.11).
execFileSync(process.execPath, ['test/chrome-import-redraw.mjs'], { cwd: dir, stdio: 'inherit' });
