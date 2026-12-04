import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/import-read-modes');
const phrase = 'test passphrase for import read modes';
const clipboard = { permissions: ['clipboardRead'] };
const site = 'chatgpt';
const memory = 'I prefer aisle seats.';
const oldMemory = 'I prefer window seats.';
const surroundingText = 'I always wear a blue coat.';
const reply = fact => JSON.stringify({ format: 'bleib-import', source: site, about: [], preferences: [fact], memories: [] });

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(fixture(url).replace('<script>\nwindow.events', `<script>
    // Leave Send to the fixture user so the pre-Send baseline can be checked.
    document.addEventListener('click', event => {
      if (!event.isTrusted && event.target.closest('#provider-send')) event.stopImmediatePropagation();
    }, true);
    window.events`).replace('</body>', `<script>
    document.addEventListener('click', event => {
      const copy = event.target.closest('button[aria-label="Copy message"]');
      if (event.isTrusted && copy) {
        navigator.clipboard.writeText(copy.parentElement.querySelector('code').textContent).then(() => {
          copy.dataset.copied = '';
        });
      }
    });
  </script></body>`));
});
const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const state = page => page.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1);

async function setUp(owner, t) {
  await button(owner, t('Other Options', 'Weitere Optionen')).click();
  await owner.getByRole('menuitem', { name: t('Use a Passphrase Instead', 'Passphrase verwenden') }).click();
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(Confirm|Bestätigen)$/u).fill(phrase);
  await button(owner, t('Create Your bleib', 'Dein bleib erstellen')).click();
  await skipFirstImport(owner);
}

async function start(owner, ai, t, enabled) {
  await owner.goto(owner.url().split('#')[0] + '#bring');
  const picker = owner.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen') });
  for (const name of ['Claude', 'Gemini']) await picker.getByRole('checkbox', { name, exact: true }).uncheck();
  const privacy = picker.getByRole('link', { name: t('How bleib handles your data…', 'So geht bleib mit deinen Daten um …') });
  await privacy.click();
  const data = owner.getByRole('dialog', { name: t('How bleib handles your data', 'So geht bleib mit deinen Daten um') });
  const expected = enabled
    ? t('bleib checks for its question in that chat and reads only the list in the reply.',
      'bleib prüft, ob seine Frage in diesem Chat steht, und liest nur die Liste in der Antwort darauf.')
    : t('bleib reads only what you copy.', 'bleib liest nur, was du kopierst.');
  const row = data.locator('dt').filter({ hasText: t('What bleib reads', 'Was bleib liest') });
  assert.equal(await row.evaluate(label => label.nextElementSibling.textContent), expected);
  await text(data, t('One question, bleib’s import prompt, in a new chat with each AI you choose. bleib sends it for you from your own account once you choose Continue.',
    'Eine Frage, die Import-Anfrage von bleib, in einem neuen Chat mit jeder KI, die du wählst. bleib sendet sie für dich aus deinem eigenen Konto, sobald du „Weiter“ wählst.')).waitFor();
  assert.deepEqual(await ai.evaluate(() => window.events), [], 'opening the data sheet did not send the prompt');
  await button(data, t('Done', 'Fertig')).click();
  const loaded = ai.waitForEvent('load');
  await button(picker, t('Continue', 'Weiter')).click();
  await loaded;
  await ai.locator('.tour-card').waitFor();
}

async function capture(page, surface, locale) {
  const selector = surface === 'provider' ? '.tour-card' : 'dialog.import-review-sheet';
  const panel = page.locator(selector);
  for (const [width, height] of [[360, 800], [1280, 800], [1440, 900]]) for (const colorScheme of ['light', 'dark']) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    assert.ok(await panel.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      return node.scrollWidth <= node.clientWidth + 1 && bounds.left >= 0 && bounds.right <= innerWidth;
    }), `${surface} ${locale} ${width} ${colorScheme} reflows`);
    const result = await new AxeBuilder({ page }).include(surface === 'provider' ? 'html' : selector)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(result.violations.map(({ id }) => id), [], `${surface} ${locale} ${width} ${colorScheme}`);
    if (width === 1280 && colorScheme === 'light') {
      await page.screenshot({ path: join(output, `copy-only-${locale}-${surface}.png`), animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  assert.ok(await panel.evaluate(node => {
    document.documentElement.style.zoom = '2';
    const bounds = node.getBoundingClientRect();
    document.documentElement.style.removeProperty('zoom');
    return bounds.left >= 0 && bounds.right <= innerWidth;
  }), `${surface} ${locale} fits at 200% zoom`);
}

async function copyAndReturn(owner, ai, t, locale, explicitPaste) {
  const instruction = t("Press Copy under ChatGPT's answer, then come back to bleib.",
    'Drück unter der Antwort von ChatGPT auf Kopieren und komm dann zu bleib zurück.');
  const card = ai.locator('.tour-card');
  const sheet = owner.getByRole('dialog', { name: t('From ChatGPT', 'Von ChatGPT') });
  await text(card, instruction).waitFor();
  await text(sheet, instruction).waitFor();
  assert.equal((await state(owner)).steps[0].answer, undefined);
  const stillOnAI = await owner.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
  assert.equal(stillOnAI, ai.url(), 'bleib left the AI in front so Copy could be pressed');

  await owner.bringToFront();
  await sheet.locator('textarea').waitFor();
  assert.equal(await sheet.locator('textarea').inputValue(), '', 'unrelated clipboard text was ignored');
  assert.equal(await owner.locator('.import-reveal-row').count(), 0, 'the completed page reply did not reach review');
  const step = (await state(owner)).steps[0];
  assert.equal(step.conversation, undefined);
  assert.equal(step.count, undefined);
  const worker = owner.context().serviceWorkers()[0];
  const recovered = await worker.evaluate(async ({ tab, promptId, href }) =>
    chrome.tabs.sendMessage(tab, { action: 'tour-recover-answer', promptId, href, until: Date.now() + 5000, language: 'en' }), { ...step, href: ai.url() });
  assert.equal(recovered ?? undefined, undefined, 'the lock recovery probe could not read the page');

  assert.equal(await owner.evaluate(grant => chrome.permissions.contains(grant), clipboard), true, 'Continue granted optional clipboard access for this copy-only AI');
  if (explicitPaste) await owner.evaluate(grant => chrome.permissions.remove(grant), clipboard);
  await capture(owner, 'owner', locale);
  await ai.bringToFront();
  // Headless tabs can retain emulated focus across a tab switch.
  await owner.evaluate(() => dispatchEvent(new FocusEvent('blur')));
  await capture(ai, 'provider', locale);
  const copy = button(ai, 'Copy message').last();
  await copy.click();
  await ai.locator('[data-copied]').waitFor();
  await owner.bringToFront();
  assert.equal(await owner.evaluate(() => navigator.clipboard.readText()), reply(memory));
  await owner.evaluate(() => dispatchEvent(new FocusEvent('focus')));
  if (explicitPaste) {
    await owner.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const paste = button(sheet, 'Antwort einfügen');
    await paste.waitFor();
    assert.equal(await owner.locator('.import-reveal-row').count(), 0, 'without clipboard access the sheet waits for the person');
    await sheet.locator('textarea').focus();
    await owner.keyboard.press('Shift+Tab');
    assert.ok(await paste.evaluate(node => document.activeElement === node));
    await owner.keyboard.press('Enter');
  }
  await owner.getByText(memory, { exact: true }).waitFor();
}

// Headless Chrome cannot confirm a native extension permission dialog. Model the user's grant in the owned page,
// while provider Copy and the owner's clipboard reads use the real browser clipboard.
async function modelClipboardGrant(context) {
  await context.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:' || location.pathname !== '/owner.html') return;
    const api = chrome.permissions;
    for (const [method, model] of Object.entries({
      request: () => { sessionStorage.setItem('test:clipboard-grant', 'yes'); return true; },
      contains: () => sessionStorage.getItem('test:clipboard-grant') === 'yes',
      remove: () => { sessionStorage.removeItem('test:clipboard-grant'); return true; },
    })) {
      const native = api[method].bind(api);
      api[method] = permissions => permissions.permissions?.includes('clipboardRead')
        ? Promise.resolve(model()) : native(permissions);
    }
  });
}

async function run(folder, origin, locale, enabled) {
  const german = locale === 'de-DE';
  const t = (en, de) => german ? de : en;
  const browser = await brandedChrome(locale);
  try {
    const { context } = browser;
    context.setDefaultTimeout(12_000);
    await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.grantPermissions(['clipboard-write'], { origin });
    if (!enabled) await modelClipboardGrant(context);
    const id = await browser.install(folder);
    if (!enabled) await browser.protocol.send('Browser.grantPermissions', {
      origin: `chrome-extension://${id}`, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
    });
    const address = `chrome-extension://${id}/owner.html`;
    const owner = context.pages().find(page => page.url() === address)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === address });
    await setUp(owner, t);
    const ai = await context.newPage();
    await ai.goto(origin + fixturePaths[site].chat);
    await start(owner, ai, t, enabled);
    await ai.evaluate(value => window.fixtureReply(value, { streamMs: 0 }), reply(oldMemory));
    await ai.getByRole('button', { name: 'Copy message', exact: true }).first().waitFor();
    await delay(1450);
    assert.equal(await owner.locator('.import-reveal-row').count(), 0, 'an earlier reply never opened review');
    await ai.evaluate(value => navigator.clipboard.writeText(value), 'unrelated copied text');
    await ai.locator('#provider-send').click();
    await ai.waitForFunction(() => window.events.filter(event => event.type.endsWith('-send')).length === 1);
    await ai.evaluate(({ recent, surroundingText }) => window.fixtureReply(recent, { before: surroundingText }), { recent: reply(memory), surroundingText });
    await ai.getByRole('button', { name: 'Copy message', exact: true }).last().waitFor();
    if (!enabled) await copyAndReturn(owner, ai, t, locale, german);
    const row = owner.locator('.import-reveal-row').filter({ hasText: memory });
    await row.waitFor();
    assert.equal(await owner.locator('.import-reveal-row').count(), 1);
    assert.equal(await owner.getByText(oldMemory, { exact: true }).count(), 0);
    assert.equal(await owner.getByText(surroundingText, { exact: true }).count(), 0);
    if (enabled) {
      assert.equal((await state(owner)).steps[0].answer, reply(memory));
      await ai.evaluate(value => window.fixtureReply(value, { streamMs: 0 }), reply(oldMemory));
      await delay(1450);
      assert.equal((await state(owner)).steps[0].answer, reply(memory), 'the tour took the automatic answer once');
    }
    const stored = await owner.evaluate(async () => (await window.bleibFixtureOwner({ action: 'owner', command: { action: 'memory-index' } })).value.items);
    assert.ok(!stored.some(item => item.title === memory), 'nothing was saved before review');
    await button(owner, t('Leave ChatGPT’s Memory On', 'Gedächtnis von ChatGPT anlassen')).click();
    await owner.waitForFunction(async fact => (await window.bleibFixtureOwner({ action: 'owner', command: { action: 'memory-index' } }))
      .value.items.some(item => item.title === fact), memory);
    console.log(`PASS ${locale} ${enabled ? 'automatic reply' : german ? 'Copy and Paste Answer' : 'Copy and return'} with matching data sheet`);
  } finally { await browser.close(); }
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  await mkdir(output, { recursive: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const enabled of [true, false]) {
    const suite = 'chrome-' + randomBytes(6).toString('hex');
    const folder = join(dir, 'dist', suite + '-chrome');
    try {
      execFileSync(process.execPath, ['build.mjs'], { cwd: dir, env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin,
        BLEIB_FIXTURE_SUITE: suite, BLEIB_FIXTURE_COPY_ONLY_IMPORT: enabled ? '' : site }, stdio: 'inherit' });
      for (const locale of ['en-US', 'de-DE']) await run(folder, origin, locale, enabled);
    } finally { await rm(folder, { force: true, recursive: true }); }
  }
  console.log('PASS 24 accessibility and reflow checks and 4 zoom checks across the copy-only surfaces');
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
