import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFile, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { checkAYRules, checkAYTells, expectAYBadge, expectComposerAsk, expectSeparateChatOverlays, expectTopCentre } from './ay-chat.mjs';
import { checkLearnedRule } from './chrome-dev2.mjs';
import { checkAnswerShapes, checkPasteStep, checkReturnFocus, pasteAnswer, returnFrom } from './import-paste.mjs';
import { checkReveal, revealWords } from './import-reveal.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { checkDesktopDesign, desktopChecksPassed, desktopSizes } from './design-check.mjs';
import { brandedChrome, developerMode, extensionErrors } from './chrome-session.mjs';
import { launchFirefox } from './firefox.mjs';

const places = ['chatgpt', 'claude', 'gemini'];
const brands = ['ChatGPT', 'Claude', 'Gemini'];
const dir = fileURLToPath(new URL('..', import.meta.url));
const output = process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/phase07/ap/after');
const stable = process.env.BLEIB_REAL_CHROME === '1';
const nativeClipboard = process.env.BLEIB_NATIVE_CLIPBOARD_DRIVER;
const axDaily = process.env.BLEIB_AX_DAILY;
const axOwner = process.env.BLEIB_AX_OWNER;
const ayRulesOnly = process.env.BLEIB_AY_RULES === '1';
const matrix = process.env.BLEIB_AP_QUICK !== '1';
const reflow = process.env.BLEIB_AP_REFLOW === '1';
const capturePrefixes = (process.env.BLEIB_AP_CAPTURE ?? '').split(',').filter(Boolean);
const firefox = process.argv.includes('firefox');
const primary = places.includes(process.env.BLEIB_AP_PRIMARY) ? process.env.BLEIB_AP_PRIMARY : undefined;
const temp = await mkdtemp(join(tmpdir(), 'bleib-ap-'));
const profile = join(temp, 'profile');
let flows = 0;
let scans = 0;
let context;
let driver;
let branded;
const mockModes = new Map();
const timings = [];
const moments = [];

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  const site = url.pathname.split('/')[1];
  if (!places.includes(site)) return response.end('Not found');
  const label = { chatgpt: 'Enable memory', claude: 'Memory from chats', gemini: 'Past Gemini chats' }[site];
  const mode = mockModes.get(site);
  if (mode && url.pathname === fixturePaths[site].chat) mockModes.delete(site);
  const signedOut = url.pathname.endsWith('/login');
  if (mode === 'signed-out' && !signedOut) {
    response.writeHead(302, { Location: '/' + site + '/login' }).end();
    return;
  }
  const normal = fixture(url);
  let view = normal;
  if (signedOut) view = normal.replace(/<main[^>]*>[\s\S]*?<\/main>/u,
    `<main><h1>Sign in</h1><a href="${fixturePaths[site].chat}">Sign in</a></main>`);
  if (mode === 'occupied') view = normal.replace('<p><br></p>', '<p>My unrelated draft</p>');
  if (mode === 'slow') view = normal.replace(/(<main[^>]*><h1>[^<]*<\/h1>)([\s\S]*?)(<script>)/u,
    '$1<template id="late-draft">$2</template><script>setTimeout(() => { const t = document.querySelector("#late-draft"); t.replaceWith(t.content); }, 350);</script>$3');
  const body = view.replace('</main>', `<script>
  const refresh = () => {
    document.getElementById('ap-settings')?.remove();
    if (!/settings|personalization-settings/i.test(location.href)) return;
    const dialog = document.createElement(location.hash ? 'dialog' : 'section');
    dialog.id = 'ap-settings';
    dialog.setAttribute('aria-label', 'AI settings');
    if (location.hash) dialog.open = true;
    const control = document.createElement('button');
    const exportPage = location.href.toLowerCase().includes('datacontrols') || location.pathname.endsWith('/privacy');
    if (exportPage) {
      control.textContent = 'Export data';
      control.addEventListener('click', () => window.events.push({type:'export-click'}));
    } else {
      control.role = 'switch';
      control.setAttribute('aria-checked', 'true');
      control.textContent = ${JSON.stringify(label)};
      control.setAttribute('aria-label', control.textContent);
      control.addEventListener('click', () => control.setAttribute('aria-checked', 'false'));
    }
    dialog.append(control);
    document.querySelector('main').append(dialog);
  };
  refresh();
  addEventListener('hashchange', refresh);
  </script></main>`);
  response.end(body);
});
server.listen(Number(process.env.BLEIB_PORT_BASE ?? 65400), '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const suite = stable ? 'chrome-' + randomBytes(6).toString('hex')
  : axDaily || axOwner || ayRulesOnly || process.env.BLEIB_AY_DAILY === '1' || process.env.BLEIB_AX_FIRST_SHARE === '1' ? 'ax'
  : nativeClipboard ? 'fixture' : firefox ? 'firefox' : reflow ? 'vault'
  : process.argv.find(value => value === 'en-US' || value === 'de-DE') ?? 'fixture';
const buildEnv = { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: suite };
let base;
let extensionId;

async function capture(page, locale, name, selector = 'body', folder = 'owner') {
  if (capturePrefixes.length && !capturePrefixes.some(prefix => name.startsWith(prefix))) return;
  if (primary && !name.startsWith('ap-first-') && !name.startsWith('ap-try-') && !name.startsWith('ap-prompt-') && !name.startsWith('ax-')) return;
  if (primary && name.startsWith('ap-prompt-')) name = 'ap-first-' + name.slice(3);
  const colors = matrix ? ['light', 'dark'] : ['light'];
  const sizes = reflow ? [[360, 800]] : matrix && (axOwner || process.env.BLEIB_AX_FIRST_SHARE === '1') ? [...desktopSizes, [360, 800]] : matrix ? desktopSizes : [desktopSizes[0]];
  await page.locator(selector).waitFor({ state: 'visible' });
  const previous = page.viewportSize();
  for (const [width, height] of sizes) for (const color of colors) {
    await page.setViewportSize({ width, height });
    await page.mouse.move(2, 2);
    await page.emulateMedia({ colorScheme: color });
    await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    if (!firefox) {
      if (width === 360) {
        assert.equal(await page.locator(selector).evaluate(node => node.scrollWidth <= node.clientWidth + 1), true,
          `AP 360 px reflow for ${locale} ${name}`);
      } else await checkDesktopDesign(page, `AP ${locale} ${name} ${color} ${width}`, selector);
      const results = await new AxeBuilder({ page }).include(selector === 'body' ? 'main' : 'html').withTags([
        'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa',
      ]).analyze();
      assert.deepEqual(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), [],
        `AP ${locale} ${name} ${color} ${width}`);
      scans++;
    }
    if (!firefox) await page.screenshot({ path: join(output, folder, `${locale}-${color}-${name}-${width}.png`), animations: 'disabled' });
  }
  if (axOwner === '8' && previous) await page.setViewportSize(previous);
}

const byName = (page, name) => page.getByRole('button', { name, exact: true });
const memoryChoices = page => page.evaluate(async () => (await chrome.storage.local.get('importTourChoicesV1')).importTourChoicesV1 ?? {});
// What each AI's answer brings in, as the review groups it, and the reveal's count (founder, 28 Nov). The second and third AI
// list everything they kept, what bleib already had last in each group (loop 3 P1-2), and a line about how AIs should
// answer is a preference whichever list the AI put it in (loop 3 P2-1).
const revealExpected = {
  chatgpt: t => ({ count: t('3 memories, 1 preference', '3 Erinnerungen, 1 Vorliebe'), figure: '4', privateRow: t('I have asthma.', 'Ich habe Asthma.'), groups: {
    preferences: [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')],
    memories: [t('I am vegetarian.', 'Ich esse vegetarisch.'), t('I have asthma.', 'Ich habe Asthma.'), t('I read the news every morning.', 'Ich lese jeden Morgen Zeitung.')],
  } }),
  claude: t => ({ count: t('1 memory, 2 preferences · 2 already in your bleib', '1 Erinnerung, 2 Vorlieben · 2 schon in deinem bleib'), figure: '3', already: 2,
    known: [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'), t('I have asthma.', 'Ich habe Asthma.')], groups: {
    preferences: [t('I prefer long answers.', 'Ich bevorzuge lange Antworten.'), t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')],
    memories: [t('I have asthma.', 'Ich habe Asthma.')],
  } }),
  gemini: t => ({ count: t('1 memory, 3 preferences · 2 already in your bleib', '1 Erinnerung, 3 Vorlieben · 2 schon in deinem bleib'), figure: '4', already: 2,
    known: [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'), t('I have asthma.', 'Ich habe Asthma.')], groups: {
    preferences: [t('I prefer a casual tone in answers.', 'Ich bevorzuge einen lockeren Ton in Antworten.'), t('I prefer metric units.', 'Ich bevorzuge metrische Einheiten.'),
      t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')],
    memories: [t('I have asthma.', 'Ich habe Asthma.')],
  } }),
};
async function openOwner(locale) {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const url = new URL(worker.url());
  base = url.protocol + '//' + url.host;
  const page = context.pages().find(page => page.url() === base + '/owner.html') ?? await context.newPage();
  if (page.url() !== base + '/owner.html') await page.goto(base + '/owner.html');
  const german = locale === 'de-DE';
  const t = (en, de) => german ? de : en;
  const passkey = byName(page, t('Continue with Passkey', 'Mit Passkey fortfahren'));
  await passkey.or(byName(page, t('Create Your bleib', 'Dein bleib erstellen'))).waitFor();
  if (axOwner === '7') {
    if (await passkey.isVisible()) await capture(page, locale, 'setup-passkey');
    const other = byName(page, t('Other Options', 'Weitere Optionen'));
    await other.click();
    await page.getByRole('menuitem', { name: t('Restore Your bleib', 'Dein bleib wiederherstellen'), exact: true }).click();
    assert.equal(await byName(page, t('Restore Your bleib', 'Dein bleib wiederherstellen')).isDisabled(), true);
    await capture(page, locale, 'setup-restore');
    await byName(page, t('Back', 'Zurück')).click();
  }
  if (await passkey.isVisible()) {
    await byName(page, t('Other Options', 'Weitere Optionen')).click();
    await page.getByRole('menuitem', { name: t('Use a Passphrase Instead', 'Passphrase verwenden') }).click();
  }
  const early = await page.evaluate(() => window.bleibFixtureOwner({ action: 'tour-start', site: 'chatgpt', allow: true }));
  assert.equal(early.state, 'owner_locked');
  await page.getByLabel('Passphrase', { exact: true }).first().fill('Synthetic import fixture passphrase');
  await page.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill('Synthetic import fixture passphrase');
  const create = byName(page, t('Create Your bleib', 'Dein bleib erstellen'));
  if (axOwner === '7') await capture(page, locale, 'setup-passphrase');
  await create.click();
  // Bringing memories in is Setup Assistant's last page, in the same panel, before the wallet opens.
  await page.getByRole('region', { name: t('Bring your memories', 'Erinnerungen mitnehmen') }).waitFor();
  if (axOwner === '7') await capture(page, locale, 'setup-ready');
  return page;
}

// bleib brings an open owner tab forward instead of adding one, so accept a moved tab or a new one.
async function ownerAfter(action) {
  const before = new Map(context.pages().map(item => [item, item.url()]));
  const created = context.waitForEvent('page', { timeout: 10_000 }).then(page => ({ page, reused: false }), () => undefined);
  await action();
  const moved = (async () => {
    for (let waited = 0; waited < 10_000; waited += 50) {
      const found = [...before].find(([item, url]) => !item.isClosed() && item.url() !== url && /\/owner\.html/u.test(item.url()));
      if (found) return { page: found[0], reused: true };
      await delay(50);
    }
  })();
  const result = await Promise.race([created, moved]);
  assert.ok(result, 'bleib opened or brought forward its window');
  return result;
}

async function leaveOwner({ page, reused }) {
  if (reused) await page.goto(base + '/owner.html');
  else await page.close();
}

const command = (page, command) => page.evaluate(command => window.bleibFixtureOwner({ action: 'owner', command }), command);

async function firstAdd(owner, ai, locale) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  // The ask appears as soon as the example is in the draft; no button press is needed.
  const add = byName(ai, t('Add', 'Hinzufügen'));
  await add.waitFor();
  const ask = ai.locator('aside > [data-first-share]');
  await ask.waitFor();
  assert.equal(await byName(ai, t('Always Add', 'Immer hinzufügen')).count(), 0);
  // The ask's only menu is its … (Not on This Site, Don't Suggest), as every add ask has since APPLY 3 (L4).
  assert.equal(await ask.locator('.receipt-popover, .menu-trigger:not(.more-menu)').count(), 0);
  await expectComposerAsk(ai, 'aside > [data-first-share]');
  await capture(ai, locale, 'ap-first-add', 'aside > .chat-card', 'providers');
  assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, 0);
  await add.click();
  await ai.getByRole('heading', { name: t('Added', 'Hinzugefügt'), exact: true }).waitFor();
  const receipts = await command(owner, { action: 'verify-receipts' });
  assert.equal(receipts.value.count, 1);
  assert.match(await ai.getByRole('textbox', { name: 'Message' }).textContent(), /About me|Über mich/u);
  assert.equal(await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), false);
  const continued = byName(ai, t('Continue Tour', 'Tour fortsetzen'));
  await continued.focus();
  await capture(ai, locale, 'ap-first-added', '.chat-tells > .chat-card', 'providers');
  await continued.click();
}

async function protectedConsent(owner, locale, site) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  const statement = t('I have asthma.', 'Ich habe Asthma.');
  const written = await command(owner, { action: 'new-memory', body: statement, kind: 'health', sensitive: true });
  assert.equal(written.state, 'owner_ok');
  const ai = await context.newPage();
  await ai.goto(origin + fixturePaths[site].chat);
  await ai.getByRole('textbox', { name: 'Message' }).focus();
  // With memories that fit, the key opens them as a menu; the search window is its last item (journey A P0-4).
  const [panel] = await Promise.all([context.waitForEvent('page'), (async () => {
    await byName(ai, t('Use from bleib', 'Aus bleib einfügen')).click();
    const search = ai.getByRole('menuitem', { name: t('Search Your bleib…', 'In deinem bleib suchen …'), exact: true });
    if (await search.isVisible().catch(() => false)) await search.click();
  })()]);
  await panel.getByRole('textbox').fill('Asthma');
  await byName(panel, 'Preview').or(byName(panel, 'Vorschau')).click();
  const request = byName(panel, t('Review in Your bleib', 'In deinem bleib prüfen'));
  await request.waitFor();
  const opened = await ownerAfter(() => request.click());
  const decision = opened.page;
  const alert = decision.getByRole('alertdialog');
  const exact = alert.locator('pre');
  await exact.waitFor();
  assert.ok((await exact.textContent()).includes(statement.slice(0, -1)));
  const cancel = byName(alert, t('Not Now', 'Nicht jetzt'));
  assert.ok(await cancel.evaluate(node => document.activeElement === node));
  await capture(decision, locale, 'ax-protected-consent');
  await decision.keyboard.press('Escape');
  await alert.waitFor({ state: 'hidden' });
  await leaveOwner(opened);
  await panel.close();
  await ai.close();
}

async function provider(page, locale, site, first) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const provider = brands[places.indexOf(site)];
  const picker = byName(page.getByRole('dialog'), t('Continue', 'Weiter'));
  const start = byName(page, t('Start', 'Starten'));
  if (first) {
    // Every AI starts chosen; Start asks for all their site access at once and opens the first AI.
    const selected = primary ? [provider] : brands;
    for (const name of brands) {
      const box = page.getByRole('checkbox', { name, exact: true });
      assert.equal(await box.isChecked(), true);
      await box.setChecked(selected.includes(name));
    }
    assert.equal(await start.isDisabled(), false);
    await capture(page, locale, 'ap-chat-access');
  }
  const opened = context.waitForEvent('page');
  const started = performance.now();
  await (first ? start : picker).click();
  const ai = await opened;
  await ai.waitForURL(origin + fixturePaths[site].chat);
  const composer = ai.getByRole('textbox', { name: 'Message' });
  const coach = ai.getByText(first ? t('bleib wrote this for you. Press Send.', 'bleib hat das für dich geschrieben. Drück auf Senden.') :
    t(`Press Send to ask ${provider}.`, `Drück auf Senden, um ${provider} zu fragen.`), { exact: true });
  await coach.waitFor();
  const readyMs = Math.round(performance.now() - started);
  const caret = await composer.evaluate(editor => {
    const selection = getSelection();
    if (!selection?.isCollapsed || !editor.contains(selection.anchorNode)) return false;
    const trailing = document.createRange();
    trailing.setStart(selection.anchorNode, selection.anchorOffset);
    trailing.setEndAfter(editor.lastChild);
    return document.activeElement === editor && trailing.toString() === '';
  });
  assert.equal(caret, true, site + ' focuses the editor with the caret at the end');
  const worker = context.serviceWorkers()[0];
  const tabPosition = await worker.evaluate(async ({ ownerUrl, aiUrl }) => {
    const tabs = await chrome.tabs.query({});
    const first = tabs.find(tab => tab.url === ownerUrl);
    const next = tabs.find(tab => tab.url === aiUrl);
    return Boolean(first && next && next.active && first.windowId === next.windowId && next.index === first.index + 1) ||
      JSON.stringify(tabs.map(({ url, index, active, windowId }) => ({ url, index, active, windowId })));
  }, { ownerUrl: page.url(), aiUrl: ai.url() });
  assert.equal(tabPosition, true, site + ' opens in an adjacent front tab: ' + page.url());
  timings.push({ locale, site, readyMs, actionsBeforeSend: first ? 2 : 1 });
  assert.match(await composer.textContent(), /bleib-import/u);
  assert.equal(await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), false);
  const reviewAnswer = byName(ai, t('Review the Answer', 'Antwort prüfen'));
  assert.equal(await reviewAnswer.isEnabled(), false);
  assert.equal(await ai.locator('aside > .chat-card button.primary').count(), 1);
  assert.equal(await reviewAnswer.evaluate(button => getComputedStyle(button).opacity), '1');
  await capture(ai, locale, 'ap-prompt-' + site, 'aside > .chat-card', 'providers');
  await byName(ai, t('Skip Tour', 'Tour überspringen')).waitFor();
  await ai.locator('#provider-send').click();
  const answer = {
    format: 'bleib-import', version: 1, source: site, language: de ? 'de' : 'en',
    about: [], preferences: [
      t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'),
      ...(site === 'gemini' ? [t('I prefer a casual tone in answers.', 'Ich bevorzuge einen lockeren Ton in Antworten.')] : []),
    ],
    memories: first ? [t('I am vegetarian.', 'Ich esse vegetarisch.'), t('I have asthma.', 'Ich habe Asthma.')] :
      site === 'gemini' ? [t('I prefer metric units.', 'Ich bevorzuge metrische Einheiten.'), t('I have asthma.', 'Ich habe Asthma.')] :
      [t('I prefer long answers.', 'Ich bevorzuge lange Antworten.'), t('I have asthma.', 'Ich habe Asthma.')],
  };
  // Real Chrome lets bleib read the clipboard, so the copied answer is read for the person; the Chromium run leaves it to
  // their own paste into the waiting box (loop 2, the paste step).
  const auto = stable && !nativeClipboard;
  await context.grantPermissions(auto ? ['clipboard-read', 'clipboard-write'] : ['clipboard-write']);
  await reviewAnswer.click();
  await page.bringToFront();
  await checkPasteStep(page, { locale, provider, capture: (...args) => capture(...args), site });
  // The first AI's answer carries a line bleib can't keep, which the person fixes and adds (loop 2 P0-1).
  const unreadable = t('I read https://news.example.com every morning.', 'Ich lese jeden Morgen https://zeitung.example.');
  const fixedLine = t('I read the news every morning.', 'Ich lese jeden Morgen Zeitung.');
  const text = JSON.stringify(first ? { ...answer, memories: [...answer.memories, unreadable] } : answer);
  if (first) {
    await checkReturnFocus(page, ai, { locale, provider });
    await checkAnswerShapes(page, { locale, provider, capture: (...args) => capture(...args), site, auto });
    await pasteAnswer(page, { locale, provider }, text, auto);
  } else if (nativeClipboard) {
    await ai.evaluate(text => {
      const copy = document.createElement('button');
      copy.textContent = 'Copy provider answer';
      copy.addEventListener('click', () => { void navigator.clipboard.writeText(text); });
      document.querySelector('main').append(copy);
    }, text);
    await ai.bringToFront();
    await byName(ai, 'Copy provider answer').click();
    await page.bringToFront();
    await byName(page, t('Paste Answer', 'Antwort einfügen')).click();
    await delay(800);
    execFileSync(nativeClipboard, ['allow']);
  } else if (auto) {
    // Copied in the AI after opening the sheet: coming back is enough, bleib reads it.
    await ai.evaluate(text => navigator.clipboard.writeText(text), text);
    await returnFrom(ai, page);
  } else {
    await page.getByRole('textbox', { name: t(`${provider}’s answer`, `Antwort von ${provider}`), exact: true }).fill(text);
    await byName(page, t('Review Memories and Preferences', 'Erinnerungen und Vorlieben prüfen')).click();
  }
  const dialog = page.getByRole('dialog').filter({ has: page.locator('.import-review-row') });
  await dialog.waitFor();
  await dialog.getByRole('heading', { name: t(`From ${provider}`, `Von ${provider}`), exact: true }).waitFor();
  assert.equal(await dialog.evaluate(shell => {
    const heading = document.getElementById(shell.getAttribute('aria-labelledby'));
    const range = document.createRange();
    range.selectNodeContents(heading);
    return range.getClientRects().length;
  }), 1);
  const subtitle = dialog.getByText(t('Keep what’s right.', 'Behalte, was stimmt.'), { exact: true });
  assert.equal(await subtitle.getAttribute('id'), await dialog.getAttribute('aria-describedby'));
  assert.equal(await dialog.getByRole('button', { name: t('Skip Tour', 'Tour überspringen'), exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: t('Close', 'Schließen'), exact: true }).count(), 0);
  assert.equal(await dialog.locator('.sheet-actions button').count(), 2);
  assert.equal(await dialog.locator('.sheet-actions .primary').count(), 1);
  assert.equal(await dialog.locator('.import-review-row').first().evaluate(row => {
    const [label, tags] = row.children;
    const checkbox = label.querySelector('input');
    const size = parseFloat(getComputedStyle(checkbox).inlineSize);
    return tags.getBoundingClientRect().left >= label.getBoundingClientRect().right && size === 16 &&
      getComputedStyle(row.closest('dialog').querySelector('h2')).fontSize === '22px';
  }), true);
  if (first) {
    const vegetarian = dialog.locator('.import-review-row').filter({ hasText: t('I am vegetarian.', 'Ich esse vegetarisch.') });
    assert.equal(await vegetarian.locator('.pill').innerText(), t('Food', 'Essen'));
  }
  // Everything is kept by default; the health detail is kept Private (journey A P0-3), so a later AI doesn't offer it again.
  const asthma = page.getByLabel(t('I have asthma.', 'Ich habe Asthma.'), { exact: true });
  if (first) {
    assert.equal(await asthma.isChecked(), true);
    assert.match(await dialog.locator('.import-review-row').filter({ hasText: t('I have asthma.', 'Ich habe Asthma.') }).innerText(), de ? /Privat/u : /Private/u);
  } else assert.equal(await asthma.count(), 0);
  if (first) assert.equal(await page.getByLabel(answer.preferences[0], { exact: true }).isChecked(), true);
  else {
    const conflict = page.getByLabel(answer.memories[0], { exact: true });
    if (await conflict.count()) await conflict.check();
  }
  if (first) {
    await dialog.getByText(t('bleib couldn’t read 1 line.', 'bleib konnte 1 Zeile nicht lesen.'), { exact: true }).waitFor();
    await byName(dialog, t('Show Line', 'Zeile anzeigen')).click();
    await dialog.locator('.import-unread-rows textarea').fill(fixedLine);
    assert.equal(await dialog.getByRole('checkbox', { name: t(`Add “${fixedLine}”`, `„${fixedLine}“ hinzufügen`), exact: true }).isChecked(), true);
  }
  await capture(page, locale, 'ap-review-' + site);
  const brand = brands[places.indexOf(site)];
  // Saving says only what it does; the sheet itself then becomes the reveal (founder, 28 Nov).
  await byName(page, t('Save to bleib', 'In bleib speichern')).click();
  const expected = revealExpected[site](t);
  const { sheet: reveal, words } = await checkReveal(page, ai, { locale, provider: brand, ...expected });
  await capture(page, locale, 'ap-reveal-' + site);
  // Not Now carries on for one AI per language (Gemini in English, Claude in German); every AI's primary is pressed in one.
  const later = !primary && (de ? site === 'claude' : site === 'gemini');
  if (later && !de) {
    // Undo Import steps the sheet back to the review, with nothing saved; saving again brings the reveal back.
    await byName(reveal, words.undo).click();
    const review = page.getByRole('dialog', { name: t(`From ${brand}`, `Von ${brand}`), exact: true });
    await review.locator('.import-review-row').first().waitFor();
    assert.equal(await review.locator('.sheet-note').count(), 0);
    assert.deepEqual(await review.locator('.sheet-actions > button:not([hidden])').evaluateAll(nodes => nodes.map(node =>
      (node.querySelector('.action-label') ?? node).textContent.trim())), [t('Cancel', 'Abbrechen'), t('Save to bleib', 'In bleib speichern')]);
    const titles = (await command(page, { action: 'memory-index' })).value.items.map(item => item.title);
    for (const items of Object.values(expected.groups)) for (const item of items) {
      // What bleib already had stays; only what this import added goes.
      if ((expected.known ?? []).includes(item)) assert.ok(titles.includes(item), `Undo Import kept "${item}"`);
      else assert.ok(!titles.includes(item), `Undo Import removed "${item}"`);
    }
    await byName(review, t('Save to bleib', 'In bleib speichern')).click();
    await reveal.locator('.sheet-note').waitFor();
    assert.equal(await reveal.locator('.sheet-description-row > p').textContent(), expected.count);
  }
  if (later) {
    // In German, Escape answers the reveal as Not Now does.
    if (de) await page.keyboard.press('Escape');
    else await byName(reveal, words.notNow).click();
    await reveal.waitFor({ state: 'detached' });
    await page.getByRole('dialog').getByRole('heading', { name: t('Bring your memories', 'Erinnerungen mitnehmen') }).waitFor();
    assert.equal((await memoryChoices(page))[site], 'later', 'Not Now leaves that AI’s Memory as it was');
    assert.doesNotMatch(ai.url(), /settings|personalization/iu, 'Not Now never opens the AI’s settings');
    await importChecklist(page.getByRole('dialog'), locale, provider, false);
    await capture(page, locale, 'ap-next-' + site);
    await ai.close();
    flows++;
    return;
  }
  // The one primary opens that AI's Memory settings, where bleib's memory guide outlines the switch.
  await byName(reveal, words.primary).click();
  await reveal.waitFor({ state: 'detached' });
  const memory = ai.getByRole('switch').last();
  await memory.waitFor();
  assert.match(ai.url(), /settings|personalization/iu, 'the primary opens the AI’s Memory settings');
  if (first) {
    const saved = (await command(page, { action: 'memory-index' })).value.items.map(item => item.title);
    assert.ok(saved.includes(fixedLine), `the fixed line is saved with the answer: ${saved.join(' | ')}`);
  }
  assert.equal(await memory.getAttribute('aria-checked'), 'true');
  await ai.locator('.guide-outline:visible').waitFor();
  // Loop 3 P2-5: the memory guide has one way out, Not Now, and no × beside it.
  const guide = ai.locator('aside > .chat-card');
  assert.equal(await guide.locator('.tip-dismiss').count(), 0, 'the memory guide has a second dismissal');
  assert.equal(await byName(guide, t('Not Now', 'Nicht jetzt')).count(), 1);
  await capture(ai, locale, 'ap-highlight-' + site, 'aside > .chat-card', 'providers');
  await memory.click();
  await ai.locator('.tour-card').getByRole('status').filter({ hasText: t('Your bleib does, so do you.', 'Dein bleib behält sie – und du auch.') }).waitFor();
  await capture(ai, locale, 'ap-off-' + site, 'aside > .chat-card', 'providers');
  // bleib carries on by itself two seconds after Memory goes off; Continue only gets there first.
  await byName(ai, t('Continue', 'Weiter')).click({ timeout: 1500 }).catch(() => {});
  if (first) {
    // The example draft shows bleib's ask at once instead of the coach line and its button.
    await byName(ai, t('Add', 'Hinzufügen')).waitFor();
    assert.match(await composer.textContent(), /What should I cook tonight|Was soll ich heute Abend kochen/u);
    await capture(ai, locale, 'ap-try-' + site, 'aside > .chat-card', 'providers');
    await firstAdd(page, ai, locale);
  }
  await page.getByRole('dialog').getByRole('heading', { name: t('Bring your memories', 'Erinnerungen mitnehmen') }).waitFor();
  await importChecklist(page.getByRole('dialog'), locale, provider);
  if (first) {
    // The checklist is kept in storage, not the tab: a new tab reopens it from Review → Import with the same progress.
    const fresh = await context.newPage();
    await fresh.goto(base + '/owner.html#review');
    await fresh.getByRole('button', { name: 'Import', exact: true }).click();
    await fresh.getByRole('menuitem', { name: t('Bring from an AI…', 'Von einer KI mitnehmen …') }).click();
    await importChecklist(fresh.getByRole('dialog'), locale, provider);
    await fresh.close();
    await page.bringToFront();
  }
  await capture(page, locale, 'ap-next-' + site);
  await ai.close();
  flows++;
}

// After an import its row shows the drawn tick and the count. Where Memory was switched off in the tour that AI offers
// nothing more; after Not Now it still offers switching Memory off, in its row or, once every AI is in, as the primary.
// Every AI not yet brought in is offered the same way, one tap each.
async function importChecklist(sheet, locale, provider, memoryOff = true) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  const row = sheet.locator('.import-checklist-row').filter({ hasText: provider });
  await row.locator('.tick').waitFor();
  assert.match(await row.textContent(), t(/\d+ in your bleib/u, /\d+ in deinem bleib/u));
  await sheet.page().waitForTimeout(300);
  if (memoryOff) assert.equal(await row.getByRole('link').count(), 0, 'Memory is already off there');
  else {
    const offer = row.getByRole('link', { name: t('Switch Off Memory…', 'Gedächtnis ausschalten …'), exact: true })
      .or(sheet.locator('.sheet-actions').getByRole('link', { name: revealWords(locale, provider).primary, exact: true }));
    await offer.waitFor();
    assert.equal(await offer.count(), 1, 'after Not Now the checklist still offers switching that AI’s Memory off');
  }
  for (const name of brands) {
    const item = sheet.locator('.import-checklist-row').filter({ hasText: name });
    if (await item.locator('.tick').count()) continue;
    assert.equal(await byName(item, t(`Import from ${name}`, `Aus ${name} importieren`)).count(), 1);
  }
}

async function dropFile(page, input, file, contents) {
  const target = input.locator('..');
  await target.scrollIntoViewIfNeeded();
  await page.bringToFront();
  await writeFile(file, contents);
  const bounds = await target.boundingBox();
  const protocol = await context.newCDPSession(page);
  try {
    const data = { items: [], files: [file], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await protocol.send('Input.dispatchDragEvent', {
      type, data, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
    });
  } finally { await protocol.detach(); }
}

async function exportsGuide(page, locale, site) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  await page.getByRole('navigation').waitFor();
  await page.evaluate(() => { history.replaceState(null, '', 'owner.html'); });
  await page.evaluate(site => { location.hash = 'export-' + site; }, site);
  const sheet = page.getByRole('dialog');
  const open = byName(sheet, t('Open Export Settings', 'Export-Einstellungen öffnen'));
  await open.waitFor();
  await capture(page, locale, 'ap-export-steps-' + site);
  const opened = context.waitForEvent('page');
  await open.click();
  const settings = await opened;
  await settings.getByText(new RegExp(t('Waiting for your', 'Dein Export von'))).waitFor();
  await capture(settings, locale, 'ap-export-waiting-' + site, 'aside > .chat-card', 'providers');
  if (site !== 'gemini') {
    await settings.locator('.guide-outline:visible').waitFor();
    assert.equal(await settings.evaluate(() => window.events.some(event => event.type === 'export-click')), false);
  }
  const actions = message => page.evaluate(message => window.bleibFixtureOwner(message), message);
  const waiting = await actions({ action: 'tour-exports' });
  assert.ok(waiting.value[site].requestedAt);
  const popup = await context.newPage();
  await popup.goto(base + '/popup.html');
  await byName(popup, t('Add Your Export', 'Export hinzufügen')).waitFor();
  await capture(popup, locale, 'ap-popup-waiting-' + site, 'body', 'popup');
  // Simulate the arrival flag alone. URL and filename filtering are tested separately.
  await page.evaluate(async site => {
    const { waitingExportsV1 } = await chrome.storage.local.get('waitingExportsV1');
    waitingExportsV1[site].arrived = true;
    await chrome.storage.local.set({ waitingExportsV1 });
  }, site);
  await popup.reload();
  await popup.getByText(new RegExp(t('export is here', 'ist da'))).waitFor();
  await capture(popup, locale, 'ap-popup-arrived-' + site, 'body', 'popup');
  await popup.close();
  const input = sheet.locator('input[type=file]');
  const contents = JSON.stringify({ format: 'bleib-import', version: 1, source: site,
    language: locale === 'de-DE' ? 'de' : 'en', about: [], preferences: [],
    memories: [t('I always book an aisle seat.', 'Ich buche immer einen Gangplatz.')] });
  if (site === 'chatgpt') await dropFile(page, input, join(temp, 'bleib-import.json'), contents);
  else await input.setInputFiles({ name: 'bleib-import.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
  await sheet.locator('bdi').filter({ hasText: 'bleib-import.json' }).waitFor();
  await capture(page, locale, 'ap-export-file-' + site);
  await byName(sheet, t('Import Memories', 'Erinnerungen importieren')).click();
  // One footer (loop 1 P1-14): Cancel and the one default, which counts the ticked memories; no primary in the body.
  const save = byName(sheet.locator('.sheet-actions'), t('Save 1 Memory', '1 Erinnerung speichern'));
  const already = sheet.getByText(new RegExp(t('already in your bleib', 'schon in deinem bleib'), 'i'));
  await save.or(already).first().waitFor();
  if (await save.isVisible()) {
    const footer = await sheet.locator('.sheet-actions > button').evaluateAll(nodes => nodes.map(node =>
      [(node.querySelector('.action-label') ?? node).textContent.trim(), node.classList.contains('primary')]));
    assert.deepEqual(footer, [[t('Cancel', 'Abbrechen'), false], [t('Save 1 Memory', '1 Erinnerung speichern'), true]]);
    assert.equal(await sheet.locator('.sheet-body button.primary').count(), 0, 'no primary in the sheet body');
    // The count follows the ticks.
    const tick = sheet.locator('.sheet-body input[type=checkbox]').first();
    await tick.uncheck();
    assert.equal(await save.count(), 0);
    await byName(sheet.locator('.sheet-actions'), t('Save', 'Speichern')).waitFor();
    await tick.check();
    await save.click();
    // A data export from an AI ends in the same reveal as a pasted answer; Not Now closes the sheet.
    const words = revealWords(locale, brands[places.indexOf(site)]);
    const reveal = page.getByRole('dialog', { name: words.title, exact: true });
    await reveal.locator('.sheet-description-row > p').filter({ hasText: t('1 memory', '1 Erinnerung') }).waitFor();
    assert.deepEqual(await reveal.locator('.import-reveal-row > .cell-copy').allTextContents(), [t('I always book an aisle seat.', 'Ich buche immer einen Gangplatz.')]);
    assert.deepEqual(await reveal.locator('.sheet-actions > *').allTextContents(), [words.notNow, words.primary]);
    await capture(page, locale, 'ap-export-reveal-' + site);
    await byName(reveal, words.notNow).click();
    await reveal.waitFor({ state: 'detached' });
  } else {
    // Nothing new: the reveal still shows what the AI kept, each row marked as already in your bleib (loop 3 P1-2).
    const words = revealWords(locale, brands[places.indexOf(site)]);
    const reveal = page.getByRole('dialog', { name: words.title, exact: true });
    await reveal.locator('.import-reveal-row.already').first().waitFor();
    assert.equal(await reveal.locator('.sheet-description-row > p').textContent(), t('1 memory · 1 already in your bleib', '1 Erinnerung · 1 schon in deinem bleib'));
    assert.deepEqual(await reveal.locator('.sheet-actions > *').allTextContents(), [words.notNow, words.primary]);
    await capture(page, locale, 'ap-export-imported-' + site);
    await byName(reveal, words.notNow).click();
    await reveal.waitFor({ state: 'detached' });
  }
  await settings.close();
  flows++;
}

// Import ends with one Protect your bleib offer, not a questionnaire.
async function skipImportedQuestions(page, locale) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  await page.getByRole('navigation').waitFor();
  // The end of an import offers Protect your bleib once (decision 12): if an earlier import already made that offer, none comes now.
  const protectOffered = await page.evaluate(() => localStorage.getItem('importProtectOfferedV1') === 'yes');
  await page.evaluate(() => { location.hash = 'next-ai'; });
  const sheet = page.getByRole('dialog');
  await byName(sheet, t('Done', 'Fertig')).click();
  const notNow = byName(sheet, t('Not Now', 'Nicht jetzt'));
  const protect = page.getByRole('dialog', { name: t('Protect your bleib', 'Dein bleib schützen') });
  await notNow.or(protect).first().waitFor({ timeout: protectOffered ? 3000 : 10_000 }).catch(error => { if (!protectOffered) throw error; });
  // The pin sheet's Not Now, never the Protect sheet's own.
  if (!await protect.isVisible() && await notNow.isVisible()) {
    await capture(page, locale, 'ap-pin');
    await notNow.click();
  }
  if (!protectOffered) {
    await protect.waitFor().catch(async error => {
      const state = await page.evaluate(async () => ({ vault: (await window.bleibFixtureOwner({ action: 'vault-status' })).value,
        checklist: await chrome.storage.local.get(null).then(all => Object.fromEntries(Object.entries(all).filter(([key]) => /checklist|tour/iu.test(key)))),
        offered: localStorage.getItem('importProtectOfferedV1') }));
      throw new Error('No Protect your bleib after the import: ' + JSON.stringify(state), { cause: error });
    });
    await capture(page, locale, 'ap-import-protect');
    await page.keyboard.press('Escape');
    await protect.waitFor({ state: 'hidden' });
  } else {
    await page.waitForTimeout(500);
    assert.equal(await protect.count(), 0, 'The end of an import offers Protect your bleib once');
  }
  assert.equal(await page.getByRole('heading', { name: t('Food', 'Essen'), exact: true }).count(), 0);
  await page.waitForFunction(async () => !await chrome.permissions.contains({ permissions: ['clipboardRead'] }));
  flows++;
}

async function questions(page, locale) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const sheet = page.getByRole('dialog');
  await page.getByRole('navigation').getByRole('link', { name: t('Review', 'Überprüfen'), exact: true }).click();
  await byName(page, 'Import').click();
  await page.getByRole('menuitem', { name: t('Add Your Preferences', 'Vorlieben hinzufügen') }).click();
  await sheet.getByRole('heading', { name: t('How AIs should answer', 'Wie KIs antworten sollen'), exact: true }).waitFor();
  await capture(page, locale, 'ap-question-1');
  await byName(sheet, t('Short', 'Kurz')).click();
  await byName(sheet, t('Edit Short', 'Kurz bearbeiten')).click();
  await capture(page, locale, 'ap-edit-pill');
  await sheet.getByLabel(t('Your answer', 'Deine Antwort')).press('Escape');
  await byName(sheet, t('Continue', 'Weiter')).click();
  for (const [index, labels] of [[2, ['Food', 'Essen']], [3, ['Travel', 'Reisen']], [4, ['Work', 'Arbeit']], [5, ['Language', 'Sprache']]]) {
    await sheet.getByRole('heading', { name: labels[+de], exact: true }).waitFor();
    await capture(page, locale, 'ap-question-' + index);
    if (index === 5) {
      await byName(sheet, t('Something else…', 'Etwas anderes …')).click();
      await sheet.getByLabel(t('Your answer', 'Deine Antwort')).fill(t('I write in Welsh.', 'Ich schreibe auf Walisisch.'));
      await capture(page, locale, 'ap-custom');
      await byName(sheet, t('Done', 'Fertig')).click();
    }
    await byName(sheet, t('Continue', 'Weiter')).click();
  }
  await capture(page, locale, 'ap-question-summary');
  await sheet.locator('.sheet-actions').getByRole('button', { name: t(/^Save \d+ Memor(?:y|ies)$/u, /^\d+ Erinnerungen? speichern$/u) }).click();
  await sheet.locator('.notification').getByText(/Saved [0-9]|[0-9] Erinnerungen gespeichert/).waitFor();
  await capture(page, locale, 'ap-question-saved');
  await byName(sheet, t('Undo import', 'Import widerrufen')).click();
  await page.keyboard.press('Escape');
  flows++;
}

async function firefoxStatus(match) {
  for (let attempt = 0; attempt < 100; attempt++) {
    for (const handle of await driver.call('WebDriver:GetWindowHandles')) {
      await driver.call('WebDriver:SwitchToWindow', { handle });
      const { value: href } = await driver.call('WebDriver:GetCurrentURL');
      const url = new URL(href);
      const text = url.protocol !== 'moz-extension:' ? null : url.hash.startsWith('#ap-fixture=')
        ? decodeURIComponent(url.hash.slice('#ap-fixture='.length)) : url.searchParams.get('fixture');
      if (!text) continue;
      const result = JSON.parse(text);
      if (result.error) throw new Error(result.error);
      if (match(result)) return;
    }
    await delay(100);
  }
  throw new Error('Firefox did not report the import stage');
}

async function firefoxTour() {
  const addon = join(temp, 'firefox-ap');
  await cp(resolve(dir, 'dist/firefox-firefox'), addon, { recursive: true });
  for (const [path, output] of [
    [fileURLToPath(import.meta.resolve('axe-core/axe.min.js')), 'axe.js'],
    [join(dir, 'test/firefox-ap-fixture.js'), 'ap-fixture.js'],
    [join(dir, 'test/firefox-owner-fixture.js'), 'owner-fixture.js'],
    [join(dir, 'test/firefox-session-fixture.js'), 'fixture-session.js'],
  ]) await cp(path, join(addon, output));
  await appendFile(join(addon, 'owner.html'),
    '<script defer src="axe.js"></script><script defer src="ap-fixture.js"></script><script defer src="owner-fixture.js"></script>');
  const loaded = await launchFirefox(profile, addon);
  context = loaded.context;
  driver = loaded.driver;
  context.setDefaultTimeout(10_000);
  await context.route(/^https?:\/\//, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  for (const [index, site] of places.entries()) {
    await firefoxStatus(result => result.provider === site);
    let ai = context.pages().find(page => page.url() === origin + fixturePaths[site].chat);
    for (let attempt = 0; !ai && attempt < 40; attempt++) {
      await delay(100);
      ai = context.pages().find(page => page.url() === origin + fixturePaths[site].chat);
    }
    assert.ok(ai, 'Opened a normal ' + site + ' chat. Visible URLs: ' + context.pages().map(page => page.url()).filter(url => !url.startsWith('moz-extension:')).join(', '));
    await ai.bringToFront();
    const composer = ai.getByRole('textbox', { name: 'Message' });
    const review = byName(ai, 'Review the Answer');
    await review.waitFor();
    assert.match(await composer.textContent(), /bleib-import/u);
    assert.equal(await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), false);
    const audit = async () => {
      const report = await new AxeBuilder({ page: ai }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(report.violations.map(item => item.id), []);
      scans++;
    };
    await audit();
    await ai.locator('#provider-send').click();
    await review.click();
    const toggle = ai.getByRole('switch').last();
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await toggle.click();
    await ai.locator('.tour-card').getByRole('status').filter({ hasText: 'Your bleib does, so do you.' }).waitFor();
    await audit();
    await byName(ai, 'Continue').click({ timeout: 1500 }).catch(() => {});
    if (index === 0) {
      await byName(ai, 'Add').click();
      await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
      assert.match(await composer.textContent(), /^About me:/u);
      await byName(ai, 'Continue Tour').click();
    }
    await firefoxStatus(result => (result.completed ?? 0) >= index + 1);
    await ai.close();
    flows++;
  }
  await firefoxStatus(result => result.tourComplete === true);
}

async function compactSharing(owner, locale) {
  const de = locale === 'de-DE';
  await owner.getByRole('navigation').getByRole('link', { name: de ? 'Dein bleib' : 'Your bleib', exact: true }).click();
  const memory = owner.locator('.memory-choice').filter({ hasText: de ? 'Ich esse vegetarisch.' : 'I am vegetarian.' });
  await memory.click();
  // Passwords' model: the detail reads as text until Edit, where each AI's choice is a pop-up applied with Done.
  const shared = owner.locator('.memory-detail-content .grouped-list').filter({ hasText: de ? 'Geteilt mit' : 'Shared with' });
  await shared.waitFor();
  assert.equal(await shared.locator('button, input').count(), 0);
  await owner.locator('.memory-detail-toolbar').getByRole('button', { name: de ? 'Bearbeiten' : 'Edit', exact: true }).click();
  // Edit is a sheet over the window (macOS 27), opened from the read view's Edit.
  const editor = owner.getByRole('dialog', { name: de ? 'Erinnerung bearbeiten' : 'Edit memory', exact: true });
  const chooser = editor.getByRole('button', {
    name: de ? 'ChatGPT, Jedes Mal fragen' : 'ChatGPT, Ask Each Time', exact: true,
  });
  await owner.bringToFront();
  let metrics;
  for (let attempt = 0; attempt < 40; attempt++) {
    await chooser.waitFor();
    metrics = await chooser.evaluate(control => {
      if (!control.isConnected || !control.offsetHeight) return undefined;
      const style = getComputedStyle(control);
      const probe = document.createElement('span');
      probe.style.blockSize = 'var(--form-popup-height)';
      control.after(probe);
      probe.style.display = 'block';
      const expected = getComputedStyle(probe).blockSize;
      probe.remove();
      return { backdrop: style.backdropFilter, minimum: style.minBlockSize, expected, height: control.getBoundingClientRect().height };
    });
    if (metrics) break;
    await delay(40);
  }
  assert.ok(metrics, 'A shared-with pop-up stays visible long enough to measure');
  assert.equal(metrics.minimum, metrics.expected, JSON.stringify(metrics));
  assert.equal(metrics.backdrop, 'none', JSON.stringify(metrics));
  assert.ok(Math.abs(metrics.height - parseFloat(metrics.expected)) < 1, JSON.stringify(metrics));
  await capture(owner, locale, 'as-sharing-compact');
  await chooser.press('ArrowDown');
  assert.equal(await owner.getByRole('menuitemradio', { name: de ? 'Jedes Mal fragen' : 'Ask Each Time' }).getAttribute('aria-checked'), 'true');
  await owner.keyboard.press('Escape');
  await editor.getByRole('button', { name: de ? 'Abbrechen' : 'Cancel', exact: true }).click();
  await editor.waitFor({ state: 'detached' });
  const edit = owner.locator('.memory-detail-toolbar').getByRole('button', { name: de ? 'Bearbeiten' : 'Edit', exact: true });
  assert.ok(await edit.evaluate(node => node === document.activeElement), 'Cancel returns focus to Edit');
}

async function draftGuard(ai, editor, prefix) {
  const de = prefix.startsWith('de-DE');
  const t = (en, deText) => de ? deText : en;
  const token = 'ghp_' + createHash('sha256').update(prefix).digest('hex').slice(0, 36);
  const warning = ai.getByRole('heading', { name: t('Possible API key', 'Möglicher API-Schlüssel'), exact: true });
  const replace = byName(ai, t('Replace with Placeholder', 'Durch Platzhalter ersetzen'));
  await editor.evaluate((node, secret) => {
    node.textContent = secret;
    node.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: secret }));
  }, token);
  await editor.press('End');
  await ai.waitForTimeout(160);
  assert.equal(await warning.count(), 0, 'Untrusted site changes do not get a warning');
  const input = async text => {
    await editor.press('ControlOrMeta+a');
    await editor.press('Backspace');
    await ai.keyboard.insertText(text);
  };
  await input(token);
  const frame = await editor.boundingBox();
  await warning.waitFor();
  assert.deepEqual(await editor.boundingBox(), frame);
  assert.ok(await editor.evaluate(node => document.activeElement === node));
  const notice = ai.locator('aside:not(.chat-tells) > .chat-card');
  assert.equal(await notice.locator('.primary').count(), 1);
  // Replace and × stay in the row; Not a secret and Send anyway wait in the 24 px … menu, led by a warning symbol (P2-18).
  const more = byName(ai, t('More options', 'Weitere Optionen'));
  const menuItem = name => ai.getByRole('menuitem', { name, exact: true });
  const keep = { async click() { await more.click(); await menuItem(t('Keep as Written', 'So lassen')).click(); } };
  assert.equal(await notice.locator(':scope > .chat-ask-symbol[data-symbol="warning"]').count(), 1);
  assert.equal(await notice.locator(':scope > .brand-mark').count(), 0);
  assert.equal((await more.boundingBox()).width, 24);
  const card = await notice.boundingBox();
  for (const action of [more, replace]) {
    const bounds = await action.boundingBox();
    assert.ok(bounds && bounds.x >= card.x && bounds.x + bounds.width <= card.x + card.width);
    assert.ok(await action.evaluate(control => control.closest('.chat-ask-info') === null && control.closest('.chat-card').matches('.chat-ask')),
      'Decision buttons stay outside the scroll area');
  }
  const send = await ai.locator('#provider-send').boundingBox();
  const disjoint = (a, b) => a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
  assert.ok(disjoint(card, frame) && disjoint(card, send));
  await expectComposerAsk(ai, 'aside:not(.chat-tells) > .chat-card');
  assert.ok(!(await notice.innerText()).includes(token));
  if (!prefix.endsWith('-360')) await checkDesktopDesign(ai, prefix + ' draft warning', 'aside:not(.chat-tells) > .chat-card');
  await ai.screenshot({ path: join(output, 'guard', prefix + '-warning.png') });
  const audit = await new AxeBuilder({ page: ai }).include('html').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(audit.violations.map(item => item.id), []);
  scans++;
  await replace.click();
  const placeholder = t('[API key removed]', '[API-Schlüssel entfernt]');
  assert.equal(await editor.innerText(), placeholder);
  await ai.getByRole('heading', { name: t('Your API key stayed with you.', 'Dein API-Schlüssel bleibt bei dir.'), exact: true }).waitFor();
  await ai.screenshot({ path: join(output, 'guard', prefix + '-replaced.png') });
  await byName(ai, t('Undo', 'Rückgängig')).click();
  assert.equal(await editor.innerText(), token);
  await editor.press('End');
  await ai.locator('#provider-send').focus();
  await warning.waitFor();
  await more.press('Enter');
  const exception = menuItem(t('Not a Secret', 'Nicht geheim'));
  await exception.waitFor();
  await exception.press('Enter');
  await warning.waitFor({ state: 'detached' });
  await input(token);
  await ai.waitForTimeout(160);
  assert.equal(await warning.count(), 0, 'Exception matches the same value');
  const another = token.slice(0, -1) + 'n';
  await input(another);
  await warning.waitFor();
  await keep.click();
  assert.ok(!await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), 'Guard never sends');
  await input(token.slice(0, -1) + 'A');
  await ai.waitForTimeout(160);
  assert.equal(await warning.count(), 0, 'Dismissal applies to this kind in the same chat');
  if (prefix === 'en-US-light-chatgpt-1280') {
    const stored = await context.serviceWorkers()[0].evaluate(() => chrome.storage.session.get('draftExceptionsV1'));
    assert.ok(stored.draftExceptionsV1.digests.some(value => /^[a-f0-9]{64}$/u.test(value)));
    assert.ok(!JSON.stringify(stored).includes(token));
    await ai.reload();
    await ai.locator('html > div[popover]').waitFor({ state: 'attached' });
    await editor.focus();
    await ai.keyboard.insertText(token);
    await ai.waitForTimeout(160);
    assert.equal(await warning.count(), 0, 'The salted exception survives a full reload in the same browser session');
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    try {
      const pasted = 'Passwort: 5b-X9r_N!qke';
      await ai.evaluate(text => navigator.clipboard.writeText(text), pasted);
      await editor.press('ControlOrMeta+a');
      await editor.press('ControlOrMeta+v');
      assert.equal(await editor.innerText(), pasted, 'Chrome pastes via the system clipboard');
      await ai.getByRole('heading', { name: 'Possible password', exact: true }).waitFor();
      await editor.press('Alt+Shift+ArrowDown');
      await ai.keyboard.press('Enter');
      assert.equal(await editor.innerText(), 'Passwort: [Password removed]');
      assert.ok(!await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))));
    } finally { await context.clearPermissions(); }
  }
}

async function dailyMoments(owner, locale) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  await mkdir(join(output, 'moments'), { recursive: true });
  await mkdir(join(output, 'guard'), { recursive: true });
  const seating = await command(owner, { action: 'new-memory', body: t('I prefer aisle seats', 'Ich bevorzuge einen Gangplatz'), sensitive: false });
  assert.equal(seating.state, 'owner_ok');
  const sizes = ayRulesOnly ? [] : axDaily ? [...desktopSizes, [360, 800]].filter(([width]) =>
    !process.env.BLEIB_AX_WIDTH || width === Number(process.env.BLEIB_AX_WIDTH)) : [...desktopSizes, [360, 800]];
  for (const site of places) for (const color of ['light', 'dark']) for (const [width, height] of sizes) {
    const ai = await context.newPage();
    await ai.emulateMedia({ colorScheme: color });
    await ai.setViewportSize({ width, height });
    await ai.goto(origin + fixturePaths[site].chat + '?memoryOff=1');
    const editor = ai.getByRole('textbox', { name: 'Message' });
    const before = (await command(owner, { action: 'verify-receipts' })).value.count;
    const sendControl = ai.locator('#provider-send');
    assert.equal(await sendControl.isDisabled(), true);
    assert.equal(await sendControl.locator('svg[aria-hidden="true"]').count(), 1);
    await ai.bringToFront();
    await ai.locator('html > div[popover]').waitFor({ state: 'attached' });
    if (axDaily === '12') {
      await draftGuard(ai, editor, `${locale}-${color}-${site}-${width}`);
      assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, before);
      await ai.close();
      continue;
    }
    const question = t('Plan a weekend in Lisbon', 'Plane ein Wochenende in Lissabon');
    await ai.evaluate(() => {
      const host = document.querySelector('[contenteditable]');
      const stats = window.aq = { last: 0, visible: 0, accept: 0, inserted: 0, shifts: [] };
      document.addEventListener('input', event => {
        if (event.target !== host) return;
        if (/^(About me|Über mich):/u.test(host.innerText)) stats.inserted = performance.now();
        else if (event.isTrusted) stats.last = performance.now();
      }, true);
      document.addEventListener('click', event => {
        if (event.composedPath().some(node => node instanceof Element && node.matches('button.share-confirm'))) stats.accept = performance.now();
      }, true);
      // Tab adds without a click (L4), so the key press is the acceptance.
      document.addEventListener('keydown', event => { if (event.key === 'Tab' && event.isTrusted) stats.accept = performance.now(); }, true);
      new PerformanceObserver(entries => {
        for (const entry of entries.getEntries()) if (entry.sources.some(source =>
          source.node === host || host.contains(source.node))) stats.shifts.push([entry.startTime, entry.value]);
      }).observe({ type: 'layout-shift' });
      function look() {
        for (const el of document.querySelectorAll('body > *, html > *')) {
          const banner = el.shadowRoot?.querySelector('aside > .chat-card');
          if (banner?.getClientRects().length && getComputedStyle(banner).visibility === 'visible') {
            stats.visible = performance.now();
            return;
          }
        }
        requestAnimationFrame(look);
      }
      requestAnimationFrame(look);
    });
    await editor.pressSequentially(question);
    const add = byName(ai, t('Add', 'Hinzufügen'));
    await add.waitFor().catch(async error => {
      throw new Error(`No add control in ${locale} ${color} ${site} ${width}. ${await ai.locator('aside:not(.chat-tells)').innerText()}`, { cause: error });
    });
    const card = ai.locator('aside:not(.chat-tells) > .chat-card');
    const composition = await editor.evaluate(editor => {
      const parent = editor.closest('form[data-type="unified-composer"], fieldset, rich-textarea');
      const outer = parent?.getBoundingClientRect();
      return (outer?.width && outer.height ? outer : editor.getBoundingClientRect()).toJSON();
    });
    const overlay = await card.boundingBox();
    const send = await ai.locator('#provider-send').boundingBox();
    const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    assert.ok(!overlap(composition, overlay) && !overlap(send, overlay));
    assert.ok(Math.abs(composition.y - overlay.y - overlay.height - 8) < 0.5, JSON.stringify({ composition, overlay }));
    assert.ok(Math.abs(composition.x - overlay.x) < 0.5 && overlay.width <= composition.width);
    assert.equal(await editor.evaluate(node => document.activeElement === node), true);
    assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, before);
    const id = `${locale}-${color}-${site}-${width}`;
    await expectComposerAsk(ai, 'aside:not(.chat-tells) > .chat-card');
    assert.equal(await sendControl.isEnabled(), true);
    assert.equal(await card.locator('.receipt-popover, .menu-trigger:not(.more-menu)').count(), 0);
    if (width !== 360) await checkDesktopDesign(ai, id + ' compact chat ask', '.chat-add');
    await expectSeparateChatOverlays(ai);
    if (width === 1280 && !axDaily) {
      await editor.evaluate(node => { node.style.minHeight = 'calc(5lh + 8px)'; });
      await card.evaluate(node => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expectComposerAsk(ai, 'aside:not(.chat-tells) > .chat-card');
      assert.ok((await editor.boundingBox()).height >= 120);
      await ai.screenshot({ path: join(output, 'moments', id + '-five-lines.png') });
      await editor.evaluate(node => node.style.removeProperty('min-height'));
    }
    await ai.screenshot({ path: join(output, 'moments', id + '-offer.png') });
    // L4: with the ask showing and the caret in the composer, Tab adds what Add would, as Bitwarden's inline menu does.
    if (width === 360) await ai.keyboard.press('Tab');
    else await add.click();
    await ai.getByRole('heading', { name: t('Added', 'Hinzugefügt'), exact: true }).waitFor();
    const tell = await ai.locator('.chat-tells > .chat-card').boundingBox();
    assert.ok(tell.y < composition.y && Math.abs(width - (2 * tell.x + tell.width)) < 1, 'Confirmation appears at the top centre');
    await expectSeparateChatOverlays(ai);
    assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, before + 1);
    const stat = await ai.evaluate(() => window.aq);
    const cardMs = stat.visible - stat.last;
    const insertMs = stat.inserted - stat.accept;
    assert.ok(stat.visible && stat.last && cardMs > 0 && cardMs <= 300, `${id} card ${cardMs} ms`);
    assert.ok(stat.inserted && stat.accept && insertMs >= 0 && insertMs < 100, `${id} insert ${insertMs} ms`);
    const shift = stat.shifts.filter(([when]) => when > stat.last && when < stat.visible).reduce((sum, [, value]) => sum + value, 0);
    assert.equal(shift, 0, id + ' composer layout shift before Add');
    const audit = await new AxeBuilder({ page: ai }).include('html').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(audit.violations.map(item => item.id), []);
    scans++;
    if (width === 1280 && !axDaily) await expectAYBadge(context, ai);
    await ai.screenshot({ path: join(output, 'moments', id + '-added.png') });
    if (axDaily === '14' || !axDaily && width === 1280) {
      const view = byName(ai, t('View Receipt', 'Beleg ansehen'));
      await view.press('Enter');
      const peek = ai.getByRole('dialog', { name: t('View Receipt', 'Beleg ansehen'), exact: true });
      await peek.getByText(t('Added to a draft · not sent', 'Zu einem Entwurf hinzugefügt · nicht gesendet'), { exact: true }).waitFor();
      await expectTopCentre(ai, '.chat-receipt-tell:popover-open', width);
      if (width === 1280 && !axDaily) await expectAYBadge(context, ai);
      await ai.screenshot({ path: join(output, 'moments', id + '-receipt.png') });
      // What was added shows inline, with no disclosure to open (loop 1 P1-5).
      const disclosed = await editor.innerText();
      await peek.getByText(disclosed.split('\n')[0], { exact: true }).waitFor();
      if (width !== 360) await checkDesktopDesign(ai, id + ' receipt preview', '.chat-receipt-tell:popover-open');
      const receiptAudit = await new AxeBuilder({ page: ai }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(receiptAudit.violations.map(item => item.id), []);
      scans++;
      await ai.screenshot({ path: join(output, 'moments', id + '-receipt-exact.png') });
      await ai.keyboard.press('Escape');
      assert.ok(await view.evaluate(node => node.getRootNode().activeElement === node));
      await view.click();
      const chip = peek;
      const opened = await ownerAfter(() => chip.getByRole('button', { name: t('Open Activity', 'In Aktivität öffnen') }).click());
      const activity = opened.page;
      await activity.waitForURL(/#receipt\/[0-9a-f-]{36}$/u);
      await activity.emulateMedia({ colorScheme: color });
      await activity.setViewportSize({ width, height });
      await activity.locator('.receipt-card').waitFor();
      assert.equal(await activity.locator('.receipt-card').count(), 1);
      await activity.screenshot({ path: join(output, 'moments', id + '-activity.png') });
      await leaveOwner(opened);
      await ai.bringToFront();
      if (axDaily === '14') { await ai.close(); continue; }
    }
    if (!axDaily) {
      const original = await editor.innerText();
      const sample = 'ghp_' + createHash('sha256').update(id + ' overlap fixture').digest('hex').slice(0, 36);
      await editor.press('End');
      await ai.keyboard.insertText(' ' + sample);
      const warning = ai.locator('.draft-warning.chat-ask');
      await warning.waitFor();
      await expectComposerAsk(ai, '.draft-warning.chat-ask');
      await expectSeparateChatOverlays(ai);
      assert.equal(await ai.locator('.composer-control, .chat-ask .receipt-popover, .chat-ask .menu-trigger:not(.more-menu)').count(), 0);
      await ai.screenshot({ path: join(output, 'moments', id + '-insert-and-ask.png') });
      for (let step = 0; step <= sample.length; step++) await editor.press('Backspace');
      await warning.waitFor({ state: 'detached' });
      assert.equal(await editor.innerText(), original);
    }
    const addedPills = ai.locator('.chat-tells .pill-remove');
    const originalText = await editor.innerText();
    assert.equal(await addedPills.count(), 2);
    await addedPills.first().click();
    const remaining = await editor.innerText();
    assert.equal(remaining.split(' · ').length, 1);
    assert.ok(originalText.includes(remaining.split(': ')[1].split('\n')[0]));
    assert.ok(remaining.endsWith(question));
    await addedPills.first().click();
    assert.equal(await editor.innerText(), question);
    // The saved tell's undo names its detail ("Undo: Cold tea", accessibility P2-9).
    const undo = ai.getByRole('button', { name: new RegExp(`^${t('Undo', 'Rückgängig')}: `, 'u') }).first();
    if (axDaily === '10') {
      await ai.close();
      continue;
    }
    if (!axDaily && width === 1280) await checkAYTells({ context, ai, editor, id, width, output, t });
    const saved = t('I prefer cold tea', 'Ich mag eiskalten Tee');
    await editor.press('ControlOrMeta+a');
    await editor.press('Backspace');
    await editor.pressSequentially(saved);
    await ai.locator('#provider-send').click();
    await ai.getByRole('heading', { name: t('Saved. It’s yours now.', 'Gespeichert. Jetzt gehört es dir.'), exact: true }).waitFor();
    await ai.screenshot({ path: join(output, 'moments', id + '-saved.png') });
    await undo.click();
    if (axDaily === '11' || !axDaily && width === 1280) {
      const note = t('I have diabetes.', 'Ich habe Diabetes.');
      const contains = async () => (await command(owner, { action: 'memory-index' })).value.items.some(item => item.title === note);
      await editor.press('ControlOrMeta+a');
      await editor.press('Backspace');
      await editor.pressSequentially(note);
      await ai.locator('#provider-send').click();
      const offer = ai.locator('.save-offer');
      await offer.waitFor();
      // The fact shows once: the exact sentence is the pill's tooltip and accessible name (decision 2, P2-18).
      assert.equal(await offer.locator('.save-exact').count(), 0);
      assert.equal(await offer.locator('.pill').getAttribute('title'), note);
      await expectComposerAsk(ai, '.save-offer');
      assert.equal(await contains(), false);
      await ai.screenshot({ path: join(output, 'moments', id + '-save-ask.png') });
      await offer.getByRole('button', { name: t('Not Now', 'Nicht jetzt'), exact: true }).press('Escape');
      await offer.waitFor({ state: 'detached' });
      assert.equal(await contains(), false);
      await ai.reload();
      await ai.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.pressSequentially(note);
      await ai.locator('#provider-send').click();
      await offer.getByRole('button', { name: t('Save', 'Speichern'), exact: true }).press('Enter');
      const done = ai.locator('.chat-saved');
      await done.waitFor();
      assert.ok(await contains());
      const accessible = await new AxeBuilder({ page: ai }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(accessible.violations.map(item => item.id), []);
      scans++;
      await ai.screenshot({ path: join(output, 'moments', id + '-private-saved.png') });
      await done.locator('.pill-remove').press('Enter');
      await done.waitFor({ state: 'detached' });
      assert.equal(await contains(), false);
      assert.equal(await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), false);
      if (axDaily === '11') { await ai.close(); continue; }
    }
    assert.equal(await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), false);
    moments.push({ site, locale, color, width, cardMs: Math.round(cardMs * 10) / 10,
      insertMs: Math.round(insertMs * 10) / 10, composerShift: shift });
    console.log(JSON.stringify(moments.at(-1)));
    const checkpoint = await command(owner, { action: 'verify-receipts' });
    await draftGuard(ai, editor, id);
    assert.equal((await command(owner, { action: 'verify-receipts' })).value.count, checkpoint.value.count);
    await ai.close();
  }
  if (!axDaily) {
    for (const [body, kind] of [
      [t('I am a product designer', 'Ich arbeite als Produktdesigner'), 'work'],
      [t('I live in Berlin', 'Ich wohne in Berlin'), 'location'],
      [t('I love spicy food', 'Ich mag es scharf'), 'preferences'],
      [t('I cook for two', 'Ich koche für zwei'), 'preferences'],
    ]) assert.equal((await command(owner, { action: 'new-memory', body, kind, sensitive: false })).state, 'owner_ok');
    await checkAYRules({ context, origin, output, locale, byName, t });
  }
}

async function prepareDailyFixture(page, locale) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  await byName(page, t('Skip', 'Überspringen')).click();
  await page.getByRole('navigation').waitFor();
  const options = await context.newPage();
  await options.goto(base + '/options.html');
  await byName(options, t('Allow bleib to Read Drafts', 'Lesen von Entwürfen erlauben')).click();
  await byName(options, t('Open bleib', 'Dein bleib öffnen')).waitFor();
  await options.waitForFunction(async () => (await chrome.scripting.getRegisteredContentScripts()).length > 0);
  await options.close();
  const seed = await command(page, { action: 'new-memory', body: t('I am vegetarian', 'Ich esse vegan'), sensitive: false });
  assert.equal(seed.state, 'owner_ok');
}

async function startDailyFixture(page, locale) {
  await prepareDailyFixture(page, locale);
  await dailyMoments(page, locale);
}

async function ownerFrameFixture(page, locale) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const toolbar = page.locator('.owner-toolbar:visible');
  const route = id => page.locator(`[data-owner-route="${id}"]`);
  await byName(page, t('Skip', 'Überspringen')).click();
  await page.locator('.owner-window').waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  const rail = await page.locator('.owner-nav').boundingBox();
  assert.deepEqual([rail.x, rail.y, rail.width, rail.height], [0, 0, 208, 800]);
  assert.deepEqual(await route('your').evaluate(item => [item.tagName, item.getAttribute('aria-current'),
    item.getBoundingClientRect().height, item.getBoundingClientRect().top]), ['A', 'page', 40, 56]);
  await capture(page, locale, 'owner-window-your');
  for (const id of ['review', 'receipts', 'settings']) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await route(id).press('Enter');
    await toolbar.waitFor();
    await route(id).and(page.locator('[aria-current=page]')).waitFor();
    assert.equal((await toolbar.boundingBox()).height, 56);
    await capture(page, locale, 'owner-window-' + id);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.locator('.owner-nav').isVisible(), false);
  const jump = page.locator('.compact-owner-menu .menu-trigger');
  await jump.press('ArrowDown');
  const menu = page.getByRole('menu');
  await menu.waitFor();
  await menu.getByRole('menuitemradio', { name: t('Your bleib', 'Dein bleib'), exact: true }).press('Enter');
  await page.locator('.memory-list-header').waitFor();
  assert.equal(await toolbar.getByRole('heading', { name: t('Your bleib', 'Dein bleib'), exact: true }).count(), 1);
  flows++;
}

async function libraryFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await byName(page, t('Skip', 'Überspringen')).click();
  await page.locator('.owner-window').waitFor();
  await capture(page, locale, 'empty-library');
  await page.setViewportSize({ width: 1280, height: 800 });
  const dinner = t('I am vegetarian.', 'Ich esse vegetarisch.');
  const modified = t('I am vegan.', 'Ich esse vegan.');
  for (const body of [dinner, t('I prefer aisle seats.', 'Ich sitze lieber am Gang.')]) {
    assert.equal((await command(page, { action: 'new-memory', body, sensitive: false })).state, 'owner_ok');
  }
  await page.reload();
  const title = page.locator('.memory-detail-heading h2');
  await title.waitFor();
  const row = page.locator('.memory-row button').filter({ hasText: dinner });
  await row.click();
  await title.filter({ hasText: dinner }).waitFor();
  assert.equal(await title.textContent(), dinner);
  assert.equal(await page.locator('.memory-original').count(), 0);
  assert.equal(await page.locator('.memory-detail-content .destructive').count(), 0);
  // The sidebar, categories included, is one Tab stop.
  assert.equal(await page.locator('.owner-nav .nav-item[tabindex="0"]').count(), 1);
  await capture(page, locale, 'memory-detail');
  await page.setViewportSize({ width: 1280, height: 800 });
  await row.press('Enter');
  const editor = page.getByRole('dialog', { name: t('Edit memory', 'Erinnerung bearbeiten'), exact: true });
  const input = editor.locator('textarea');
  await input.waitFor();
  assert.equal(await input.inputValue(), dinner);
  assert.equal(await editor.locator(':is(input[type=text], textarea)').count(), 1);
  // Cancel leads the footer and Done, the default, trails it.
  assert.deepEqual(await editor.locator('.sheet-actions > button').allTextContents(), [t('Cancel', 'Abbrechen'), t('Done', 'Fertig')]);
  await input.fill(modified);
  await capture(page, locale, 'memory-edit');
  await page.setViewportSize({ width: 1280, height: 800 });
  await input.press('Escape');
  const alert = page.getByRole('alertdialog');
  await alert.waitFor();
  assert.ok(await alert.getByRole('button', { name: t('Keep Editing', 'Weiter bearbeiten'), exact: true }).evaluate(node => node === document.activeElement));
  await capture(page, locale, 'memory-dirty-edit');
  await page.setViewportSize({ width: 1280, height: 800 });
  await alert.getByRole('button', { name: t('Keep Editing', 'Weiter bearbeiten'), exact: true }).click();
  assert.equal(await input.inputValue(), modified);
  await input.press('ControlOrMeta+Enter');
  await page.getByRole('heading', { name: modified, exact: true }).waitFor();
  // The Delete key deletes at once with Undo; no alert asks first (journey loop 4 P2-12).
  await page.locator('.memory-row [aria-pressed=true]').press('Delete');
  await page.locator('.status-banner .pill-remove').waitFor();
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'the Delete key asks no question');
  await capture(page, locale, 'memory-deleted');
  await page.locator('.status-banner .pill-remove').press('ControlOrMeta+z');
  await page.getByRole('heading', { name: modified, exact: true }).waitFor();
  flows++;
}

async function lockFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await byName(page, t('Skip', 'Überspringen')).click();
  await page.locator('.toolbar-lock').click();
  const lock = page.locator('.lock-card');
  const passphrase = lock.locator('input[type=password]');
  await passphrase.waitFor();
  assert.ok(await passphrase.evaluate(node => node === document.activeElement));
  assert.equal(await page.locator('.owner-nav, .app-header, .memory-row').count(), 0);
  await capture(page, locale, 'lock-passphrase');
  const menu = lock.locator('.menu-trigger');
  await menu.press('Enter');
  await page.getByRole('menuitem', { name: t('Open with Recovery Kit', 'Mit Wiederherstellungspaket öffnen'), exact: true }).press('Enter');
  const recovery = page.locator('.lock-card .lock-recovery');
  await recovery.waitFor();
  assert.equal(await recovery.locator('button.primary').isDisabled(), true);
  await capture(page, locale, 'lock-recovery');
  await page.keyboard.press('Escape');
  await recovery.waitFor({ state: 'detached' });
  assert.ok(await menu.evaluate(node => node === document.activeElement));
  flows++;
}

async function reviewFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await byName(page, t('Skip', 'Überspringen')).click();
  const review = page.locator('[data-owner-route="review"]');
  await review.click();
  await page.locator('.review-split').waitFor();
  await capture(page, locale, 'review-empty');
  const conflict = t('I eat fish now.', 'Ich esse jetzt Fisch.');
  for (const body of [t('I am vegetarian.', 'Ich esse vegetarisch.'), conflict, t('I like dark chocolate.', 'Ich mag dunkle Schokolade.'), t('I like dark chocolate', 'Ich mag dunkle Schokolade')]) {
    assert.equal((await command(page, { action: 'new-memory', body, kind: 'preferences', category: 'food', sensitive: false })).state, 'owner_ok');
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  const split = page.locator('.review-split');
  const choice = split.locator('.split-detail fieldset');
  await choice.waitFor();
  assert.equal(await choice.locator('input:checked').count(), 0);
  const keep = split.getByRole('button', { name: t('Keep Selected', 'Auswahl behalten'), exact: true });
  assert.equal(await keep.isDisabled(), true);
  await capture(page, locale, 'review-conflict');
  await page.setViewportSize({ width: 1280, height: 800 });
  await choice.getByRole('radio', { name: conflict, exact: true }).check();
  await keep.press('Enter');
  await page.locator('.status-banner .pill-remove').waitFor();
  await split.locator('.split-detail .tidy-suggestion').waitFor();
  await capture(page, locale, 'review-duplicate');
  await page.locator('.status-banner .pill-remove').press('Enter');
  assert.equal((await command(page, { action: 'memory-index' })).value.items.length, 4);
  const privateMemory = t('I have asthma.', 'Ich habe Asthma.');
  assert.equal((await command(page, { action: 'import-provider-export', provider: 'Claude',
    entries: [{ content: privateMemory, source: 'memory' }] })).state, 'owner_ok');
  assert.equal((await command(page, { action: 'memory-index' })).value.items.length, 4);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await split.locator('.memory-choice').filter({ hasText: /^Claude ·/u }).click();
  await byName(split.locator('.split-detail'), t('Review', 'Überprüfen')).click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('.import-sensitive > summary').press('Enter');
  const privateRow = sheet.locator('.import-private li').filter({ hasText: privateMemory });
  const save = byName(privateRow, t('Save Privately', 'Privat speichern'));
  await save.waitFor();
  assert.equal(await sheet.getByRole('button', { name: /Keep all|Alle behalten/u }).count(), 0);
  await capture(page, locale, 'review-private-import');
  await save.click();
  await sheet.getByRole('heading', { name: t('Saved privately', 'Privat gespeichert'), exact: true }).waitFor();
  assert.equal((await command(page, { action: 'memory-index' })).value.items.find(item => item.title === privateMemory)?.privateEntry, true);
  flows++;
}

async function activityFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await prepareDailyFixture(page, locale);
  await command(page, { action: 'new-memory', body: t('I prefer aisle seats', 'Ich bevorzuge einen Gangplatz'), sensitive: false });
  for (const site of ['chatgpt', 'claude']) {
    const ai = await context.newPage();
    await ai.goto(origin + fixturePaths[site].chat + '?memoryOff=1');
    await ai.bringToFront();
    await ai.locator('html > div[popover]').waitFor({ state: 'attached' });
    const editor = ai.getByRole('textbox', { name: 'Message' });
    await editor.pressSequentially(t('Plan a weekend in Lisbon', 'Plane ein Wochenende in Lissabon'));
    await byName(ai, t('Add', 'Hinzufügen')).press('Enter');
    await ai.getByRole('heading', { name: t('Added', 'Hinzugefügt'), exact: true }).waitFor();
    await ai.close();
  }
  await page.bringToFront();
  await page.locator('[data-owner-route="receipts"]').click();
  // The figure says what it counts, in the receipts' own word (journey loop 4 P2-18).
  await page.locator('.weekly-widget').getByText(/details? sent to|Angaben? an \d+ KIs? gesendet/u).waitFor();
  const inspector = page.locator('.activity-inspector');
  await inspector.locator('.receipt-card').waitFor();
  // No jargon on the receipt: the account code and the receipt's ID wait under More details.
  const receiptText = await inspector.locator('.receipt-card').innerText();
  assert.doesNotMatch(receiptText, /Account hint|Kontohinweis|Receipt code|Belegcode/u);
  await inspector.locator('.receipt-card summary').filter({ hasText: t('More details', 'Weitere Details') }).waitFor();
  assert.equal(await inspector.locator('.split-list .memory-choice').count(), 2);
  const active = inspector.locator('.split-list .memory-choice[aria-pressed="true"]');
  await page.emulateMedia({ colorScheme: 'dark' });
  await active.hover();
  await active.evaluate(row => Promise.allSettled(row.getAnimations().map(animation => animation.finished)));
  await checkDesktopDesign(page, 'Activity keeps its selected fill on hover');
  await capture(page, locale, 'activity-by-ai');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('radio', { name: t('By Memory', 'Nach Erinnerung'), exact: true }).check();
  const fact = inspector.locator('.split-list .memory-choice').filter({ hasText: t('I am vegetarian', 'Ich esse vegan') });
  await fact.click();
  await inspector.locator('.receipt-card').waitFor();
  assert.equal(await inspector.locator('.split-list .memory-choice').count(), 2);
  await capture(page, locale, 'activity-by-memory');
  flows++;
}

async function settingsFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await byName(page, t('Skip', 'Überspringen')).click();
  await page.locator('[data-owner-route="settings"]').click();
  await page.locator('[data-settings-link=backup]').waitFor();
  await capture(page, locale, 'settings-overview');
  for (const pane of ['suggestions', 'backup', 'providerMemory', 'unlockMethods', 'chatAccess', 'defaults', 'ais']) {
    await page.setViewportSize({ width: 1280, height: 800 });
    const row = page.locator(`[data-settings-link="${pane}"]`);
    if (await row.count()) await row.press('Enter');
    else await page.goto(base + '/owner.html#settings/' + pane);
    const content = page.locator(`[data-settings-pane="${pane}"]`);
    await content.locator('.grouped-list').first().waitFor();
    assert.equal(await page.locator('[data-owner-route="settings"]').getAttribute('aria-current'), 'page');
    await capture(page, locale, 'settings-' + pane);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('.owner-toolbar .detail-back').click();
    await page.locator('[data-settings-pane=overview]').waitFor();
  }
  flows++;
}

async function dialogFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await byName(page, t('Skip', 'Überspringen')).click();
  await page.locator('[data-owner-route="settings"]').click();
  const open = byName(page, t('Delete Everything', 'Alles löschen'));
  await open.click();
  const warning = page.getByRole('alertdialog');
  const cancel = byName(warning, t('Cancel', 'Abbrechen'));
  const commit = warning.locator('button.destructive-fill');
  assert.ok(await cancel.evaluate(node => node === document.activeElement));
  assert.equal(await warning.getByRole('button').count(), 2);
  await warning.locator('input[type=text]').fill(t('DELETE EVERYTHING', 'ALLES LÖSCHEN'));
  assert.equal(await commit.isDisabled(), true);
  await warning.locator('input[type=password]').fill('Not submitted');
  assert.equal(await commit.isEnabled(), true);
  await warning.locator('input[type=password]').clear();
  await capture(page, locale, 'settings-delete-alert');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('Escape');
  await warning.waitFor({ state: 'detached' });
  assert.ok(await open.evaluate(node => node === document.activeElement));
  await page.locator('[data-owner-route="your"]').click();
  const add = page.locator('.memory-add');
  await add.click();
  const sheet = page.locator('dialog.chat-sheet');
  await sheet.locator('textarea').fill(t('I prefer coffee', 'Ich trinke gern Kaffee'));
  await page.keyboard.press('Escape');
  const keep = byName(warning, t('Keep Writing', 'Weiterschreiben'));
  await keep.waitFor();
  assert.ok(await keep.evaluate(node => node === document.activeElement));
  await capture(page, locale, 'composer-discard-alert');
  await keep.press('Enter');
  assert.equal(await sheet.locator('textarea').inputValue(), t('I prefer coffee', 'Ich trinke gern Kaffee'));
  flows++;
}

async function importEdges(owner) {
  for (const [site, mode] of [['chatgpt', 'slow'], ['claude', 'occupied'], ['gemini', 'signed-out']]) {
    await owner.evaluate(() => localStorage.removeItem('bleib-import-checklist-v2'));
    await owner.goto(base + '/owner.html?fixture-edge=' + mode + '#bring');
    await owner.bringToFront();
    for (const name of brands) await owner.getByRole('checkbox', { name, exact: true }).setChecked(name === brands[places.indexOf(site)]);
    const label = byName(owner, 'Start');
    mockModes.set(site, mode);
    const existing = new Set(context.pages());
    const [first] = await Promise.all([context.waitForEvent('page'), label.click()]);

    let ai = first;
    if (mode === 'occupied') {
      ai = context.pages().find(page => page !== first && !existing.has(page)) ?? await context.waitForEvent('page', page => page !== first);
      assert.equal(await first.getByRole('textbox', { name: 'Message' }).innerText(), 'My unrelated draft');
    } else if (mode === 'signed-out') {
      await first.getByText('Sign in, and bleib will pick up from here.', { exact: true }).waitFor();
      await first.getByRole('link', { name: 'Sign in', exact: true }).click();
    }
    const editor = ai.getByRole('textbox', { name: 'Message' });
    await ai.getByText(/Press Send to ask|bleib wrote this for you/u).waitFor();
    assert.match(await editor.innerText(), /bleib-import/u);
    assert.equal(await ai.evaluate(() => window.events.some(event => /script-send|submit/u.test(event.type))), false);
    await ai.screenshot({ path: join(output, 'providers', `en-US-light-import-${mode}-${site}.png`) });
    const skip = byName(ai, 'Skip Tour');
    await skip.click();
    await skip.waitFor({ state: 'hidden' });
    await owner.getByRole('navigation').waitFor();
    await ai.close();
    if (ai !== first) await first.close();
    flows++;
  }
}

try {
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, env: buildEnv, stdio: 'inherit' });
  if (firefox) await firefoxTour();
  else for (const locale of process.argv.includes('en-US') ? ['en-US'] : process.argv.includes('de-DE') ? ['de-DE'] : ['en-US', 'de-DE']) {
    const ext = resolve(dir, `dist/${suite}-chrome`);
    if (stable) {
      branded = await brandedChrome(locale, 'light', !nativeClipboard);
      context = branded.context;
      await developerMode(context);
      extensionId = await branded.install(ext);
    } else context = await chromium.launchPersistentContext(join(profile, locale), { channel: 'chromium', ...(process.env.BLEIB_CHROMIUM && { executablePath: process.env.BLEIB_CHROMIUM }), headless: true, locale,
      reducedMotion: 'reduce', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
    context.setDefaultTimeout(10_000);
    await context.route(/^https?:\/\//, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await openOwner(locale);
    if (stable && process.env.BLEIB_DEV2_ONLY === '1') {
      await prepareDailyFixture(page, locale);
      await checkLearnedRule({ context, origin, locale, capture });
      await branded.close();
      branded = context = undefined;
      flows++;
      continue;
    }
    if (axOwner === '7') {
      flows++;
      await branded.close();
      branded = context = undefined;
      continue;
    }
    if (axOwner && ['1', '2', '3', '4', '5', '6', '15'].includes(axOwner)) {
      await ({ 1: ownerFrameFixture, 2: libraryFixture, 3: reviewFixture, 4: activityFixture, 5: settingsFixture, 6: lockFixture, 15: dialogFixture }[axOwner])(page, locale);
      await branded.close();
      branded = context = undefined;
      continue;
    }
    if (axDaily || ayRulesOnly || process.env.BLEIB_AY_DAILY === '1') {
      await startDailyFixture(page, locale);
      await branded.close();
      branded = context = undefined;
      continue;
    }
    await capture(page, locale, 'ap-provider-picker');
    const run = primary ? [primary] : places;
    for (const [index, site] of run.entries()) await provider(page, locale, site, index === 0);
    const result = await command(page, { action: 'memory-index' });
    assert.equal(result.state, 'owner_ok');
    assert.ok(result.value.items.length > 0);
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    if (process.env.BLEIB_AX_FIRST_SHARE === '1') await protectedConsent(page, locale, run[0]);
    else if (stable && !axOwner) {
      await compactSharing(page, locale);
      await dailyMoments(page, locale);
      await checkLearnedRule({ context, origin, locale, capture });
    }
    // A new file fixture starts without imported preferences so every question can be visited.
    if (!primary) {
      await skipImportedQuestions(page, locale);
      const latest = await command(page, { action: 'memory-index' });
      for (const entry of latest.value.items) await command(page, { action: 'delete', id: entry.id, version: entry.version });
      await page.goto(base + '/owner.html');
      await questions(page, locale);
      for (const site of places) await exportsGuide(page, locale, site);
    }
    if (stable && !axOwner && locale === 'en-US' && process.env.BLEIB_AX_FIRST_SHARE !== '1') await importEdges(page);
    if (branded) {
      assert.deepEqual(await extensionErrors(context, extensionId), [], 'chrome://extensions shows no Errors button after the tour');
      await branded.close();
      branded = undefined;
    }
    else await context.close();
    context = undefined;
    driver?.close();
  }
  if (moments.length) await writeFile(join(output, 'moment-timings.json'), JSON.stringify(moments, null, 2) + '\n');
  if (timings.length) {
    console.log(JSON.stringify({ browser: stable ? 'Chrome Stable' : 'Chromium', imports: timings }));
    await writeFile(join(output, 'import-timings.json'), JSON.stringify(timings, null, 2) + '\n');
  }
  console.log(`AP passed ${flows} onboarding workflows, ${scans} axe scans and ${desktopChecksPassed()} desktop design checks`);
} finally {
  if (branded) await branded.close();
  else await context?.close();
  driver?.close();
  server.closeAllConnections();
  await new Promise(done => server.close(done));
  await rm(temp, { recursive: true, force: true });
  if (stable) await rm(resolve(dir, 'dist', suite + '-chrome'), { recursive: true, force: true });
}
