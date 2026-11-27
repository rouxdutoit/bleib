// Real-Chrome geometry gate (founder item 17) and surface captures, light and dark.
// node test/chrome-geometry.mjs [--report]   BLEIB_ARTIFACTS sets the capture folder.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { geometryIssues } from './geometry.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/geometry'));
const reportOnly = process.argv.includes('--report');
const providerHosts = { 'chatgpt.com': 'chatgpt' };
const marker = '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>';
const found = {};
let surfaces = 0;

async function measure(page, name, color) {
  await page.evaluate(() => document.fonts.ready);
  await delay(250);
  surfaces++;
  await page.screenshot({ path: join(output, `${color}-${name}.png`), animations: 'disabled' });
  const issues = await page.evaluate(`(${geometryIssues.toString()})()`);
  // The owner window never scrolls as a whole: each pane scrolls on its own (blueprint 01).
  if (page.url().includes('/owner.html')) {
    const [scroll, height, clipped] = await page.evaluate(() => [document.scrollingElement.scrollHeight, innerHeight,
      [...document.querySelectorAll('.split-workspace')].some(pane => pane.scrollHeight > pane.clientHeight)]);
    if (scroll !== height) issues.push(`the document scrolls: ${scroll} px tall in a ${height} px window`);
    // The selected sidebar item says where you are; the sidebar never shows a title that comes and goes (founder item 13).
    const sidebarTitle = await page.evaluate(() => document.querySelector('.owner-nav-heading')?.textContent.trim());
    if (sidebarTitle) issues.push(`the sidebar shows the title "${sidebarTitle}"`);
    // A split pane never scrolls as a whole and never cuts off what it holds.
    if (clipped) issues.push('a split pane is taller than the window');
  }
  if (issues.length) found[`${color} ${name}`] = issues;
}

async function owner(command, page) {
  const reply = await page.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
  assert.equal(reply.state, 'owner_ok', command.action);
  return reply.value;
}

async function run(color) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-geometry-'));
  const browser = await brandedChrome('en-US', color, true);
  try {
    await cp(resolve(dir, 'dist/chrome'), path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      const site = providerHosts[url.host];
      if (!site) return route.abort();
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths[site].chat, url.origin)).replace('</main>', marker + '</main>') });
    });
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    let page;
    for (let i = 0; i < 200 && !page; i++) {
      page = browser.context.pages().find(item => item.url() === base + '/owner.html');
      if (!page) await delay(30);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Continue with passkey', exact: true }).waitFor();
    await measure(page, 'setup-passkey', color);
    await page.getByRole('button', { name: 'Other Options', exact: true }).click();
    await page.getByRole('menu', { name: 'Other Options' }).waitFor();
    await measure(page, 'setup-other-options', color);
    await page.getByRole('menuitem', { name: 'Use a passphrase instead' }).click();
    await page.getByLabel('Passphrase', { exact: true }).first().fill('geometry fixture passphrase');
    await measure(page, 'setup-passphrase', color);
    await page.getByRole('button', { name: 'Create your bleib', exact: true }).click();
    const picker = page.getByRole('dialog', { name: 'Bring what your AIs know' });
    await picker.waitFor();
    await measure(page, 'import-picker', color);
    await picker.getByRole('button', { name: 'Skip', exact: true }).click();
    await picker.waitFor({ state: 'hidden' });
    await measure(page, 'library-empty', color);
    for (const [body, kind, category] of [['I prefer aisle seats.', 'preferences', 'travel'], ['I like dark chocolate.', 'preferences', 'food'],
      ['I work as an editor.', 'work'], ['I have asthma.', 'health'], ['I prefer short answers.', 'preferences'],
      ['I like dark chocolate.', 'preferences', 'food'], ['I prefer short answers.', 'preferences']]) {
      await owner({ action: 'new-memory', body, kind, category, sensitive: kind === 'health' }, page);
    }
    await owner({ action: 'working-rule-save', text: 'Use British spelling.', fields: { target: 'all' } }, page);
    await page.evaluate(async () => {
      await chrome.storage.local.set({ providerTextConsentV1: true });
      await chrome.runtime.sendMessage({ action: 'consent-status' });
    });
    await page.reload();
    await page.locator('.memory-choice').first().waitFor();
    await measure(page, 'library', color);
    await page.setViewportSize({ width: 360, height: 800 });
    await measure(page, 'library-360', color);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Sort and view', exact: true }).click();
    await page.getByRole('menu', { name: 'Sort and view' }).waitFor();
    await measure(page, 'library-view-menu', color);
    await page.keyboard.press('Escape');
    for (const [title, name] of [['I have asthma.', 'library-private'], ['Use British spelling.', 'library-rule']]) {
      await page.locator('.memory-choice').filter({ hasText: title }).click();
      await page.locator('.memory-detail-title').filter({ hasText: title }).waitFor();
      await measure(page, name, color);
      // A read view has no Delete (decision 3) and no switch that cannot move (blueprint 02).
      const stray = await page.locator('.memory-detail-content').evaluate(root =>
        [...root.querySelectorAll('.destructive, input:disabled')].map(node => node.outerHTML.slice(0, 80)));
      if (stray.length) (found[`${color} ${name}`] ??= []).push(...stray.map(html => 'read view shows ' + html));
    }
    const nav = page.locator('.owner-nav');
    for (const [link, name] of [['Review', 'review'], ['Activity', 'activity'], ['Settings', 'settings']]) {
      await nav.getByRole('link', { name: link, exact: true }).click();
      await page.locator('.owner-toolbar h1').filter({ hasText: link === 'Activity' ? /Activity/u : link }).first().waitFor();
      if (name === 'review') await page.locator('.review-split .memory-choice').first().waitFor();
      await measure(page, name, color);
      if (name === 'review') {
        await page.setViewportSize({ width: 360, height: 800 });
        await measure(page, 'review-360', color);
        await page.setViewportSize({ width: 1280, height: 800 });
      }
    }
    for (const pane of ['backup', 'suggestions', 'chatAccess', 'unlockMethods', 'providerMemory', 'ais']) {
      await page.locator(`[data-settings-link="${pane}"]`).click();
      await page.locator(`[data-settings-pane="${pane}"] .grouped-list`).first().waitFor();
      await measure(page, 'settings-' + pane, color);
      if (pane === 'providerMemory') {
        await page.locator('.disclosure-toggle').first().click();
        await page.locator('[data-provider-steps]:not([hidden])').waitFor();
        await page.mouse.move(0, 0);
        await measure(page, 'settings-providerMemory-steps', color);
      }
      if (pane === 'ais') {
        await page.locator('.workspace').evaluate(pane => pane.scrollTo(0, pane.scrollHeight));
        await measure(page, 'settings-ais-end', color);
        await page.locator('.workspace').evaluate(pane => pane.scrollTo(0, 0));
        await page.locator('[data-settings-pane="ais"] button').filter({ hasText: 'Claude Code' }).click();
        await page.locator('dialog[open] [data-copy-command]').waitFor();
        await measure(page, 'connect-app', color);
        await page.keyboard.press('Escape');
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
      }
      await page.goBack();
      await page.locator('[data-settings-link="backup"]').waitFor();
    }
    await nav.getByRole('link', { name: 'Your bleib', exact: true }).click();
    await page.getByRole('button', { name: 'New memory', exact: true }).click();
    await page.locator('dialog[open]').waitFor();
    await measure(page, 'tell-bleib', color);
    await page.keyboard.press('Escape');
    await page.locator('.sidebar-lock').click();
    await page.locator('.lock-card').waitFor();
    await measure(page, 'lock', color);
    await page.getByLabel('Passphrase', { exact: true }).first().fill('geometry fixture passphrase');
    await page.keyboard.press('Enter');
    await page.locator('.owner-nav').waitFor();

    const popup = await browser.context.newPage();
    await popup.setViewportSize({ width: 344, height: 600 });
    await popup.goto(base + '/popup.html');
    await popup.locator('main#app > *').first().waitFor();
    await measure(popup, 'popup', color);
    await popup.close();

    const chat = await browser.context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    await chat.goto('https://chatgpt.com/');
    const cdp = await browser.context.newCDPSession(chat);
    // bleib's chat layer is a closed shadow root, reached through the DevTools protocol.
    const inShadow = async (declaration, args = []) => {
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const roots = [];
      const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
      walk(root);
      const results = [];
      for (const shadow of roots) {
        const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
        const { result } = await cdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
          arguments: [{ objectId: object.objectId }, ...args.map(value => ({ value }))], returnByValue: true });
        results.push(result.value);
      }
      return results;
    };
    const waitShadow = async selector => {
      for (let i = 0; i < 300; i++) {
        if ((await inShadow('function (root, selector) { return Boolean(root.querySelector(selector)); }', [selector])).some(Boolean)) return;
        await delay(50);
      }
      throw new Error('Missing ' + selector);
    };
    await waitShadow('button');
    await chat.getByRole('textbox', { name: 'Message' }).pressSequentially('Plan a weekend in Lisbon');
    await waitShadow('.chat-ask');
    await delay(300);
    surfaces++;
    await chat.screenshot({ path: join(output, `${color}-chat-ask.png`), animations: 'disabled' });
    const shadowIssues = (await inShadow(`function (root) { return (${geometryIssues.toString()})(root); }`)).flat();
    if (shadowIssues.length) found[`${color} chat-ask`] = shadowIssues;
    await chat.close();
  } finally {
    await browser.close();
    await rm(path, { recursive: true, force: true });
  }
}

if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
await mkdir(output, { recursive: true });
for (const color of ['light', 'dark']) await run(color);
await writeFile(join(output, 'geometry.json'), JSON.stringify(found, null, 2) + '\n');
const count = Object.values(found).flat().length;
console.log(JSON.stringify({ geometrySurfaces: surfaces, geometryIssues: count }));
if (!reportOnly) assert.deepEqual(found, {}, 'Measured spacing and centring');
