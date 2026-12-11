import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const fresh = fixturePaths.claude.chat;
const personal = '/claude/chat/own-message';
const imported = '/claude/chat/import-request';
const ownDraft = 'My own message stays here until I send it.';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const posts = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('return-posts') ?? '[]'));

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(fixture(url).replace('</script></main>', `
    function recordPost(event, editor) {
      const posts = JSON.parse(sessionStorage.getItem('return-posts') || '[]');
      posts.push({ trusted: event.isTrusted, text: editor.innerText, path: location.pathname });
      sessionStorage.setItem('return-posts', JSON.stringify(posts));
    }
    document.addEventListener('keydown', event => {
      if (!event.isTrusted || event.key !== 'Enter' || !event.target.matches('[contenteditable]')) return;
      event.preventDefault();
      recordPost(event, event.target);
      event.target.replaceChildren();
      event.target.dispatchEvent(new InputEvent('input', { bubbles: true }));
      // Claude clears the composer before its asynchronous Send changes the route in the same document.
      window.finishOwnSend = () => {
        history.pushState(null, '', ${JSON.stringify(personal)});
        document.querySelector('.history').append(Object.assign(document.createElement('p'), { textContent: ${JSON.stringify(ownDraft)} }));
      };
    });
    document.addEventListener('click', event => {
      const send = event.target.closest('#provider-send');
      if (!send) return;
      recordPost(event, send.parentElement.querySelector('[contenteditable]'));
      setTimeout(() => history.pushState(null, '', ${JSON.stringify(imported)}), 0);
    }, true);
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
  </script></main>`));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;

async function holdWaitingWrite(worker) {
  await worker.evaluate(() => {
    const session = chrome.storage.session;
    const set = session.set.bind(session);
    const gate = Promise.withResolvers();
    const entered = Promise.withResolvers();
    globalThis.waitingWrite = { release: gate.resolve, entered: entered.promise };
    session.set = async values => {
      const next = values.importTourV1;
      if (next?.stage === 'waiting') {
        session.set = set;
        const { url } = await chrome.tabs.get(next.tab);
        entered.resolve({ url, restore: next.restore?.find(item => item.tab === next.tab)?.url });
        await gate.promise;
      }
      return set(values);
    };
  });
}

async function startTour(owner, t) {
  const send = message => owner.evaluate(message => window.bleibFixtureOwner(message), message);
  await owner.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
  assert.equal((await send({ action: 'vault-create', passphrase: 'synthetic passphrase for an import tab return' })).state, 'owner_ok');
  await giveChatAccess(owner);
  await owner.goto(new URL('#bring', owner.url()).href);
  const sheet = owner.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen') });
  for (const name of ['ChatGPT', 'Gemini']) await sheet.getByRole('checkbox', { name, exact: true }).uncheck();
  return sheet;
}

async function scenario(locale) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  const { context, install, close } = await brandedChrome(locale);
  try {
    context.setDefaultTimeout(14_000);
    await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const id = await install(join(dir, 'dist/fixture-chrome'));
    const address = `chrome-extension://${id}/owner.html`;
    const owner = context.pages().find(page => page.url() === address)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === address });
    const sheet = await startTour(owner, t);
    const ai = await context.newPage();
    await ai.goto(origin + fresh);
    const editor = ai.getByRole('textbox', { name: 'Message' });
    await editor.fill(ownDraft);
    await button(sheet, t('Continue', 'Weiter')).click();
    const occupied = t('Send or clear your unsent message in Claude so bleib can ask right after.',
      'Sende oder lösche deine ungesendete Nachricht in Claude, damit bleib gleich danach fragen kann.');
    await ai.getByText(t('Unsent message in Claude', 'Ungesendete Nachricht in Claude'), { exact: true }).waitFor();
    await sheet.getByText(occupied, { exact: true }).waitFor();
    assert.equal(await editor.innerText(), ownDraft);
    assert.deepEqual(await posts(ai), []);

    const worker = context.serviceWorkers().find(worker => worker.url().startsWith(`chrome-extension://${id}/`));
    await holdWaitingWrite(worker);
    await ai.bringToFront();
    await editor.press('Enter');
    assert.deepEqual(await posts(ai), [{ trusted: true, text: ownDraft, path: fresh }]);
    // Keep /new through the old 1200 ms Send grace period. On the base, wait until the competing
    // write has captured its restore value, then finish the provider's navigation with the write held.
    const waiting = Promise.race([
      worker.evaluate(() => globalThis.waitingWrite.entered),
      delay(10_000, undefined, { ref: false }).then(() => assert.fail('The worker never started the waiting write')),
    ]);
    const early = await Promise.race([waiting, delay(2500)]);
    await ai.evaluate(() => window.finishOwnSend());
    await ai.waitForURL(origin + personal);
    const proposed = await waiting;
    await worker.evaluate(() => globalThis.waitingWrite.release());
    console.log(`${locale} waiting write ${early ? 'before' : 'after'} the person’s route change at ${new URL(proposed.url).pathname}, restore ${new URL(proposed.restore).pathname}`);

    await ai.waitForURL(origin + imported);
    await ai.evaluate(language => window.fixtureReply(JSON.stringify({
      format: 'bleib-import', version: 2, source: 'claude', language, about: [], memories: [], preferences: [],
    })), t('en', 'de'));
    await button(sheet, t('Done', 'Fertig')).click();
    await sheet.waitFor({ state: 'detached' });
    await ai.waitForURL(origin + personal, { timeout: 3000 }).catch(() => {});
    assert.equal(ai.url(), origin + personal, 'Done returns the original tab to the person’s conversation');
    assert.equal(early, undefined, 'the waiting write must start after the person’s navigation');
    const [trusted, automatic, ...extra] = await posts(ai);
    assert.deepEqual(trusted, { trusted: true, text: ownDraft, path: fresh });
    assert.equal(automatic.trusted, false);
    assert.match(automatic.text, /bleib-import/u);
    assert.equal(automatic.path, fresh, 'bleib sends its request in a fresh chat');
    assert.deepEqual(extra, []);
  } finally { await close(); }
}

try {
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
    BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' } });
  let failures = 0;
  for (const locale of ['en-US', 'de-DE']) {
    try { await scenario(locale); console.log(`PASS ${locale} tab return after own Send`); }
    catch (error) { failures++; console.error(`FAIL ${locale} tab return after own Send`, error); }
  }
  console.log(`Import tab return: ${2 - failures} passed, ${failures} failed`);
  if (failures) process.exitCode = 1;
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
