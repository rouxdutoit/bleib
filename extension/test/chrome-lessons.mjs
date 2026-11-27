// Competitor lessons in real Chrome on the offline provider fixtures: the readable export (L1), each tab's status and
// keystroke latency with bleib on and off (L3), the ask's keys and sticky exclusions (L4), the setup check (L7) and
// What's New (L10). node test/chrome-lessons.mjs   BLEIB_LATENCY_ROUNDS sets the typing rounds per site and mode.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { attachPopup, brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.BLEIB_LESSONS_PORT ?? 59123);
const origin = `http://127.0.0.1:${port}`;
const phrase = 'offline lessons fixture passphrase';
const query = 'Plan a weekend in Lisbon';
const memories = [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']];
// Frames are produced as soon as they are ready, so latency is the page's work, not the wait for the next vsync.
const unthrottled = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
const rounds = Number(process.env.BLEIB_LATENCY_ROUNDS ?? 3);
const results = [];

// Main world, before the page's own scripts: typed character to the frame after it, and every layout shift.
// The harness's own select-all and delete between drafts are not typing, so they are not measured.
function instrument() {
  window.bleibLatency = [];
  window.bleibShifts = [];
  addEventListener('keydown', event => {
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    const start = event.timeStamp;
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => window.bleibLatency.push(performance.now() - start);
      channel.port2.postMessage(0);
    });
  }, true);
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      window.bleibShifts.push({ value: entry.value, recent: entry.hadRecentInput,
        bleib: entry.sources.some(source => source.node && (source.node === document.documentElement.lastElementChild ||
          source.node.getRootNode?.() instanceof ShadowRoot)) });
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

const percentile = (values, share) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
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

function serve() {
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(fixture(new URL(request.url, origin)));
  });
  server.listen(port, '127.0.0.1');
  return server;
}

async function setUp(browser) {
  const id = await browser.install(`${dir}/dist/fixture-chrome`);
  const owner = await waitFor(() => browser.context.pages().find(page => page.url() === `chrome-extension://${id}/owner.html`), 'Setup tab');
  await owner.getByRole('button', { name: 'Other Options', exact: true }).click();
  await owner.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
  await skipFirstImport(owner);
  const call = message => owner.evaluate(message => window.bleibFixtureOwner(message), message);
  const send = message => owner.evaluate(message => chrome.runtime.sendMessage(message), message);
  for (const [body, kind, category] of memories) {
    assert.equal((await call({ action: 'owner', command: { action: 'new-memory', body, kind, category, sensitive: false } })).state, 'owner_ok');
  }
  await owner.evaluate(async () => {
    await chrome.storage.local.set({ providerTextConsentV1: true });
    await chrome.runtime.sendMessage({ action: 'consent-status' });
  });
  const worker = browser.context.serviceWorkers().find(item => item.url().startsWith(`chrome-extension://${id}/`)) ??
    await browser.context.waitForEvent('serviceworker');
  return { id, owner, call, send, worker };
}

async function chatPage(context, site, search = '') {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(instrument);
  await page.goto(origin + fixturePaths[site].chat + search);
  return page;
}

const bleibReady = page => page.locator('html > div[popover]').waitFor({ state: 'attached' });
const status = page => page.locator('aside.surface.quiet').getAttribute('data-status');
const draft = page => page.getByRole('textbox', { name: 'Message' }).innerText();
const askShowing = page => page.locator('aside .chat-ask.chat-add:not([data-refreshing])').isVisible();

async function readableExport({ call }) {
  const result = await call({ action: 'owner-file', file: 'export-readable', passphrase: phrase });
  assert.equal(result.state, 'owner_ok');
  const exported = JSON.parse(result.value.data);
  assert.deepEqual(exported.map(item => [item.text, item.category, item.private, item.source.origin]).sort(), [
    ['I am vegetarian.', 'food', false, 'user'], ['I prefer aisle seats.', 'travel', false, 'user'],
  ]);
  results.push('L1 readable export carries text, category, private flag and source');
}

// Run last, since a wrong passphrase makes the next proof wait.
async function refusedExport({ call }) {
  const refused = await call({ action: 'owner-file', file: 'export-readable', passphrase: 'not the passphrase' });
  assert.notEqual(refused.state, 'owner_ok', 'a wrong passphrase gets no readable export');
  assert.equal(refused.value, undefined);
  results.push('L1 readable export refuses a wrong passphrase');
}

async function statuses({ call, send }, context) {
  const chat = await chatPage(context, 'claude');
  await bleibReady(chat);
  await waitFor(async () => await status(chat) === 'active', 'active status');
  await call({ action: 'owner', command: { action: 'lock' } });
  await waitFor(async () => await status(chat) === 'locked', 'locked status');
  assert.equal((await call({ action: 'owner', command: { action: 'unlock', passphrase: phrase } })).state, 'owner_ok');
  await waitFor(async () => await status(chat) === 'active', 'active again after unlock');
  await send({ action: 'ask-preference-change', change: { type: 'not-on-site', site: 'claude' } });
  await waitFor(async () => await status(chat) === 'paused-on-site', 'paused on this site');
  await send({ action: 'ask-preference-change', change: { type: 'restore-site', host: 'claude.ai' } });
  await waitFor(async () => await status(chat) === 'active', 'active again after undo');
  await chat.close();
  // A chat route whose composer bleib cannot find is a changed page, reported after a short grace period.
  const changed = await chatPage(context, 'gemini', '?unknown=1');
  await bleibReady(changed);
  await waitFor(async () => await status(changed) === 'page-changed', 'page changed', 6000);
  await changed.close();
  results.push('L3 status: active, locked, paused-on-site and page-changed reach the page; the popup reads the same');
}

async function popupStatus({ worker, id }, browser) {
  const chat = await chatPage(browser.context, 'chatgpt');
  await bleibReady(chat);
  await chat.bringToFront();
  await waitFor(async () => await status(chat) === 'active', 'active before the popup');
  await worker.evaluate(() => chrome.action.openPopup());
  const command = await waitFor(() => attachPopup(browser.protocol, `chrome-extension://${id}/popup.html`).catch(() => undefined), 'popup');
  const { result } = await command('Runtime.evaluate', { expression: 'chrome.runtime.sendMessage({ action: "popup-tab-status" })',
    awaitPromise: true, returnByValue: true });
  assert.deepEqual(result.value, { state: 'ready', site: 'chatgpt', value: 'active' });
  await command('Runtime.evaluate', { expression: 'window.close()' });
  await chat.close();
}

async function keys({ send, worker }, context) {
  const chat = await chatPage(context, 'claude');
  await bleibReady(chat);
  const editor = chat.getByRole('textbox', { name: 'Message' });
  // With no ask showing, Tab is the provider's and moves focus on.
  await editor.pressSequentially('x');
  await editor.press('Tab');
  assert.equal(await editor.evaluate(node => node.contains(document.activeElement)), false, 'Tab without an ask moves focus');
  await chat.reload();
  await bleibReady(chat);
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask for the draft');
  const details = await chat.locator('aside .chat-add .pill-remove').count();
  await editor.press('Tab');
  const first = await waitFor(async () => { const text = await draft(chat); return text.startsWith('About me: ') && text; }, 'Tab added');
  assert.ok(first.endsWith(query));
  assert.equal(await editor.evaluate(node => node.contains(document.activeElement)), true, 'focus stays in the composer');
  const line = text => text.split('\n')[0];
  const seen = [line(first)];
  const shortcut = () => worker.evaluate(async href => {
    const tab = (await chrome.tabs.query({})).find(item => item.url === href);
    await chrome.tabs.sendMessage(tab.id, { action: 'add-shortcut', href }, { frameId: 0 });
  }, chat.url());
  for (let press = 0; press < (details > 1 ? details + 1 : 1); press++) {
    const before = await draft(chat);
    await shortcut();
    const after = details > 1 ? await waitFor(async () => {
      const text = await draft(chat);
      return text !== before && text.startsWith('About me: ') && text.endsWith(query) && !await askShowing(chat) && text;
    }, `cycle ${press + 1}`) : (await delay(800), await draft(chat));
    seen.push(line(after));
  }
  if (details > 1) {
    const singles = seen.slice(1, -1);
    assert.equal(seen.at(-1), seen[0], 'the cycle comes back to everything the ask offered');
    assert.equal(new Set(singles).size, details);
    for (const single of singles) assert.equal(single.split(' · ').length, 1, single);
  } else assert.deepEqual(seen, [seen[0], seen[0]], 'one detail has nothing to cycle to');
  // Escape dismisses the ask and leaves the draft as typed.
  await chat.reload();
  await bleibReady(chat);
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask before Escape');
  await editor.press('Escape');
  await waitFor(async () => !await chat.locator('aside .chat-add').count(), 'Escape dismissed the ask');
  assert.equal(await draft(chat), query);
  // Tab can be turned off; then it is the provider's again even while the ask shows.
  await send({ action: 'ask-preference-change', change: { type: 'tab-adds', enabled: false } });
  await chat.reload();
  await bleibReady(chat);
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask with Tab off');
  await editor.press('Tab');
  await delay(500);
  assert.equal(await draft(chat), query, 'Tab off adds nothing');
  await send({ action: 'ask-preference-change', change: { type: 'tab-adds', enabled: true } });
  await chat.close();
  results.push(`L4 keys: Tab adds, Alt+Shift+U cycles ${details > 1 ? details + 1 : 1} choices, Escape dismisses, Tab stays the provider's otherwise`);
}

async function exclusions({ send }, context) {
  const chat = await chatPage(context, 'claude');
  await bleibReady(chat);
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await send({ action: 'ask-preference-change', change: { type: 'not-this-kind', kind: 'food' } });
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask without food');
  const names = await chat.locator('aside .chat-add .pill-remove').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
  assert.ok(!names.some(name => /vegetarian/iu.test(name)), names.join());
  await send({ action: 'ask-preference-change', change: { type: 'not-on-site', site: 'claude' } });
  await chat.reload();
  await bleibReady(chat);
  await editor.pressSequentially(query);
  await delay(1500);
  assert.equal(await chat.locator('aside .chat-add').count(), 0, 'Not on this site asks nothing');
  const listed = await send({ action: 'ask-preferences' });
  assert.deepEqual(listed.value.exclusions.map(item => item.id).sort(), ['claude.ai', 'food']);
  for (const item of listed.value.exclusions) await send({ action: 'ask-preference-change', change: item.undo });
  await chat.reload();
  await bleibReady(chat);
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask after undo');
  await chat.close();
  results.push('L4 exclusions stick, are honoured by the ask, list in Settings and undo');
}

async function setupAndNews({ send }) {
  const check = await send({ action: 'setup-check' });
  assert.equal(check.state, 'ready');
  const rows = Object.fromEntries(check.value.map(row => [row.id, row]));
  for (const site of ['chatgpt', 'claude', 'gemini']) assert.equal(rows[`ai:${site}`].state, 'ok', site);
  assert.deepEqual(rows['page-recognised'], { id: 'page-recognised', state: 'warn', fix: 'report-page', sites: ['gemini'] });
  assert.equal(rows['recovery-kit'].state, 'warn');
  assert.equal(rows['backup-recent'].state, 'warn');
  assert.equal(rows['lock-timer'].state, 'ok');
  assert.deepEqual(await send({ action: 'whats-new' }), { state: 'quiet' }, 'a fresh install has nothing to be told');
  results.push('L7 setup check rows and L10 What\'s New answer the owner window');
}

// Types realistic drafts with word pauses long enough for bleib's checks to run between keys, alternating
// bleib on and off so both see the same machine load.
async function typeRound(page) {
  const editor = page.getByRole('textbox', { name: 'Message' });
  await editor.focus();
  for (const text of [query + ' with good vegetarian food', 'I prefer quiet hotels near the river']) {
    for (const character of text) {
      await page.keyboard.type(character);
      await delay(character === ' ' ? 160 : 45);
    }
    await delay(400);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await delay(300);
  }
}

async function latency(onContext, offContext) {
  const report = [];
  for (const site of Object.keys(fixturePaths)) {
    const on = await chatPage(onContext, site);
    const off = await chatPage(offContext, site);
    await bleibReady(on);
    await off.getByRole('textbox', { name: 'Message' }).waitFor();
    for (let round = 0; round < rounds; round++) for (const page of [on, off]) await typeRound(page);
    const [withBleib, without] = await Promise.all([on, off].map(page => page.evaluate(() => ({
      latency: window.bleibLatency, shifts: window.bleibShifts }))));
    const p95 = { on: percentile(withBleib.latency, 0.95), off: percentile(without.latency, 0.95) };
    const median = { on: percentile(withBleib.latency, 0.5), off: percentile(without.latency, 0.5) };
    const cls = withBleib.shifts.filter(shift => !shift.recent).reduce((sum, shift) => sum + shift.value, 0);
    const bleibShifts = withBleib.shifts.filter(shift => shift.bleib).length;
    report.push({ site, keys: withBleib.latency.length, p95, median, added: p95.on - p95.off, cls, bleibShifts });
    await on.close();
    await off.close();
  }
  console.log(JSON.stringify(report.map(row => ({ site: row.site, on: row.p95.on, off: row.p95.off }))));
  console.table(report.map(({ site, keys, p95, median, added, cls, bleibShifts }) => ({ site, keys,
    'p95 on': p95.on.toFixed(2), 'p95 off': p95.off.toFixed(2), 'added p95': added.toFixed(2),
    'median on': median.on.toFixed(2), 'median off': median.off.toFixed(2), cls, bleibShifts })));
  for (const row of report) {
    assert.ok(row.keys >= 100, `${row.site}: measured ${row.keys} keys`);
    assert.ok(row.added < 1, `${row.site}: bleib added ${row.added.toFixed(2)} ms at p95 (budget < 1 ms)`);
    assert.equal(row.cls, 0, `${row.site}: CLS ${row.cls}`);
    assert.equal(row.bleibShifts, 0, `${row.site}: bleib's own UI shifted`);
  }
  results.push('L3 latency: under 1 ms added at p95 and CLS 0 on ' + report.map(row => row.site).join(', '));
}

const server = serve();
await once(server, 'listening');
let on;
let off;
try {
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit',
    env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' } });
  on = await brandedChrome('en-US', 'light', true, undefined, unthrottled);
  off = await brandedChrome('en-US', 'light', true, undefined, unthrottled);
  for (const browser of [on, off]) await browser.context.route(/^https?:\/\//u, route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const bleib = await setUp(on);
  if (!process.argv.includes('--only-latency')) {
    await readableExport(bleib);
    await statuses(bleib, on.context);
    await popupStatus(bleib, on);
    await keys(bleib, on.context);
    await exclusions(bleib, on.context);
    await setupAndNews(bleib);
  }
  if (!process.argv.includes('--no-latency')) await latency(on.context, off.context);
  if (!process.argv.includes('--only-latency')) await refusedExport(bleib);
  console.log(results.join('\n'));
} finally {
  await on?.close();
  await off?.close();
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
