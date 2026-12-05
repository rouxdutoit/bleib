// A finished import leaves the AI's page to the person (live run F13, 4 Dec): with the summary still waiting for Done in
// the bleib window, the person's own Claude conversation gets bleib's offer and saves what they send. Done changes
// nothing there. Run once after an empty answer with Claude's memory off, once after a reveal with items in review.
// The unsent message Claude puts back as the tab returns gets its offer as the page settles, with no typing or focus.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { brandedChrome } from './chrome-session.mjs';
import { fixture } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/import-done');
const own = '/claude/chat/own-conversation';
const fresh = '/claude/new';
const dinner = 'Can you suggest a quick dinner for tonight?';
const aisle = 'I prefer aisle seats.';
const vegetarian = 'I am vegetarian.';
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const ownerCall = (owner, message) => owner.evaluate(message => window.bleibFixtureOwner(message), message);
const memories = async owner => (await ownerCall(owner, { action: 'owner', command: { action: 'memory-index' } })).value.items.map(item => item.title);
const run = owner => owner.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1);
const sends = page => page.evaluate(() => window.events.filter(event => event.type.endsWith('-send')).map(event => event.type));

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Claude's memory settings sit over the chat: the switch bleib reads after an empty answer, already off.
  response.end(fixture(url).replace('</script></main>', `
    function showMemorySwitch() {
      if (!location.hash || document.querySelector('#fixture-memory')) return;
      const control = document.createElement('button');
      control.id = 'fixture-memory';
      control.role = 'switch';
      control.setAttribute('aria-label', 'Generate memory from chats');
      control.setAttribute('aria-checked', 'false');
      document.querySelector('main').append(control);
    }
    showMemorySwitch();
    addEventListener('hashchange', showMemorySwitch);
    // Claude keeps the person's unsent message with their conversation and puts it back, once, when the tab returns to
    // it: no input event, no keystroke, no focus. Focus on the box is recorded, so a check can show it never came.
    const box = document.querySelector('[role="textbox"]');
    box?.addEventListener('focus', () => window.events.push({ type: 'box-focus' }));
    const unsent = location.pathname === ${JSON.stringify(own)} && sessionStorage.getItem('fixture-unsent');
    if (box && unsent) setTimeout(() => {
      sessionStorage.removeItem('fixture-unsent');
      const line = document.createElement('p');
      line.textContent = unsent;
      box.replaceChildren(line);
      paintSend(box);
    }, 250);
  </script></main>`));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;

const answer = kind => JSON.stringify({ format: 'bleib-import', version: 2, source: 'claude', language: 'en', about: [], preferences: [],
  memories: kind === 'empty' ? [] : [{ text: vegetarian, source: 'told', hints: ['dinner'] }] });

// The person's own Claude conversation is open; bleib asks in that tab and gives it back when the run ends.
async function finishImport(owner, ai, kind) {
  await owner.goto(new URL('#bring', owner.url()).href);
  const sheet = owner.getByRole('dialog', { name: 'Bring your memories' });
  for (const name of ['ChatGPT', 'Gemini']) await sheet.getByRole('checkbox', { name, exact: true }).uncheck();
  await button(sheet, 'Continue').click();
  await ai.waitForURL(origin + fresh);
  await ai.waitForFunction(() => window.events.some(event => event.type.endsWith('-send')));
  assert.deepEqual(await sends(ai), ['script-send'], 'bleib pressed Send once, on its own request in a fresh chat');
  await ai.evaluate(value => window.fixtureReply(value), answer(kind));
  if (kind === 'review') {
    const review = owner.locator('dialog.import-review-sheet[open]');
    await review.getByRole('checkbox', { name: vegetarian, exact: true }).waitFor();
    await button(review, 'Leave Claude’s Memory On').click();
  }
  const line = kind === 'empty' ? 'Your AIs remember nothing about you.' : 'Your memories are in your bleib.';
  await sheet.getByText(line, { exact: true }).waitFor({ timeout: 15_000 });
  await ai.waitForURL(origin + own, { timeout: 10_000 });
  const finished = await run(owner);
  assert.equal(finished?.stage, 'done', 'the run waits for Done in the bleib window');
  assert.equal(finished.interruption, undefined);
  return sheet;
}

async function expectOffer(ai, editor, step) {
  await ai.bringToFront();
  await editor.click();
  await editor.pressSequentially(dinner);
  const offer = ai.locator('.chat-suggestion').filter({ hasText: 'Vegetarian' });
  await offer.waitFor({ timeout: 10_000 }).catch(async error => {
    const shown = await ai.locator('aside.quiet').evaluateAll(nodes => nodes.map(node => node.textContent));
    throw new Error(`${step}: no Vegetarian offer for "${dinner}" (page shows ${JSON.stringify(shown)})`, { cause: error });
  });
  assert.equal(await ai.locator('.tour-card').count(), 0, `${step}: the offer never sits on an import card`);
  assert.equal(await editor.innerText(), dinner, `${step}: the offer leaves the person’s draft as typed`);
  await ai.screenshot({ path: join(output, `${step}.png`), animations: 'disabled' });
  // An emptied box starts over without declining, so the same task asks again later in this conversation.
  await editor.press('ControlOrMeta+a');
  await editor.press('Backspace');
  await ai.waitForFunction(() => !document.querySelector('[role="textbox"]').innerText.trim());
  await offer.waitFor({ state: 'detached' });
}

// The message Claude put back as bleib gave the tab back: the finished run shows nothing on the page, so the page checks
// that draft as it repaints, before anyone types or clicks. Restored text gets an ask at most: no automatic add, no save.
async function expectRestoredOffer(owner, ai, editor, step) {
  const kept = await memories(owner);
  await ai.bringToFront();
  await ai.waitForFunction(text => document.querySelector('[role="textbox"]').innerText === text, dinner);
  const offer = ai.locator('.chat-suggestion').filter({ hasText: 'Vegetarian' });
  await offer.waitFor({ timeout: 10_000 }).catch(async error => {
    const shown = await ai.locator('aside.quiet').evaluateAll(nodes => nodes.map(node => node.textContent));
    throw new Error(`${step}: no Vegetarian offer for the restored "${dinner}" without typing or focus (page shows ${JSON.stringify(shown)})`,
      { cause: error });
  });
  const touched = await ai.evaluate(() => window.events.map(event => event.type)
    .filter(type => type === 'input' || type === 'box-focus' || type.endsWith('-send')));
  assert.deepEqual(touched, [], `${step}: the offer came with nobody typing in, focusing or sending from the box`);
  await delay(600);
  assert.equal(await editor.innerText(), dinner, `${step}: a restored draft is never added to automatically`);
  assert.equal(await ai.locator('.automatic-add-notice').count(), 0, `${step}: no automatic add for restored text`);
  assert.equal(await ai.locator('.tour-card, .save-offer').count(), 0, `${step}: no import card and no Save to bleib?`);
  assert.deepEqual((await memories(owner)).toSorted(), kept.toSorted(), `${step}: restored text saves nothing`);
  await ai.screenshot({ path: join(output, `${step}.png`), animations: 'disabled' });
  // Emptying the box starts over without declining, so the same task typed next gets its ask as usual.
  await editor.click();
  await editor.press('ControlOrMeta+a');
  await editor.press('Backspace');
  await ai.waitForFunction(() => !document.querySelector('[role="textbox"]').innerText.trim());
  await offer.waitFor({ state: 'detached' });
}

async function expectSave(owner, ai, editor, step) {
  await editor.pressSequentially(aisle);
  await button(ai, 'Send').click();
  const deadline = Date.now() + 10_000;
  while (!(await memories(owner)).includes(aisle)) {
    if (Date.now() > deadline) {
      const offered = await ai.locator('.save-offer').count();
      throw new Error(`${step}: "${aisle}" was not saved after Send${offered ? ' (Save to bleib? showed)' : ''}`);
    }
    await delay(150);
  }
}

async function scenario(kind) {
  const { context, install, close } = await brandedChrome('en-US');
  try {
    context.setDefaultTimeout(14_000);
    await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const id = await install(join(dir, 'dist/fixture-chrome'));
    const address = `chrome-extension://${id}/owner.html`;
    const owner = context.pages().find(page => page.url() === address)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === address });
    await owner.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
    assert.equal((await ownerCall(owner, { action: 'vault-create', passphrase: 'synthetic passphrase for a finished import' })).state, 'owner_ok');
    await giveChatAccess(owner);
    // Practice was had in an earlier import, so this run ends on the summary.
    await owner.evaluate(() => chrome.storage.local.set({ importCoachSeenV1: true }));
    if (kind === 'empty') {
      assert.equal((await ownerCall(owner, { action: 'owner', command: { action: 'new-memory', body: vegetarian, sensitive: false } })).state, 'owner_ok');
    }
    const ai = await context.newPage();
    await ai.goto(origin + own);
    const editor = ai.getByRole('textbox', { name: 'Message' });
    await editor.waitFor();
    // An unsent message waits with the person's conversation while bleib asks in a fresh chat in this tab.
    await ai.evaluate(text => sessionStorage.setItem('fixture-unsent', text), dinner);
    const sheet = await finishImport(owner, ai, kind);
    await ai.locator('html > div[popover]').waitFor({ state: 'attached' });

    await expectRestoredOffer(owner, ai, editor, `${kind}-restored-before-done`);
    await expectOffer(ai, editor, `${kind}-before-done`);
    await expectSave(owner, ai, editor, `${kind}-before-done`);
    assert.deepEqual(await sends(ai), ['user-send'], 'only the person’s own Send went out from their conversation');
    assert.equal((await run(owner))?.stage, 'done', 'the summary still waits');
    const kept = (await memories(owner)).toSorted();
    assert.deepEqual(kept, [aisle, vegetarian].toSorted());

    await owner.bringToFront();
    await button(sheet, 'Done').click();
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await run(owner), undefined);
    await delay(600);
    assert.equal(ai.url(), origin + own, 'Done leaves the person’s conversation where it is');
    assert.deepEqual(await sends(ai), ['user-send'], 'Done sends nothing');
    assert.deepEqual((await memories(owner)).toSorted(), kept, 'Done saves and removes nothing');
    await expectOffer(ai, editor, `${kind}-after-done`);
  } finally { await close(); }
}

try {
  await mkdir(output, { recursive: true });
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
    BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' } });
  let failures = 0;
  for (const kind of ['empty', 'review']) {
    try { await scenario(kind); console.log(`PASS ${kind}: restored-draft offer, offer and save before Done, nothing changes at Done`); }
    catch (error) { failures++; console.error(`FAIL ${kind}`, error); }
  }
  console.log(`Finished import leaves the page: ${2 - failures} passed, ${failures} failed`);
  if (failures) process.exitCode = 1;
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
