import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const out = process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/import-draft');
const phrase = 'synthetic passphrase for an occupied draft';
const ownDraft = 'My own message stays here until I send it.';
const personalThread = '/claude/chat/own-message';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const send = (page, message) => page.evaluate(message => window.bleibFixtureOwner(message), message);
const command = (page, fields) => send(page, { action: 'owner', command: fields });
const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const sent = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('j33-sent') ?? '[]'));

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const normal = fixture(url);
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(normal.replace('<script>\nwindow.events', `<script>
    const restored = sessionStorage.getItem('restored-import-draft');
    if (restored) {
      const editor = document.querySelector('.composer-dock [role="textbox"]');
      editor.innerText = restored;
      editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }
    document.addEventListener('click', event => {
      const send = event.target.closest('#provider-send');
      if (!send) return;
      const box = send.parentElement.querySelector('[role="textbox"]');
      if (sessionStorage.getItem('restore-on-reload') && !restored && !event.isTrusted) {
        event.stopImmediatePropagation();
        return;
      }
      const messages = JSON.parse(sessionStorage.getItem('j33-sent') || '[]');
      messages.push({ trusted: event.isTrusted, text: box.innerText });
      sessionStorage.setItem('j33-sent', JSON.stringify(messages));
      if (!event.isTrusted || restored) return;
      // A provider can accept Send before it clears the draft and opens the conversation.
      event.stopImmediatePropagation();
      setTimeout(() => {
        location.assign(${JSON.stringify(personalThread)});
      }, 900);
    }, true);
    window.events`));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const local = `http://127.0.0.1:${server.address().port}`;
const chatUrl = local + fixturePaths.claude.chat;

async function checkSurface(page, selector) {
  const result = await new AxeBuilder({ page }).include(selector).withTags(tags).analyze();
  assert.deepEqual(result.violations.map(item => item.id), []);
}

async function capture(owner, ai, locale, line) {
  for (const width of [360, 1280, 1440]) for (const color of ['light', 'dark']) {
    for (const [page, surface] of [[owner, 'owner'], [ai, 'page']]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
      await page.emulateMedia({ colorScheme: color, reducedMotion: 'reduce' });
      const expected = surface === 'page' ? (locale === 'de-DE' ? 'Sende oder lösche sie, dann fragt bleib.' : 'Send or clear it, then bleib asks.') : line;
      await text(page, expected).waitFor();
      if (surface === 'page') {
        const card = page.locator('.tour-card');
        assert.equal(await card.locator('.chat-ask-sub').evaluate(node => getComputedStyle(node).whiteSpace), 'nowrap');
        assert.ok((await card.boundingBox()).height <= 64);
      }
      await checkSurface(page, surface === 'owner' ? 'dialog.import-checklist-dialog' : 'html');
      if (width !== 1440) await page.screenshot({ path: join(out, `F9-${surface}-${locale}-${color}-${width}.png`), animations: 'disabled' });
    }
  }
  for (const page of [owner, ai]) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const expected = page === ai ? (locale === 'de-DE' ? 'Sende oder lösche sie, dann fragt bleib.' : 'Send or clear it, then bleib asks.') : line;
    await text(page, expected).waitFor();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
    const area = await text(page, expected).boundingBox();
    assert.ok(area.x >= -1 && area.x + area.width <= 1281);
    await page.evaluate(() => { document.documentElement.style.removeProperty('zoom'); });
    await page.emulateMedia({ colorScheme: 'light', forcedColors: 'none', reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
  }
}

async function openPicker(owner, t) {
  await owner.goto(new URL('#bring', owner.url()).href);
  const sheet = owner.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen') });
  for (const name of ['ChatGPT', 'Gemini']) await sheet.getByRole('checkbox', { name, exact: true }).uncheck();
  await button(sheet, t('Continue', 'Weiter')).click();
  return sheet;
}

async function emptyImport(owner, t, context) {
  const page = context.waitForEvent('page');
  const sheet = await openPicker(owner, t);
  const ai = await page;
  await ai.waitForURL(chatUrl);
  await ai.waitForFunction(() => window.events.some(event => event.type === 'script-send'));
  await ai.evaluate(() => window.fixtureReply(JSON.stringify({ format: 'bleib-import', version: 2, source: 'claude', language: 'en',
    about: [], memories: [], preferences: [] })));
  await button(sheet, t('Done', 'Fertig')).click();
  await sheet.waitFor({ state: 'detached' });
}

async function protection(owner, t, context) {
  // The actual empty-import finish path offered protection on every run before the session deferral.
  await owner.evaluate(() => localStorage.setItem('pinCoachSeenV1', 'yes'));
  const protect = owner.getByRole('dialog', { name: t('Protect your bleib', 'Dein bleib schützen') });
  await emptyImport(owner, t, context);
  await protect.waitFor();
  await button(protect, t('Not Now', 'Später')).click();
  await protect.waitFor({ state: 'detached' });
  assert.equal((await send(owner, { action: 'protection-after-import' })).state, 'quiet');
  await emptyImport(owner, t, context);
  await owner.waitForFunction(() => !document.querySelector('dialog.import-checklist-dialog[open]'));
  assert.equal(await protect.count(), 0);
  assert.equal((await command(owner, { action: 'new-memory', sensitive: false, body: 'I am vegetarian.' })).state, 'owner_ok');
  assert.equal((await send(owner, { action: 'protection-after-import' })).state, 'tip');
  await emptyImport(owner, t, context);
  await protect.waitFor();
  await button(protect, t('Not Now', 'Später')).click();
}

async function restoredImport(owner, t, context) {
  const ai = await context.newPage();
  await ai.goto(chatUrl);
  await ai.evaluate(() => sessionStorage.setItem('restore-on-reload', 'yes'));
  await openPicker(owner, t);
  const editor = ai.getByRole('textbox', { name: 'Message' });
  const waiting = text(ai, t('Press Send in Claude', 'Sende in Claude'));
  await waiting.waitFor();
  const question = await editor.innerText();
  if (process.env.BLEIB_ARTIFACTS) await ai.screenshot({ path: join(out, 'F1-press-send-' + await owner.locator('html').getAttribute('lang') + '.png') });
  assert.match(question, /bleib-import/u);
  await ai.evaluate(question => sessionStorage.setItem('restored-import-draft', question), question);
  await ai.reload();
  await waiting.waitFor();
  // Let the usual automatic Send window elapse with the restored request still in the composer.
  await ai.waitForTimeout(1400);
  assert.equal(await editor.innerText(), question);
  assert.deepEqual(await sent(ai), []);
  await button(ai, 'Send').click();
  assert.deepEqual(await sent(ai), [{ trusted: true, text: question }]);
  await ai.evaluate(() => window.fixtureReply(JSON.stringify({
    format: 'bleib-import', version: 2, source: 'claude', language: 'en', about: ['I am vegetarian.'], memories: [], preferences: [],
  })));
  const review = owner.locator('dialog.import-review-sheet[open]');
  await review.getByRole('checkbox', { name: 'I am vegetarian.' }).waitFor({ timeout: 5000 });
  await button(review, t('Leave Claude’s Memory On', 'Gedächtnis von Claude anlassen')).click();
  await owner.waitForFunction(async () => (await window.bleibFixtureOwner({ action: 'owner', command: { action: 'memory-index' } })).value.items.length === 1);
  assert.deepEqual(await sent(ai), [{ trusted: true, text: question }]);
}

async function scenario(locale, method) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  const { context, install, close } = await brandedChrome(locale);
  try {
    context.setDefaultTimeout(14_000);
    await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === local ? route.continue() : route.abort());
    const id = await install(join(dir, 'dist/fixture-chrome'));
    const address = `chrome-extension://${id}/owner.html`;
    const owner = context.pages().find(page => page.url() === address)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === address });
    await owner.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
    assert.equal((await send(owner, { action: 'vault-create', passphrase: phrase })).state, 'owner_ok');
    await giveChatAccess(owner);
    if (method === 'reload') { await restoredImport(owner, t, context); return; }
    if (method === 'protection') { await protection(owner, t, context); return; }
    const ai = await context.newPage();
    await ai.goto(chatUrl);
    const editor = ai.getByRole('textbox', { name: 'Message' });
    await editor.fill(ownDraft);
    const before = context.pages().length;
    const sheet = await openPicker(owner, t);
    const line = t('Send or clear your unsent message in Claude so bleib can ask right after.',
      'Sende oder lösche deine ungesendete Nachricht in Claude, damit bleib gleich danach fragen kann.');
    await text(ai, t('Unsent message in Claude', 'Ungesendete Nachricht in Claude')).waitFor();
    await text(sheet, line).waitFor();
    assert.equal(await editor.innerText(), ownDraft);
    assert.equal(context.pages().length, before);
    assert.deepEqual(await sent(ai), []);
    assert.equal(await sheet.getByText(/Opening|Wird geöffnet/u).count(), 0);
    if (method === 'clear') await capture(owner, ai, locale, line);
    await ai.bringToFront();
    if (method === 'clear') {
      await editor.press('Control+a');
      await editor.press('Backspace');
    } else {
      await button(ai, 'Send').click();
      assert.equal(await editor.innerText(), ownDraft, 'the provider has not cleared the composer yet');
      assert.deepEqual(await sent(ai), [{ trusted: true, text: ownDraft }]);
    }
    await ai.waitForFunction(() => window.events.some(event => event.type === 'script-send'));
    const messages = await sent(ai);
    if (method === 'send') assert.deepEqual(messages.shift(), { trusted: true, text: ownDraft });
    assert.equal(messages.length, 1);
    assert.equal(messages[0].trusted, false);
    assert.match(messages[0].text, /bleib-import/u);
    assert.equal(ai.url(), chatUrl, 'the import question went to a fresh chat');
    await ai.evaluate(() => window.fixtureReply(JSON.stringify({ format: 'bleib-import', version: 2, source: 'claude', language: 'en',
      about: ['I am vegetarian.'], memories: [], preferences: [] })));
    const review = owner.locator('dialog.import-review-sheet[open]');
    await review.getByRole('checkbox', { name: 'I am vegetarian.' }).waitFor();
    await button(review, t('Leave Claude’s Memory On', 'Gedächtnis von Claude anlassen')).click();
    await owner.waitForFunction(async () => (await window.bleibFixtureOwner({ action: 'owner', command: { action: 'memory-index' } })).value.items.length === 1);
  } finally { await close(); }
}

try {
  await mkdir(out, { recursive: true });
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
    BLEIB_FIXTURE_ORIGIN: local, BLEIB_FIXTURE_SUITE: 'fixture' } });
  let failures = 0;
  const runs = [['en-US', 'clear'], ['de-DE', 'clear'], ['en-US', 'send'], ['en-US', 'protection'], ['en-US', 'reload'], ['de-DE', 'reload']];
  for (const [locale, method] of runs) {
    try { await scenario(locale, method); console.log(`PASS ${locale} ${method}`); }
    catch (error) { failures++; console.error(`FAIL ${locale} ${method}`, error); }
  }
  console.log(`Occupied draft and recovery pacing: ${runs.length - failures} passed, ${failures} failed`);
  if (failures) process.exitCode = 1;
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
