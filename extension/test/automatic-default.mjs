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
const locales = matrix ? ['en-US', 'de-DE'] : [process.env.BLEIB_J69_LOCALE ?? 'en-US'];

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
      let body = fixture(fixtureUrl);
      if (request.searchParams.has('restored')) body = body.replace('<p><br></p>', '<p>' + taskFor(locale) + '</p>');
      if (!request.searchParams.has('unknownAccount')) {
        const account = request.searchParams.has('alternateAccount') ? accounts[site].replaceAll('fixture-account', 'alternate-fixture') : accounts[site];
        body = body.replace('</main>', account + '</main>');
      }
      return route.fulfill({ contentType: 'text/html', body });
    });
    return s;
  } catch (error) {
    await s.close();
    throw error;
  }
}

async function open(s, site, width, theme, query = '') {
  const page = await s.context.newPage();
  await page.setViewportSize({ width, height: width <= 390 ? 800 : 900 });
  await page.emulateMedia({ colorScheme: theme });
  const url = new URL(urls[site]);
  for (const [key, value] of new URLSearchParams(query)) url.searchParams.set(key, value);
  await page.goto(url.href);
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
    await sendAndCheck(s, page);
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

const receipts = async s => (await s.call({ action: 'receipts', offset: 0 })).value.items;
const sawSend = async page => page.locator('#provider-send').click();

async function sendAndCheck(s, page, known) {
  const receipt = known ?? await wait(async () => (await receipts(s)).find(item => item.insertion === 'unsent' &&
    item.browser_share_mode === 'automatic'), 'confirmed automatic insertion');
  assert.ok(receipt, 'an addition must be confirmed before Send');
  await sawSend(page);
  await wait(async () => (await receipts(s)).find(item => item.receipt_id === receipt.receipt_id)?.insertion === 'sent', 'confirmed send');
}

const exclusions = s => s.owner.evaluate(async () =>
  (await chrome.runtime.sendMessage({ action: 'suggestion-exclusions' })).value);
const readReceipt = async (s, id) => (await receipts(s)).find(item => item.receipt_id === id);

async function addedDraft(s, locale) {
  const before = new Set((await receipts(s)).map(item => item.receipt_id));
  const fixture = await open(s, 'chatgpt', 1280, 'light');
  try {
    await fixture.editor.pressSequentially(taskFor(locale));
    const added = await wait(async () => (await receipts(s)).find(item => !before.has(item.receipt_id) &&
      item.insertion === 'unsent'), 'confirmed insertion');
    assert.equal(added.browser_share_mode, 'automatic');
    return { ...fixture, added };
  } catch (error) {
    await fixture.page.close();
    throw error;
  }
}

async function quietFeedback(s, locale) {
  await s.owner.evaluate(() => chrome.storage.local.set({ chatFeedback: 'quiet' }));
  try {
    const { page, tools, added } = await addedDraft(s, locale);
    try {
      assert.equal(await tools.read(`root => [...root.querySelectorAll('.automatic-add-toggle, .chat-add, .private-ask, [data-routine-tell], .composer-status')].some(node => node.checkVisibility({opacityProperty:true,visibilityProperty:true}))`), false);
      await sendAndCheck(s, page, added);
    } finally { await page.close(); }
  } finally { await s.owner.evaluate(() => chrome.storage.local.remove('chatFeedback')); }
}

async function unexplainedRemovals(s, locale) {
  for (const park of [false, true, true]) {
    const { editor, page, added } = await addedDraft(s, locale);
    try {
      await editor.press('Control+End');
      await editor.pressSequentially('x');
      await editor.evaluate((node, inside) => {
        const firstLine = node.querySelector('p');
        if (inside) getSelection().collapse(firstLine.firstChild, 12);
        // Model the provider committing its own redraw while it handles the trusted key.
        node.addEventListener('keydown', event => {
          if (event.key !== 'Backspace') return;
          event.preventDefault();
          firstLine.textContent = firstLine.textContent.slice(firstLine.textContent.indexOf('\n') + 1);
        }, { once: true });
      }, park);
      await page.keyboard.press('Backspace');
      await delay(550);
      assert.equal((await editor.innerText()).trim(), taskFor(locale) + 'x');
      const receipt = await readReceipt(s, added.receipt_id);
      assert.equal(receipt.insertion, 'unsent', park ? 'caret parked inside the automatic line' : 'caret in the typed request');
      assert.equal(receipt.removed_entries, undefined);
      assert.deepEqual(await exclusions(s), []);
    } finally { await page.close(); }
  }
  const next = await addedDraft(s, locale);
  try { await sendAndCheck(s, next.page, next.added); }
  finally { await next.page.close(); }
}

async function sentAfterPunctuationEdit(s, locale) {
  const { editor, page, added } = await addedDraft(s, locale);
  try {
    await editor.press('Control+Home');
    await editor.press('End');
    await editor.press('Backspace');
    assert.ok((await editor.innerText()).split('\n', 1)[0].endsWith(fact.slice(0, -1)));
    assert.ok(!(await editor.innerText()).includes(fact));
    await sendAndCheck(s, page, added);
    assert.equal((await readReceipt(s, added.receipt_id)).removed_entries, undefined);
  } finally { await page.close(); }
}

async function leaveOutAndLearn(s, locale) {
  for (const round of [1, 2]) {
    const { editor, page, tools, added } = await addedDraft(s, locale);
    try {
      await tools.click(mark);
      await tools.click(band + ' .pill-remove');
      await wait(async () => (await readReceipt(s, added.receipt_id))?.insertion === 'removed', 'Leave Out receipt');
      assert.deepEqual((await readReceipt(s, added.receipt_id)).removed_entries, [0]);
      assert.equal((await editor.innerText()).trim(), taskFor(locale));
      await wait(() => tools.read(`root => !root.querySelector('${mark}')`), 'mark disappeared after Leave Out');
      assert.equal((await exclusions(s)).length, round - 1);
    } finally { await page.close(); }
  }
}

async function capAndResume(s, locale) {
  for (let index = 0; index < 5; index++) {
    const { page, added, editor } = await addedDraft(s, locale);
    try {
      if (index >= 2) continue;
      await page.locator('#provider-send').evaluate((node, far) => {
        node.style.cssText = far ? 'transform:translateY(-260px)' : 'position:absolute;inset:0;opacity:0';
      }, index === 1);
      await sawSend(page);
      await wait(async () => !(await editor.innerText()).trim(), 'fixture sent from a rejected Send control');
      await delay(250);
      assert.equal((await readReceipt(s, added.receipt_id)).insertion, 'unsent', index ? 'distant control' : 'transparent overlay');
    } finally { await page.close(); }
  }
  // Neither the rejected controls nor the abandoned drafts above spend any of the five sends.
  for (let index = 0; index < 5; index++) {
    const { page, added } = await addedDraft(s, locale);
    try { await sendAndCheck(s, page, added); }
    finally { await page.close(); }
  }
  const next = await open(s, 'chatgpt', 1280, 'light');
  const owner = await s.context.newPage();
  try {
    await next.editor.pressSequentially(taskFor(locale));
    await wait(() => measure(next.tools, '.chat-add'), 'an exhausted cap requires Add');
    assert.equal(await next.editor.innerText(), taskFor(locale));
    await sawSend(next.page);
    await owner.goto(s.base + '/owner.html#settings/suggestions');
    const line = owner.getByText(locale === 'de-DE' ? 'Das automatische Hinzufügen ist pausiert.' : 'Automatic adding is paused.', { exact: true });
    const resume = owner.getByRole('button', { name: locale === 'de-DE' ? 'Fortsetzen' : 'Resume', exact: true });
    await line.waitFor();
    assert.equal(await resume.count(), 1);
    for (const width of matrix ? [360, 1280, 1440] : [1280]) {
      await owner.setViewportSize({ width, height: 800 });
      for (const theme of matrix ? ['light', 'dark'] : ['light']) {
        await owner.emulateMedia({ colorScheme: theme });
        assert.ok(await line.isVisible());
        assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await shot(owner, [locale, 'settings', 'automatic-paused', width, theme].join('-'));
      }
    }
    await resume.click();
    await line.waitFor({ state: 'hidden' });
    const resumed = await addedDraft(s, locale);
    await resumed.page.close();
  } finally { await next.page.close(); await owner.close(); }
}

async function noAlwaysOfferAfterManualAdds(s, locale) {
  for (const manual of [false, true]) {
    await preference(s, { type: 'ask-before-adding', enabled: manual });
    const query = manual ? 'alternateAccount=1' : '';
    for (let count = 0; count < 3; count++) {
      const { page, editor, tools } = await open(s, 'chatgpt', 1280, 'light', query);
      try {
        if (manual) {
          await editor.pressSequentially(taskFor(locale));
          await wait(() => tools.read("root => Boolean(root.querySelector('.share-confirm:not([aria-disabled], :disabled)'))"), 'manual Add dwell');
          await tools.click('.chat-add .share-more .menu-trigger');
          await wait(() => tools.read("root => Boolean(root.querySelector('.menu-items:popover-open'))"), 'manual Add menu');
          assert.equal(await tools.read(`root => [...root.querySelectorAll('.menu-items:popover-open [role=menuitem]')]
            .some(item => /^(Always Add|Immer hinzufügen)$/u.test(item.getAttribute('aria-label') ?? item.textContent.trim()))`), false);
          await page.keyboard.press('Escape');
          await tools.click('.share-confirm');
        } else {
          // Choose the memory explicitly while automatic adding remains the default.
          await invokeAddDetails(s.owner, page);
          const item = await wait(() => tools.read(`root => [...root.querySelectorAll('[role=menuitem]')]
            .find(item => /spicy|scharf/iu.test(item.getAttribute('aria-label') ?? item.textContent))?.getAttribute('aria-label')`), 'memory picker item');
          const selector = `[role=menuitem][aria-label=${JSON.stringify(item)}]`;
          await tools.click(selector);
        }
        await wait(async () => (await editor.innerText()).includes(fact), 'one-time Add');
        await wait(async () => (await receipts(s))[0]?.insertion === 'unsent', 'manual insertion confirmed');
        await delay(500);
        assert.equal(await tools.read("root => Boolean(root.querySelector('[data-question=always], .added-question'))"), false,
          'a repeated manual Add showed the Always Add question');
        await sawSend(page);
      } finally { await page.close(); }
    }
    const next = await open(s, 'chatgpt', 1280, 'light', query);
    try {
      await next.editor.pressSequentially(taskFor(locale));
      if (manual) {
        await wait(() => measure(next.tools, '.chat-add'), 'manual mode still asks');
        assert.equal(await next.editor.innerText(), taskFor(locale));
      } else {
        await wait(async () => (await next.editor.innerText()).includes(fact), 'default automatic adding remains on');
      }
    } finally { await next.page.close(); }
  }
}

async function draftRemovals(s, locale) {
  const task = taskFor(locale);
  const removed = async (fixture, expected) => {
    await wait(async () => (await receipts(s)).find(item => item.receipt_id === fixture.added.receipt_id)?.insertion === 'removed',
      'removed before sending receipt', 5000);
    assert.equal((await fixture.editor.innerText()).trim(), expected);
    await wait(() => fixture.tools.read(`root => !root.querySelector('${mark}')`), 'mark disappeared after removal');
  };
  for (const key of ['Delete', 'Control+x']) {
    const fixture = await addedDraft(s, locale);
    try {
      await fixture.editor.press('Control+a');
      await fixture.editor.press(key);
      await removed(fixture, '');
    } finally { await fixture.page.close(); }
  }
  assert.deepEqual(await exclusions(s), [], 'abandoning drafts did not teach an exclusion');
  for (const method of ['one character at a time', 'model handled Delete']) {
    const fixture = await addedDraft(s, locale);
    const { editor, page } = fixture;
    try {
      await editor.press('Control+Home');
      if (method === 'one character at a time') {
        const prefix = (await editor.innerText()).split('\n')[0];
        for (const character of prefix) await editor.press('Delete');
      } else {
        await editor.press('Shift+End');
        await editor.evaluate(node => node.addEventListener('keydown', event => {
          if (!event.isTrusted || event.key !== 'Delete') return;
          event.preventDefault();
          node.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'deleteContentForward' }));
          document.getSelection().deleteFromDocument();
        }, { once: true }));
        await editor.press('Delete');
      }
      await removed(fixture, task);
      assert.equal((await exclusions(s)).length, method === 'one character at a time' ? 0 : 1);
    } finally { await page.close(); }
  }
  const { page, editor } = await open(s, 'chatgpt', 1280, 'light');
  try {
    await editor.pressSequentially(task);
    await delay(500);
    assert.equal(await editor.innerText(), task);
    await sawSend(page);
  } finally { await page.close(); }
}

async function checkDraftProof(s, locale) {
  const task = taskFor(locale);
  const before = (await receipts(s)).length;
  for (const site of Object.keys(urls)) {
    const checks = [
      ['untrusted input', async editor => editor.evaluate((node, text) => {
        node.textContent = text;
        node.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: '?' }));
        for (const type of ['beforeinput', 'input']) {
          node.dispatchEvent(new InputEvent(type, { bubbles: true, data: text, inputType: 'insertText' }));
        }
      }, task)],
      ['programmatic editor insertion', editor => editor.evaluate((node, text) => {
        node.focus();
        document.execCommand('insertText', false, text);
      }, task)],
      ['provider redraw after typing', async editor => {
        await editor.pressSequentially(task[0]);
        await editor.evaluate((node, text) => { node.textContent = text; }, task.slice(0, -1));
        await editor.press('End');
        await editor.pressSequentially(task.at(-1));
      }],
    ];
    for (const [label, apply] of checks) {
      const fixture = await open(s, site, 1280, 'light');
      try {
        await apply(fixture.editor);
        await delay(550);
        assert.equal(await fixture.editor.innerText(), task, `${site}: ${label}`);
      } finally { await fixture.page.close(); }
    }
  }
  for (const scenario of ['restored', 'unknownAccount', 'account switch']) {
    const { editor, page } = await open(s, 'chatgpt', 1280, 'light', scenario === 'account switch' ? '' : scenario + '=1');
    try {
      if (scenario === 'account switch') {
        await page.locator('[data-account-id]').evaluate(node => {
          node.dataset.accountId = 'second-fixture-account';
          node.href = '/w/fixture-workspace/second-fixture-account';
        });
        await delay(400);
      }
      if (scenario !== 'restored') await editor.pressSequentially(task);
      await delay(700);
      assert.equal(await editor.innerText(), task, scenario);
    } finally { await page.close(); }
  }
  assert.equal((await receipts(s)).length, before, 'draft proof failures never commit an automatic release');
}

async function unavailableWallet(s, locale) {
  const task = taskFor(locale);
  assert.equal((await preference(s, { type: 'ask-before-adding', enabled: false })).value.askBeforeAdding, false);
  assert.equal((await s.call({ action: 'lock' })).state, 'owner_ok');
  const status = () => s.owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }));
  assert.equal((await status()).value.unlocked, false);
  async function noInsertion(label) {
    const { page, editor } = await open(s, 'chatgpt', 1280, 'light');
    try {
      await editor.pressSequentially(task);
      await delay(700);
      assert.equal(await editor.innerText(), task, label);
    } finally { await page.close(); }
  }
  await noInsertion('locked');
  await s.owner.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('bleib-vault');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }));
  assert.equal((await status()).value.phase, 'storage_lost');
  await noInsertion('storage_lost');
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
    await page.keyboard.press('Escape');
    await sendAndCheck(s, page);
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
    const off = band + ' [role=menuitemcheckbox][aria-checked=false]';
    await first.tools.click(off);
    await wait(() => s.owner.evaluate(async () => (await chrome.storage.local.get('askPreferencesV1')).askPreferencesV1?.askBeforeAdding),
      'global asking setting saved');
    await first.tools.click(band + ' .menu-trigger');
    await wait(() => first.tools.read(`root => Boolean(root.querySelector('${band} [role=menuitemcheckbox][aria-checked=true]'))`), 'manual checkmark');
    assert.equal(await first.tools.read(`root => root.querySelector('${band} [role=menuitemcheckbox][aria-checked=true]').getAttribute('aria-disabled')`), 'true');
    await first.page.keyboard.press('Escape');
    await first.tools.click(band + ' .pill-remove');
    await wait(async () => (await first.editor.innerText()).trim() === taskFor(locale), 'Leave out removed the detail');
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
async function withSession(build, locale, check) {
  const session = await setup(build, locale);
  try { await check(session); } finally { await session.close(); }
}

for (const [phase, build] of builds) for (const locale of locales) {
  const baseline = phase === 'before';
  const widths = matrix ? baseline ? [360, 1280] : [360, 390, 1280, 1440] : [1280];
  const themes = matrix ? ['light', 'dark'] : ['light'];
  await withSession(build, locale, async s => {
    for (const site of Object.keys(urls)) for (const width of widths) for (const theme of themes) {
      checks[[phase, locale, site, width, theme].join('-')] = await everyday(s, baseline, site, locale, width, theme);
      if (!baseline) await privateAsk(s, site, locale, width, theme);
    }
    if (!baseline) {
      await quietFeedback(s, locale);
      await checkDraftProof(s, locale);
      if (matrix) for (const site of Object.keys(urls)) for (const width of widths) for (const theme of themes) {
        await paused(s, site, locale, width, theme);
      }
      await accessModes(s, locale);
    }
  });
  if (!baseline) {
    // Separate independent runs so the provider's rolling ceiling is exercised without consuming unrelated cases' budgets.
    await withSession(build, locale, async s => {
      await draftRemovals(s, locale);
      for (const width of widths) for (const theme of themes) await settings(s, locale, width, theme);
      await restoreAndManual(s, locale);
      await unavailableWallet(s, locale);
    });
    await withSession(build, locale, async s => {
      await unexplainedRemovals(s, locale);
      await sentAfterPunctuationEdit(s, locale);
      await leaveOutAndLearn(s, locale);
    });
    await withSession(build, locale, s => capAndResume(s, locale));
    await withSession(build, locale, s => noAlwaysOfferAfterManualAdds(s, locale));
  }
  console.log(phase, locale, 'passed');
}
if (shotRoot) await writeFile(resolve(shotRoot, '..', 'geometry.json'), JSON.stringify(checks, null, 2));
