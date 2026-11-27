// Competitor lessons in real Chrome on the offline provider fixtures: the readable export (L1), each tab's status and
// keystroke latency with bleib on and off (L3), the ask's keys and sticky exclusions (L4), the setup check (L7) and
// What's New (L10), then the owner window's Settings views for them and the skills export and import.
// node test/chrome-lessons.mjs   BLEIB_LATENCY_ROUNDS sets the typing rounds per site and mode.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { crc32 } from 'node:zlib';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { attachPopup, brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { titleCaseIssues } from './title-case.mjs';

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
  await owner.getByText('bleib suggests on every AI and for every kind.', { exact: true }).waitFor();
  const tab = owner.getByRole('switch', { name: 'Tab Adds Suggestions' });
  assert.equal(await tab.isChecked(), true);
  await tab.setChecked(false);
  await waitFor(async () => (await send({ action: 'ask-preferences' })).value.tabAdds === false, 'the Tab switch commits at once');
  await tab.setChecked(true);
  await waitFor(async () => (await send({ action: 'ask-preferences' })).value.tabAdds === true, 'the Tab switch turns back on');
  results.push('L4 Settings → Suggestions lists, removes and switches');
}

// L7: one grouped list of ticks and warnings; each warn row carries the button that fixes it, and no summary line
// claims everything is set up while something is not.
async function setupCheckView({ owner, id }) {
  await owner.goto(ownerUrl(id) + '#settings');
  const row = owner.locator('[data-settings-link="setupCheck"]');
  assert.match(await row.innerText(), /\d+ to fix/u);
  await row.click();
  await owner.locator('[data-check-id]').first().waitFor();
  assert.equal(await owner.locator('[data-check-id="ai:chatgpt"]').getAttribute('data-check'), 'ok');
  const kit = owner.locator('[data-check-id="recovery-kit"]');
  assert.equal(await kit.getAttribute('data-check'), 'warn');
  assert.equal(await kit.getByRole('img', { name: 'Needs attention' }).count(), 1, 'the warning symbol is named');
  assert.equal(await owner.getByText('Everything’s set up.', { exact: true }).count(), 0);
  for (const warn of await owner.locator('[data-check="warn"]').all()) {
    const id = await warn.getAttribute('data-check-id');
    if (id !== 'lock-timer') assert.equal(await warn.locator('button, a').count(), 1, `${id} has its fix`);
  }
  await titleCase(owner, 'Setup Check');
  await kit.getByRole('button', { name: 'Fix…' }).click();
  await owner.getByRole('dialog', { name: 'Protect Your bleib' }).waitFor();
  await owner.keyboard.press('Escape');
  await owner.getByRole('dialog').waitFor({ state: 'detached' });
  results.push('L7 Setup Check shows ticks and warnings, each warning with its fix');
}

// L10: the one-time tell at the top centre on open, retired as it shows, with Settings opening the place it names.
async function whatsNewView({ owner, id, send }) {
  await owner.goto(ownerUrl(id) + '#settings/whatsNew');
  await owner.locator('.settings-form[data-settings-pane="whatsNew"] .grouped-list').waitFor();
  await owner.evaluate(() => chrome.storage.local.set({ whatsNewV1: { queue: ['tab-adds'], seen: [] } }));
  // Only a hash changes, so the window is reloaded to open it afresh.
  await owner.goto(ownerUrl(id) + '#settings');
  await owner.reload();
  const tell = owner.locator('.chat-tells .bleib-card');
  await tell.getByText('New: Tab adds bleib’s suggestion while it’s showing. Change in Settings.', { exact: true }).waitFor();
  await waitFor(async () => (await send({ action: 'whats-new' })).state === 'quiet', 'the tell retires as soon as it shows');
  await titleCase(owner, 'What’s New tell');
  await tell.getByRole('button', { name: 'Settings', exact: true }).click();
  await owner.locator('.settings-form[data-settings-pane="suggestions"]').waitFor();
  results.push('L10 What\'s New tells once at the top centre and opens Settings → Suggestions');
}

// L1 in Backup and Recovery: the alert, the Format pop-up, proof, the Save panel and the success moment.
async function readableExportView({ owner, id }) {
  await owner.goto(ownerUrl(id) + '#settings/backup');
  await button(owner, 'Export Readable Copy…').click();
  const sheet = owner.getByRole('alertdialog', { name: 'Export a readable copy?' });
  await sheet.getByText('This copy isn’t encrypted.', { exact: false }).waitFor();
  await titleCase(owner, 'readable export alert');
  await sheet.getByLabel('Format', { exact: true }).selectOption('markdown');
  await sheet.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await recordSaves(owner);
  const [file] = await Promise.all([owner.waitForEvent('download'), button(sheet, 'Export…').click()]);
  assert.deepEqual(await owner.evaluate(() => window.bleibSaves.map(name => name.replace(/\d{4}-\d{2}-\d{2}/u, 'date'))), ['bleib-date.md']);
  const text = await readFile(await file.path(), 'utf8');
  assert.match(text, /I am vegetarian\./u);
  await owner.locator('.moment-overlay').getByText('Exported.', { exact: true }).waitFor();
  await sheet.waitFor({ state: 'detached' });
  results.push('L1 Export Readable Copy… proves, saves Markdown and shows the success moment');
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
    await suggestionsView(bleib);
    await setupCheckView(bleib);
    await whatsNewView(bleib);
    await readableExportView(bleib);
    await skillsViews(bleib);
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
