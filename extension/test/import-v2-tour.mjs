import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame } from './private-ask-helpers.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/import-v2-tour');
const phrase = 'synthetic passphrase for guided import v2';
const training = 'I am training for a 10k run in spring.';
const asthma = 'I have mild asthma.';
const inferred = 'I enjoy kayaking.';
const draft = 'Please plan three easy runs for me next week, keeping my breathing comfortable.';
const site = 'chatgpt';
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const words = (scope, value) => scope.getByText(value, { exact: true });
const command = (page, fields) => page.evaluate(command => window.bleibFixtureOwner({ action: 'owner', command }), fields);
const tourState = page => page.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1);

function reply(language) {
  return JSON.stringify({ format: 'bleib-import', version: 2, language, source: site, about: [], preferences: [],
    memories: [
      { text: training, source: 'told', hints: ['training', 'easy runs'] },
      { text: asthma, source: 'told', sensitive: 'health', hints: ['breathing'] },
      { text: inferred, source: 'inferred' },
    ],
  });
}

async function setup(owner, t) {
  await button(owner, t('Other Options', 'Weitere Optionen')).click();
  await owner.getByRole('menuitem', { name: t('Use a Passphrase Instead', 'Passphrase verwenden') }).click();
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(t('Confirm', 'Bestätigen'), { exact: true }).fill(phrase);
  await button(owner, t('Create Your bleib', 'Dein bleib erstellen')).click();
  await skipFirstImport(owner, { feedback: 'full' });
  await giveChatAccess(owner);
}

async function sendImport(owner, t, address) {
  await owner.goto(new URL('#bring', owner.url()).href);
  const picker = owner.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen') });
  for (const name of ['Claude', 'Gemini']) await picker.getByRole('checkbox', { name, exact: true }).uncheck();
  const created = owner.context().waitForEvent('page');
  await button(picker, t('Continue', 'Weiter')).click();
  const ai = await created;
  await ai.waitForURL(address);
  await ai.waitForFunction(() => window.events.filter(event => event.type.endsWith('-send')).length === 1);
  await words(owner, t('Reading…', 'Wird gelesen …')).waitFor();
  return ai;
}

async function showReply(ai, json) {
  await ai.evaluate(value => window.fixtureReply(value), json);
  await button(ai, 'Copy message').waitFor();
}

async function replyWithLock(owner, ai, json, t, shot) {
  assert.equal((await command(owner, { action: 'lock' })).state, 'owner_ok');
  const unlock = button(owner, t('Unlock', 'Entsperren'));
  await unlock.waitFor();
  const paused = await tourState(owner);
  assert.equal(paused.interruption, 'locked');
  assert.equal(paused.stage, 'sent');
  await showReply(ai, json);
  // Wait beyond the normal automatic-read stability window while still locked.
  await delay(1450);
  assert.deepEqual(await tourState(owner), paused);
  assert.equal(paused.steps[0].answer, undefined);
  await owner.bringToFront();
  await owner.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await unlock.click();
  const resume = button(owner, t('Continue Import', 'Import fortsetzen'));
  await resume.waitFor();
  await shot(owner, 'paused');
  await resume.click();
}

async function reviewAndSave(owner, json, t, shot) {
  const review = owner.locator('dialog.import-review-sheet[open]');
  const check = text => review.getByRole('checkbox', { name: text, exact: true });
  await check(training).waitFor();
  assert.equal((await tourState(owner)).steps[0].answer, json, 'review opened from the provider reply');
  assert.equal(await check(training).isChecked(), true);
  assert.equal(await check(inferred).isChecked(), false);
  assert.equal(await check(asthma).isChecked(), true);
  await words(review, t('AI’s guess', 'Vermutung der KI')).waitFor();
  const row = name => review.locator('li').filter({
    has: owner.getByRole('checkbox', { name, exact: true }),
  });
  await words(row(asthma), t('Private', 'Privat')).waitFor();
  const hints = row(training).locator('details.import-hints');
  assert.equal(await hints.getAttribute('open'), null);
  assert.equal(await hints.locator('summary').innerText(), t('Offered when you talk about: training, easy runs',
    'Angeboten, wenn es um training, easy runs geht'));
  assert.deepEqual((await command(owner, { action: 'memory-index' })).value.items, [], 'review had not saved');
  await shot(owner, 'review');
  await button(review, t('Leave ChatGPT’s Memory On', 'Gedächtnis von ChatGPT anlassen')).click();
  await owner.waitForFunction(async () => (await window.bleibFixtureOwner({
    action: 'owner', command: { action: 'memory-index' },
  })).value.items.length === 2);
  const { items } = (await command(owner, { action: 'memory-index' })).value;
  assert.equal(items.find(item => item.title === training)?.privateEntry, false);
  assert.equal(items.find(item => item.title === asthma)?.privateEntry, true);
}

async function checkDraft(chat, address, t, shot) {
  await chat.goto(address + '?next-chat');
  await chat.bringToFront();
  await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await editor.pressSequentially(draft);
  const frame = await askFrame(chat);
  assert.equal(new URL(frame.url()).protocol, 'chrome-extension:');
  const privateWords = frame.locator('.private-pill .private-words');
  await privateWords.waitFor();
  assert.equal(await privateWords.textContent(), asthma);
  await frame.locator('.pill:not(.private-pill)').filter({ hasText: /10k run/iu }).waitFor();
  await button(frame, t('Share', 'Teilen')).waitFor();
  assert.equal(await editor.innerText(), draft);
  assert.equal(await chat.evaluate(text => document.body.innerText.includes(text), asthma), false);
  await shot(chat, 'draft');
}

async function scenario(origin, locale, locked) {
  const browser = await brandedChrome(locale);
  const name = locale + (locked ? '-resume' : '-automatic');
  const shot = (page, phase) => page.screenshot({ path: join(output, name + '-' + phase + '.png'), animations: 'disabled' });
  const t = (en, de) => locale === 'de-DE' ? de : en;
  let owner;
  let ai;
  let chat;
  try {
    const { context } = browser;
    context.setDefaultTimeout(12_000);
    await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const id = await browser.install(join(dir, 'dist/fixture-chrome'));
    const ownerUrl = `chrome-extension://${id}/owner.html`;
    owner = context.pages().find(page => page.url() === ownerUrl)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === ownerUrl });
    await owner.setViewportSize({ width: 1280, height: 800 });
    await setup(owner, t);
    const address = origin + fixturePaths[site].chat;
    ai = await sendImport(owner, t, address);
    const json = reply(t('en', 'de'));
    if (locked) await replyWithLock(owner, ai, json, t, shot);
    else await showReply(ai, json);
    await reviewAndSave(owner, json, t, shot);
    console.log(`PASS ${name} automatically opened review and saved the two selected rows`);
    chat = await context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    await checkDraft(chat, address, t, shot);
    console.log(`PASS ${name} draft offered training and the sealed Private asthma ask`);
    return true;
  } catch (error) {
    for (const [phase, page] of [['owner', owner], ['provider', ai], ['draft', chat]]) {
      if (page && !page.isClosed()) await shot(page, 'failure-' + phase).catch(() => {});
    }
    console.error(`FAIL ${name}`, error);
    return false;
  } finally { await browser.close(); }
}

const server = createServer((request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(fixture(new URL(request.url, 'http://127.0.0.1')));
});

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  await mkdir(output, { recursive: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit',
    env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' } });
  let passed = 0;
  for (const locale of ['en-US', 'de-DE']) for (const locked of [false, true]) {
    if (await scenario(origin, locale, locked)) passed++;
  }
  console.log(`Object-only import v2 workflows: ${passed} passed, ${4 - passed} failed`);
  if (passed !== 4) process.exitCode = 1;
} finally {
  server.closeAllConnections();
  if (server.listening) await new Promise(done => server.close(done));
}
