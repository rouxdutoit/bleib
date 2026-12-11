import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import { session } from './chrome-loop5.mjs';
import { shadowTools, wait } from './composer-placement.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { invokeAddDetails } from './chrome-session.mjs';
import { pressShare } from './private-ask-helpers.mjs';

const urls = {
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/new',
  gemini: 'https://gemini.google.com/app?authuser=0',
};
const profile = (testId, attribute) => `data-testid="${testId}" data-account-id="fixture-account" ${attribute}="fixture-workspace"`;
const accounts = {
  chatgpt: `<a ${profile('accounts-profile-button', 'data-workspace-id')} href="/w/fixture-workspace/fixture-account">Profile</a>`,
  claude: ['user-menu-trigger', 'user-menu-button'].map(id => `<button ${profile(id, 'data-organization-id')}>Profile</button>`).join(''),
  gemini: '<a href="https://accounts.google.com/SignOutOptions?authuser=0" aria-label="Google Account: Synthetic (synthetic@example.test)">Profile</a>',
};
const mark = '.automatic-add-toggle';
const band = '[data-automatic-context]';
const fact = 'I like spicy food.';
const shotRoot = process.env.BLEIB_J69_SHOTS;
const builds = process.env.BLEIB_J69_BASE ? [['before', process.env.BLEIB_J69_BASE], ['after', 'dist/chrome']] : [['after', 'dist/chrome']];
const matrix = process.env.BLEIB_J69_MATRIX === '1';

function measure(tools, selector) {
  return tools.read(`(root, selector) => {
    const node = root.querySelector(selector);
    if (!node?.checkVisibility({visibilityProperty:true})) return;
    const frame = document.querySelector('.composer-dock :is(form,fieldset,rich-textarea)');
    const composer = frame.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const dock = node.closest('.surface')?.dataset.dock ?? 'above';
    const send = frame.querySelector('#provider-send').getBoundingClientRect();
    const intersects = box.right > send.left && box.left < send.right && box.bottom > send.top && box.top < send.bottom;
    return { gap: dock === 'above' ? composer.top - box.bottom : box.top - composer.bottom,
      leading: box.left - composer.left, width: box.width, composerWidth: composer.width,
      sameRow: !node.matches('[data-automatic-context]') ||
        (['.chat-title', '.compact-pills', '.share-more'].every(item => {
          const child = node.querySelector(item).getBoundingClientRect();
          return Math.abs((child.top + child.height / 2) - (box.top + box.height / 2)) < 1;
        })),
      intersects, outside: box.bottom <= composer.top || box.top >= composer.bottom,
      scroll: ['auto','scroll'].includes(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight };
  }`, selector);
}

function checkPlacement(value, name) {
  assert.ok(value && Math.abs(value.gap - 8) < .6 && Math.abs(value.leading) < .6 &&
    value.sameRow && value.outside && !value.intersects && value.width <= value.composerWidth + .6 && !value.scroll,
  name + ' ' + JSON.stringify(value));
}

async function setup(build, locale) {
  const s = await session(resolve(build), { locale, manual: false });
  try {
    await giveChatAccess(s.owner);
    await s.owner.evaluate(() => chrome.storage.local.remove('chatFeedback'));
    for (const [body, kind, sensitive] of [[fact, 'preferences', false], ['I have asthma.', 'health', true]]) {
      const result = await s.call({ action: 'new-memory', body, kind, sensitive, ...(sensitive ? {} : { category: 'food' }) });
      assert.equal(result.state, 'owner_ok');
    }
    await s.context.route(/^https?:\/\//u, route => {
      const request = new URL(route.request().url());
      const site = Object.keys(urls).find(key => new URL(urls[key]).origin === request.origin);
      if (!site) return route.abort();
      const fixtureUrl = new URL(fixturePaths[site].chat + '?greeting=centred', request.origin);
      return route.fulfill({ contentType: 'text/html', body: fixture(fixtureUrl).replace('</main>', accounts[site] + '</main>') });
    });
    return s;
  } catch (error) {
    await s.close();
    throw error;
  }
}

async function open(s, site, width, theme) {
  const page = await s.context.newPage();
  await page.setViewportSize({ width, height: width <= 390 ? 800 : 900 });
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(urls[site]);
  const editor = page.getByRole('textbox', { name: 'Message' });
  await editor.focus();
  const tools = await shadowTools(page, s.context);
  await wait(tools.ready, site + ' extension');
  return { page, editor, tools };
}

async function shot(page, name) {
  if (shotRoot) await page.screenshot({ path: resolve(shotRoot, name + '.png'), animations: 'disabled' });
}

const taskFor = locale => locale === 'de-DE' ? 'Was soll ich heute kochen?' : 'What should I cook tonight?';

async function everyday(s, baseline, site, locale, width, theme) {
  const { page, editor, tools } = await open(s, site, width, theme);
  const name = [locale, site, width, theme].join('-');
  try {
    await editor.pressSequentially(taskFor(locale));
    if (baseline) {
      await wait(() => measure(tools, '.chat-add'), name + ' baseline Add');
      await shot(page, 'before-' + name + '-first');
      return;
    }
    await wait(async () => (await editor.innerText()).includes(fact), name + ' initial automatic insertion', 5000);
    const value = await wait(() => measure(tools, mark), name + ' mark');
    checkPlacement(value, name + ' mark');
    assert.equal(await tools.read("root => root.querySelectorAll('.chat-add, [data-routine-tell]').length"), 0);
    await shot(page, 'after-' + name + '-closed');
    await page.keyboard.press('Alt+Shift+ArrowDown');
    assert.equal(await tools.read("root => root.activeElement?.classList.contains('automatic-add-toggle')"), true);
    await page.keyboard.press('Enter');
    const opened = await wait(() => measure(tools, band), name + ' open');
    checkPlacement(opened, name + ' open');
    await shot(page, 'after-' + name + '-open');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'textbox');
    assert.equal(await tools.read(`root => root.querySelector('${mark}').getAttribute('aria-expanded')`), 'false');
    return [value, opened];
  } finally { await page.close(); }
}

async function privateAsk(s, site, locale, width, theme) {
  const { page, editor, tools } = await open(s, site, width, theme);
  const name = [locale, site, width, theme].join('-');
  try {
    const task = locale === 'de-DE' ? 'Erstelle einen Laufplan' : 'Plan a run for my asthma';
    await editor.pressSequentially(task);
    await wait(() => tools.read("root => Boolean(root.querySelector('.private-ask iframe'))"), name + ' Private ask', 5000);
    assert.equal(await editor.innerText(), task);
    await delay(500);
    await shot(page, 'after-' + name + '-private');
    if (width === 1280 && theme === 'light') {
      await pressShare(page);
      await wait(async () => (await editor.innerText()).includes('I have asthma.'), name + ' Private Share', 5000);
    }
  } finally { await page.close(); }
}

async function removeTwice(s, locale) {
  const receipts = async () => (await s.call({ action: 'receipts', offset: 0 })).value.items;
  const task = taskFor(locale);
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = new Set((await receipts()).map(item => item.receipt_id));
    const { page, editor, tools } = await open(s, 'chatgpt', 1280, 'light');
    try {
      await editor.pressSequentially(task);
      await wait(async () => (await editor.innerText()).includes(fact), 'ChatGPT repeat addition');
      const added = await wait(async () => (await receipts()).find(item => !before.has(item.receipt_id) && item.insertion === 'unsent'), 'confirmed insertion');
      assert.equal(added.browser_share_mode, 'automatic');
      if (attempt === 0) {
        await editor.press('Control+Home');
        await editor.press('Shift+End');
        await editor.press('Delete');
      } else {
        await tools.click(mark);
        await tools.click(band + ' .pill-remove');
      }
      await wait(async () => (await receipts()).find(item => item.receipt_id === added.receipt_id)?.insertion === 'removed',
        'removed before sending receipt', 5000);
      assert.equal(await tools.read(`root => Boolean(root.querySelector('${mark}'))`), false);
      assert.equal((await editor.innerText()).trim(), task);
    } finally { await page.close(); }
  }
  const { page, editor } = await open(s, 'chatgpt', 1280, 'light');
  try {
    await editor.pressSequentially(task);
    await delay(500);
    assert.equal(await editor.innerText(), task);
  } finally { await page.close(); }
}

async function settings(s, locale, width, theme) {
  const name = [locale, 'settings', width, theme].join('-');
  const page = await s.context.newPage();
  try {
    await page.setViewportSize({ width, height: width <= 390 ? 800 : 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(s.base + '/owner.html#settings/suggestions');
    const toggle = page.getByRole('switch', { name: /^(?:Ask before adding everyday details|Vor dem Hinzufügen von Alltagsangaben fragen)$/u });
    await toggle.waitFor();
    assert.equal(await toggle.isChecked(), false);
    await page.getByText(locale === 'de-DE' ? 'Wird in ChatGPT ausgelassen' : 'Skipped in ChatGPT', { exact: true }).waitFor();
    assert.equal(await page.getByText(await toggle.getAttribute('aria-label'), { exact: true }).count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot(page, 'after-' + name);
    if (width === 360 || width === 1280) {
      const results = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(results.violations.map(item => item.id), [], name + ' axe');
    }
  } finally { await page.close(); }
}

async function accessModes(s, locale) {
  const fixture = await open(s, 'chatgpt', 1280, 'light');
  const { page, editor, tools } = fixture;
  try {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const zoom = await s.owner.evaluate(async href => {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find(item => item.url === href && item.active);
      await chrome.tabs.setZoom(tab.id, 2);
      return chrome.tabs.getZoom(tab.id);
    }, page.url());
    assert.equal(zoom, 2);
    assert.deepEqual(await page.evaluate(() => [matchMedia('(forced-colors: active)').matches,
      matchMedia('(prefers-reduced-motion: reduce)').matches]), [true, true]);
    await editor.focus();
    await editor.pressSequentially(taskFor(locale));
    checkPlacement(await wait(() => measure(tools, mark), 'mark at 200% zoom'), 'mark at 200% zoom');
    await page.keyboard.press('Alt+Shift+ArrowDown');
    await page.keyboard.press('Enter');
    checkPlacement(await wait(() => measure(tools, band), 'open at 200% zoom'), 'open at 200% zoom');
    await shot(page, 'after-' + locale + '-chatgpt-zoom-forced-colors');
  } finally {
    await s.owner.evaluate(async href => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === href && item.active);
      if (tab) await chrome.tabs.setZoom(tab.id, 1);
    }, page.url());
    await page.close();
  }
}

const preference = (s, change) => s.owner.evaluate(change => chrome.runtime.sendMessage({ action: 'ask-preference-change', change }), change);

async function paused(s, site, locale, width, theme) {
  const { page, editor, tools } = await open(s, site, width, theme);
  try {
    await preference(s, { type: 'not-on-site', site });
    await wait(() => tools.read("root => root.querySelector('aside.quiet')?.dataset.status === 'paused-on-site'"), site + ' paused');
    await invokeAddDetails(s.owner, page);
    await wait(() => tools.read("root => root.querySelector('.composer-status[aria-expanded=true]')?.checkVisibility()"), site + ' paused options');
    assert.equal((await editor.innerText()).trim(), '');
    await shot(page, ['after', locale, site, width, theme, 'paused'].join('-'));
  } finally {
    await preference(s, { type: 'restore-site', host: new URL(urls[site]).host });
    await page.close();
  }
}

async function restoreAndManual(s, locale) {
  const page = await s.context.newPage();
  try {
    await page.goto(s.base + '/owner.html#settings/suggestions');
    await page.getByRole('button', { name: /^(?:Allow .* in ChatGPT|.* in ChatGPT wieder zulassen)$/u }).click();
    await page.locator('[data-exceptions]').waitFor({ state: 'hidden' });
  } finally { await page.close(); }

  const first = await open(s, 'chatgpt', 1280, 'light');
  try {
    await first.editor.pressSequentially(taskFor(locale));
    await wait(async () => (await first.editor.innerText()).includes(fact), 'restored everyday detail');
    await first.tools.click(mark);
    await first.tools.click(band + ' .menu-trigger');
    await wait(() => first.tools.read("root => Boolean(root.querySelector('[data-automatic-context] .menu-items:popover-open'))"), 'mark menu');
    await shot(first.page, 'after-' + locale + '-chatgpt-1280-light-menu');
    const off = band + ' [role=menuitemradio][aria-checked=false]';
    await first.tools.click(off);
    await wait(() => s.owner.evaluate(async () => (await chrome.storage.local.get('askPreferencesV1')).askPreferencesV1?.askBeforeAdding),
      'global asking setting saved');
    await first.tools.click(band + ' .menu-trigger');
    await wait(() => first.tools.read(`root => Boolean(root.querySelector('${band} [role=menuitemradio][aria-checked=true]'))`), 'manual checkmark');
    await first.page.keyboard.press('Escape');
  } finally { await first.page.close(); }

  const manual = await open(s, 'chatgpt', 1280, 'light');
  try {
    const draft = taskFor(locale);
    await manual.editor.pressSequentially(draft);
    await wait(() => measure(manual.tools, '.chat-add'), 'manual Add ask');
    assert.equal(await manual.editor.innerText(), draft);
    await wait(() => manual.tools.read("root => Boolean(root.querySelector('.share-confirm:not([aria-disabled], :disabled)'))"), 'manual Add dwell');
    await manual.tools.click('.share-confirm');
    await wait(async () => (await manual.editor.innerText()).includes(fact), 'manual Add');
  } finally { await manual.page.close(); }
}

if (shotRoot) await mkdir(shotRoot, { recursive: true });
const checks = {};
for (const [phase, build] of builds) for (const locale of matrix ? ['en-US', 'de-DE'] : ['en-US']) {
  const s = await setup(build, locale);
  try {
    const baseline = phase === 'before';
    const widths = matrix ? baseline ? [360, 1280] : [360, 390, 1280, 1440] : [1280];
    const themes = matrix ? ['light', 'dark'] : ['light'];
    for (const site of Object.keys(urls)) for (const width of widths) for (const theme of themes) {
      checks[[phase, locale, site, width, theme].join('-')] = await everyday(s, baseline, site, locale, width, theme);
      if (!baseline) await privateAsk(s, site, locale, width, theme);
    }
    if (!baseline) {
      if (matrix) for (const site of Object.keys(urls)) for (const width of widths) for (const theme of themes) {
        await paused(s, site, locale, width, theme);
      }
      await accessModes(s, locale);
      await removeTwice(s, locale);
      for (const width of widths) for (const theme of themes) await settings(s, locale, width, theme);
      await restoreAndManual(s, locale);
    }
    console.log(phase, locale, 'passed');
  } finally { await s.close(); }
}
if (shotRoot) await writeFile(resolve(shotRoot, '..', 'geometry.json'), JSON.stringify(checks, null, 2));
