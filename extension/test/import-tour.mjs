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
import { checkAYRules, checkAYTells, expectAYBadge, expectComposerAsk, expectSeparateChatOverlays, expectDockedTell } from './ay-chat.mjs';
import { checkLearnedRule } from './chrome-dev2.mjs';
import { checkAnswerShapes, checkPasteStep, checkReturnFocus, pasteAnswer, returnFrom } from './import-paste.mjs';
import { checkReveal, revealWords } from './import-reveal.mjs';
import { fixture, fixturePaths, memorySwitchLabels } from './fixtures.mjs';
import { checkDesktopDesign, desktopChecksPassed, desktopSizes } from './design-check.mjs';
import { brandedChrome, developerMode, extensionErrors } from './chrome-session.mjs';
import { launchFirefox } from './firefox.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';
import { chooseChatFeedback } from './first-import.mjs';
import { askFrame, pressFrameButton } from './private-ask-helpers.mjs';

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
async function waitFor(read, message, timeout = 10_000) {
  const expires = performance.now() + timeout;
  do { if (await read()) return; await delay(100); } while (performance.now() < expires);
  throw new Error(message);
}
const timings = [];
const moments = [];

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  const site = url.pathname.split('/')[1];
  if (!places.includes(site)) return response.end('Not found');
  const mode = mockModes.get(site);
  // A redesigned settings page whose switch bleib doesn't recognise (mode unknown-switch).
  const labels = mode === 'unknown-switch' ? ['Personalisierung (neu)'] : memorySwitchLabels[site];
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
  // The chat went somewhere bleib isn't (mode stall), for the 10 s message in the bleib window.
  if (mode === 'stall' && url.pathname === fixturePaths[site].chat) {
    response.writeHead(302, { Location: '/elsewhere' }).end();
    return;
  }
  // ChatGPT's temporary chat, marked as its page marks it today (mode temporary).
  if (mode === 'temporary') {
    mockModes.set(site, mode);
    view = normal.replace('</header>', '<button type="button" aria-label="Temporary chat" data-state="on">Temporary</button></header>');
  }
  if (mode === 'slow') view = normal.replace(/(<main[^>]*><h1>[^<]*<\/h1>)([\s\S]*?)(<script>)/u,
    '$1<template id="late-draft">$2</template><script>setTimeout(() => { const t = document.querySelector("#late-draft"); t.replaceWith(t.content); }, 350);</script>$3');
  const body = view.replace('</main>', `<script>
  const refresh = () => {
    document.getElementById('ap-settings')?.remove();
    if (!/settings|personalization-settings|saved-info/i.test(location.href)) return;
    const dialog = document.createElement(location.hash ? 'dialog' : 'section');
    dialog.id = 'ap-settings';
    dialog.setAttribute('aria-label', 'AI settings');
    if (location.hash) dialog.open = true;
    const control = document.createElement('button');
    const exportPage = location.href.toLowerCase().includes('datacontrols') || location.pathname.endsWith('/privacy');
    if (exportPage) {
      control.textContent = 'Export data';
      control.addEventListener('click', () => window.events.push({type:'export-click'}));
    } else for (const label of ${JSON.stringify(labels)}) {
      // Every memory switch the AI shows today (Claude's two, Gemini's two), each moving when clicked.
      const control = document.createElement('button');
      control.role = 'switch';
      control.setAttribute('aria-checked', 'true');
      control.textContent = label;
      control.setAttribute('aria-label', label);
      // A switch the page won't let go of, for bleib's honest fallback (mode stuck-switch).
      if (${JSON.stringify(mode)} === 'stuck-switch') control.setAttribute('data-fixture-stuck', '');
      else control.addEventListener('click', () => control.setAttribute('aria-checked', 'false'));
      dialog.append(control);
    }
    if (exportPage) dialog.append(control);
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
  chatgpt: t => ({ count: t('3 memories, 1 preference', '3 Erinnerungen, 1 Vorliebe'), privateRow: t('I have asthma.', 'Ich habe Asthma.'), groups: {
    preferences: [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')],
    memories: [t('I am vegetarian.', 'Ich esse vegetarisch.'), t('I have asthma.', 'Ich habe Asthma.')],
  } }),
  claude: t => ({ count: t('1 memory, 2 preferences · 2 already in your bleib', '1 Erinnerung, 2 Vorlieben · 2 schon in deinem bleib'), already: 2,
    known: [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'), t('I have asthma.', 'Ich habe Asthma.')], groups: {
    preferences: [t('I prefer long answers.', 'Ich bevorzuge lange Antworten.'), t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')],
    memories: [t('I have asthma.', 'Ich habe Asthma.')],
  } }),
  // Gemini's location setting is a place among the memories, saying where it came from (LOOPFIX 6 finding 25).
  gemini: t => ({ count: t('2 memories, 3 preferences · 2 already in your bleib', '2 Erinnerungen, 3 Vorlieben · 2 schon in deinem bleib'), already: 2,
    known: [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'), t('I have asthma.', 'Ich habe Asthma.')], groups: {
    preferences: [t('I prefer a casual tone in answers.', 'Ich bevorzuge einen lockeren Ton in Antworten.'), t('I prefer metric units.', 'Ich bevorzuge metrische Einheiten.'),
      t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.')],
    memories: [t('I am currently located in Freiburg, Germany.', 'Ich befinde mich derzeit in Freiburg.'), t('I have asthma.', 'Ich habe Asthma.')],
    asked: [t('I have asked about hiking routes in the Black Forest.', 'Ich habe nach Wanderwegen im Schwarzwald gefragt.')],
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
  await chooseOwnPassphrase(page);
  await page.getByLabel('Passphrase', { exact: true }).first().fill('Synthetic import fixture passphrase');
  await page.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill('Synthetic import fixture passphrase');
  const create = byName(page, t('Create Your bleib', 'Dein bleib erstellen'));
  if (axOwner === '7') await capture(page, locale, 'setup-passphrase');
  await create.click();
  // Bringing memories in is Setup Assistant's last page, in the same panel, before the wallet opens.
  await page.getByRole('region', { name: t('Bring your memories', 'Erinnerungen mitnehmen') }).waitFor();
  if (axOwner === '7') await capture(page, locale, 'setup-ready');
  if (axOwner !== '7') await chooseChatFeedback(page, 'full');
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
  await capture(ai, locale, 'ap-first-added', '.chat-tells > .chat-card', 'providers');
}

async function protectedConsent(owner, locale, site) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  const statement = t('I have asthma.', 'Ich habe Asthma.');
  const written = await command(owner, { action: 'new-memory', body: statement, kind: 'health', sensitive: true });
  assert.equal(written.state, 'owner_ok');
  const ai = await context.newPage();
  await ai.goto(origin + fixturePaths[site].chat);
  await ai.getByRole('textbox', { name: 'Message' }).focus();
  // The fill window, as the popup's "Use from bleib in this chat" opens it; Search Your bleib searches in place (finding 27).
  const [panel] = await Promise.all([context.waitForEvent('page'), context.serviceWorkers()[0].evaluate(async href => {
    const tab = (await chrome.tabs.query({})).find(item => item.url === href);
    return chrome.tabs.sendMessage(tab.id, { action: 'manual-fill', href }, { frameId: 0 });
  }, ai.url())]);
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

// What the AI answers to bleib's prompt, as the page shows it: a new reply turn whose code block streams in, then stops.
async function answerInPage(ai, text) {
  await ai.evaluate(value => window.fixtureReply(value), text);
}

const answerFor = (site, de, first) => {
  const t = (en, german) => de ? german : en;
  return {
    format: 'bleib-import', version: 1, source: site, language: de ? 'de' : 'en',
    about: [], preferences: [
      t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'),
      ...(site === 'gemini' ? [t('I prefer a casual tone in answers.', 'Ich bevorzuge einen lockeren Ton in Antworten.')] : []),
    ],
    memories: first ? [t('I am vegetarian.', 'Ich esse vegetarisch.'), t('I have asthma.', 'Ich habe Asthma.')] :
      site === 'gemini' ? [t('I prefer metric units.', 'Ich bevorzuge metrische Einheiten.'), t('I have asthma.', 'Ich habe Asthma.'),
        t('I am currently located in Freiburg, Germany.', 'Ich befinde mich derzeit in Freiburg.'),
        // A past question waits unticked in its own group (LOOPFIX 6 finding 8).
        t('I have asked about hiking routes in the Black Forest.', 'Ich habe nach Wanderwegen im Schwarzwald gefragt.')] :
      [t('I prefer long answers.', 'Ich bevorzuge lange Antworten.'), t('I have asthma.', 'Ich habe Asthma.')],
  };
};

// A prompt on the AI's page (decision 17; findings 4, 5, 24): a title and one line, each whole on a single line, at most one
// button, and clear of the AI's top bar (the fixture's heading strip) and its composer.
async function checkTourCard(ai, site) {
  const card = ai.locator('aside > .tour-card');
  const shape = await card.evaluate(node => {
    const box = node.getBoundingClientRect();
    const overlaps = other => Boolean(other) && box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top;
    const top = document.querySelector('.conversation > h1')?.getBoundingClientRect();
    const composer = document.querySelector('.composer-dock')?.getBoundingClientRect();
    const texts = [...new Set(node.querySelectorAll('.chat-title-text, .chat-ask-sub, .chat-ask-info *, p, ol, ul, .status'))]
      .filter(item => item.checkVisibility() && item.textContent.trim());
    // The text's own box, not scrollWidth, which rounds a line sized to its words up past its box.
    const single = item => {
      const range = document.createRange();
      range.selectNodeContents(item);
      const box = item.getBoundingClientRect();
      return box.height < parseFloat(getComputedStyle(item).fontSize) * 2 && range.getBoundingClientRect().width <= box.width + 0.5;
    };
    const detail = texts.map(item => {
      const range = document.createRange();
      range.selectNodeContents(item);
      const box = item.getBoundingClientRect();
      return { text: item.textContent, single: single(item), box: [Math.round(box.width * 10) / 10, Math.round(box.height * 10) / 10],
        text_width: Math.round(range.getBoundingClientRect().width * 10) / 10, font: getComputedStyle(item).fontSize };
    });
    return { title: node.querySelector('.chat-title-text')?.textContent ?? '', line: node.querySelector('.chat-ask-sub')?.textContent ?? '',
      lines: texts.length, whole: texts.every(single), detail, viewport: [innerWidth, innerHeight], card: Math.round(box.width), buttons: [...node.querySelectorAll('button')].filter(button => button.checkVisibility()).length,
      top: overlaps(top), composer: overlaps(composer) };
  });
  assert.ok(shape.title && shape.line, `${site}: the prompt is not a title and a line: ${JSON.stringify(shape)}`);
  assert.equal(shape.lines, 2, `${site}: the prompt says more than two lines: ${JSON.stringify(shape)}`);
  assert.ok(shape.whole, `${site}: a line of the prompt wraps or is cut off: ${JSON.stringify(shape)}`);
  assert.ok(shape.buttons <= 1, `${site}: the prompt has ${shape.buttons} buttons`);
  assert.equal(shape.top, false, `${site}: the prompt covers the AI’s top bar`);
  assert.equal(shape.composer, false, `${site}: the prompt covers the composer`);
}

const scriptSends = ai => ai.evaluate(() => window.events.filter(event => event.type === 'script-send').length);

// The run (LOOPFIX 6, findings 1–6, 9–11, 24): Continue asks every AI, bleib sends each prompt itself and reads each
// answer, and only then the reveals follow in the bleib window, each Switch Off confirmed there, then the summary that
// waits, then practice in the last AI. The person's own Claude tab is used and given back; no second tab is left.
async function importRun(page, locale) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const run = primary ? [primary] : places;
  const names = run.map(site => brands[places.indexOf(site)]);
  const ownClaude = origin + '/claude/chat/own-conversation';
  const own = { claude: run.includes('claude') ? await context.newPage() : undefined };
  if (own.claude) await own.claude.goto(ownClaude);
  await page.bringToFront();
  // Finding 1: before Continue each tile shows its account line and nothing says it is reading.
  const setup = page.getByRole('region', { name: t('Bring your memories', 'Erinnerungen mitnehmen') });
  await setup.locator('.import-account').first().waitFor({ state: 'attached' });
  assert.equal(await setup.getByText(/Reading|Wird gelesen|Waiting|Wartet/u).count(), 0, 'Bring your memories shows progress before Continue');
  for (const name of brands) {
    const box = page.getByRole('checkbox', { name, exact: true });
    assert.equal(await box.isChecked(), true);
    await box.setChecked(names.includes(name));
  }
  await capture(page, locale, 'ap-chat-access');
  const clicks = { bringIn: 0 };
  const started = performance.now();
  const tabs = {};
  const firstTab = run[0] === 'claude' && own.claude ? undefined : context.waitForEvent('page');
  await byName(page, t('Continue', 'Weiter')).click();
  clicks.bringIn++;
  tabs[run[0]] = firstTab ? await firstTab : own.claude;
  // Finding 6: while bleib asks, the bleib tab shows the run's progress, not the empty library.
  const progress = page.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen'), exact: true });
  await progress.waitFor({ timeout: 15_000 });
  const row = (sheet, name) => sheet.locator('.import-checklist-row').filter({ hasText: name });
  if (names.length > 1) await row(progress, names.at(-1)).getByText(t('Waiting', 'Wartet'), { exact: true }).waitFor();
  for (const [index, site] of run.entries()) {
    const provider = names[index];
    const ai = tabs[site];
    await ai.waitForURL(origin + fixturePaths[site].chat, { timeout: 15_000 });
    if (index === 0) {
      // The bleib tab by its own id: Chromium hides extension tabs' addresses from tabs.query.
      const ownerTab = await page.evaluate(async () => (await chrome.tabs.getCurrent()).id);
      const adjacent = await context.serviceWorkers()[0].evaluate(async ({ ownerTab, aiUrl }) => {
        const all = await chrome.tabs.query({});
        const owner = all.find(tab => tab.id === ownerTab);
        const next = all.find(tab => tab.url === aiUrl);
        return Boolean(owner && next && next.active && owner.windowId === next.windowId && next.index === owner.index + 1) ||
          JSON.stringify(all.map(({ url, index, active, windowId }) => ({ url, index, active, windowId })));
      }, { ownerTab, aiUrl: ai.url() });
      assert.equal(adjacent, true, site + ' opens in an adjacent front tab: ' + adjacent);
    }
    // Finding 3: bleib sends its question itself, once, at a person's pace, and the person never presses Send.
    const card = ai.locator('aside > .tour-card');
    await waitFor(async () => await scriptSends(ai) === 1, `bleib did not send the prompt in ${site}`, 10_000);
    const sent = await ai.evaluate(() => window.events.filter(event => event.type === 'input' && event.value).at(-1)?.value ?? '');
    assert.match(sent, /bleib-import/u, `${site}: bleib sent something other than its prompt`);
    assert.match(sent, de ? /Ausnahmen/u : /exceptions/u, `${site}: the prompt preserves exceptions`);
    const example = JSON.parse(sent.slice(sent.indexOf('{')));
    assert.equal(example.version, 2, `${site}: the prompt asks for v2`);
    assert.deepEqual(example.memories, [{
      text: t('I have asthma.', 'Ich habe Asthma.'), hints: ['breathing', 'Atmung'],
      source: 'told', since: '2024', sensitive: 'health',
    }]);
    assert.equal(await ai.evaluate(() => window.events.some(event => event.type === 'user-send')), false);
    await card.waitFor({ state: 'detached' });
    timings.push({ locale, site, readyMs: Math.round(performance.now() - started), sendsByPerson: 0 });
    // The next AI opens in its own tab: the person's open one, or a new one bleib gives back at the end.
    const following = run[index + 1];
    const nextTab = following && !(following === 'claude' && own.claude) ? context.waitForEvent('page') : undefined;
    const before = performance.now();
    if (index === 0 && !primary) {
      // The first AI answers in prose: bleib can't read it, says so in one line, and goes on; the bleib window asks for
      // it to be pasted when its reveal comes (the paste step stays the way in).
      await answerInPage(ai, t('Here is what I remember: you like short answers.', 'Das weiß ich: Du magst kurze Antworten.'));
    } else {
      await answerInPage(ai, JSON.stringify(answerFor(site, de, index === 0)));
      // Finding 24: the card flips to where the answer went, never "Reading…" while the run is elsewhere.
      moments.push({ locale, site, moment: 'answer read from the page', ms: Math.round(performance.now() - before) });
    }
    if (following) tabs[following] = nextTab ? await nextTab : own.claude;
    if (index === 0 && names.length > 1) {
      // The run lives in storage, not the tab: a second bleib window shows the same progress.
      const fresh = await context.newPage();
      await fresh.goto(base + '/owner.html#import-run');
      const sheet = fresh.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen'), exact: true });
      await row(sheet, names[0]).getByText(primary ? t('1 found', '1 gefunden') : t('Paste the answer in bleib', 'Antwort in bleib einfügen'), { exact: true }).waitFor();
      await row(sheet, names.at(-1)).getByText(t('Waiting', 'Wartet'), { exact: true }).waitFor();
      const active = sheet.getByText(t(/^(?:Reading…|Opening…|Waiting for Send)$/u, /^(?:Wird gelesen …|Wird geöffnet …|Wartet auf Senden)$/u));
      await active.waitFor();
      assert.equal(await active.count(), 1, 'only the AI bleib is asking says so');
      await capture(fresh, locale, 'ap-run-progress');
      await fresh.close();
    }
  }
  // Finding 24: the person's own Claude tab was used, and no second Claude tab was opened.
  if (own.claude) assert.equal(context.pages().filter(item => item.url().startsWith(origin + '/claude/')).length, 1, 'the run left a second Claude tab');
  for (const [index, site] of run.entries()) await revealStep(page, locale, site, names[index], index === 0, tabs[site], clicks);
  await importSummary(page, locale, run, names, tabs, own, ownClaude, clicks);
}

// One reveal of the run, in the bleib window, in the order the AIs were asked.
async function revealStep(page, locale, site, provider, first, ai, clicks) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const answer = answerFor(site, de, first);
  const unreadable = t('I read https://news.example.com every morning.', 'Ich lese jeden Morgen https://zeitung.example.');
  const fixedLine = t('I read the news every morning.', 'Ich lese jeden Morgen Zeitung.');
  const words = revealWords(locale, provider);
  if (first && !primary) {
    // The answer bleib couldn't read: the paste step, with every shape it reads (loop 2 P0-1, P1-1).
    await context.grantPermissions(['clipboard-write']);
    await page.bringToFront();
    await checkPasteStep(page, { locale, provider, capture: (...args) => capture(...args), site });
    await checkReturnFocus(page, ai, { locale, provider });
    await checkAnswerShapes(page, { locale, provider, capture: (...args) => capture(...args), site });
    await pasteAnswer(page, { locale, provider }, JSON.stringify({ ...answer, memories: [...answer.memories, unreadable] }));
  }
  const sheet = page.getByRole('dialog', { name: words.title, exact: true });
  await sheet.waitFor({ timeout: 15_000 });
  assert.equal(await sheet.getByRole('button', { name: t('Close', 'Schließen'), exact: true }).count(), 0);
  if (first) {
    const vegetarian = sheet.locator('.import-reveal-row').filter({ hasText: t('I am vegetarian.', 'Ich esse vegetarisch.') });
    assert.equal(await vegetarian.locator('.pill').first().innerText(), t('Food', 'Essen'));
    assert.equal(await sheet.getByRole('checkbox', { name: t('I have asthma.', 'Ich habe Asthma.'), exact: true }).isChecked(), true);
    assert.equal(await sheet.getByRole('checkbox', { name: answer.preferences[0], exact: true }).isChecked(), true);
    if (!primary) {
      // A line bleib couldn't read waits behind Show Unread Line. Fixing it adds it to the staged selection.
      assert.equal(await sheet.locator('.sheet-note').textContent(), words.pending);
      const before = Number(await sheet.locator('.reveal-figure').textContent());
      await byName(sheet, t('Show Unread Line', 'Ungelesene Zeile anzeigen')).click();
      await sheet.locator('.import-unread-rows textarea').fill(fixedLine);
      assert.equal(await sheet.getByRole('checkbox', { name: t(`Add “${fixedLine}”`, `„${fixedLine}“ hinzufügen`), exact: true }).isChecked(), true);
      assert.equal(Number(await sheet.locator('.reveal-figure').textContent()), before + 1, 'fixing a line updates the hero figure');
      await byName(sheet, t('Hide Unread Line', 'Ungelesene Zeile ausblenden')).click();
      await byName(sheet, words.primary).focus();
    }
  } else {
    assert.equal(await sheet.getByRole('checkbox', { name: t('I have asthma.', 'Ich habe Asthma.'), exact: true }).count(), 0, 'what bleib has is not ticked again');
    if (site === 'gemini') {
      // The past question is listed, unticked, under one line saying why, and isn't counted (finding 8).
      const asked = t('I have asked about hiking routes in the Black Forest.', 'Ich habe nach Wanderwegen im Schwarzwald gefragt.');
      assert.equal(await sheet.getByRole('checkbox', { name: asked, exact: true }).isChecked(), false, 'a past question came in ticked');
      assert.equal(await sheet.locator('.import-reveal-row').filter({ hasText: asked }).locator('.pill').count(), 0, 'a past question carries a category chip');
      assert.match(await sheet.locator('.grouped-list:has(.group-footer)').last().locator('.group-footer').innerText(),
        de ? /^Frühere Fragen, als Kontext selten nützlich\./u : /^Past questions, rarely useful as context\./u);
    }
    if (site === 'claude') {
      const conflict = sheet.getByRole('combobox', { name: t(`Choose for “${answer.memories[0]}”`, `Auswahl für „${answer.memories[0]}“`), exact: true });
      assert.equal(await conflict.inputValue(), 'keep');
    }
  }
  const expected = revealExpected[site](t);
  await checkReveal(page, ai, { locale, provider, ...expected });
  if (site === 'gemini') {
    const place = sheet.locator('.import-reveal-row').filter({ hasText: expected.groups.memories[0] }).locator('..');
    assert.equal((await place.locator('.pill').first().innerText()).trim(), t('Places', 'Orte'), 'the location setting’s chip is not Places');
    await place.getByText(t('From Gemini’s location setting', 'Aus der Standorteinstellung von Gemini'), { exact: true }).waitFor();
  }
  await capture(page, locale, 'ap-reveal-' + site);
  const titles = async () => (await command(page, { action: 'memory-index' })).value.items.map(item => item.title);
  const waiting = await titles();
  for (const items of Object.values(expected.groups)) for (const item of items) {
    if (!(expected.known ?? []).includes(item)) assert.ok(!waiting.includes(item), `the reveal saved "${item}" before the person chose`);
  }
  // Gemini in English saves without switching off Memory. Escape in German skips Claude's unsaved review.
  const later = !primary && (de ? site === 'claude' : site === 'gemini');
  clicks.bringIn++;
  if (later) {
    if (de) await page.keyboard.press('Escape');
    else await byName(sheet, words.notNow).click();
    await sheet.waitFor({ state: 'detached' });
    assert.equal((await memoryChoices(page))[site], de ? undefined : 'later', 'The AI’s Memory setting was left alone');
    assert.doesNotMatch(ai.url(), /settings|personalization|saved-info/iu, 'Leaving Memory on never opens the AI’s settings');
    const kept = await titles();
    if (de) assert.deepEqual(kept, waiting, 'Escape leaves the wallet as it was');
    else for (const [group, items] of Object.entries(expected.groups)) for (const item of items) {
      assert.equal(kept.includes(item), group !== 'asked', `Leave Memory On respects the selection for “${item}”`);
    }
    flows++;
    return;
  }
  // In German, ChatGPT's switch won't move: bleib says so in the sheet, and the guide in ChatGPT points at it instead.
  const stuck = !primary && de && site === 'chatgpt';
  if (stuck) mockModes.set(site, 'stuck-switch');
  // German Gemini's settings changed so bleib can't find the switch: the AI's page asks the person to switch it off there
  // and choose Done (J39 review), as nothing else on that page would say bleib didn't.
  const unseen = !primary && de && site === 'gemini';
  if (unseen) mockModes.set(site, 'unknown-switch');
  await byName(sheet, words.primary).click();
  if (first) await waitFor(async () => (await titles()).includes(fixedLine) || primary, 'the primary saved the fixed line with the answer');
  // Findings 10, 24: bleib switches the memory off on that AI's settings page, brought to the front, and the sheet says so.
  await sheet.getByText(t(`Switching off ${provider}’s memory…`, `bleib schaltet das Gedächtnis von ${provider} aus …`), { exact: true })
    .or(sheet.locator('.setup-success')).first().waitFor();
  if (stuck) {
    await sheet.getByText(t(`bleib couldn’t switch off ${provider}’s memory. Finish it in ${provider}.`, `bleib konnte das Gedächtnis von ${provider} nicht ausschalten. Mach es in ${provider} fertig.`), { exact: true }).waitFor({ timeout: 15_000 });
    const guide = ai.locator('aside > .chat-card');
    // Never a guess (founder, 30 Nov): the guide points at the switch for the person's own tap.
    await guide.getByText(t('Switch it off here.', 'Schalte es hier aus.'), { exact: true }).waitFor({ timeout: 10_000 });
    await checkTourCard(ai, site);
    assert.equal(await byName(guide, t('Not Now', 'Nicht jetzt')).count(), 0);
    assert.equal(await byName(sheet, words.notNow).isEnabled(), true);
    await capture(ai, locale, 'ap-highlight-' + site, 'aside > .chat-card', 'providers');
    mockModes.delete(site);
    // The person switches it off themselves; bleib sees it and carries the run on.
    await ai.getByRole('switch').evaluateAll(nodes => nodes.forEach(node => node.setAttribute('aria-checked', 'false')));
    flows++;
    return;
  }
  if (unseen) {
    await sheet.getByText(t(`bleib couldn’t switch off ${provider}’s memory. Finish it in ${provider}.`, `bleib konnte das Gedächtnis von ${provider} nicht ausschalten. Mach es in ${provider} fertig.`), { exact: true }).waitFor({ timeout: 20_000 });
    const guide = ai.locator('aside > .tour-card');
    await guide.getByText(t('Switch it off here, then choose Done.', 'Schalte es hier aus und wähle dann Fertig.'), { exact: true }).waitFor({ timeout: 15_000 });
    await checkTourCard(ai, site);
    await capture(ai, locale, 'ap-unseen-switch-' + site, 'aside > .chat-card', 'providers');
    mockModes.delete(site);
    await byName(guide, t('Done', 'Fertig')).click();
    await waitFor(async () => (await memoryChoices(page))[site] === 'done', `${site}: Done did not carry the run on`, 10_000);
    flows++;
    return;
  }
  const off = sheet.locator('.setup-success').filter({ hasText: t(`${provider}’s memory is off.`, `Das Gedächtnis von ${provider} ist aus.`) });
  await off.waitFor({ timeout: 15_000 });
  // Read at once: the run moves on 1.2 s after saying so, and practice then takes the last AI's tab back to a chat.
  assert.deepEqual(await ai.getByRole('switch').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-checked'))),
    memorySwitchLabels[site].map(() => 'false'), `bleib switched off every ${provider} memory switch`);
  assert.equal(await off.locator('.tick').count(), 1);
  await capture(page, locale, 'ap-off-' + site);
  if (site === 'claude') {
    // Finding 20: Claude asked "Turn off memory"; bleib chose Pause memory, never Reset memory.
    assert.deepEqual(await ai.evaluate(() => window.events.filter(event => event.type.startsWith('claude-memory-')).map(event => event.type)), ['claude-memory-pause']);
  }
  assert.equal((await memoryChoices(page))[site], 'off');
  flows++;
}

// The summary waits (finding 24); practice follows in the last AI (finding 9), with a task from the person's own
// memories that bleib can add to (finding 11); then the person's tabs are as they were.
async function importSummary(page, locale, run, names, tabs, own, ownClaude, clicks) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const summary = page.getByRole('dialog', { name: t('Bring your memories', 'Erinnerungen mitnehmen'), exact: true });
  await summary.getByText(t('Your memories are in your bleib.', 'Deine Erinnerungen sind in deinem bleib.'), { exact: true }).waitFor({ timeout: 15_000 });
  const row = name => summary.locator('.import-checklist-row').filter({ hasText: name });
  for (const [index, site] of run.entries()) {
    const switched = primary || !(de ? site === 'claude' : site === 'gemini');
    if (switched) await row(names[index]).getByText(new RegExp(t(`(?:kept|Nothing new) · ${names[index]}’s memory is off$`, `(?:behalten|Nichts Neues) · Das Gedächtnis von ${names[index]} ist aus$`), 'u')).waitFor();
    else if (de) await row(names[index]).getByText('Nicht genutzt', { exact: true }).waitFor();
    else await row(names[index]).getByRole('button', { name: revealWords(locale, names[index]).primary, exact: true }).waitFor();
  }
  await capture(page, locale, 'ap-summary');
  await delay(3500);
  assert.equal(await summary.isVisible(), true, 'the summary is a sheet that waits');
  const last = run.at(-1);
  const tryIt = byName(summary, t(`Try It in ${names.at(-1)}`, `In ${names.at(-1)} ausprobieren`));
  await tryIt.click();
  const ai = tabs[last];
  await ai.bringToFront();
  const composer = ai.getByRole('textbox', { name: 'Message' });
  await byName(ai, t('Add', 'Hinzufügen')).waitFor({ timeout: 15_000 });
  // The practice task comes from what the person kept: they are vegetarian, so bleib has something to add for dinner.
  assert.match(await composer.textContent(), /What should I cook tonight|Was soll ich heute Abend kochen/u);
  await capture(ai, locale, 'ap-try-' + last, 'aside > .chat-card', 'providers');
  await firstAdd(page, ai, locale);
  // Practice is done: the tabs bleib opened are closed, and the person's own Claude tab is back where it was.
  await waitFor(() => ai.isClosed() || !ai.url().startsWith(origin + fixturePaths[last].chat), 'the practice tab was not given back', 15_000);
  for (const site of run) if (tabs[site] !== own.claude) await waitFor(() => tabs[site].isClosed(), `bleib left its ${site} tab open`, 10_000);
  if (own.claude) {
    await own.claude.waitForURL(ownClaude, { timeout: 10_000 });
    assert.equal(context.pages().filter(item => item.url().startsWith(origin)).length, 1, 'the run left AI tabs behind');
    await own.claude.close();
  }
  await page.bringToFront();
  await byName(summary, t('Done', 'Fertig')).click();
  clicks.bringIn++;
  await summary.waitFor({ state: 'detached' });
  timings.push({ locale, clicksToBringIn: clicks.bringIn, ais: run.length });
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
  // A redraw for a save made in another tab can land while the route opens this sheet and take it away again; the
  // route opens it once more (seen once in a full two-locale run).
  if (!await open.isVisible()) {
    console.warn(`export sheet for ${site} was redrawn away; opening it again`);
    await page.evaluate(site => { history.replaceState(null, '', 'owner.html'); location.hash = 'export-' + site; }, site);
    await open.waitFor();
  }
  const opened = context.waitForEvent('page', { timeout: 15_000 }).then(page => page, error => error);
  await open.click();
  const settings = await opened;
  if (settings instanceof Error) throw new Error(`Open Export Settings opened no ${site} tab: ${await sheet.innerText().catch(() => '')} | ${context.pages().map(item => item.url()).join(', ')}`, { cause: settings });
  if (site !== 'gemini') {
    await settings.locator('.guide-outline:visible').waitFor();
    await settings.getByText(t('Choose Export Data.', 'Wähle „Daten exportieren“.'), { exact: true }).waitFor();
    await checkTourCard(settings, site);
    await capture(settings, locale, 'ap-export-action-' + site, 'aside > .chat-card', 'providers');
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
    await reveal.locator('.sheet-description-row > p').filter({ hasText: t('memory', 'Erinnerung') }).waitFor();
    assert.equal(await reveal.locator('.reveal-figure').textContent(), '1');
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
    assert.equal(await reveal.locator('.sheet-description-row > p').textContent(), t('memory · already in your bleib', 'Erinnerung · schon in deinem bleib'));
    assert.equal(await reveal.locator('.sheet-description-row > p').getAttribute('aria-label'), t('1 memory · 1 already in your bleib', '1 Erinnerung · 1 schon in deinem bleib'));
    assert.deepEqual(await reveal.locator('.sheet-actions > *').allTextContents(), [words.notNow, words.primary]);
    await capture(page, locale, 'ap-export-imported-' + site);
    await byName(reveal, words.notNow).click();
    await reveal.waitFor({ state: 'detached' });
  }
  await settings.close();
  flows++;
}

// Import ends calmly: no Protect sheet on top (journey loop 4 P2-9, the library's own tip offers it later), no questionnaire.
async function skipImportedQuestions(page, locale) {
  const t = (en, de) => locale === 'de-DE' ? de : en;
  await page.getByRole('navigation').waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.getByRole('dialog', { name: t('Protect your bleib', 'Dein bleib schützen') }).count(), 0, 'no Protect sheet right after the import');
  // The pin sheet may follow the import where bleib isn't pinned; its Not Now leaves it.
  const pin = page.getByRole('dialog').filter({ hasText: t('Pin bleib', 'Pinne bleib') });
  if (await pin.count()) {
    await capture(page, locale, 'ap-pin');
    await byName(pin, t('Not Now', 'Nicht jetzt')).click();
  }
  assert.equal(await page.getByRole('heading', { name: t('Food', 'Essen'), exact: true }).count(), 0);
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
      // A tab the run closes (bleib gives its tabs back at the end) can vanish between the list and the switch.
      if (!await driver.call('WebDriver:SwitchToWindow', { handle }).then(() => true, () => false)) continue;
      const address = await driver.call('WebDriver:GetCurrentURL').catch(error => {
        if (/Browsing context has been discarded/u.test(error.message)) return undefined;
        throw error;
      });
      if (!address) continue;
      const url = new URL(address.value);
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
  await firefoxStatus(result => result.provider === 'run');
  const find = async site => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const ai = context.pages().find(page => page.url() === origin + fixturePaths[site].chat);
      if (ai) return ai;
      await delay(100);
    }
    throw new Error('Opened no normal ' + site + ' chat. Visible URLs: ' + context.pages().map(page => page.url()).filter(url => !url.startsWith('moz-extension:')).join(', '));
  };
  const tabs = {};
  // Marionette drops a connection that stays quiet for 8 s, so the driver is touched between the page steps.
  const touch = () => driver.call('WebDriver:GetWindowHandles');
  for (const site of places) {
    const ai = tabs[site] = await find(site);
    await touch();
    await ai.bringToFront();
    // bleib sends its prompt itself, once (finding 3), and reads the answer from the page.
    await waitFor(async () => await scriptSends(ai) === 1, 'bleib did not send its prompt in Firefox ' + site, 6000);
    await touch();
    const report = await new AxeBuilder({ page: ai }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(report.violations.map(item => item.id), []);
    scans++;
    await touch();
    await answerInPage(ai, JSON.stringify(answerFor(site, false, site === 'chatgpt')));
    flows++;
  }
  // Each reveal's Switch Off runs in its AI's tab, brought to the front (the fixture waits for each verified off); the tabs bleib
  // opened close once the run is over, all but the last AI's, where practice waits.
  await firefoxStatus(result => (result.completed ?? 0) >= 3);
  for (const site of ['chatgpt', 'claude']) await waitFor(() => tabs[site].isClosed(), 'bleib left its Firefox ' + site + ' tab open', 6000);
  // Practice in the last AI, with the task the bleib window chose.
  await firefoxStatus(result => result.practice === true);
  const ai = tabs.gemini;
  await ai.bringToFront();
  await byName(ai, 'Add').click({ timeout: 6000 });
  await touch();
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  assert.match(await ai.getByRole('textbox', { name: 'Message' }).textContent(), /^About me:.*\n?What should I cook tonight\?/su);
  await byName(ai, 'Continue').click({ timeout: 1500 }).catch(() => {});
  await firefoxStatus(result => result.tourComplete === true);
}

async function compactSharing(owner, locale) {
  const de = locale === 'de-DE';
  await owner.getByRole('navigation').getByRole('link', { name: de ? 'Dein bleib' : 'Your bleib', exact: true }).click();
  const memory = owner.locator('.memory-choice').filter({ hasText: de ? 'Ich esse vegetarisch.' : 'I am vegetarian.' });
  await memory.click();
  // Passwords' model: the detail reads as text until Edit, where each AI's choice is a pop-up applied with Done.
  const shared = owner.locator('.memory-detail-content .grouped-list').filter({ hasText: de ? 'Teilen' : 'Sharing' });
  await shared.waitFor();
  assert.equal(await shared.locator('button, input').count(), 0);
  await owner.locator('.memory-detail-toolbar').getByRole('button', { name: de ? 'Bearbeiten' : 'Edit', exact: true }).click();
  // Edit is a sheet over the window (macOS 27), opened from the read view's Edit.
  const editor = owner.getByRole('dialog', { name: de ? 'Erinnerung bearbeiten' : 'Edit memory', exact: true });
  // The AI bleib has added to so far: practice ran in the last AI of the run.
  const practised = brands[places.indexOf(primary ?? places.at(-1))];
  const chooser = editor.getByRole('button', {
    name: de ? `${practised}, Vorschlagen` : `${practised}, Suggest`, exact: true,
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
  assert.equal(await owner.getByRole('menuitemradio', { name: de ? 'Vorschlagen' : 'Suggest' }).getAttribute('aria-checked'), 'true');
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
  await ai.getByRole('heading', { name: t('Replaced in this draft.', 'In diesem Entwurf ersetzt.'), exact: true }).waitFor();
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
    // The Added tell takes the ask's place above the composer (real-site finding 23).
    await expectDockedTell(ai, '.chat-tells > .chat-card');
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
      assert.equal(await byName(ai,t('View Receipt','Beleg ansehen')).count(),0);
      assert.equal(await ai.locator('.receipt-popover').count(),0);
      const stored=(await command(owner,{action:'receipts',offset:0})).value.items[0];
      assert.equal(stored.insertion,'unsent');
      assert.equal(stored.content,(await editor.innerText()).split('\n')[0]);
      // Activity remains the owner route for the exact committed receipt.
      const activity=await context.newPage();
      await activity.goto(new URL('#receipt/'+stored.receipt_id,owner.url()).href);
      await activity.emulateMedia({ colorScheme: color });
      await activity.setViewportSize({ width, height });
      await activity.locator('.receipt-card').waitFor();
      assert.equal(await activity.locator('.receipt-card').count(), 1);
      await activity.getByText(t('Added to a draft · not sent','Zu einem Entwurf hinzugefügt · nicht gesendet'),{exact:true}).waitFor();
      const exact=activity.locator('.receipt-disclosure').filter({has:activity.locator('.receipt-exact')});
      await exact.locator('summary').click();
      assert.equal(await exact.locator('.receipt-exact').textContent(),stored.content);
      const receiptAudit=await new AxeBuilder({page:activity}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
      assert.deepEqual(receiptAudit.violations.map(item=>item.id),[]);
      scans++;
      await activity.screenshot({ path: join(output, 'moments', id + '-activity.png') });
      await activity.close();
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
    const undoSave = async note => {
      const popup = await context.newPage();
      try {
        await popup.goto(base + '/popup.html');
        const undo = popup.getByRole('button', { name: `${t('Undo', 'Rückgängig')}: ${note}`, exact: true });
        await undo.waitFor();
        assert.equal(await ai.locator('.chat-saved').count(), 0);
        await popup.screenshot({ path: join(output, 'moments', id + '-recent-save.png') });
        // The popup's Recently Saved is where a save is taken back now, so it is scanned as the chat's tell was.
        const recent = await new AxeBuilder({ page: popup }).include('.recent-chat-saves').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        assert.deepEqual(recent.violations.map(item => item.id), [], `Recently Saved (${id})`);
        scans++;
        await undo.click();
        await undo.waitFor({ state: 'detached' });
      } finally { await popup.close(); }
    };
    await undoSave(saved);
    if (axDaily === '11' || !axDaily && width === 1280) {
      const note = t('I have diabetes.', 'Ich habe Diabetes.');
      const contains = async () => (await command(owner, { action: 'memory-index' })).value.items.some(item => item.title === note);
      await editor.press('ControlOrMeta+a');
      await editor.press('Backspace');
      await editor.pressSequentially(note);
      await ai.locator('#provider-send').click();
      const offer = ai.locator('.save-offer');
      await offer.waitFor();
      const saveFrame = await askFrame(ai);
      // The fact shows once: its full-detail hint stays linked to the short label (decision 2, P2-18).
      const detail = await saveFrame.locator('.private-pill').evaluate(pill => {
        const trigger = pill.querySelector(':scope > .pill-preview-trigger');
        const preview = pill.querySelector(':scope > .pill-detail');
        return { name: preview?.getAttribute('aria-label') ?? '', controlled: !!preview?.id && trigger?.getAttribute('aria-controls') === preview.id,
          described: !!preview?.id && trigger?.getAttribute('aria-describedby') === preview.id };
      });
      assert.ok(detail.name.endsWith(note), JSON.stringify(detail));
      assert.deepEqual({ controlled: detail.controlled, described: detail.described }, { controlled: true, described: true });
      await expectComposerAsk(ai, '.save-offer');
      assert.equal(await contains(), false);
      await ai.screenshot({ path: join(output, 'moments', id + '-save-ask.png') });
      await pressFrameButton(ai, t('Not Now', 'Nicht jetzt'), { settle: 800 });
      await offer.waitFor({ state: 'detached' });
      assert.equal(await contains(), false);
      await ai.reload();
      await ai.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.pressSequentially(note);
      await ai.locator('#provider-send').click();
      await pressFrameButton(ai, t('Save', 'Speichern'), { settle: 800 });
      await offer.waitFor({ state: 'detached' });
      assert.ok(await contains());
      const accessible = await new AxeBuilder({ page: ai }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(accessible.violations.map(item => item.id), []);
      scans++;
      await ai.screenshot({ path: join(output, 'moments', id + '-private-saved.png') });
      await undoSave(note);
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
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
  await page.getByRole('navigation').waitFor();
  const options = await context.newPage();
  await options.goto(base + '/fixture-options.html');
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
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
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
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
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
  const rowsBefore = await page.locator('.memory-row .memory-choice').evaluateAll(rows => rows.map(row => row.dataset.memory));
  const deleted = await page.locator('.memory-row [aria-pressed=true]').getAttribute('data-memory');
  const neighbour = rowsBefore[rowsBefore.indexOf(deleted) + 1] ?? rowsBefore[rowsBefore.indexOf(deleted) - 1];
  await page.locator('.memory-row [aria-pressed=true]').press('Delete');
  await page.locator('.status-banner .pill-remove').waitFor();
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'the Delete key asks no question');
  // Loop 5 journey P2-11: the next memory is selected and its row keeps the keyboard focus.
  await page.waitForFunction(id => document.activeElement?.dataset?.memory === id && document.activeElement.getAttribute('aria-pressed') === 'true',
    neighbour, { timeout: 5000 });
  await capture(page, locale, 'memory-deleted');
  await page.locator('.status-banner .pill-remove').press('ControlOrMeta+z');
  await page.getByRole('heading', { name: modified, exact: true }).waitFor();
  flows++;
}

async function lockFixture(page, locale) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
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
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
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
  assert.equal(await sheet.locator('.import-sensitive > summary > .chevron').count(), 1, 'private import review uses the shared disclosure');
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
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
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
  await byName(page, t('Not Now', 'Nicht jetzt')).click();
  await page.locator('[data-owner-route="settings"]').click();
  const open = byName(page, t('Delete Everything', 'Alles löschen'));
  await open.click();
  const warning = page.getByRole('alertdialog');
  const cancel = byName(warning, t('Cancel', 'Abbrechen'));
  const commit = warning.locator('button.destructive-fill');
  assert.ok(await cancel.evaluate(node => node === document.activeElement));
  assert.equal(await warning.getByRole('button').count(), 2);
  // LOOPFIX 8: the passphrase alone confirms it; there is no typed DELETE EVERYTHING.
  assert.equal(await warning.locator('input[type=text]').count(), 0, 'Delete Everything still asks for typed words');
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
  const finishSkippedImport = async () => {
    const sheet = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
    await sheet.getByText('No memories were imported.', { exact: true }).waitFor();
    await byName(sheet, 'Done').click();
    await sheet.waitFor({ state: 'detached' });
  };
  for (const [site, mode] of [['chatgpt', 'slow'], ['claude', 'occupied'], ['gemini', 'signed-out'], ['chatgpt', 'stall'], ['chatgpt', 'temporary']]) {
    await owner.goto(base + '/owner.html?fixture-edge=' + mode + '#bring');
    await owner.bringToFront();
    for (const name of brands) await owner.getByRole('checkbox', { name, exact: true }).setChecked(name === brands[places.indexOf(site)]);
    const label = byName(owner, 'Continue');
    mockModes.set(site, mode);
    const [first] = await Promise.all([context.waitForEvent('page'), label.click()]);

    const ai = first;
    if (mode === 'occupied') {
      const editor = first.getByRole('textbox', { name: 'Message' });
      const line = 'Send or clear your unsent message in Claude so bleib can ask right after.';
      await first.getByText('Unsent message in Claude', { exact: true }).waitFor();
      await checkTourCard(first, site);
      await owner.getByText(line, { exact: true }).waitFor();
      assert.equal(await editor.innerText(), 'My unrelated draft');
      assert.equal(await scriptSends(first), 0);
      await editor.fill('');
    } else if (mode === 'signed-out') {
      await first.getByText('Sign in to Gemini', { exact: true }).waitFor();
      await checkTourCard(first, site);
      await first.getByRole('link', { name: 'Sign in', exact: true }).click();
    } else if (mode === 'stall') {
      // Finding 2: the AI's page never answered (here it went elsewhere): after 10 s the bleib window says so, with
      // Try Again, which opens the chat again.
      const sheet = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
      await sheet.getByText('ChatGPT didn’t open.', { exact: true }).waitFor({ timeout: 15_000 });
      await sheet.locator('.import-checklist-row').filter({ hasText: 'ChatGPT' }).getByText('Didn’t start', { exact: true }).waitFor();
      await capture(owner, 'en-US', 'ap-run-stalled');
      await byName(sheet, 'Try Again').click();
    } else if (mode === 'temporary') {
      // Finding 3: bleib never asks in a temporary chat (ChatGPT's button lost its data-testid, finding 30).
      await first.getByText('A regular chat is needed', { exact: true }).waitFor({ timeout: 15_000 });
      await checkTourCard(first, site);
      await delay(2500);
      assert.equal(await scriptSends(first), 0, 'bleib sent its prompt in a temporary chat');
      assert.doesNotMatch(await first.getByRole('textbox', { name: 'Message' }).innerText(), /bleib-import/u, 'bleib wrote into a temporary chat');
      await byName(owner, 'Skip This AI').click();
      await waitFor(() => first.isClosed(), 'bleib left its tab open after Skip (temporary)');
      await finishSkippedImport();
      mockModes.delete(site);
      flows++;
      continue;
    }
    // bleib sends its prompt itself, once, in the regular chat it waited for, never in the person's own draft.
    await waitFor(async () => await scriptSends(ai) === 1, `bleib did not send its prompt (${mode})`);
    await ai.screenshot({ path: join(output, 'providers', `en-US-light-import-${mode}-${site}.png`) });
    // The card's × leaves this AI out; with nothing else to ask, the run ends and bleib closes the tabs it opened.
    await byName(owner, 'Skip This AI').click();
    await waitFor(() => ai.isClosed(), `bleib left its tabs open after Skip (${mode})`);
    await finishSkippedImport();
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
    await importRun(page, locale);
    const result = await command(page, { action: 'memory-index' });
    assert.equal(result.state, 'owner_ok');
    assert.ok(result.value.items.length > 0);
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
