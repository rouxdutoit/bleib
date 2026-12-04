import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame, pressShare, probe } from './private-ask-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const out = process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/hint-recall');
const phrase = 'synthetic passphrase for private cue verification';
const training = 'I am training for a 10k run in spring.';
const asthma = 'I have mild asthma.';
const workouts = 'Please plan three easy runs for me next week, keeping my breathing comfortable.';
const advice = 'Any breathing tips for my long run on Sunday?';
const command = (owner, fields) => owner.evaluate(command => window.bleibFixtureOwner({ action: 'owner', command }), fields);
const observe = process.argv.includes('--observe');

async function importMemories(owner, sharedOnly) {
  const facts = [training, asthma, 'I am vegetarian.', 'I prefer distances in kilometres.'];
  const metadata = [
    { source: 'told', hints: ['easy runs', 'training', 'breathing'] },
    { source: 'told', sensitive: 'health', hints: sharedOnly ? ['breathing'] : ['breathing', 'running', 'exercise', 'atmung', 'sport'] },
    { source: 'told', hints: ['dinner', 'recipe', 'Abendessen'] },
    null,
  ];
  const { state, value } = await command(owner, { action: 'guided-import-preview', facts, metadata });
  assert.equal(state, 'owner_ok');
  assert.equal(value.rows.find(row => row.content === asthma)?.sensitive, true);
  const saved = await command(owner, { action: 'guided-import-save', provider: 'Claude', facts, metadata, revision: value.revision,
    selection: value.rows.map(row => ({ index: row.index })) });
  assert.equal(saved.state, 'owner_ok');
  const { items } = (await command(owner, { action: 'memory-index' })).value;
  assert.equal(items.find(item => item.title === asthma)?.privateEntry, true);
}

async function checkDraft(chat, address, prompt, name, sharedOnly) {
  await chat.goto(`${address}?recall=${name}`);
  await chat.bringToFront();
  await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await editor.pressSequentially(prompt);
  const frame = await askFrame(chat, observe ? 2500 : 10_000).catch(error => { if (!observe) throw error; });
  const role = frame ?? chat;
  const offeredTraining = await role.locator('.pill').filter({ hasText: /10k run/iu }).count() === 1;
  const offeredAsthma = frame ? await frame.locator('.private-pill .private-words').textContent() === asthma : false;
  console.log('Recall ' + JSON.stringify({ fixture: sharedOnly ? 'shared cue only' : 'live hint lists', name, offeredTraining, offeredAsthma }));
  assert.equal(await editor.innerText(), prompt, 'nothing was inserted automatically');
  assert.deepEqual(await chat.evaluate(probe, asthma), { dom: false, find: false, framed: false, titled: false });
  if (observe) return;
  assert.equal(new URL(frame.url()).protocol, 'chrome-extension:');
  assert.equal(offeredAsthma, true);
  assert.equal(offeredTraining, true);
  assert.equal(await chat.getByRole('button', { name: 'Add', exact: true }).count(), 0);
  const share = frame.getByRole('button', { name: 'Share', exact: true });
  await share.waitFor();
  await chat.screenshot({ path: join(out, `${sharedOnly ? 'shared' : 'live'}-${name}.png`), animations: 'disabled' });
  await delay(500);
  await share.evaluate(control => control.click());
  await delay(450);
  assert.equal(await editor.innerText(), prompt, 'a script click did not share the Private memory');
  await pressShare(chat);
  await chat.waitForFunction(({ detail, prompt }) => {
    const draft = document.querySelector('[role="textbox"]').innerText;
    return draft.includes(detail) && draft.endsWith(prompt);
  }, { detail: asthma, prompt });
}

async function run(address, sharedOnly) {
  const { context, install, close } = await brandedChrome();
  try {
    await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === new URL(address).origin ? route.continue() : route.abort());
    const id = await install(join(dir, 'dist/fixture-chrome'));
    const ownerUrl = `chrome-extension://${id}/owner.html`;
    const owner = context.pages().find(page => page.url() === ownerUrl)
      ?? await context.waitForEvent('page', { predicate: page => page.url() === ownerUrl });
    await owner.waitForFunction(() => typeof window.bleibFixtureOwner === 'function');
    const state = await owner.evaluate(passphrase => window.bleibFixtureOwner({ action: 'vault-create', passphrase }), phrase);
    assert.equal(state.state, 'owner_ok');
    await giveChatAccess(owner);
    await importMemories(owner, sharedOnly);
    const chat = await context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    await checkDraft(chat, address, workouts, 'easy-runs', sharedOnly);
    if (!sharedOnly) await checkDraft(chat, address, advice, 'sunday-run', sharedOnly);
  } finally { await close(); }
}

const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(fixture(new URL(request.url, 'http://127.0.0.1')));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  await mkdir(out, { recursive: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
    BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' } });
  for (const sharedOnly of [false, true]) await run(origin + fixturePaths.claude.chat, sharedOnly);
  console.log(observe ? 'Three baseline observations' : 'Hint recall through the Claude content script and service worker: 3 passed');
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
