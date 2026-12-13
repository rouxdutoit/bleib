import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import { invokeAddDetails, brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/import-resume');
const phrase = 'test passphrase for guided import recovery';
const names = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
const task = 'Plan a weekend in Lisbon';
const memory = 'I am training for a 10k run in spring.';
const thread = '/chatgpt/c/j28-thread';
const answer = { format: 'bleib-import', about: [memory], preferences: ['I prefer short answers.'], memories: [] };
const labels = {
  'en-US': { bring: 'Bring your memories', go: 'Continue', unlock: 'Unlock', paused: 'Your import paused when bleib locked.',
    resume: 'Continue Import', retry: 'Ask Again', wait: name => `Press Send in ${name}.`, reading: 'Reading…' },
  'de-DE': { bring: 'Erinnerungen mitnehmen', go: 'Weiter', unlock: 'Entsperren', paused: 'Dein Import wurde pausiert, als bleib gesperrt wurde.',
    resume: 'Import fortsetzen', retry: 'Noch einmal fragen', wait: name => `Drück in ${name} auf Senden.`, reading: 'Wird gelesen …' },
};
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Model a provider that accepts the person's Send but ignores a script press.
  const html = fixture(url).replace('<script>\nwindow.events', `<script>
  document.addEventListener('click', event => {
    const send = event.target.closest('#provider-send');
    if (!send) return;
    if (!event.isTrusted) { event.stopImmediatePropagation(); return; }
    sessionStorage.setItem('j28-prompt', send.parentElement.querySelector('[role="textbox"]').innerText);
  }, true);
  ${url.searchParams.has('restored') ? `
    const editor = document.querySelector('[role="textbox"]');
    setTimeout(() => { editor.textContent = ${JSON.stringify(task)}; }, 250);
  ` : ''}
  window.events`);
  response.end(url.pathname === thread ? html.replace('</body>', `<script>
    const prompt = document.createElement('div');
    prompt.dataset.turn = 'user';
    prompt.textContent = sessionStorage.getItem('j28-prompt');
    document.querySelector('.history').append(prompt);
    window.fixtureReply(sessionStorage.getItem('j28-answer'), { streamMs: 0 });
  </script></body>`) : html);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const ownerRequest = (page, message) => page.evaluate(message => window.bleibFixtureOwner(message), message);
const command = (page, command) => ownerRequest(page, { action: 'owner', command });
const state = page => page.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1);
const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });

async function capture(owner, locale, step) {
  for (const width of [360, 1280, 1440]) for (const color of ['light', 'dark']) {
    await owner.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    await owner.emulateMedia({ colorScheme: color, reducedMotion: 'reduce' });
    const dialog = owner.locator('dialog.import-checklist-dialog[open]');
    await dialog.waitFor();
    assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
    const result = await new AxeBuilder({ page: owner }).include('dialog.import-checklist-dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(result.violations.map(item => item.id), []);
    if (width !== 1440) await owner.screenshot({ path: resolve(output, `${step}-${locale}-${color}-${width}.png`), animations: 'disabled' });
  }
  await owner.setViewportSize({ width: 1280, height: 800 });
  await owner.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  const fitsZoom = await owner.locator('dialog.import-checklist-dialog[open]').evaluate(dialog => {
    document.documentElement.style.zoom = '2';
    const width = dialog.getBoundingClientRect().width;
    document.documentElement.style.removeProperty('zoom');
    return width <= innerWidth;
  });
  assert.ok(fitsZoom, `${locale} ${step} fits at 200% zoom`);
}

async function openTour(owner, site, title) {
  await owner.goto(owner.url().split('#')[0] + '#bring');
  const picker = owner.getByRole('dialog', { name: title });
  await picker.waitFor();
  for (const [id, name] of Object.entries(names)) await picker.getByRole('checkbox', { name, exact: true }).setChecked(id === site);
  const created = owner.context().waitForEvent('page');
  await button(picker, labels[await owner.locator('html').getAttribute('lang') === 'de' ? 'de-DE' : 'en-US'].go).click();
  const ai = await created;
  const address = origin + fixturePaths[site].chat;
  await ai.waitForURL(address, { waitUntil: 'commit' });
  await ai.getByRole('textbox', { name: 'Message' }).waitFor();
  return ai;
}

async function setup(context, owner, locale) {
  const de = locale === 'de-DE';
  await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await button(owner, de ? 'Weitere Optionen' : 'Other Options').click();
  await owner.getByRole('menuitem', { name: de ? 'Passphrase verwenden' : 'Use a Passphrase Instead' }).click();
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(Confirm|Bestätigen)$/u).fill(phrase);
  await button(owner, de ? 'Dein bleib erstellen' : 'Create Your bleib').click();
  await skipFirstImport(owner);
}

async function lock(owner, locale, expire = false) {
  const t = labels[locale];
  if (expire) {
    const result = await ownerRequest(owner, { action: 'lock-settings-change', settings: { after: '1', withDevice: true } });
    assert.equal(result.value?.after, '1');
  } else assert.equal((await command(owner, { action: 'lock' })).state, 'owner_ok');
  await button(owner, t.unlock).waitFor({ timeout: expire ? 80_000 : 12_000 });
}

async function unlock(owner, t) {
  await owner.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await button(owner, t.unlock).click();
}

async function resume(owner, t, locale, site, screenshots) {
  const ai = await openTour(owner, site, t.bring);
  const waiting = text(owner, t.wait(names[site]));
  await owner.bringToFront();
  await waiting.waitFor();
  if (screenshots) await capture(owner, locale, 'waiting');
  await ai.bringToFront();
  await ai.locator('#provider-send').click();
  await text(owner, t.reading).waitFor();
  const framedAnswer = { ...answer, source: site };
  const replyBeforeLock = locale === 'de-DE';
  if (replyBeforeLock) await ai.evaluate(value => window.fixtureReply(JSON.stringify(value), { streamMs: 0 }), framedAnswer);
  if (site === 'chatgpt') {
    await ai.evaluate(({ thread, framedAnswer }) => {
      history.pushState({}, '', thread);
      const prompt = document.createElement('div');
      prompt.dataset.turn = 'user';
      prompt.textContent = sessionStorage.getItem('j28-prompt');
      document.querySelector('.history').append(prompt);
      sessionStorage.setItem('j28-answer', JSON.stringify(framedAnswer));
    }, { thread, framedAnswer });
    const deadline = performance.now() + 8000;
    while ((await state(owner)).steps[0].conversation !== origin + thread) {
      assert.ok(performance.now() < deadline, 'bleib recorded the assigned conversation before it locked');
      await delay(50);
    }
  }
  await lock(owner, locale, process.env.BLEIB_TEST_AUTOLOCK === '1' && site === 'claude' && locale === 'en-US');
  const paused = await state(owner);
  assert.equal(paused.interruption, 'locked');
  assert.equal(paused.stage, 'sent');
  assert.equal(paused.site, site);
  assert.equal(typeof paused.tab, 'number');
  if (site === 'chatgpt') {
    assert.equal(paused.steps[0].conversation, origin + thread);
    await ai.reload();
    await ai.locator('html > div[popover]').waitFor({ state: 'attached' });
  }
  else if (!replyBeforeLock) await ai.evaluate(value => window.fixtureReply(JSON.stringify(value)), framedAnswer);
  await ai.waitForFunction(value => document.querySelector('pre')?.textContent.includes(value), memory);
  await delay(1450);
  assert.deepEqual(await state(owner), paused, 'the completed reply did not change the locked run');
  assert.ok(!JSON.stringify(await state(owner)).includes(memory));
  await owner.bringToFront();
  await unlock(owner, t);
  await text(owner, t.paused).waitFor();
  assert.equal(await text(owner, t.paused).count(), 1);
  if (screenshots) await capture(owner, locale, 'paused');
  const next = button(owner, t.resume);
  await next.focus();
  await owner.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  assert.ok(await next.evaluate(node => node.matches(':focus-visible') || document.activeElement === node));
  await next.press('Enter');
  await owner.emulateMedia({ forcedColors: 'none' });
  const review = owner.locator('dialog.import-review-sheet[open]');
  await text(review, memory).waitFor().catch(async error => {
    const run = await state(owner);
    const sheet = await owner.locator('dialog[open]').allInnerTexts();
    throw new Error(`Missing ${site} review at ${run?.stage}/${run?.interruption ?? 'active'}: ${sheet.join(' | ')}`, { cause: error });
  });
  await text(review, answer.preferences[0]).waitFor();
  assert.equal(await review.locator('textarea:visible').count(), 0);
  console.log(`PASS ${locale} ${site} waiting, lock and resumed review${site === 'chatgpt' ? ' after reloading the conversation' : ''}${screenshots ? ' (12 axe scans)' : ''}`);
  if (locale === 'en-US' && site === 'gemini') {
    assert.ok(JSON.stringify(await state(owner)).includes(memory));
    await lock(owner, locale);
    assert.equal(await review.count(), 0);
    assert.ok(!JSON.stringify(await state(owner)).includes(memory));
    await unlock(owner, t);
    await button(owner, t.resume).click();
    await text(review, memory).waitFor();
    console.log('PASS locking an open review scrubs its answer and reopens its review after Continue');
  }
  return ai;
}

async function restoredDraft(owner, t) {
  assert.equal((await command(owner, { action: 'new-memory', body: 'I prefer aisle seats.', kind: 'preferences', category: 'travel', sensitive: false })).state, 'owner_ok');
  const chat = await owner.context().newPage();
  await lock(owner, 'en-US');
  await chat.goto(origin + fixturePaths.claude.chat + '?restored');
  const editor = chat.getByRole('textbox', { name: 'Message' });
  const offer = chat.locator('.chat-suggestion');
  await chat.waitForFunction(text => document.querySelector('[role="textbox"]').textContent === text, task);
  await delay(350);
  assert.equal(await offer.count(), 0, 'a draft restored while locked shows nothing');
  await owner.bringToFront();
  await unlock(owner, t);
  await chat.bringToFront();
  await delay(650);
  assert.equal(await offer.count(), 0, 'the restored draft stays quiet after unlock');
  await invokeAddDetails(owner, chat);
  await offer.waitFor();
  await chat.setViewportSize({ width: 1280, height: 800 });
  const label = offer.locator('.pill-preview-label').first();
  assert.ok(await label.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'the short suggestion fits');
  const previews = await offer.locator('.pill-detail').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
  assert.ok(previews.some(value => /^I prefer aisle seats[.]?$/u.test(value ?? '')), 'the restored draft has its exact preview');
  assert.ok((await command(owner, { action: 'memory-index' })).value.items.some(item => item.title === memory),
    'the training memory survived Escape after resuming');
  await offer.evaluate(node => { node.dataset.originalOffer = 'yes'; });
  await chat.evaluate(() => { for (let i = 0; i < 10; i++) document.body.append(document.createElement('span')); });
  await delay(500);
  assert.equal(await offer.count(), 1);
  assert.equal(await offer.getAttribute('data-original-offer'), 'yes', 'page mutations did not replace the first offer');
  assert.equal(await editor.innerText(), task, 'the restored draft requires a person to Add');
  await editor.press('Escape');
  await offer.waitFor({ state: 'detached' });
  await chat.reload();
  await chat.waitForFunction(text => document.querySelector('[role="textbox"]').textContent === text, task);
  await delay(550);
  assert.equal(await offer.count(), 0, 'a declined restored occurrence stays declined after another reload');
  assert.equal(await editor.innerText(), task);
  await chat.close();
  console.log('PASS restored drafts stay quiet through lock, unlock, and reload until the shortcut requests a preview');
}

async function retryInterrupted(owner, t) {
  await owner.evaluate(() => localStorage.removeItem('bleib-import-checklist-v2'));
  const ai = await openTour(owner, 'claude', t.bring);
  await text(owner, t.wait('Claude')).waitFor();
  await lock(owner, 'en-US');
  await ai.close();
  await unlock(owner, t);
  await button(owner, t.resume).click();
  await text(owner, 'bleib couldn’t read a complete answer in Claude.').waitFor();
  const created = owner.context().waitForEvent('page');
  await button(owner, t.retry).click();
  const replacement = await created;
  await replacement.waitForURL(origin + fixturePaths.claude.chat);
  await text(owner, t.wait('Claude')).waitFor();
  const retryAfterTimeout = async () => {
    await owner.evaluate(async () => {
      const { importTourV1 } = await chrome.storage.session.get('importTourV1');
      await chrome.storage.session.set({ importTourV1: { ...importTourV1, expires: Date.now() - 1 } });
    });
    await text(owner, 'The import took too long in Claude.').waitFor();
    await button(owner, t.retry).click();
  };
  await retryAfterTimeout();
  await text(owner, t.wait('Claude')).waitFor();
  const editor = replacement.getByRole('textbox', { name: 'Message' });
  const prompt = await editor.innerText();
  await editor.press('End');
  await editor.press('Space');
  await editor.press('Backspace');
  assert.equal(await editor.innerText(), prompt, 'the person ended up with the same words');
  const fresh = owner.context().waitForEvent('page');
  await retryAfterTimeout();
  const next = await fresh;
  await next.waitForURL(origin + fixturePaths.claude.chat);
  await text(owner, t.wait('Claude')).waitFor();
  assert.equal(await editor.innerText(), prompt, 'Ask Again left the edited draft alone');
  assert.equal(await next.getByRole('textbox', { name: 'Message' }).innerText(), prompt);
  console.log('PASS missing-tab fallback and one-action retry after timeout');
}

try {
  await mkdir(output, { recursive: true });
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' }, stdio: 'inherit' });
  for (const [locale, site] of [['en-US', 'claude'], ['de-DE', 'claude'], ['en-US', 'chatgpt'], ['en-US', 'gemini']]) {
    const browser = await brandedChrome(locale);
    try {
      const { context } = browser;
      context.setDefaultTimeout(12_000);
      const id = await browser.install(resolve(dir, 'dist/fixture-chrome'));
      const address = `chrome-extension://${id}/owner.html`;
      const owner = context.pages().find(page => page.url() === address) ?? await context.waitForEvent('page', { predicate: page => page.url() === address });
      await setup(context, owner, locale);
      const t = labels[locale];
      const ai = await resume(owner, t, locale, site, site === 'claude');
      if (locale === 'en-US' && site === 'claude') {
        await owner.keyboard.press('Escape');
        await owner.locator('dialog.import-review-sheet[open]').waitFor({ state: 'detached' });
        if (!ai.isClosed()) await ai.close();
        await restoredDraft(owner, t);
        await retryInterrupted(owner, t);
      }
    } finally { await browser.close(); }
  }
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
