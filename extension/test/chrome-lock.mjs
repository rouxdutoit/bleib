// Lock and unlock in Google Chrome, English and German, light and dark (loop 2 P1-6, P2-4, P2-5, P2-6):
// - the bleib mark (64 px) leads the window's lock screen, the chat's unlock window and the locked popup;
// - Other Ways to Unlock (leading) and Unlock with Passkey or Unlock (trailing) share one row at one height, centred
//   on one line (±0.5 px), with a passkey and with the passphrase;
// - while the passkey request is held open (a virtual authenticator with presence off) the default button keeps its
//   look and words, the line reads "Waiting for your passkey…", and Other Ways to Unlock or Escape withdraws the
//   request (its promise rejects with AbortError) and returns to the resting card; a failed request offers Try Again;
// - the chat's unlock window opens waiting, its card centred top to bottom in 400 × 340, titled at Title 2;
// - the locked popup unlocks in place, with the passkey and with the passphrase;
// - the popup's command rows are text-led and keep one order on day 1 and day 2, Use bleib with an AI taught by a tip.
// node test/chrome-lock.mjs (chrome.mjs runs it in the gate).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { attachPopup, brandedChrome } from './chrome-session.mjs';
import { skipFirstImport } from './first-import.mjs';

const phrase = 'lock surfaces fixture passphrase';
const words = {
  en: { create: 'Continue with Passkey', passkey: 'Unlock with Passkey', other: 'Other Ways to Unlock', unlock: 'Unlock', retry: 'Try Again',
    waiting: 'Waiting for your passkey…', resting: 'Unlock your bleib to see your memories.', title: 'bleib is locked', passphrase: 'Passphrase',
    failed: 'bleib couldn’t confirm your passkey.', window: 'Unlock to add to ChatGPT', settings: 'Settings', add: 'Add a Passphrase',
    newPhrase: 'New passphrase', confirm: 'Confirm', added: 'Passphrase added', search: 'Search memories', access: 'Use bleib with an AI',
    tip: 'Use bleib in your AIs', rows: ['Open bleib', 'Bring Your Memories', 'Settings', 'Use bleib with an AI'] },
  de: { create: 'Mit Passkey fortfahren', passkey: 'Mit Passkey entsperren', other: 'Anders entsperren', unlock: 'Entsperren', retry: 'Erneut versuchen',
    waiting: 'Warten auf deinen Passkey …', resting: 'Entsperre dein bleib, um deine Erinnerungen zu sehen.', title: 'bleib ist gesperrt', passphrase: 'Passphrase',
    failed: 'bleib konnte deinen Passkey nicht bestätigen.', window: 'Entsperren, um zu ChatGPT hinzuzufügen', settings: 'Einstellungen', add: 'Passphrase hinzufügen',
    newPhrase: 'Neue Passphrase', confirm: 'Bestätigen', added: 'Passphrase hinzugefügt', search: 'Erinnerungen suchen', access: 'bleib mit einer KI nutzen',
    tip: 'Nutze bleib in deinen KIs', rows: ['Dein bleib öffnen', 'Erinnerungen mitnehmen', 'Einstellungen', 'bleib mit einer KI nutzen'] },
};

async function waitFor(read, message, timeout = 8000) {
  const expires = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(40);
  } while (performance.now() < expires);
  throw new Error(message);
}

// The lock card as the person sees it: the mark, the old padlock, the line, and the footer row's two controls.
function lockMetrics() {
  const card = document.querySelector('.lock-card');
  const box = card.getBoundingClientRect();
  const row = card.querySelector('.setup-actions');
  const controls = row ? [...row.children].map(node => node.matches('.menu-anchor') ? node.querySelector('.menu-trigger') : node) : [];
  const primary = card.querySelector('.setup-actions > .primary');
  const style = primary && getComputedStyle(primary);
  const heading = card.querySelector(':scope > h1');
  return {
    mark: card.querySelector(':scope > .lock-mark')?.getBoundingClientRect().height ?? 0,
    padlock: card.querySelectorAll('.owner-icon, [data-symbol=lock]').length,
    line: card.querySelector(':scope > .lock-line')?.textContent ?? null,
    labels: controls.map(node => node.textContent.trim()),
    boxes: controls.map(node => { const b = node.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, height: b.height }; }),
    // Inside the card's padding, so the row keeps the card's symmetric inset.
    inside: controls.every(node => {
      const b = node.getBoundingClientRect();
      const style = getComputedStyle(card);
      return b.left >= box.left + parseFloat(style.paddingLeft) - 0.5 && b.right <= box.right - parseFloat(style.paddingRight) + 0.5;
    }),
    disabled: controls.map(node => node.disabled || node.hasAttribute('aria-disabled') || node.getAttribute('aria-busy') === 'true'),
    primary: style && { background: style.backgroundColor, color: style.color, opacity: style.opacity, label: primary.textContent.trim() },
    heading: heading && { size: getComputedStyle(heading).fontSize, leading: getComputedStyle(heading).lineHeight, height: heading.getBoundingClientRect().height },
    top: card.querySelector(':scope > .lock-mark')?.getBoundingClientRect().top,
    bottom: row?.getBoundingClientRect().bottom,
    viewport: innerHeight,
  };
}

function checkRow(metrics, labels, where) {
  assert.ok(Math.abs(metrics.mark - 64) < 0.5, `${where}: the bleib mark is 64 px tall, as on Setup (${metrics.mark})`);
  assert.equal(metrics.padlock, 0, `${where}: no padlock glyph`);
  assert.deepEqual(metrics.labels, labels, `${where}: Other Ways to Unlock leads, the unlock action trails`);
  const [other, unlock] = metrics.boxes;
  assert.ok(other.right <= unlock.left, `${where}: both controls sit in one row, leading then trailing ${JSON.stringify(metrics.boxes)}`);
  assert.equal(other.height, unlock.height, `${where}: one control height`);
  assert.ok(Math.abs((other.top + other.bottom) / 2 - (unlock.top + unlock.bottom) / 2) <= 0.5, `${where}: one centre line`);
  assert.ok(metrics.inside, `${where}: the row fits its card ${JSON.stringify(metrics.boxes)}`);
}

async function run(path, output, locale, color) {
  const lang = locale.slice(0, 2);
  const t = words[lang];
  const prefix = `${locale}-${color}`;
  const browser = await brandedChrome(locale, color);
  try {
    // Every passkey request bleib makes is recorded with how it ended, so a withdrawn one shows as AbortError.
    await browser.context.addInitScript(() => {
      if (location.protocol !== 'chrome-extension:' || !navigator.credentials) return;
      const get = navigator.credentials.get.bind(navigator.credentials);
      window.lockGets = [];
      navigator.credentials.get = options => {
        // The person dismissing the browser's passkey sheet, which a virtual authenticator cannot do.
        if (window.lockDismissNext) {
          window.lockDismissNext = false;
          return Promise.reject(new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'));
        }
        const entry = { state: 'pending' };
        window.lockGets.push(entry);
        const request = get(options);
        request.then(() => { entry.state = 'resolved'; }, error => { entry.state = error.name; });
        return request;
      };
    });
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    const page = await waitFor(() => browser.context.pages().find(item => item.url() === base + '/owner.html'), 'Setup did not open');
    await page.waitForLoadState();
    await page.setViewportSize({ width: 1280, height: 800 });
    const cdp = await browser.context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1',
      transport: 'usb', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } });
    const presence = enabled => cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled });
    const lastGet = () => page.evaluate(() => window.lockGets?.at(-1)?.state);
    const shot = async name => {
      await page.mouse.move(1, 1);
      await page.screenshot({ path: resolve(output, `${prefix}-${name}.png`), animations: 'disabled' });
    };
    const button = name => page.getByRole('button', { name, exact: true });
    // Measured with the pointer off the card, so a hover never reads as a changed look.
    const metrics = async () => { await page.mouse.move(1, 1); return page.evaluate(lockMetrics); };

    await button(t.create).click({ timeout: 15_000 });
    await skipFirstImport(page).catch(async error => {
      await shot('setup-failed');
      throw new Error(`${prefix}: creating the bleib did not finish: ${(await page.locator('main').innerText()).slice(0, 400)}`, { cause: error });
    });
    // Loop 4 design P2-6: from the window, the first Tab stop is in the list's column (its toolbar), never Lock.
    await page.locator('.workspace').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('.split-list')) && !document.activeElement.matches('.toolbar-lock')), true,
      `${prefix}: the first Tab stop is ${await page.evaluate(() => document.activeElement?.className || document.activeElement?.tagName)}`);
    // A passphrase as well, so Other Ways to Unlock offers it and its row is measured too.
    await page.locator('.owner-nav').getByRole('link', { name: t.settings, exact: true }).click();
    await page.locator('[data-settings-link="unlockMethods"]').click();
    await button(t.add).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(t.newPhrase, { exact: true }).fill(phrase);
    await dialog.getByLabel(t.confirm, { exact: true }).fill(phrase);
    await dialog.getByRole('button', { name: t.add, exact: true }).click();
    await dialog.getByRole('button', { name: t.added, exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    // Loop 4 journey P2-11: with a passkey and a passphrase, a fresh proof (here the readable export) asks for the
    // passkey first and keeps the passphrase one click away.
    await page.goto(base + '/owner.html#settings/backup');
    await button(lang === 'de' ? 'Lesbare Kopie exportieren …' : 'Export Readable Copy…').click();
    const proofDialog = page.locator('dialog[open]');
    await proofDialog.getByText(lang === 'de' ? 'Bestätige mit deinem Passkey.' : 'Confirm with your passkey.', { exact: true }).waitFor();
    assert.equal(await proofDialog.getByLabel(t.passphrase, { exact: true }).count(), 0, `${prefix}: the export asks for the passphrase although a passkey exists`);
    await proofDialog.getByRole('button', { name: lang === 'de' ? 'Passphrase verwenden' : 'Use a Passphrase Instead', exact: true }).click();
    await proofDialog.getByLabel(t.passphrase, { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await proofDialog.waitFor({ state: 'detached' });

    // The window's lock screen, resting.
    await page.locator('.toolbar-lock').click();
    const unlock = button(t.passkey);
    await unlock.waitFor();
    await page.getByRole('heading', { name: t.title, exact: true }).waitFor();
    const resting = await metrics();
    checkRow(resting, [t.other, t.passkey], `${prefix} lock screen`);
    assert.equal(resting.line, t.resting);
    await shot('lock-passkey');

    // Waiting: the request is held open; the card stays itself and says so.
    await presence(false);
    await unlock.click();
    await waitFor(async () => (await metrics()).line === t.waiting, `${prefix}: the line never said it was waiting`);
    const waiting = await metrics();
    assert.equal(await lastGet(), 'pending');
    checkRow(waiting, [t.other, t.passkey], `${prefix} waiting`);
    assert.deepEqual(waiting.primary, resting.primary, `${prefix}: the default button keeps its look and words while waiting`);
    // Loop 3 P2-2: under the pointer that pressed it, too, the default button never looks dimmed or busy.
    await unlock.hover();
    assert.deepEqual((await metrics()).primary, resting.primary, `${prefix}: the default button looks dimmed while waiting under the pointer`);
    assert.deepEqual(waiting.disabled, [false, false], `${prefix}: both controls stay live while waiting`);
    await shot('lock-passkey-waiting');
    // Other Ways to Unlock withdraws the request and offers the alternatives.
    await button(t.other).click();
    await page.getByRole('menu', { name: t.other }).waitFor();
    await waitFor(async () => await lastGet() === 'AbortError', `${prefix}: Other Ways to Unlock left the passkey request open`);
    assert.equal((await metrics()).line, t.resting);
    assert.equal((await metrics()).primary.label, t.passkey);
    await page.keyboard.press('Escape');
    await page.getByRole('menu', { name: t.other }).waitFor({ state: 'hidden' });
    // Escape withdraws it too.
    await unlock.click();
    await waitFor(async () => (await metrics()).line === t.waiting, `${prefix}: no waiting line on the second request`);
    await page.keyboard.press('Escape');
    await waitFor(async () => await lastGet() === 'AbortError', `${prefix}: Escape left the passkey request open`);
    assert.equal((await metrics()).line, t.resting);

    // A dismissed or failed request returns to the resting card with Try Again.
    await presence(true);
    await page.evaluate(() => { window.lockDismissNext = true; });
    await unlock.click();
    await button(t.retry).waitFor();
    const failed = await metrics();
    checkRow(failed, [t.other, t.retry], `${prefix} try again`);
    assert.equal(failed.line, t.failed);
    await shot('lock-passkey-try-again');
    // Loop 4 journey P2-14: switching to the passphrase leaves the passkey's error behind.
    await button(t.other).click();
    await page.getByRole('menuitem', { name: t.passphrase, exact: true }).click();
    await page.getByLabel(t.passphrase, { exact: true }).waitFor();
    assert.equal((await metrics()).line, t.resting, `${prefix}: the passkey's error stayed above the passphrase`);
    await button(t.other).click();
    await page.getByRole('menuitem', { name: t.passkey, exact: true }).click();
    await button(t.passkey).click();
    await page.locator('.owner-nav').waitFor();

    // The passphrase: the field, then the same row.
    await page.locator('.toolbar-lock').click();
    await unlock.waitFor();
    await button(t.other).click();
    await page.getByRole('menuitem', { name: t.passphrase, exact: true }).click();
    await page.getByLabel(t.passphrase, { exact: true }).waitFor();
    checkRow(await metrics(), [t.other, t.unlock], `${prefix} passphrase`);
    await shot('lock-passphrase');

    // The chat's unlock window: 400 × 340, waiting at once, the card centred top to bottom, the title at Title 2.
    await presence(false);
    await page.setViewportSize({ width: 400, height: 340 });
    await page.goto(base + '/owner.html#unlock/chatgpt');
    await waitFor(async () => (await metrics()).line === t.waiting, `${prefix}: the unlock window did not open waiting`);
    const opened = await metrics();
    checkRow(opened, [t.other, t.passkey], `${prefix} unlock window`);
    assert.deepEqual(opened.primary, resting.primary, `${prefix}: the unlock window opens on the default button, not a dimmed capsule`);
    assert.deepEqual(opened.disabled, [false, false]);
    assert.deepEqual([opened.heading.size, opened.heading.leading], ['17px', '22px'], `${prefix}: the window title is Title 2`);
    assert.equal(opened.heading.height, 22, `${prefix}: “${t.window}” stays on one line`);
    assert.ok(Math.abs(opened.top - (opened.viewport - opened.bottom)) <= 1, `${prefix}: the unlock card is centred top to bottom (${opened.top} above, ${opened.viewport - opened.bottom} below)`);
    await shot('unlock-window-waiting');
    await page.keyboard.press('Escape');
    await waitFor(async () => await lastGet() === 'AbortError', `${prefix}: Escape left the unlock window's request open`);
    assert.equal((await metrics()).line, lang === 'de' ? 'Danach bringt dich bleib zurück in den Chat.' : 'Then bleib takes you back to the chat.');
    await shot('unlock-window');
    // With the passphrase too, the card fits a headed popup window, whose title bar takes up to 60 px of the 340.
    await button(t.other).click();
    await page.getByRole('menuitem', { name: t.passphrase, exact: true }).click();
    await page.getByLabel(t.passphrase, { exact: true }).waitFor();
    const typed = await metrics();
    checkRow(typed, [t.other, t.unlock], `${prefix} unlock window passphrase`);
    const inset = await page.locator('.lock-card').evaluate(card => parseFloat(getComputedStyle(card).paddingTop) + parseFloat(getComputedStyle(card).paddingBottom));
    assert.ok(typed.bottom - typed.top + inset <= 340 - 60, `${prefix}: the passphrase unlock window needs ${typed.bottom - typed.top + inset} px`);
    assert.ok(Math.abs(typed.top - (typed.viewport - typed.bottom)) <= 1, `${prefix}: the passphrase unlock card is centred top to bottom`);
    await shot('unlock-window-passphrase');

    // The locked popup, as a tab at the popover's width: the same card, unlocking in place with the passkey…
    await presence(true);
    await page.setViewportSize({ width: 344, height: 600 });
    await page.goto(base + '/popup.html');
    await unlock.waitFor();
    const popupLocked = await metrics();
    checkRow(popupLocked, [t.other, t.passkey], `${prefix} popup`);
    assert.equal(popupLocked.line, t.resting);
    assert.equal(await page.locator('input[type=search]').count(), 0);
    await shot('popup-locked');
    await unlock.click();
    await page.getByRole('searchbox', { name: t.search }).waitFor();
    // Text-led rows in one order; while no AI is allowed a tip teaches Use bleib with an AI instead of moving its row.
    const rows = () => page.evaluate(() => ({
      labels: [...document.querySelectorAll('.popup-main > .module-list > .owner-cell')].map(row => row.querySelector('strong')?.textContent.trim() ?? row.textContent.trim()),
      symbols: document.querySelectorAll('.popup-main > .module-list .row-symbol').length,
      promoted: document.querySelectorAll('.popup-promoted').length,
      // Loop 4 design P2-7: only the row that drills into a sub-view ends in a chevron.
      drill: [...document.querySelectorAll('.popup-main > .module-list > .owner-cell')].filter(row => row.querySelector('.chevron'))
        .map(row => row.querySelector('strong')?.textContent.trim() ?? row.textContent.trim()),
    }));
    await page.locator('[data-tip="popup-chat-access"]').waitFor();
    const day1 = await rows();
    assert.deepEqual(day1, { labels: t.rows, symbols: 0, promoted: 0, drill: [t.access] }, `${prefix}: popup rows on day 1`);
    await shot('popup-day1');
    // …and with the passphrase.
    await page.locator('.toolbar-lock').click();
    await unlock.waitFor();
    await button(t.other).click();
    await page.getByRole('menuitem', { name: t.passphrase, exact: true }).click();
    await page.getByLabel(t.passphrase, { exact: true }).fill(phrase);
    checkRow(await metrics(), [t.other, t.unlock], `${prefix} popup passphrase`);
    await shot('popup-locked-passphrase');
    await page.keyboard.press('Enter');
    await page.getByRole('searchbox', { name: t.search }).waitFor();

    // Tell bleib from the popup (journey loop 4 P1-6): type a sentence, Return saves it in place with Undo, Private as Private.
    const de = lang === 'de';
    const search = page.getByRole('searchbox', { name: t.search });
    const found = query => page.evaluate(query => chrome.runtime.sendMessage({ action: 'popup-search', query, language: document.documentElement.lang }), query);
    const everyday = de ? 'Ich mag Jasmintee.' : 'I like jasmine tea.';
    await search.fill(everyday);
    const tellRow = page.locator('.popup-search-results > button').first();
    await tellRow.filter({ hasText: de ? `„${everyday}“ in bleib speichern` : `Save “${everyday}” to bleib` }).waitFor();
    await search.press('Enter');
    const told = page.locator('.popup-told');
    await told.getByRole('heading', { name: de ? 'Gespeichert. Jetzt gehört es dir.' : 'Saved. It’s yours now.', exact: true }).waitFor();
    assert.equal(await search.inputValue(), '', `${prefix}: the field clears for the next thing`);
    assert.equal(await page.locator('.search-clear').count(), 1); assert.equal(await page.locator('.search-clear').isHidden(), true, `${prefix}: the empty search field still shows its clear button`);
    assert.ok((await found(de ? 'Jasmintee' : 'jasmine')).value.length, `${prefix}: the popup saved the sentence`);
    await shot('popup-told');
    // The pill's × is the 18 px circle every bleib card uses, never a stretched result-row button.
    const cross = await told.locator('.pill-remove').evaluate(node => { const box = node.getBoundingClientRect(); return [box.width, box.height]; });
    assert.deepEqual(cross, [18, 18], `${prefix}: the told pill’s × is ${cross.join(' × ')} px`);
    await told.locator('.pill-remove').click();
    await told.waitFor({ state: 'detached' });
    assert.equal((await found(de ? 'Jasmintee' : 'jasmine')).value.length, 0, `${prefix}: Undo takes it out again`);
    const sensitive = de ? 'Ich habe Diabetes.' : 'I have diabetes.';
    await search.fill(sensitive);
    await tellRow.filter({ hasText: sensitive }).waitFor();
    await search.press('Enter');
    await told.getByRole('heading', { name: de ? 'Als privat gespeichert' : 'Saved as private', exact: true }).waitFor();
    await told.locator('.pill-remove').click();
    await told.waitFor({ state: 'detached' });

    // Day 2: the same rows in the same order; the tip may teach once more (TipKit's display count), the row never moves.
    await page.evaluate(async () => {
      const { bleibTipsV1: tips } = await chrome.storage.local.get('bleibTipsV1');
      for (const key of Object.keys(tips.firstAt ?? {})) tips.firstAt[key] -= 864e5;
      for (const key of Object.keys(tips.lastShown ?? {})) tips.lastShown[key] -= 864e5;
      tips.generation = (tips.generation ?? 0) + 1;
      await chrome.storage.local.set({ bleibTipsV1: tips });
    });
    await page.reload();
    await page.getByRole('searchbox', { name: t.search }).waitFor();
    const tip = page.locator('[data-tip="popup-chat-access"]');
    await tip.waitFor();
    assert.deepEqual(await rows(), day1, `${prefix}: popup rows on day 2 keep day 1's order`);
    await shot('popup-day2');
    // Once every AI is in, Bring Your Memories leaves the popup (journey loop 4 P2-10); Review → Import keeps it.
    const sites = ['chatgpt', 'claude', 'gemini'];
    await page.evaluate(sites => { for (const site of sites) localStorage.setItem('importedProvidersV1:' + site, 'yes'); }, sites);
    await page.reload();
    await page.getByRole('searchbox', { name: t.search }).waitFor();
    assert.deepEqual((await rows()).labels, t.rows.filter(row => row !== t.rows[1]), `${prefix}: Bring Your Memories stays after every AI is in`);
    await page.evaluate(sites => { for (const site of sites) localStorage.removeItem('importedProvidersV1:' + site); }, sites);
    // Loop 3 P2-4: the tip points at the row and has no button of its own; the row opens the site-access subview.
    assert.equal(await tip.locator('.tip-action').count(), 0, `${prefix}: the popup offers Use bleib with an AI twice`);
    await page.getByRole('button', { name: lang === 'de' ? 'bleib mit einer KI nutzen' : 'Use bleib with an AI' }).click();
    await page.getByRole('button', { name: 'ChatGPT', exact: true }).waitFor();

    // The real toolbar popup, locked: the same card.
    await page.goto(base + '/owner.html');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('.toolbar-lock').click();
    await page.getByLabel(t.passphrase, { exact: true }).waitFor();
    const worker = browser.context.serviceWorkers().find(item => item.url().startsWith(base)) ?? await browser.context.waitForEvent('serviceworker');
    await worker.evaluate(() => chrome.action.openPopup());
    const command = await attachPopup(browser.protocol, base + '/popup.html');
    const read = async expression => (await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
    await waitFor(() => read('Boolean(document.querySelector(".lock-card .setup-actions > .primary"))'), `${prefix}: native popup lock card`);
    checkRow(await read(`(${lockMetrics})()`), [t.other, t.unlock], `${prefix} native popup`);
    const capture = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(resolve(output, `${prefix}-popup-locked-native.png`), Buffer.from(capture.data, 'base64'));
    await read('window.close()');
  } finally { await browser.close(); }
}

export async function checkLockSurfaces(path, output) {
  await mkdir(output, { recursive: true });
  // BLEIB_LOCK_ONLY=de-DE-dark runs one combination while iterating.
  for (const locale of ['en-US', 'de-DE']) for (const color of ['light', 'dark']) {
    if (!process.env.BLEIB_LOCK_ONLY || process.env.BLEIB_LOCK_ONLY === `${locale}-${color}`) await run(path, output, locale, color);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  await checkLockSurfaces(resolve(dir, 'dist/chrome'), resolve(process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/lock')));
  console.log(JSON.stringify({ lockSurfaces: 'green' }));
}
