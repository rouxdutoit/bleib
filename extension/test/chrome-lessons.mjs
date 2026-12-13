// Competitor lessons in real Chrome on the offline provider fixtures: the readable export (L1), each tab's status and
// keystroke latency with bleib on and off (L3), the ask's keys and sticky exclusions (L4), the setup check (L7) and
// What's New (L10), then the owner window's Settings views for them and the skills export and import.
// node test/chrome-lessons.mjs [--no-latency | --only-latency | --only-lock | --only-access | --only-disconnect | --only-update | --only-news]   BLEIB_LATENCY_ROUNDS sets the typing rounds.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { crc32 } from 'node:zlib';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { attachPopup, brandedChrome, developerMode, invokeAddDetails } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { titleCaseIssues } from './title-case.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.BLEIB_LESSONS_PORT ?? 65440);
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
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
  await owner.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
  await skipFirstImport(owner, { feedback: 'full' });
  const call = message => owner.evaluate(message => window.bleibFixtureOwner(message), message);
  const send = message => owner.evaluate(message => chrome.runtime.sendMessage(message), message);
  for (const [body, kind, category] of memories) {
    assert.equal((await call({ action: 'owner', command: { action: 'new-memory', body, kind, category, sensitive: false } })).state, 'owner_ok');
  }
  await giveChatAccess(owner);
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
  assert.deepEqual(exported.memories.map(item => [item.text, item.category, item.private, item.source.origin]).sort(), [
    ['I am vegetarian.', 'food', false, 'user'], ['I prefer aisle seats.', 'travel', false, 'user'],
  ]);
  assert.ok(Array.isArray(exported.receipts), 'the readable export carries the receipts (promise audit X09)');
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
  // Journey loop 4 P2-17: the paused notice copies a report anyone can email, never a GitHub page.
  const paused = changed.locator('aside .notification').filter({ hasText: 'bleib paused here: the page changed.' });
  assert.equal(await paused.locator('a[href*="github"]').count(), 0);
  // Report… opens bleib's own report window (founder, loop 5), whose details name the AI's host and nothing of the page.
  const reportWindow = context.waitForEvent('page');
  await paused.getByRole('button', { name: 'Report…', exact: true }).click();
  const reportPage = await reportWindow;
  await reportPage.waitForURL(/#report\/gemini\/chat$/u);
  const report = await reportPage.getByLabel('Technical details', { exact: true }).inputValue();
  assert.match(report, /^bleib: page change\nAI: Gemini \(gemini\.google\.com\)\nStep: chat\nPage check: a chat page has no message box\.\nbleib version: \d+\.\d+\.\d+\nBrowser: Chrome \d+\nSystem: \w+\nDate: \d{4}-\d{2}-\d{2}$/u);
  await reportPage.close();
  await changed.close();
  results.push('L3 status: active, locked, paused-on-site and page-changed reach the page; the popup reads the same');
}

// Journey loop 4 P2-16: after an update the worker injects the new version into open AI tabs. Injected into a tab
// that already runs this version, it adds no second set of controls and the ask keeps working.
async function updateInjection({ worker }, context) {
  const chat = await chatPage(context, 'claude');
  await bleibReady(chat);
  await waitFor(async () => await status(chat) === 'active', 'active before the update');
  await worker.evaluate(() => globalThis.bleibBrowserEvents.updated());
  await delay(500);
  assert.equal(await chat.locator('html > div[popover]').count(), 1, 'one set of bleib controls after the injection');
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'the ask after the injection');
  assert.equal(await chat.locator('aside .chat-add').count(), 1);
  await chat.close();
  results.push('P2-16 an update injects into open AI tabs without doubling the controls; the ask keeps working');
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
  const shortcut = () => invokeAddDetails(worker, chat);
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

// The ask is a WAI-ARIA toolbar every control of which the keyboard and a screen reader reach (APPLY 3): the composer
// describes the key path, a mounted status speaks the ask, Alt+Shift+↓ moves in, arrows move, Tab goes back, and the
// … menu's Not on This Site and Don't Suggest {Kind} stick and undo from their tell.
async function askAccess({ send, worker }, context) {
  const chat = await chatPage(context, 'claude');
  await bleibReady(chat);
  const editor = chat.getByRole('textbox', { name: 'Message' });
  const focused = selector => chat.locator(selector).first().evaluate(node => node.getRootNode().activeElement === node);
  const inEditor = () => editor.evaluate(node => node.contains(document.activeElement));
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask for the draft');
  const described = await editor.evaluate(node => (node.getAttribute('aria-describedby') ?? '').split(' ')
    .map(id => document.getElementById(id)?.textContent ?? '').join(' '));
  assert.equal(described, 'bleib suggestion available. Tab adds it. Alt+Shift+Down Arrow for options.');
  const spoken = await waitFor(async () => {
    const text = await chat.locator('aside ~ p[role=status], p.visually-hidden[role=status]').first().textContent();
    return text?.startsWith('Add to your message?') && text;
  }, 'the ask is spoken');
  assert.ok(spoken.endsWith('Alt+Shift+Down Arrow for options.'), spoken);
  const ask = chat.locator('aside .chat-add');
  assert.equal(await ask.getAttribute('role'), 'toolbar');
  assert.deepEqual(await ask.locator('button[tabindex="0"]').evaluateAll(nodes => nodes.map(node => node.textContent)), ['Add']);
  const exact = await ask.locator('.pill-remove').first().getAttribute('aria-description');
  assert.match(exact ?? '', /^Adds: /u);
  // Into the ask, across it, into its menu and back.
  await editor.press('Alt+Shift+ArrowDown');
  await waitFor(() => focused('aside .chat-add .share-confirm'), 'Alt+Shift+Down focuses Add');
  await chat.keyboard.press('ArrowLeft');
  await waitFor(() => focused('aside .chat-add .share-more .menu-trigger'), 'ArrowLeft reaches the menu');
  assert.equal(await chat.locator('aside .chat-add .share-more .menu-trigger').getAttribute('aria-label'), 'More Options');
  await chat.keyboard.press('Enter');
  const items = await waitFor(async () => {
    const names = await chat.locator('aside .chat-add [role=menuitem]').allTextContents();
    return names.length > 1 && names;
  }, 'the ask menu opens');
  assert.equal(items[0], 'Not on This Site');
  assert.ok(items.slice(1).every(name => /^Don’t Suggest \p{Lu}/u.test(name)), items.join());
  await chat.keyboard.press('Escape');
  await waitFor(() => focused('aside .chat-add .share-more .menu-trigger'), 'Escape returns to the menu button');
  await chat.keyboard.press('Home');
  await waitFor(() => focused('aside .chat-add .share-more .menu-trigger'), 'Home reaches the first header control');
  await chat.keyboard.press('ArrowRight');
  await waitFor(() => focused('aside .chat-add .share-confirm'), 'ArrowRight reaches Add');
  await chat.keyboard.press('ArrowRight');
  await waitFor(() => focused('aside .chat-add .pill-preview-trigger'), 'ArrowRight reaches the first pill preview');
  const preview = ask.locator('.pill-detail').first();
  const trigger = ask.locator('.pill-preview-trigger').first();
  await preview.waitFor({ state: 'visible' });
  assert.equal(await trigger.getAttribute('aria-label'), 'Aisle seat');
  assert.equal(await trigger.getAttribute('aria-describedby'), await preview.getAttribute('id'));
  assert.equal(await preview.locator('.pill-detail-words').getAttribute('data-label'), exact.slice('Adds: '.length));
  const offered = await ask.locator('.pill-remove').count();
  await chat.keyboard.press('Enter');
  assert.equal(await draft(chat), query, 'Enter on a preview adds nothing');
  assert.equal(await ask.locator('.pill-remove').count(), offered, 'Enter on a preview removes nothing');
  await chat.keyboard.press('ArrowRight');
  await waitFor(() => focused('aside .chat-add .pill-remove'), 'ArrowRight reaches the separate remove control');
  await chat.keyboard.press('Tab');
  await waitFor(inEditor, 'Tab goes back to the draft');
  // Not on This Site from the keyboard: the ask goes, a tell says so, and the tell's × undoes it.
  await editor.press('Alt+Shift+ArrowDown');
  await chat.keyboard.press('ArrowLeft');
  await chat.keyboard.press('Enter');
  await waitFor(() => focused('aside .chat-add [role=menuitem]'), 'the first item has focus');
  await chat.keyboard.press('Enter');
  const tell = chat.locator('aside.chat-tells .bleib-card');
  await tell.getByText('bleib won’t suggest here anymore.').waitFor();
  assert.equal(await chat.locator('aside .chat-add').count(), 0);
  await waitFor(async () => (await send({ action: 'ask-preferences' })).value.exclusions.some(item => item.id === 'claude.ai'), 'stored');
  await waitFor(async () => await status(chat) === 'paused-on-site', 'paused on this site');
  await waitFor(inEditor, 'the caret is back in the draft');
  await editor.press('Alt+Shift+ArrowDown');
  await waitFor(() => focused('aside.chat-tells .pill-remove'), 'Alt+Shift+Down reaches the tell');
  await chat.keyboard.press('Enter');
  await tell.getByText('Undone.').waitFor();
  await waitFor(async () => !(await send({ action: 'ask-preferences' })).value.exclusions.length, 'undone');
  await waitFor(inEditor, 'undo returns to the draft');
  await chat.keyboard.press('Escape');
  // The keyboard command opens the paused status on request. Resume brings bleib back.
  await send({ action: 'ask-preference-change', change: { type: 'not-on-site', site: 'claude' } });
  await chat.reload();
  await bleibReady(chat);
  await editor.click();
  const mark = chat.locator('aside .composer-status');
  assert.equal(await mark.count(), 0);
  await invokeAddDetails(worker, chat);
  await mark.waitFor();
  assert.equal(await mark.getAttribute('aria-label'), 'bleib is paused on this site');
  await chat.locator('aside [role=menuitem]', { hasText: 'Resume on This Site' }).click();
  await waitFor(async () => await status(chat) === 'active', 'resumed');
  // A keyboard Add returns the caret to the draft and speaks what was added.
  await chat.reload();
  await bleibReady(chat);
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask again');
  await editor.press('Alt+Shift+ArrowDown');
  await chat.keyboard.press('Enter');
  await waitFor(async () => (await draft(chat)).startsWith('About me: '), 'Enter on Add added');
  await waitFor(inEditor, 'the caret is back in the draft after Add');
  await waitFor(async () => /^Added .+ Alt\+Shift\+Down Arrow to undo\.$/u.test(await chat.locator('p.visually-hidden[role=status]').first().textContent() ?? ''),
    'the added tell is spoken with its undo key');
  // 0.9.11 P2: once read out, the sentence goes, so it never lingers into the next chat where the page can find it.
  await waitFor(async () => (await chat.locator('p.visually-hidden[role=status]').first().textContent()) === '', 'the spoken Added stays in the live region', 12_000);
  assert.equal(await chat.evaluate(() => window.find('Alt+Shift+Down Arrow to undo')), false, 'the page can still find the spoken Added');
  await chat.close();
  results.push('Ask access: described on the composer, spoken once, a toolbar reached by Alt+Shift+Down, menu and tell by keyboard, resuming through the requested status menu');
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
  // Design loop 4 P2-9: before Protect is offered, a new bleib's kit and backup are suggestions, not problems.
  assert.equal(rows['recovery-kit'].state, 'suggest');
  assert.equal(rows['backup-recent'].state, 'suggest');
  assert.equal(rows['lock-timer'].state, 'ok');
  assert.deepEqual(await send({ action: 'whats-new' }), { state: 'quiet' }, 'a fresh install has nothing to be told');
  results.push('L7 setup check rows and L10 What\'s New answer the owner window');
}

// A stored zip of skill folders, as an app's skill export would hand them over.
function skillZip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path);
    const data = Buffer.from(text);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt32LE(crc32(data), 16);
    record.writeUInt32LE(data.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(offset, 42);
    local.push(header, name, data);
    central.push(record, name);
    offset += header.length + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const ownerUrl = id => `chrome-extension://${id}/owner.html`;
// Playwright names a blob download by its GUID, so the file name bleib asked the Save panel for is read here.
const recordSaves = page => page.evaluate(() => {
  if (!window.bleibSaves) {
    const original = chrome.downloads.download;
    chrome.downloads.download = options => { window.bleibSaves.push(options.filename); return original(options); };
  }
  window.bleibSaves = [];
});
const button = (page, name) => page.getByRole('button', { name, exact: true });
// Buttons, menu items and titles in English are title-style (blueprint 00-rules 2a).
const titleCase = async (page, where) => assert.deepEqual(await page.evaluate(titleCaseIssues), [], where);

// L4 in Settings → Suggestions: each exception is a row with its exact host or kind and a trailing −, which undoes it.
async function suggestionsView({ owner, id, send }) {
  await send({ action: 'ask-preference-change', change: { type: 'not-on-site', site: 'claude' } });
  await send({ action: 'ask-preference-change', change: { type: 'not-this-kind', kind: 'food' } });
  await owner.goto(ownerUrl(id) + '#settings/suggestions');
  const exceptions = owner.locator('.grouped-list[data-exceptions]');
  await exceptions.getByText('claude.ai', { exact: true }).waitFor();
  assert.equal(await exceptions.getByText('Not suggested', { exact: true }).count(), 2);
  assert.equal(await exceptions.locator('img[data-brand="claude-color"]').count(), 1, 'the site row carries the provider icon');
  assert.equal(await exceptions.locator('[data-symbol="restaurant"]').count(), 1, 'the kind row carries its symbol');
  await titleCase(owner, 'Settings → Suggestions');
  await button(owner, 'Remove claude.ai').click();
  await waitFor(async () => (await send({ action: 'ask-preferences' })).value.exclusions.length === 1, 'the − undid the site');
  assert.equal(await owner.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Remove Food', 'focus moves to the next −');
  await button(owner, 'Remove Food').click();
  // Loop 1 P2-13: with no exceptions there is no placeholder group; loop 2 P2-13: and no footer sentence without a control.
  await waitFor(async () => !await owner.locator('.grouped-list[data-exceptions]').count(), 'the last − left the Exceptions group');
  assert.equal(await owner.locator('[data-settings-pane="suggestions"] .group-footer').count(), 0, 'loop 2 P2-13: Suggestions shows a footer with no control');
  assert.equal(await owner.locator('[data-settings-pane="suggestions"] .group-heading').getByText('Exceptions', { exact: true }).count(), 0,
    'P2-13: an empty Exceptions group is still drawn');
  // Loop 1 P2-13: the pane holds only suggestions; the learning row has a title, and the browser keys live in General.
  const pane = owner.locator('[data-settings-pane="suggestions"]');
  await pane.getByText('Learned choices', { exact: true }).waitFor();
  assert.equal(await pane.getByText(/^(?:Lock bleib|Keyboard Shortcuts|Add from bleib)$/iu).count(), 0, 'P2-13: Suggestions still lists the browser keys');
  const tab = owner.getByRole('switch', { name: 'Tab adds suggestions' });
  assert.equal(await tab.isChecked(), true);
  await tab.setChecked(false);
  await waitFor(async () => (await send({ action: 'ask-preferences' })).value.tabAdds === false, 'the Tab switch commits at once');
  await tab.setChecked(true);
  await waitFor(async () => (await send({ action: 'ask-preferences' })).value.tabAdds === true, 'the Tab switch turns back on');
  await owner.goto(ownerUrl(id) + '#settings');
  await owner.locator('[data-settings-link="keyboard"]').click();
  const keys = owner.locator('[data-settings-pane="keyboard"]');
  await keys.getByText('Lock bleib', { exact: true }).waitFor();
  assert.match(await keys.innerText(), /Lock bleib\s+Alt\+Shift\+L/u, 'P2-13: Keyboard Shortcuts shows the browser key');
  // Loop 2 P2-11: the shortcut has the one name its tip uses.
  assert.match(await keys.innerText(), /Add from bleib\s+Alt\+Shift\+U/u, 'loop 2 P2-11: Keyboard Shortcuts names the add shortcut differently');
  await keys.getByRole('button', { name: 'Change Shortcuts…', exact: true }).waitFor();
  await titleCase(owner, 'Settings → Keyboard Shortcuts');
  results.push('L4 Settings → Suggestions lists, removes and switches; no exceptions draws nothing and the browser keys live in General → Keyboard Shortcuts');
}

// L7: one grouped list of ticks and warnings; each warn row carries the button that fixes it, and no summary line
// claims everything is set up while something is not.
async function setupCheckView({ owner, id }) {
  await owner.goto(ownerUrl(id) + '#settings');
  const row = owner.locator('[data-settings-link="setupCheck"]');
  // Design loop 4 P2-9: the count is only what needs the person, here the changed page, never the kit and backup.
  assert.match(await row.innerText(), /\b1 to fix/u);
  // Loop 1 P2-11: the row's glyph agrees with its value: a warning while anything is left to fix.
  assert.equal(await row.locator('.row-symbol').getAttribute('data-symbol'), 'warning', 'P2-11: Setup Check shows a tick while it says “to fix”');
  await row.click();
  await owner.locator('[data-check-id]').first().waitFor();
  assert.equal(await owner.locator('[data-check-id="ai:chatgpt"]').getAttribute('data-check'), 'ok');
  const kit = owner.locator('[data-check-id="recovery-kit"]');
  // Design loop 4 P2-9: a suggestion is calm, an information glyph in secondary ink.
  assert.equal(await kit.getAttribute('data-check'), 'suggest');
  assert.equal(await kit.getByRole('img', { name: 'Suggested' }).count(), 1, 'the suggestion symbol is named');
  assert.equal(await kit.locator('[data-symbol="info"]').count(), 1);
  assert.equal(await owner.locator('[data-check-id="page-recognised"]').getByRole('img', { name: 'Needs attention' }).count(), 1, 'the warning symbol is named');
  // Loop 2 P2-9: each title names the thing checked and its state is the secondary line, never a title that isn't true.
  const lines = async check => (await owner.locator(`[data-check-id="${check}"] .cell-copy`).innerText()).split('\n');
  assert.deepEqual(await lines('ai:chatgpt'), ['ChatGPT', 'Allowed'], 'P2-9: the AI row');
  assert.deepEqual(await lines('recovery-kit'), ['Recovery kit', 'Not saved yet'], 'P2-9: the kit row');
  assert.deepEqual(await lines('backup-recent'), ['Backup', 'No backup yet'], 'P2-9: the backup row');
  assert.equal(await owner.getByText('Everything’s set up.', { exact: true }).count(), 0);
  for (const warn of await owner.locator('[data-check="warn"], [data-check="suggest"]').all()) {
    const id = await warn.getAttribute('data-check-id');
    if (id !== 'lock-timer') assert.equal(await warn.locator('button, a').count(), 1, `${id} has its fix`);
  }
  await titleCase(owner, 'Setup Check');
  // Journey loop 4 P2-17: the changed page's row copies the report in place.
  const checkReport = owner.context().waitForEvent('page');
  await owner.locator('[data-check-id="page-recognised"]').getByRole('button', { name: 'Report…', exact: true }).click();
  const checkPage = await checkReport;
  await checkPage.waitForURL(/#report\/gemini\/chat$/u);
  assert.match(await checkPage.getByLabel('Technical details', { exact: true }).inputValue(), /^AI: Gemini \(gemini\.google\.com\)$/mu);
  await checkPage.close();
  await kit.getByRole('button', { name: 'Set Up…' }).click();
  await owner.getByRole('dialog', { name: 'Protect your bleib' }).waitFor();
  await owner.keyboard.press('Escape');
  await owner.getByRole('dialog').waitFor({ state: 'detached' });
  results.push('L7 Setup Check shows ticks and warnings, each warning with its fix');
}

// Journey loop 4 P0-1: Disconnect asks first, leaves an Undo and a Reconnect, and every place tells the truth: the
// chat says bleib is off and turns it back on, Setup Check and Chat Access read Disconnected, and Chat Access on reconnects.
async function disconnectJourney({ owner, id, send, call, worker }, context) {
  const chat = await chatPage(context, 'chatgpt');
  await bleibReady(chat);
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask before Disconnect');
  await owner.goto(ownerUrl(id) + '#ais');
  const row = owner.locator('.ai-settings-row').filter({ hasText: 'ChatGPT' }).first();
  await row.click();
  const sheet = owner.getByRole('dialog', { name: 'ChatGPT' });
  const disconnect = button(sheet, 'Disconnect');
  assert.deepEqual(await disconnect.evaluate(node => [node.classList.contains('destructive'), node.classList.contains('primary')]), [true, false],
    'Disconnect is red text, never the black primary');
  await disconnect.click();
  const alert = owner.getByRole('alertdialog', { name: 'Disconnect ChatGPT?' });
  await alert.getByText('bleib stops adding to ChatGPT in this account. You can reconnect any time.', { exact: true }).waitFor();
  await titleCase(owner, 'Disconnect alert');
  await button(alert, 'Cancel').click();
  await alert.waitFor({ state: 'detached' });
  assert.equal(await disconnect.isVisible(), true, 'Cancel leaves the AI connected');
  await disconnect.click();
  await button(alert, 'Disconnect').click();
  const tell = owner.locator('.status-banner .notification');
  // The sheet offers Reconnect in place; back in the list the row says Disconnected and the tell carries the Undo.
  await button(sheet, 'Reconnect').click();
  await disconnect.waitFor();
  await disconnect.click();
  await button(alert, 'Disconnect').click();
  await button(sheet, 'Reconnect').waitFor();
  await button(sheet, 'Done').click();
  const away = owner.locator('.ai-settings-row[data-disconnected]').filter({ hasText: 'ChatGPT' });
  await away.getByText('Disconnected', { exact: true }).waitFor();
  assert.equal(await owner.evaluate(() => document.activeElement?.textContent), 'Reconnect', 'focus lands on the row’s Reconnect');
  await tell.getByText('bleib is off for ChatGPT.', { exact: true }).waitFor();
  await titleCase(owner, 'AIs with a disconnected AI');
  // Undo is the tell's pill ×, as after Delete.
  await tell.getByRole('button', { name: 'Undo: ChatGPT' }).click();
  await owner.locator('.status-banner .notification').getByText('Reconnected', { exact: true }).waitFor();
  await owner.locator('.ai-settings-row:not([data-disconnected])').filter({ hasText: 'ChatGPT' }).first().click();
  await disconnect.click();
  await button(alert, 'Disconnect').click();
  await button(sheet, 'Done').click();
  await away.getByText('Disconnected', { exact: true }).waitFor();

  // The chat says so when a task is typed and can turn back on from there.
  await waitFor(async () => await status(chat) === 'disconnected', 'the open chat hears it is off');
  await chat.reload();
  await bleibReady(chat);
  await waitFor(async () => await status(chat) === 'disconnected', 'disconnected after a reload');
  await editor.click();
  const mark = chat.locator('aside .composer-status');
  assert.equal(await mark.count(), 0);
  await editor.pressSequentially(query);
  const notice = chat.locator('aside .notification').filter({ hasText: 'bleib is off for ChatGPT' });
  await notice.waitFor();
  assert.equal(await chat.locator('aside .chat-add').count(), 0, 'no ask while off');
  const checked = await send({ action: 'setup-check' });
  assert.deepEqual(checked.value.find(item => item.id === 'ai:chatgpt'), { id: 'ai:chatgpt', state: 'warn', fix: 'reconnect-ai', site: 'chatgpt' });
  await owner.goto(ownerUrl(id) + '#settings/setupCheck');
  assert.deepEqual((await owner.locator('[data-check-id="ai:chatgpt"] .cell-copy').innerText()).split('\n'), ['ChatGPT', 'Disconnected']);
  await owner.locator('[data-check-id="ai:chatgpt"]').getByRole('button', { name: 'Reconnect', exact: true }).waitFor();
  await owner.goto(ownerUrl(id) + '#settings/chatAccess');
  const access = owner.locator('[data-chat-access-sites] li').filter({ hasText: 'ChatGPT' });
  await access.getByText('Disconnected', { exact: true }).waitFor();
  assert.equal(await owner.getByRole('switch', { name: 'ChatGPT', exact: true }).isChecked(), false, 'Chat Access never reads On while off');
  // Turn On only asks; bleib's own window reconnects with one click (loop 5 security P2-2).
  const confirmIn = async press => {
    const opened = context.waitForEvent('page');
    await press();
    const confirm = await opened;
    await confirm.waitForURL(/#reconnect\/chatgpt$/u);
    assert.equal(await status(chat), 'disconnected', 'Turn On in the chat reconnected before bleib’s window was confirmed');
    const closed = confirm.waitForEvent('close');
    await confirm.getByRole('button', { name: 'Turn On', exact: true }).click();
    await closed;
  };
  await confirmIn(() => button(notice, 'Turn On').click());
  await waitFor(async () => await status(chat) === 'active', 'Turn On reconnects');
  await waitFor(() => askShowing(chat), 'the ask is back for the same task');
  assert.equal((await send({ action: 'setup-check' })).value.find(item => item.id === 'ai:chatgpt').state, 'ok');

  // From the on-demand composer menu, and then from Chat Access and the AIs row.
  const agent = (await call({ action: 'owner', command: { action: 'grants' } })).value.agents.find(item => item.browserSite === 'chatgpt' && !item.disconnected);
  assert.equal((await call({ action: 'owner', command: { action: 'revoke', target: agent.id } })).state, 'owner_ok');
  await waitFor(async () => await status(chat) === 'disconnected', 'disconnected again');
  await chat.reload();
  await bleibReady(chat);
  await editor.click();
  await invokeAddDetails(worker, chat);
  await mark.waitFor();
  assert.equal(await mark.getAttribute('aria-label'), 'bleib is off for ChatGPT');
  await confirmIn(() => chat.locator('aside [role=menuitem]', { hasText: 'Turn On' }).click());
  await waitFor(async () => await status(chat) === 'active', 'the requested menu turns it on');
  assert.equal((await call({ action: 'owner', command: { action: 'revoke', target: agent.id } })).state, 'owner_ok');
  await owner.reload();
  await owner.getByRole('switch', { name: 'ChatGPT', exact: true }).waitFor();
  await waitFor(async () => !await owner.getByRole('switch', { name: 'ChatGPT', exact: true }).isChecked(), 'switch reads off');
  await owner.getByRole('switch', { name: 'ChatGPT', exact: true }).check();
  await waitFor(async () => (await send({ action: 'disconnected-sites' })).value.length === 0, 'Chat Access on reconnects');
  await waitFor(async () => await status(chat) === 'active', 'the chat hears it is on');
  assert.equal((await call({ action: 'owner', command: { action: 'revoke', target: agent.id } })).state, 'owner_ok');
  await owner.goto(ownerUrl(id) + '#ais');
  await button(owner.locator('.ai-settings-row[data-disconnected]').filter({ hasText: 'ChatGPT' }), 'Reconnect').click();
  await owner.locator('.ai-settings-row:not([data-disconnected])').filter({ hasText: 'ChatGPT' }).first().waitFor();
  await waitFor(async () => await status(chat) === 'active', 'Reconnect in the list reaches the chat');
  await chat.close();
  results.push('P0-1 Disconnect asks, undoes and reconnects; the chat, Setup Check and Chat Access say Disconnected; Turn On, the requested menu, Chat Access and Reconnect bring it back');
}

// L10: the one-time tell at the top centre on open, retired as it shows, with Settings opening the place it names.
async function whatsNewView({ owner, id, send }) {
  await owner.goto(ownerUrl(id) + '#settings/whatsNew');
  await owner.locator('.settings-form[data-settings-pane="whatsNew"] .grouped-list').first().waitFor();
  // Loop 2 P2-10: the version Settings names has its own lines, and the list reads newest first.
  const { version } = await owner.evaluate(() => chrome.runtime.getManifest());
  // 0.9.11 P2: one group per version under its heading, said once; each change in plain text, never a wall of bold
  // lines with the version on every row.
  const versions = await owner.locator('[data-settings-pane="whatsNew"] .group-heading').allInnerTexts();
  assert.equal(versions[0], 'Version ' + version, 'loop 2 P2-10: What’s New does not lead with the installed version');
  assert.equal(new Set(versions).size, versions.length, 'a version heads more than one group: ' + versions.join(', '));
  assert.equal(await owner.locator('[data-settings-pane="whatsNew"] .cell-copy .secondary').count(), 0, 'a row repeats its version');
  const weights = await owner.locator('[data-settings-pane="whatsNew"] .cell-copy').evaluateAll(nodes => nodes.map(node =>
    getComputedStyle(node.firstElementChild).fontWeight));
  assert.ok(weights.length > 10 && weights.every(weight => Number(weight) < 500), 'What’s New is a wall of bold lines: ' + [...new Set(weights)].join(', '));
  // The private ask is one tap on Share in bleib's own frame; no 0.9.11 line says a passkey or passphrase asks.
  const latest = await owner.locator('[data-settings-pane="whatsNew"] .grouped-list').filter({ has: owner.getByRole('heading', { name: 'Version 0.9.11', exact: true }) }).innerText();
  assert.doesNotMatch(latest, /passkey|passphrase/iu, 'What’s New 0.9.11 still says Private details ask with a passkey or passphrase');
  assert.ok(versions.includes('Version 0.9.11') && versions.includes('Version 0.9.10') && versions.includes('Version 0.9.9') && versions.includes('Version 0.9.8') && versions.includes('Version 0.9.7') && versions.includes('Version 0.9.6') && versions.includes('Version 0.9.5'), 'loop 2 P2-10: What’s New lacks a version: ' + versions.join(', '));
  await owner.evaluate(() => chrome.storage.local.set({ whatsNewV1: { queue: ['tab-adds'], seen: [] } }));
  // Only a hash changes, so the window is reloaded to open it afresh.
  await owner.goto(ownerUrl(id) + '#settings');
  await owner.reload();
  const tell = owner.locator('.chat-tells .bleib-card');
  await tell.getByText('New: Tab adds bleib’s suggestion while it’s showing.', { exact: true }).waitFor();
  await waitFor(async () => (await send({ action: 'whats-new' })).state === 'quiet', 'the tell retires as soon as it shows');
  await titleCase(owner, 'What’s New tell');
  await tell.getByRole('button', { name: 'Settings', exact: true }).click();
  await owner.locator('.settings-form[data-settings-pane="suggestions"]').waitFor();
  results.push('L10 What\'s New tells once at the top centre and opens Settings → Suggestions');
}

// L1 in Backup and Recovery: the sheet, the Format pop-up, proof, the Save panel and the success moment. Then both
// files again, read from disk: memories and every receipt with its sent state (promise audit X09).
async function readableExportView({ owner, id, call }, context) {
  await owner.goto(ownerUrl(id) + '#settings/backup');
  await button(owner, 'Export Readable Copy…').click();
  const sheet = owner.getByRole('dialog', { name: 'Export a readable copy' });
  await sheet.getByText('This copy isn’t encrypted.', { exact: false }).waitFor();
  await titleCase(owner, 'readable export sheet');
  await sheet.getByLabel('Format', { exact: true }).selectOption('markdown');
  await sheet.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await recordSaves(owner);
  const [file] = await Promise.all([owner.waitForEvent('download'), button(sheet, 'Export…').click()]);
  assert.deepEqual(await owner.evaluate(() => window.bleibSaves.map(name => name.replace(/\d{4}-\d{2}-\d{2}/u, 'date'))), ['bleib-date.md']);
  const text = await readFile(await file.path(), 'utf8');
  assert.match(text, /I am vegetarian\./u);
  // The success is the window's tell, the one success primitive: the founder's headline as the card title.
  await owner.locator('.status-banner .notification').getByRole('heading', { name: 'Exported.', exact: true }).waitFor();
  await sheet.waitFor({ state: 'detached' });
  results.push('L1 Export Readable Copy… proves, saves Markdown and shows the success moment');
  // One add that goes with the message, so the files hold a sent receipt beside the earlier unsent ones.
  const chat = await chatPage(context, 'claude');
  await bleibReady(chat);
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await editor.pressSequentially(query);
  await waitFor(() => askShowing(chat), 'ask for the draft');
  await editor.press('Tab');
  await waitFor(async () => (await draft(chat)).startsWith('About me: '), 'Tab added');
  await chat.locator('#provider-send').click();
  const receiptsNow = async () => { const reply = await call({ action: 'owner', command: { action: 'receipts' } });
    return Array.isArray(reply.value) ? reply.value : reply.value.items; };
  await waitFor(async () => (await receiptsNow())[0]?.insertion === 'sent', 'Send is recorded on the receipt');
  await chat.close();
  const kept = await receiptsNow();
  assert.ok(kept.some(item => item.insertion === 'unsent'), 'the earlier lessons leave unsent receipts');
  await owner.waitForTimeout(1100);
  await button(owner, 'Export Readable Copy…').click();
  const again = owner.getByRole('dialog', { name: 'Export a readable copy' });
  await again.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await recordSaves(owner);
  const downloads = [];
  owner.on('download', file => downloads.push(file));
  await button(again, 'Export…').click();
  await again.waitFor({ state: 'detached' });
  await waitFor(() => downloads.length === 2, 'both readable files saved');
  assert.deepEqual(await owner.evaluate(() => window.bleibSaves.map(name => name.replace(/\d{4}-\d{2}-\d{2}/u, 'date'))),
    ['bleib-date.md', 'bleib-date.json']);
  const [markdown, json] = await Promise.all(downloads.map(async file => readFile(await file.path(), 'utf8')));
  const state = item => item.insertion === 'unconfirmed' ? 'not_confirmed' : item.insertion === 'unsent' ? 'not_sent'
    : item.insertion === 'sent' ? item.browser_share_mode === 'automatic' ? 'sent_automatically' : 'sent' : item.content ? 'shared' : 'nothing_shared';
  const parsed = JSON.parse(json);
  assert.deepEqual(parsed.receipts.map(item => [item.id, item.ai, item.time, item.state, item.purpose]),
    kept.map(item => [item.receipt_id, item.agent, item.time, state(item), item.purpose]));
  assert.ok(parsed.receipts.every(item => typeof item.where === 'string' && Array.isArray(item.shared)));
  assert.ok(markdown.indexOf('## Memories') < markdown.indexOf('## Receipts'), 'Markdown has a Receipts section after Memories');
  const states = { sent: 'Sent with your message', sent_automatically: 'Added automatically · sent', not_sent: 'Added to a draft · not sent',
    not_confirmed: 'Insertion not confirmed', shared: 'Shared', nothing_shared: 'Nothing was shared.' };
  for (const item of parsed.receipts) {
    assert.ok(markdown.includes(`### ${item.ai} · ${item.time.slice(0, 10)}`), `Markdown lists the ${item.ai} receipt`);
    assert.ok(markdown.includes(`- Why: ${item.purpose}\n`) && markdown.includes(`- State: ${states[item.state]}`));
  }
  assert.equal(parsed.receipts[0].state, 'sent');
  assert.ok(parsed.receipts[0].shared.length > 0 && markdown.includes('- What was shared:\n  - '));
  results.push(`X09 the readable files on disk carry ${kept.length} receipt(s) with AI, date, sent state, purpose and what was shared ` +
    `(${[...new Set(parsed.receipts.map(item => item.state))].join(', ')})`);
}

// Skills 3 and 4: a skill zip imports through the rules review, and the everyday rules leave as a skill zip and as
// instructions sized to each app.
async function skillsViews({ owner, id, call }) {
  assert.equal((await call({ action: 'owner', command: { action: 'working-rule-save', text: 'Answer in plain language.', fields: { target: 'all' } } })).state, 'owner_ok');
  await owner.goto(ownerUrl(id) + '#ais');
  await owner.locator('[data-app-rules]').click();
  const sheet = owner.getByRole('dialog', { name: 'Use in Claude, ChatGPT, Gemini Apps' });
  await sheet.getByText('Your chat AIs already get your rules', { exact: false }).waitFor();
  await titleCase(owner, 'Use in Claude, ChatGPT, Gemini Apps');
  await recordSaves(owner);
  const [zip] = await Promise.all([owner.waitForEvent('download'), button(sheet, 'Download Skill…').click()]);
  assert.deepEqual(await owner.evaluate(() => window.bleibSaves), ['bleib-rules.zip']);
  const bytes = await readFile(await zip.path());
  assert.ok(bytes.includes('bleib-rules/SKILL.md') && bytes.includes('- Answer in plain language.'));
  await sheet.getByLabel('Your ChatGPT plan').selectOption('chatgpt-free');
  // The copied text is caught at the clipboard, so the test never reads the machine's clipboard.
  await owner.evaluate(() => { navigator.clipboard.writeText = async text => { window.bleibCopied = text; }; });
  await button(sheet, 'Copy Instructions for ChatGPT').click();
  await sheet.getByText('Copied. Paste it into ChatGPT’s settings.').waitFor();
  assert.equal(await sheet.getByRole('link', { name: 'Open ChatGPT Settings' }).getAttribute('href'), 'https://chatgpt.com/#settings/Personalization');
  assert.equal(await owner.evaluate(() => window.bleibCopied), 'Follow these standing working rules on every task:\n- Answer in plain language.');
  await owner.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  const skill = (name, rule) => `---\nname: ${name}\ndescription: Rules for ${name}.\n---\n- ${rule}\n`;
  const upload = async (name, buffer) => {
    await owner.goto(ownerUrl(id) + '#review');
    await button(owner, 'Import').click();
    await owner.getByRole('menuitem', { name: 'Import working rules…' }).click();
    const importer = owner.getByRole('dialog', { name: 'Import Working Rules' });
    await importer.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/zip', buffer });
    await button(importer, 'Review Rules').click();
    return importer;
  };
  const importer = await upload('skills.zip', skillZip({ 'tidy-code/SKILL.md': skill('tidy-code', 'Keep functions short.'),
    'bleib-rules/SKILL.md': skill('bleib-rules', 'Loops back.') }));
  await importer.getByText('Keep functions short.', { exact: true }).waitFor();
  assert.equal(await importer.getByText('Loops back.', { exact: true }).count(), 0, 'bleib’s own skill stays out');
  await owner.keyboard.press('Escape');
  const own = await upload('own.zip', skillZip({ 'bleib-rules/SKILL.md': skill('bleib-rules', 'Loops back.') }));
  await own.getByText('This skill already comes from your bleib.', { exact: true }).waitFor();
  await owner.keyboard.press('Escape');
  results.push('Skills: a skill zip imports through Review, and the rules export as a skill zip and sized instructions');
}

// The last icon-menu check leaves a locked wallet. Exercise real trusted sends and the extension's own IndexedDB.
async function lockedChatSaves({ owner, call, worker }, browser) {
  const ordinary = 'I prefer short status updates.';
  const needsTap = 'I have diabetes.';
  const other = 'Ich bevorzuge metrische Einheiten.';
  const blocked = 'I prefer budget hotels.';
  const command = command => call({ action: 'owner', command });
  const queued = () => owner.evaluate(async words => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('bleib-vault');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const rows = await new Promise((resolve, reject) => {
        const get = db.transaction('vault').objectStore('vault').getAll(IDBKeyRange.bound(1, Number.MAX_SAFE_INTEGER));
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => reject(get.error);
      });
      const decoded = rows.map(row => new TextDecoder().decode(row));
      const session = await chrome.storage.session.get();
      const stored = JSON.stringify([session, await chrome.storage.local.get(), decoded]);
      return { count: rows.length, sealed: decoded.every(text => text.startsWith('age-encryption.org/v1\n-> mlkem768x25519 ')),
        readable: words.some(word => stored.includes(word)), unlocked: Boolean(session.vaultUnlock) };
    } finally { db.close(); }
  }, [ordinary, needsTap, other, blocked, 'AGE-SECRET-KEY-']);
  const chat = await chatPage(browser.context, 'chatgpt', '?memoryOff=1');
  await bleibReady(chat);
  const editor = chat.getByRole('textbox', { name: 'Message' });
  const send = async (text, count) => {
    await editor.pressSequentially(text);
    assert.equal((await queued()).count, count - 1, 'typing alone must not queue a draft');
    await chat.locator('#provider-send').click();
    await waitFor(async () => (await queued()).count === count, 'a sent fact was not queued');
    assert.deepEqual(await queued(), { count, sealed: true, readable: false, unlocked: false });
    assert.equal(await chat.locator('.chat-locked, .save-offer, .chat-saved').count(), 0);
  };
  await send(ordinary, 1);
  await send(needsTap, 2);
  await send(other, 3);
  await send(ordinary, 4);
  assert.equal((await command({ action: 'unlock', passphrase: 'wrong fixture passphrase' })).state, 'proof_failed');
  assert.equal((await command({ action: 'unlock', passphrase: phrase })).state, 'try_later');
  assert.deepEqual(await queued(), { count: 4, sealed: true, readable: false, unlocked: false });

  // Stop the worker and close the sending page. No content script, proof or in-memory queue can rescue these facts.
  await chat.close();
  const targets = async () => (await browser.protocol.send('Target.getTargets')).targetInfos;
  const background = (await targets()).find(target => target.url === worker.url() && target.type === 'service_worker');
  await browser.protocol.send('Target.closeTarget', { targetId: background.targetId });
  await waitFor(async () => !(await targets()).some(target => target.targetId === background.targetId), 'worker stopped');
  await delay(1100);
  assert.equal((await command({ action: 'unlock', passphrase: phrase })).state, 'owner_ok');
  await waitFor(async () => !(await queued()).count, 'unlock did not drain pending saves');
  const entries = async () => (await command({ action: 'entries' })).value.items;
  const saved = await entries();
  for (const note of [ordinary, other]) assert.equal(saved.filter(entry => entry.title === note && entry.automaticCapture).length, 1);
  assert.equal(saved.some(entry => entry.title === needsTap), false);
  assert.equal((await command({ action: 'proposals' })).value.items.filter(item => item.content === needsTap).length, 1);

  await command({ action: 'lock' });
  const paused = await chatPage(browser.context, 'chatgpt', '?memoryOff=1');
  await bleibReady(paused);
  await paused.getByRole('textbox', { name: 'Message' }).pressSequentially(blocked);
  await paused.locator('#provider-send').click();
  await waitFor(async () => (await queued()).count === 1, 'save before the pause');
  // Access is granted at install and paused per AI. A fact sealed before the pause never reaches the wallet.
  await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'provider-remove', site: 'chatgpt' }));
  await paused.close();
  assert.equal((await command({ action: 'unlock', passphrase: phrase })).state, 'owner_ok');
  await waitFor(async () => !(await queued()).count, 'unlock did not drop the paused save');
  assert.equal((await entries()).some(entry => entry.title === blocked), false);
  await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'provider-resume', site: 'chatgpt' }));
  await giveChatAccess(owner);
  results.push('Locked chat: hybrid saves survive worker shutdown, private details await Review, a paused AI drops its queue');
}

// Lock: each Lock Automatically span moves the idle deadline, Never immediately seals the key so bleib opens after a
// restart, and every way to lock works: the toolbar, the popup, the browser key and the toolbar icon's menu.
// Headless Chrome delivers neither browser keys nor the icon's menu, so those go through the fixture build's handlers.
async function lockViews(bleib, browser) {
  const { owner, id, call } = bleib;
  const settings = async () => (await call({ action: 'lock-settings' })).value;
  const unlocked = page => page.evaluate(async () => Boolean((await chrome.storage.session.get('vaultUnlock')).vaultUnlock));
  const deadline = () => owner.evaluate(async () => (await chrome.storage.session.get('vaultUnlock')).vaultUnlock?.expires);
  const unlock = async page => {
    assert.equal((await page.evaluate(passphrase => window.bleibFixtureOwner(
      { action: 'owner', command: { action: 'unlock', passphrase } }), phrase)).state, 'owner_ok');
    await page.goto(ownerUrl(id));
    // A background tab draws no frames, so the window under test stays in front.
    await page.bringToFront();
    await page.locator('.owner-nav').waitFor();
  };
  const trigger = () => owner.getByRole('button', { name: /^Lock automatically, /u });
  const choose = async label => {
    await trigger().click();
    await owner.getByRole('menuitemradio', { name: label, exact: true }).click();
  };
  await owner.goto(ownerUrl(id) + '#settings/unlockMethods');
  await owner.locator('[data-lock-settings]').waitFor();
  assert.deepEqual(await settings(), { after: 'quit', withDevice: true }, 'browser quit and device lock by default');
  assert.equal(await trigger().getAttribute('aria-label'), 'Lock automatically, When the Browser Quits');
  assert.equal(await deadline(), Number.MAX_SAFE_INTEGER);
  assert.equal(await owner.evaluate(async () => Boolean(await chrome.alarms.get('vault-lock'))), false);
  assert.equal(await owner.getByRole('switch', { name: 'Lock when your computer locks' }).isChecked(), true);
  await trigger().click();
  assert.deepEqual(await owner.getByRole('menuitemradio').allInnerTexts().then(items => items.map(text => text.replace('✓', '').trim())),
    ['After 1 Minute', 'After 5 Minutes', 'After 10 Minutes', 'After 30 Minutes', 'After 1 Hour', 'After 4 Hours', 'When the Browser Quits', 'Never']);
  await titleCase(owner, 'Lock Automatically menu');
  await owner.keyboard.press('Escape');
  const spans = [['After 1 Minute', '1', 1], ['After 5 Minutes', '5', 5], ['After 30 Minutes', '30', 30], ['After 1 Hour', '60', 60],
    ['After 4 Hours', '240', 240], ['After 10 Minutes', '10', 10]];
  for (const [label, after, minutes] of spans) {
    const before = Date.now();
    await choose(label);
    await waitFor(async () => (await settings()).after === after, label);
    const expires = await deadline();
    assert.ok(expires >= before + minutes * 60_000 && expires <= Date.now() + minutes * 60_000, `${label} counts from the choice`);
    assert.equal(await owner.evaluate(() => document.activeElement?.getAttribute('aria-label')), `Lock automatically, ${label}`, 'focus stays on the pop-up');
  }
  await choose('When the Browser Quits');
  await waitFor(async () => (await settings()).after === 'quit', 'quit');
  assert.equal(await deadline(), Number.MAX_SAFE_INTEGER, 'only quitting the browser locks');
  await choose('Never');
  assert.equal(await owner.getByRole('alertdialog').count(), 0);
  await waitFor(async () => (await settings()).after === 'never', 'never');
  await owner.getByText('Always unlocked. Anyone using this browser can read your bleib.', { exact: false }).waitFor();
  // The note's inline link goes back to the pop-up and opens it.
  await owner.locator('.group-footer > a.footer-link', { hasText: 'Lock automatically' }).click();
  await owner.getByRole('menuitemradio', { name: 'Never' }).waitFor();
  await owner.keyboard.press('Escape');
  // The persisted key is sealed, never plain: a non-exportable AES-GCM key in the extension's IndexedDB.
  const kept = await owner.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bleib-lock');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise(resolve => { const get = db.transaction('lock').objectStore('lock').get('kept'); get.onsuccess = () => resolve(get.result); });
    db.close();
    const exported = await crypto.subtle.exportKey('raw', record.key).then(() => 'exported', error => error.name);
    const text = [...new Uint8Array(record.sealed)].map(byte => String.fromCharCode(byte)).join('');
    return { extractable: record.key.extractable, algorithm: record.key.algorithm.name, exported, plain: /AGE-SECRET-KEY/u.test(text),
      fields: Object.keys(record).sort(), local: JSON.stringify(await chrome.storage.local.get()).includes('AGE-SECRET-KEY') };
  });
  assert.deepEqual(kept, { extractable: false, algorithm: 'AES-GCM', exported: 'InvalidAccessError', plain: false,
    fields: ['id', 'iv', 'key', 'sealed', 'version', 'viaRecovery'], local: false });
  await owner.goto(ownerUrl(id) + '#settings/setupCheck');
  const row = owner.locator('[data-check-id="lock-timer"]');
  // Loop 2 P2-9: the row names the check; what locks bleib and what that leaves open is its secondary line.
  await row.getByText('Automatic lock', { exact: true }).waitFor();
  await row.getByText('Always unlocked. Anyone who uses this browser can open your bleib.', { exact: true }).waitFor();
  // A reload clears the browser's session storage exactly as quitting does; Never opens bleib again from the sealed key.
  const before = bleib.worker;
  // Branded Chrome keeps a reloaded unpacked extension only in developer mode.
  await developerMode(browser.context);
  await owner.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await waitFor(() => owner.isClosed(), 'the reload closes the bleib window');
  const page = await browser.context.newPage();
  await waitFor(async () => {
    await page.goto(ownerUrl(id)).catch(() => {});
    return page.locator('.owner-nav, .lock-card').first().isVisible();
  }, 'bleib opens after the reload', 15_000);
  const worker = await waitFor(() => browser.context.serviceWorkers().find(item => item !== before && item.url().startsWith(`chrome-extension://${id}/`)),
    'the new worker');
  assert.equal(await page.locator('.lock-card').count(), 0, 'Never survives the restart');
  bleib.owner = page;
  bleib.call = message => page.evaluate(message => window.bleibFixtureOwner(message), message);
  bleib.worker = worker;
  // Leaving Never forgets the sealed key at once.
  await page.goto(ownerUrl(id) + '#settings/unlockMethods');
  await page.getByRole('button', { name: 'Lock automatically, Never' }).click();
  await page.getByRole('menuitemradio', { name: 'After 10 Minutes', exact: true }).click();
  await waitFor(async () => (await bleib.call({ action: 'lock-settings' })).value.after === '10', 'back to ten minutes');
  assert.equal(await page.evaluate(() => new Promise(resolve => {
    const request = indexedDB.open('bleib-lock');
    request.onsuccess = () => { const get = request.result.transaction('lock').objectStore('lock').get('kept'); get.onsuccess = () => resolve(get.result ?? null); };
  })), null);
  // The toolbar's trailing Lock.
  await page.locator('.owner-toolbar > .toolbar-lock').click();
  await page.locator('.lock-card').waitFor();
  assert.equal(await unlocked(page), false, 'the toolbar locks');
  await unlock(page);
  // The popup header's Lock, with the browser key in its tooltip.
  const popup = await browser.context.newPage();
  await popup.setViewportSize({ width: 344, height: 560 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  const popupLock = popup.locator('.popup-header > .toolbar-lock');
  await waitFor(async () => await popupLock.getAttribute('title') === 'Lock bleib  Alt+Shift+L', 'popup Lock tooltip');
  await popupLock.click();
  // The popup locks in place to the same lock card as the window, which unlocks there (loop 2 P2-5).
  await popup.locator('.lock-card').getByText('bleib is locked', { exact: true }).waitFor();
  await page.locator('.lock-card').waitFor();
  await popup.close();
  await unlock(page);
  // The browser key and the toolbar icon's menu, which is greyed out while bleib is locked.
  assert.deepEqual(await page.evaluate(async () => (await chrome.commands.getAll()).find(command => command.name === 'lock')),
    { description: 'Lock bleib', name: 'lock', shortcut: 'Alt+Shift+L' });
  assert.equal(await page.locator('.owner-toolbar > .toolbar-lock').getAttribute('title'), 'Lock bleib  Alt+Shift+L');
  await worker.evaluate(() => self.bleibBrowserEvents.command('lock'));
  await page.locator('.lock-card').waitFor();
  await waitFor(async () => !await worker.evaluate(() => self.bleibBrowserEvents.menuEnabled()), 'menu greyed out when locked');
  await unlock(page);
  await waitFor(() => worker.evaluate(() => self.bleibBrowserEvents.menuEnabled()), 'menu enabled when unlocked');
  await worker.evaluate(() => self.bleibBrowserEvents.menu({ menuItemId: 'lock' }));
  await page.locator('.lock-card').waitFor();
  assert.equal(await unlocked(page), false, 'the icon menu locks');
  results.push('Lock: each span and Never with its footer and sealed key, a restart, and the toolbar, popup, key and icon menu');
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
  const only = ['--only-access', '--only-lock', '--only-latency', '--only-disconnect', '--only-update', '--only-news'].find(flag => process.argv.includes(flag));
  if (only === '--only-access') await askAccess(bleib, on.context);
  else if (only === '--only-news') await whatsNewView(bleib);
  else if (only === '--only-disconnect') await disconnectJourney(bleib, on.context);
  else if (only === '--only-update') await updateInjection(bleib, on.context);
  else if (only === '--only-lock') { await lockViews(bleib, on); await lockedChatSaves(bleib, on); }
  else if (!process.argv.includes('--only-latency')) {
    await readableExport(bleib);
    await statuses(bleib, on.context);
    await updateInjection(bleib, on.context);
    await popupStatus(bleib, on);
    await keys(bleib, on.context);
    await askAccess(bleib, on.context);
    await exclusions(bleib, on.context);
    await setupAndNews(bleib);
    await suggestionsView(bleib);
    await setupCheckView(bleib);
    await disconnectJourney(bleib, on.context);
    await whatsNewView(bleib);
    await readableExportView(bleib, on.context);
    await skillsViews(bleib);
  }
  if (!process.argv.includes('--no-latency') && (!only || only === '--only-latency')) await latency(on.context, off.context);
  if (!only) {
    await refusedExport(bleib);
    await lockViews(bleib, on);
    await lockedChatSaves(bleib, on);
  }
  console.log(results.join('\n'));
} finally {
  await on?.close();
  await off?.close();
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
