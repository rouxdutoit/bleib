import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createConnection } from 'node:net';
import { promisify } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { Client } from '../../wallet/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../../wallet/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { installMcp } from '../../wallet/dist/mcp-install.js';
import { readEndpoint } from '../../wallet/dist/mcp-endpoint.js';
import { recipientId, sealMcp, pilotChromeId } from '../../wallet/dist/mcp-protocol.js';
import { encodeNativeFrame, NativeFrames } from '../../wallet/dist/native-frames.js';
import { attachPopup, brandedChrome } from './chrome-session.mjs';
import { checkClaudeInstructions } from './claude-code-mcp.mjs';
import { ruleFilePath } from '../../wallet/dist/rules-file.js';
import { skillFolderPath } from '../../wallet/dist/skill-folder.js';
import { extensionRequest } from '../../wallet/dist/mcp-extension-client.js';
import { skipFirstImport } from './first-import.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

// The fixture supplies its own home and Claude Code configuration.
delete process.env.CLAUDE_CONFIG_DIR;

const directory = fileURLToPath(new URL('..', import.meta.url));
const { version: walletVersion } = JSON.parse(await readFile(resolve(directory, '../wallet/package.json'), 'utf8'));
const cache = process.env.BLEIB_MCP_TMP ?? join(homedir(), '.cache', 'bleib-codex-tmp', 'mcp');
const browserType = process.env.BLEIB_MCP_TEST_BROWSER ?? 'chrome';
assert.ok(['chrome', 'edge'].includes(browserType));
if (browserType === 'edge') assert.ok(process.env.BLEIB_CHROME, 'Set BLEIB_CHROME to the Edge binary.');
assert.equal(process.platform, 'linux');
assert.ok(process.env.BLEIB_MCP_TEST_DISPLAY && process.env.DISPLAY === process.env.BLEIB_MCP_TEST_DISPLAY,
  'Run under a dedicated X display and set BLEIB_MCP_TEST_DISPLAY to its DISPLAY value.');
const exec = promisify(execFile);
const binary = process.env.BLEIB_XDOTOOL ?? 'xdotool';
const phrase = 'synthetic browser MCP passphrase';
const tea = 'My preferred tea is jasmine.';
const asthma = 'I have asthma.';
const ordinary = { purpose: 'Pick a tea for breakfast', kinds: ['preferences'], question: 'Which tea?' };
const sensitive = { purpose: 'Adapt the exercise to asthma', kinds: ['health'], question: 'Which asthma condition?' };
const sizes = [[360, 800], [1280, 800], [1440, 900]];
let audits = 0;
let cases = 0;

async function until(read, message, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(40);
  }
  throw new Error(message);
}

const command = (page, command) => page.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);

function directRequest(path, value) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    const frames = new NativeFrames();
    socket.setTimeout(5000, () => socket.destroy(new Error('No native host reply')));
    socket.once('error', reject);
    socket.once('close', () => reject(new Error('Native host closed the connection')));
    socket.once('connect', () => socket.write(encodeNativeFrame(value)));
    socket.on('data', data => {
      try { frames.push(data, frame => { resolve(frame); socket.destroy(); }); }
      catch (error) { socket.destroy(error); }
    });
  });
}

async function prepare(page, t) {
  const other = page.getByRole('button', { name: t('Other Options', 'Weitere Optionen'), exact: true });
  const passphrase = page.getByLabel(t('Passphrase', 'Passphrase'), { exact: true }).first();
  await other.or(passphrase).first().waitFor();
  if (!await passphrase.isVisible()) {
    await other.click();
    await page.getByRole('menuitem', { name: t('Use a Passphrase Instead', 'Passphrase verwenden') }).click();
  }
  await chooseOwnPassphrase(page);
  await passphrase.fill(phrase);
  await page.getByLabel(t('Confirm', 'Bestätigen'), { exact: true }).fill(phrase);
  await page.getByRole('button', { name: t('Create Your bleib', 'Dein bleib erstellen'), exact: true }).click();
  await skipFirstImport(page);
  for (const [kind, body] of [['preferences', tea], ['preferences', 'I prefer aisle seats.'], ['health', asthma]]) {
    assert.equal((await command(page, { action: 'new-memory', body, kind, sensitive: kind === 'health' })).state, 'owner_ok');
  }
}

async function pair(browser, page, base, t, code, client) {
  await page.goto(base + '/owner.html#ais');
  const permissions = () => page.evaluate(() => chrome.permissions.contains({ permissions: ['nativeMessaging'] }));
  assert.equal(await permissions(), false);
  const apps = page.locator('.grouped-list').filter({ has: page.getByRole('heading', { name: t('Connect an app', 'App verbinden'), exact: true }) });
  await apps.getByRole('button', { name: new RegExp('^' + client + '(?:\\s|$)') }).click();
  const dialog = page.getByRole('dialog');
  const worker = browser.context.serviceWorkers()[0] ?? await browser.context.waitForEvent('serviceworker');
  await verifySheet(page, dialog, browser, worker);
  const id = new URL(base).hostname;
  const command = dialog.locator('[data-copy-command]').first();
  assert.equal(await command.textContent(),
    `npx @bleib/wallet@${walletVersion} connect ${client === 'Cursor' ? 'cursor' : 'claude-code'} --browser ${browserType} --extension-id ${id}`);
  const copy = dialog.getByRole('button', { name: t('Copy', 'Kopieren'), exact: true });
  await copy.click();
  // The glyph turns into the tick and "Copied" is announced.
  await dialog.locator('.copy-command.done').waitFor();
  await dialog.locator('.copy-announce').getByText(t('Copied', 'Kopiert'), { exact: true }).waitFor();
  if (client === 'Claude Code') await dialog.getByLabel('Notice repeated working rules', { exact: true }).check();
  await dialog.getByLabel(t('Connection code', 'Verbindungscode')).fill(code);
  await dialog.getByRole('button', { name: t('Connect ' + client, client + ' verbinden'), exact: true }).click();
  await delay(650);
  await exec(binary, ['key', '--clearmodifiers', 'Tab', 'Return']);
  const close = dialog.getByRole('button', { name: t('Close', 'Schließen'), exact: true });
  await until(async () => !await dialog.isVisible() || await close.isVisible(), 'Native messaging permission did not complete');
  if (await close.isVisible()) await close.click();
  assert.equal(await permissions(), true);
  await apps.getByRole('button', { name: new RegExp(client) }).waitFor();
  // Chrome binds newly granted optional APIs in the next worker context.
  await restartWorker(browser, page, base);
}

async function restartWorker(browser, page, base) {
  const { targetInfos } = await browser.protocol.send('Target.getTargets');
  const worker = targetInfos.find(target => target.type === 'service_worker' && target.url === base + '/background.js');
  assert.ok(worker);
  assert.equal((await browser.protocol.send('Target.closeTarget', { targetId: worker.targetId })).success, true);
  await page.reload();
}

async function unlock(owner, t) {
  await owner.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await owner.getByRole('button', { name: t('Unlock', 'Entsperren'), exact: true }).click();
  await owner.locator('.owner-nav').waitFor();
}

async function popup(browser, worker, base, client) {
  await worker.evaluate(() => chrome.action.openPopup());
  const send = await attachPopup(browser.protocol, base + '/popup.html');
  const read = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const card = 'document.querySelector(".bleib-card")';
  const label = await until(() => read(card + '?.querySelector(".chat-title-text")?.textContent'), 'Missing request in Chrome action popup');
  assert.match(label, new RegExp(client));
  assert.equal(await read(card + '?.textContent.includes("jasmine")'), false);
  for (const colorScheme of ['light', 'dark']) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: colorScheme }] });
    assert.deepEqual(await read(`(() => { const style = getComputedStyle(${card});
      return [style.borderRadius, style.padding, style.gap, getComputedStyle(${card}.querySelector(".bleib-card-mark")).width]; })()`),
    ['14px', '10px 10px 10px 12px', '8px', '22px']);
  }
  await read('window.close()');
}

async function verifySheet(page, sheet, browser, worker) {
  for (const colorScheme of ['light', 'dark']) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      assert.ok(await sheet.evaluate(element => {
        const { left, right } = element.getBoundingClientRect();
        return left >= -1 && right <= innerWidth + 1 && element.scrollWidth <= element.clientWidth + 1;
      }));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(violations.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) })), []);
      audits++;
    }
  }
  await page.emulateMedia({ colorScheme: 'light', forcedColors: 'active' });
  assert.ok(await sheet.getByRole('button').last().isVisible());
  await page.emulateMedia({ forcedColors: 'none' });
  await worker.evaluate(async url => {
    const tab = (await chrome.tabs.query({})).find(candidate => candidate.url === url);
    await chrome.tabs.setZoom(tab.id, 2);
  }, page.url());
  assert.ok(await sheet.getByRole('button').last().isVisible());
  await worker.evaluate(async url => {
    const tab = (await chrome.tabs.query({})).find(candidate => candidate.url === url);
    await chrome.tabs.setZoom(tab.id, 1);
  }, page.url());
  assert.match((await browser.protocol.send('Browser.getVersion')).product,
    browserType === 'edge' ? /^Edg\//u : /^Chrome\//u);
  assert.equal(await page.evaluate(() => /\bEdg\/\d/u.test(navigator.userAgent)), browserType === 'edge');
}

async function run(locale) {
  const t = (en, de) => locale.startsWith('de') ? de : en;
  const tool = t('claude-code', 'cursor');
  const name = t('Claude Code', 'Cursor');
  const root = await mkdtemp(join(cache, 'run-'));
  const bridge = join(root, 'bridge');
  const workspace = join(root, 'workspace');
  await mkdir(workspace);
  const browser = await brandedChrome(locale, 'light', false, root);
  const sdk = new Client({ name: 'offline-test-client', version: '1.0.0' });
  let closed = false;
  try {
    await browser.context.route(/^https?:\/\//u, route => route.abort());
    const pendingConfig = join(root, '.claude.json');
    if (tool === 'claude-code') await writeFile(pendingConfig, '{"fixture":"preserved","mcpServers":{"other":{"command":"untouched"}}}');
    const id = await browser.install(resolve(directory, 'dist/chrome'));
    const { code } = await installMcp(tool, { browser: browserType, profile: browser.profile, extensionId: id, learnRules: tool === 'claude-code' }, root, bridge);
    if (tool === 'cursor') await assert.rejects(readFile(join(root, '.cursor', 'hooks.json')), { code: 'ENOENT' });
    assert.equal(id, pilotChromeId);
    const base = 'chrome-extension://' + id;
    const config = JSON.parse(await readFile(tool === 'cursor' ? join(root, '.cursor', 'mcp.json') : pendingConfig, 'utf8'));
    if (tool === 'claude-code') assert.deepEqual([config.fixture, config.mcpServers.other.command], ['preserved', 'untouched']);
    const manifest = JSON.parse(await readFile(join(browser.profile, 'NativeMessagingHosts', 'dev.bleib.mcp.json'), 'utf8'));
    assert.deepEqual(manifest.allowed_origins, [base + '/']);
    const entry = config.mcpServers[browserType === 'edge' ? 'bleib-edge' : 'bleib-extension'];
    await sdk.connect(new StdioClientTransport({ ...entry, cwd: workspace, stderr: 'pipe' }));
    const ask = arguments_ => sdk.callTool({ name: 'bleib_context_request', arguments: arguments_ });
    const status = () => sdk.callTool({ name: 'bleib_status' });
    const state = result => result.structuredContent?.state;
    assert.equal(state(await status()), 'unavailable');
    const owner = await until(() => browser.context.pages().find(page => page.url() === base + '/owner.html'), 'Missing initial owner window');
    owner.setDefaultTimeout(10000);
    await prepare(owner, t);
    await pair(browser, owner, base, t, code, name);
    const worker = browser.context.serviceWorkers()[0] ?? await browser.context.waitForEvent('serviceworker');
    const path = await until(() => readEndpoint(bridge).catch(() => undefined), 'The browser did not start the native host');
    assert.equal(state(await status()), 'ready');
    const appRows = owner.locator('.grouped-list').filter({ has: owner.getByRole('heading', { name: t('Connect an app', 'App verbinden'), exact: true }) });
    await appRows.getByRole('button', { name: new RegExp(name + '.*' + t('Connected', 'Verbunden'), 'i') }).waitFor();

    cases++;

    await owner.locator('.toolbar-lock').click();
    await owner.locator('.owner-nav').waitFor({ state: 'detached' });
    const locked = await ask(ordinary);
    assert.equal(state(locked), 'locked');
    assert.equal(locked.content[0].text, 'bleib is locked; open bleib to continue');
    await unlock(owner, t);
    cases++;

    assert.equal(state(await ask({ ...ordinary, kinds: ['preferences', 'health', 'work'] })), 'denied');
    assert.equal(state(await ask({ purpose: 'Give me everything', kinds: ['preferences'] })), 'no_match');
    const first = await ask(ordinary);
    assert.equal(state(first), 'approval_required');
    assert.doesNotMatch(JSON.stringify(first), /jasmine/u);
    assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, 0);
    await popup(browser, worker, base, name);
    await owner.bringToFront();
    const askButton = owner.getByRole('button', { name: t('Requests', 'Anfragen'), exact: true });
    await askButton.press('Enter');
    const sheet = owner.getByRole('dialog');
    await sheet.getByText(tea, { exact: true }).first().waitFor();
    assert.equal(await sheet.getByText('I prefer aisle seats.', { exact: true }).count(), 0);
    await verifySheet(owner, sheet, browser, worker);
    await owner.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    assert.equal(await askButton.evaluate(node => node === document.activeElement), true);
    await askButton.click();
    await sheet.getByRole('button', { name: t('Allow Once', 'Einmal erlauben'), exact: true }).click();
    await sheet.waitFor({ state: 'hidden' });

    const released = await ask(ordinary);
    assert.equal(state(released), 'released');
    assert.deepEqual(released.content, [{ type: 'text', text: tea }]);
    assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, 1);
    const receiptId = released.structuredContent.receipt_id;
    const receipt = (await command(owner, { action: 'receipts', id: receiptId })).value.items[0];
    assert.deepEqual([receipt.agent, receipt.content], [name, tea]);
    await owner.goto(base + '/owner.html#receipt/' + receiptId);
    await owner.getByText(name, { exact: true }).first().waitFor();
    cases++;

    // One approval was consumed. The next exact request can be allowed by kind.
    assert.equal(state(await ask(ordinary)), 'approval_required');
    await askButton.click();
    // The owner-window MCP approval remains available even though chats no longer offer Always Add.
    await sheet.getByLabel(t('Always add these categories', 'Diese Kategorien immer hinzufügen')).check();
    await sheet.getByRole('button', { name: t('Always Add', 'Immer hinzufügen'), exact: true }).click();
    await sheet.waitFor({ state: 'hidden' });
    assert.equal(state(await ask(ordinary)), 'released');
    assert.equal(state(await ask({ ...ordinary, purpose: 'Pick a tea for lunch' })), 'released');
    cases++;

    // An authenticated native proposal can be accepted once. The relay cannot replay it.
    const key = code.split(':').at(-1);
    const recipient = recipientId(key);
    const proposal = { content: 'I like black tea.', kind: 'preferences', reason: 'An explicit new preference.' };
    const envelope = { ...await sealMcp({
      expires: Date.now() + 20_000, request: { action: 'propose', input: proposal },
    }, key, recipient), recipient };
    assert.ok((await directRequest(path, envelope)).data);
    assert.deepEqual(await directRequest(path, envelope), { state: 'denied' });
    await restartWorker(browser, owner, base);
    const restarted = await until(async () => {
      const next = await readEndpoint(bridge).catch(() => undefined);
      return next !== path && next;
    }, 'Restarted extension did not reconnect to the native host');
    assert.deepEqual(await directRequest(restarted, envelope), { state: 'denied' });
    assert.equal(state(await sdk.callTool({ name: 'bleib_propose_memory', arguments: { ...proposal, content: 'I like green tea.' } })), 'proposal_pending');
    cases++;

    assert.equal((await command(owner, {
      action: 'new-memory', body: 'I might like espresso.', kind: 'preferences', sensitive: false,
    })).state, 'owner_ok');
    const uncertain = await ask({ ...ordinary, purpose: 'Select an espresso', question: 'Espresso?' });
    assert.equal(state(uncertain), 'approval_required');
    assert.doesNotMatch(JSON.stringify(uncertain), /I might like espresso/u);
    await askButton.click();
    await sheet.getByText('I might like espresso.', { exact: true }).first().waitFor();
    assert.equal(await sheet.getByLabel(t('Always add these categories', 'Diese Kategorien immer hinzufügen')).count(), 0);
    await sheet.getByRole('button', { name: t('Not Now', 'Nicht jetzt'), exact: true }).click();
    await sheet.waitFor({ state: 'hidden' });
    cases++;

    assert.equal(state(await ask(sensitive)), 'approval_required');
    await askButton.click();
    await sheet.getByText(asthma, { exact: true }).first().waitFor();
    assert.equal(await sheet.getByLabel(t('Always add these categories', 'Diese Kategorien immer hinzufügen')).count(), 0);
    await sheet.getByLabel('Passphrase', { exact: true }).fill(phrase);
    await sheet.getByRole('button', { name: t('Allow Once', 'Einmal erlauben'), exact: true }).click();
    await sheet.waitFor({ state: 'hidden' });
    assert.equal((await ask(sensitive)).content[0].text, asthma);
    assert.equal(state(await ask(sensitive)), 'approval_required');
    cases++;

    const text = t('Design: Use compact controls.', 'Design: Nutze kompakte Bedienelemente.');
    assert.equal((await command(owner, { action: 'working-rule-save', text, fields: { target: 'coding' } })).state, 'owner_ok');
    const managed = ruleFilePath(tool, root);
    const ruleFile = () => readFile(managed, 'utf8').catch(() => '');
    const content = await until(async () => {
      const file = await ruleFile();
      return file.includes('- ' + text) && file;
    }, 'A rule change did not update the app file');
    await owner.getByText(t(`Your rules are up to date in ${name}.`, `Deine Regeln sind in ${name} aktuell.`), { exact: true }).waitFor();
    const skillFolder = skillFolderPath(tool, root);
    const skillFile = () => readFile(join(skillFolder, 'SKILL.md'), 'utf8').catch(() => '');
    if (skillFolder) {
      await until(async () => (await skillFile()).includes('- ' + text), 'A rule change did not update the bleib-rules skill');
    }
    if (process.env.BLEIB_ARTIFACTS) await owner.screenshot({ path: join(process.env.BLEIB_ARTIFACTS, `${locale}-dev2-updated.png`) });
    await assert.rejects(directRequest(restarted, { type: 'working-rule-file', id: randomUUID(), client: tool, content: '- Unauthorized change' }));
    assert.equal(await ruleFile(), content);
    cases++;
    const rules = () => sdk.callTool({ name: 'bleib_working_rules' });
    const request = await rules();
    assert.equal(state(request), 'approval_required');
    assert.doesNotMatch(JSON.stringify(request), /compact controls|kompakte Bedienelemente/u);
    await owner.goto(base + '/owner.html#approvals/' + request.structuredContent.grant_request_id);
    await sheet.getByText('- ' + text, { exact: true }).first().waitFor();
    await sheet.getByLabel(t('Always allow working rules for this app', 'Arbeitsregeln für diese App immer erlauben')).check();
    await sheet.getByRole('button', { name: t('Always Add', 'Immer hinzufügen'), exact: true }).click();
    await sheet.waitFor({ state: 'hidden' });

    const second = new Client({ name, version: '1.0.0' });
    try {
      await second.connect(new StdioClientTransport({ ...entry, cwd: workspace, stderr: 'pipe' }));
      assert.ok(second.getInstructions()?.includes('- ' + text));
      assert.ok(Buffer.byteLength(second.getInstructions()) <= 2100);
      const listed = await second.listResources();
      assert.ok(listed.resources.some(resource => resource.uri === 'bleib://working-rules'));
      const resource = await second.readResource({ uri: 'bleib://working-rules' });
      assert.equal(resource.contents[0].text, '- ' + text);
    } finally { await second.close(); }
    const delivered = await rules();
    assert.equal(delivered.content[0].text, '- ' + text);
    const ruleReceipt = (await command(owner, { action: 'receipts', id: delivered.structuredContent.receipt_id })).value.items[0];
    assert.equal(ruleReceipt.working_rules.count, 1);
    assert.equal(ruleReceipt.working_rules.tool, name);
    cases++;
    if (tool === 'claude-code' && process.env.BLEIB_CLAUDE_CODE) {
      await checkClaudeInstructions(process.env.BLEIB_CLAUDE_CODE, workspace, root, entry, text);
      console.log('Claude Code included the approved MCP rules in its offline model request');
      cases++;
    }

    await owner.locator('.toolbar-lock').click();
    await owner.locator('.owner-nav').waitFor({ state: 'detached' });
    const note = '# Outside the block\n';
    await writeFile(managed, note + content.replace('- ' + text, '- Old rule.'));
    if (skillFolder) await writeFile(join(skillFolder, 'SKILL.md'), (await skillFile()).replace('- ' + text, '- Old rule.'));
    await delay(200);
    assert.match(await ruleFile(), /Old rule/u);
    await unlock(owner, t);
    await until(async () => await ruleFile() === note + content, 'Unlock did not reconcile the managed block');
    if (skillFolder) {
      await until(async () => (await skillFile()).includes('- ' + text), 'Unlock did not bring the skill up to date');
      // An app-specific import reaches that app's skill and stays out of other apps' skills.
      const sent = 'Only for this app: run the linter first.';
      assert.equal((await extensionRequest(bridge, tool, { action: 'working-rules-import', name: 'CLAUDE.md', text: '- ' + sent + '\n' })).state,
        'proposal_pending');
      const staged = await until(async () => (await command(owner, { action: 'working-rules-pending' })).value?.find(item => item.from === name),
        'The app’s rules did not reach the owner window');
      assert.equal((await command(owner, { action: 'working-rules-import', token: staged.token, selected: [0] })).state, 'owner_ok');
      await delay(1500);
      const skill = await skillFile();
      assert.ok(skill.includes('- ' + text));
      assert.equal(skill.includes(sent), tool === 'claude-code', 'The skill follows its app scope');
    }
    cases++;
    if (tool === 'claude-code') {
      const configuration = JSON.parse(await readFile(join(root, '.claude', 'settings.json'), 'utf8'));
      assert.match(configuration.hooks.UserPromptSubmit[0].hooks[0].command, /prompt-hook/u);
      for (const [session, text] of [['one', 'Use human language'], ['two', 'Write in plain language']]) {
        const child = spawn(process.execPath, [join(bridge, 'connector.cjs'), 'prompt-hook', bridge, tool], { stdio: ['pipe', 'ignore', 'ignore'] });
        const exited = once(child, 'exit');
        child.stdin.end(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: session, prompt: text }));
        assert.deepEqual(await exited, [0, null]);
      }
      await worker.evaluate(() => chrome.action.openPopup());
      const popup = await attachPopup(browser.protocol, base + '/popup.html');
      // App-supplied sessions do not count as repetition until ten minutes have passed.
      assert.equal((await extensionRequest(bridge, tool, { action: 'working-rule-hook-status' })).state, 'no_match');
      assert.equal((await popup('Runtime.evaluate', { expression: 'Boolean(document.querySelector(".working-rule-ask"))', returnByValue: true })).result.value, false);
      await popup('Runtime.evaluate', { expression: 'window.close()' });
      cases++;
    }

    await owner.goto(base + '/owner.html#ais');
    const connected = owner.locator('.grouped-list').filter({ has: owner.getByRole('heading', { name: t('AIs', 'KIs'), exact: true }) });
    await connected.getByRole('button', { name: new RegExp(name) }).click();
    await sheet.getByRole('button', { name: t('Disconnect', 'Trennen'), exact: true }).click();
    // Journey loop 4 P0-1: Disconnect asks first; a coding tool pairs again, so its alert promises no reconnect.
    await owner.getByRole('alertdialog').getByRole('button', { name: t('Disconnect', 'Trennen'), exact: true }).click();
    await until(async () => state(await ask(ordinary)) === 'denied', 'Revoked app could still ask');
    assert.equal(state(await sdk.callTool({ name: 'bleib_propose_memory', arguments: proposal })), 'denied');
    await browser.close();
    closed = true;
    assert.equal(state(await ask(ordinary)), 'unavailable');
    cases++;
    console.log(`${locale} ${browserType} MCP flow passed`);
  } finally {
    await sdk.close();
    if (!closed) await browser.close();
    await rm(root, { recursive: true, force: true });
  }
}

await mkdir(cache, { recursive: true, mode: 0o700 });
execFileSync(process.execPath, ['build.mjs'], { cwd: directory, env: { ...process.env, BLEIB_MODEL: '' }, stdio: 'inherit' });
for (const locale of ['en-US', 'de-DE']) await run(locale);
console.log(JSON.stringify({ cases, axeScans: audits }));
