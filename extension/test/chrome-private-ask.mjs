// The private ask (founder, 30 Nov 2026; brief "PRIVATE ASK"), in Google Chrome with the store build:
// - neutral glass with theme-aware controls and a private pill that shows the lock, category and exact words.
//   Everyday pills keep their own symbol. Check both browser themes in English and German.
// - one tap on Share is the consent: no window, no passkey; the receipt records the tap and the words shared; the done
//   notice keeps its size and its pills' ×;
// - no leak of the words to the page: not in its DOM, open or closed, not in its accessibility tree, not for window.find,
//   not in a title, not through the frame (cross-origin), not through the frame's size, and a frame the page loads
//   itself gets nothing;
// - clickjacking and spoofing: chrome-clickjack.mjs checkPrivateClickjack.
// node test/chrome-private-ask.mjs [look|leaks|clickjack] (chrome.mjs runs all three in the gate).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { PNG } from 'pngjs';
import { chatPage, session } from './chrome-loop5.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame, pressFrameButton, pressShare, probe } from './private-ask-helpers.mjs';
import { checkPrivateClickjack } from './chrome-clickjack.mjs';
import { invokeAddDetails } from './chrome-session.mjs';

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value) return value;
    await delay(50);
  } while (performance.now() < expires);
  throw new Error(message);
}

const hike = 'Plan a hike for this weekend.';
const asthma = 'I have asthma.';
// The longest a stated condition can be (wallet: closed templates only), on a phone where it fills the notice.
const longAsthma = 'I live with severe coeliac disease.';

async function memories(s, words = asthma) {
  assert.equal((await s.call({ action: 'new-memory', body: 'I am training for a 10k run.', kind: 'activities', sensitive: false })).state, 'owner_ok');
  const health = await s.call({ action: 'new-memory', body: words, kind: 'health', sensitive: true });
  assert.equal(health.state, 'owner_ok');
  await giveChatAccess(s.owner);
  return health.value;
}

async function chat(s, query, size = { width: 1280, height: 800 }) {
  const page = await s.context.newPage();
  await page.setViewportSize(size);
  await page.goto('https://chatgpt.com/' + query);
  await page.locator('html > div[popover]').waitFor({ state: 'attached', timeout: 20_000 });
  return { page, editor: page.getByRole('textbox', { name: 'Message' }) };
}

const approvalWindows = s => s.context.pages().filter(page => /#approve\/|private-ask\.html\?window/u.test(page.url()));
const receipts = async s => (await s.call({ action: 'receipts', offset: 0 })).value.items;

// The notice's drawn values, read inside bleib's frame.
const look = frame => frame.locator('.private-notice').evaluate(root => {
  const style = (selector, ...names) => {
    const node = selector ? root.querySelector(selector) : root;
    const computed = getComputedStyle(node);
    return Object.fromEntries(names.map(name => [name, computed[name]]));
  };
  const box = node => { const rect = root.querySelector(node).getBoundingClientRect(); return [Math.round(rect.width), Math.round(rect.height)]; };
  return {
    notice: style('', 'backgroundColor', 'borderTopWidth', 'borderTopStyle', 'outlineStyle', 'boxShadow', 'borderRadius', 'backdropFilter'),
    title: { text: root.querySelector('.private-title').textContent, ...style('.private-title', 'color', 'fontWeight') },
    sub: { text: root.querySelector('.private-sub').textContent, ...style('.private-sub', 'color') },
    tile: { size: box('.private-tile'), ...style('.private-tile', 'backgroundColor', 'color', 'borderRadius') },
    share: { text: root.querySelector('.private-share').textContent, ...style('.private-share', 'backgroundColor', 'color') },
    pills: [...root.querySelectorAll('span.pill')].map(pill => ({
      private: pill.classList.contains('private-pill'),
      symbol: pill.querySelector('svg[data-symbol]')?.dataset.symbol,
      exact: pill.querySelector('.pill-detail')?.getAttribute('aria-label'),
      words: pill.querySelector('.private-words')?.textContent,
      wordsColor: pill.querySelector('.private-words') && getComputedStyle(pill.querySelector('.private-words')).color,
      background: getComputedStyle(pill).backgroundColor, color: getComputedStyle(pill).color,
      symbolColor: getComputedStyle(pill.querySelector('.symbol')).color,
      x: getComputedStyle(pill.querySelector('.notice-x')).backgroundColor,
    })),
  };
});

export async function checkPrivateAskLook(build, locale = 'en-US') {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const s = await session(build, { locale });
  try {
    await memories(s);
    const { page, editor } = await chat(s, '?look');
    const host = page.locator('html > div[popover]');
    await host.evaluate(element => element.hidePopover());
    await editor.pressSequentially(hike);
    const frame = await askFrame(page);
    assert.equal(await host.evaluate(element => element.matches(':popover-open')), true, 'showing the ask reopens bleib’s top layer');
    const drawn = await look(frame);
    const palette = (rendered, dark) => {
      const { notice, title, sub, tile, share } = rendered;
      assert.equal(notice.backgroundColor, 'rgb(222, 222, 222)');
      assert.equal(notice.backdropFilter, 'none');
      assert.deepEqual([notice.borderTopWidth, notice.outlineStyle, notice.borderRadius], ['0px', 'none', '14px']);
      assert.deepEqual(title, { text: t('Share with ChatGPT?', 'Mit ChatGPT teilen?'), color: 'rgb(30, 30, 30)', fontWeight: '600' });
      assert.deepEqual(sub, { text: t('Needs your OK', 'Braucht dein OK'), color: 'rgb(54, 54, 54)' });
      assert.deepEqual(tile, { size: [36, 36], backgroundColor: dark ? 'rgb(25, 25, 25)' : 'rgb(255, 255, 255)',
        color: dark ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)', borderRadius: '9px' });
      assert.deepEqual(share, { text: t('Share', 'Teilen'), backgroundColor: dark ? 'rgb(255, 255, 255)' : 'rgb(25, 24, 23)',
        color: dark ? 'rgb(20, 20, 20)' : 'rgb(255, 255, 255)' });
      const { symbol, exact, words, background } = rendered.pills.find(item => item.private);
      assert.notEqual(background, notice.backgroundColor, 'the Private Health capsule blends into its card');
      if (dark) {
        const health = rendered.pills.find(item => item.private);
        assert.equal(health.background, 'rgb(36, 36, 36)', 'dark Health uses the dark cell fill');
        assert.equal(health.wordsColor, 'rgb(244, 243, 241)', 'dark Health keeps readable ink');
        assert.equal(health.symbolColor, health.wordsColor, 'the lock keeps the same readable ink');
      }
      assert.deepEqual({ symbol, exact, words }, {
        symbol: 'lock', exact: t('Health', 'Gesundheit') + ': ' + asthma, words: t('Health', 'Gesundheit') + ' · Asthma',
      }, 'the private pill shows a lock and short label, and its sealed preview has the exact words');
      const everyday = rendered.pills.find(item => !item.private);
      assert.ok(everyday && everyday.symbol && everyday.symbol !== 'lock', 'an everyday pill keeps its usual symbol');
    };
    palette(drawn, false);
    const privateLabel = frame.locator('.private-pill .private-words');
    await frame.locator('.private-notice').evaluate(node => node.style.setProperty('--private-pill-width', '8.5rem'));
    await waitFor(async () => await privateLabel.textContent() === t('Health', 'Gesundheit'),
      'a Private name that cannot fit does not fall back to its category');
    assert.equal(await privateLabel.evaluate(node => node.scrollWidth <= node.clientWidth), true, 'the category is clipped');
    assert.match(await frame.locator('.private-pill .pill-detail').getAttribute('aria-label'), /asthma/iu, 'the exact preview was lost');
    await frame.locator('.private-notice').evaluate(node => node.style.removeProperty('--private-pill-width'));
    await waitFor(async () => await privateLabel.textContent() === t('Health', 'Gesundheit') + ' · Asthma',
      'the full Private name did not return when it fit');
    assert.equal(await privateLabel.evaluate(node => node.scrollWidth <= node.clientWidth), true, 'the full label is clipped');
    const zoom = factor => s.owner.evaluate(async ({ href, factor }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === href);
      if (tab?.id === undefined) throw new Error('The fixture chat tab was not found');
      await chrome.tabs.setZoom(tab.id, factor);
    }, { href: page.url(), factor });
    await zoom(2);
    await waitFor(async () => await privateLabel.evaluate(node => node.checkVisibility() && node.scrollWidth <= node.clientWidth),
      'the Private label is clipped at 200% browser zoom');
    await zoom(1);
    await waitFor(async () => await privateLabel.textContent() === t('Health', 'Gesundheit') + ' · Asthma',
      'the full Private label did not return after zoom');
    await page.emulateMedia({ colorScheme: 'dark' });
    await delay(300);
    palette(await look(frame), true);
    const dismissContrast = await frame.locator('.private-pill[data-privacy="health"]').evaluate(pill => {
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const pixel = colors => {
        canvas.clearRect(0, 0, 1, 1);
        for (const color of colors) { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); }
        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const luminance = rgb => rgb.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      const fill = getComputedStyle(pill).backgroundColor;
      const x = getComputedStyle(pill.querySelector('.notice-x')).backgroundColor;
      const [high, low] = [luminance(pixel([fill])), luminance(pixel([fill, x]))].sort((a, b) => b - a);
      return (high + .05) / (low + .05);
    });
    assert.ok(dismissContrast >= 1.35, `dark Health dismiss circle blends into its pill: ${dismissContrast}`);
    await page.emulateMedia({ colorScheme: 'light' });
    // The frame is the notice: transparent around it, never an opaque box on the page.
    const element = await frame.frameElement();
    const before = await element.boundingBox();
    const pixel = async (x, y) => [...PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).data.subarray(0, 3)];
    assert.deepEqual(await pixel(before.x + 1, before.y + 1), await pixel(before.x - 4, before.y + 1),
      'the frame draws a box around the notice’s rounded corner');

    assert.ok(before.height <= 96, 'the sealed ask outgrew two lines and a chip row');
    await frame.locator('.private-pill .pill-preview-trigger').focus();
    await frame.locator('.private-pill .pill-detail').waitFor();
    assert.match(await frame.locator('.private-pill .pill-detail').getAttribute('aria-label'), /I have asthma\./u);
    await frame.locator('.private-pill .pill-preview-trigger').press('Escape');

    // The browser must see the whole notice before a tap is eligible.
    const visibility = await frame.locator('.private-notice').evaluate(notice => new Promise(resolve => {
      const observer = new IntersectionObserver(([entry]) => {
        observer.disconnect();
        resolve({ inView: entry.intersectionRatio === 1, visible: entry.isVisible });
      }, { threshold: 1, trackVisibility: true, delay: 100 });
      observer.observe(notice);
    }));
    assert.deepEqual(visibility, { inView: true, visible: true }, 'Chrome must verify that the whole sealed notice is visible');

    // One tap is the consent: the details go in at once, with no window and no passkey.
    await pressShare(page);
    await waitFor(async () => /asthma/u.test(await editor.innerText()) && /10k/u.test(await editor.innerText()), 'the tap did not share the ask');
    assert.equal(approvalWindows(s).length, 0, 'a private detail opened a window');
    const [receipt] = await receipts(s);
    assert.equal(receipt.browser_share_mode, 'tap', 'the receipt does not record the tap');
    assert.match(receipt.content, /asthma/u, 'the receipt does not hold the words shared');
    await waitFor(async () => (await frame.locator('.private-title').textContent()) === t('Added', 'Hinzugefügt'), 'the notice did not say Added');
    assert.equal(await frame.locator('.private-sub').textContent(), t('Just this once', 'Nur dieses Mal'));
    const after = await (await frame.frameElement()).boundingBox();
    assert.equal(Math.round(after.height), Math.round(before.height), 'the done notice changed size');
    // The pill keeps its × to take the detail back out.
    await pressFrameButton(page, new RegExp(t('^Undo: Health', '^Rückgängig: Gesundheit'), 'u'));
    await waitFor(async () => !/asthma/u.test(await editor.innerText()), 'the done notice’s × did not take the Private detail back out');
    assert.match(await editor.innerText(), /10k/u, 'taking the Private detail out took the everyday one too');
  } finally { await s.close(); }
}

export async function checkPrivateAskLeaks(build) {
  const s = await session(build);
  try {
    await memories(s);
    const { page, editor } = await chat(s, '?leaks');
    const cdp = await s.context.newCDPSession(page);
    // The page listens for anything bleib might post to it, and posts its own "share" to every frame.
    await page.evaluate(() => {
      window.heard = [];
      addEventListener('message', event => window.heard.push(JSON.stringify(event.data)));
    });
    await editor.pressSequentially(hike);
    const frame = await askFrame(page);
    assert.match(await frame.locator('.private-notice').innerText(), /asthma/iu, 'the frame does not show the words');
    // Screen readers get the words, in bleib's frame.
    assert.match(await frame.locator('.private-notice').ariaSnapshot(), /asthma/u, 'the words are not in the frame’s accessibility tree');
    assert.deepEqual(await page.evaluate(probe, 'asthma'), { dom: false, find: false, framed: false, titled: false }, 'the page read the words');
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    assert.equal(nodes.some(node => /asthma/iu.test(JSON.stringify(node))), false, 'the words are in the page’s own accessibility tree');
    await page.evaluate(() => { for (let index = 0; index < frames.length; index++) frames[index].postMessage({ type: 'share', keyboard: false }, '*'); });
    await delay(800);
    assert.doesNotMatch(await editor.innerText(), /asthma/u, 'a page message shared the Private detail');
    assert.deepEqual(await page.evaluate(() => window.heard), [], 'bleib posted something to the page');

    const address = new URL(await (await frame.frameElement()).getAttribute('src'));
    assert.match(address.hash, /^#[a-f0-9]{32}$/u);
    assert.deepEqual(await page.evaluate(() => {
      const host = document.querySelector('html > div[popover]');
      return { openShadow: !!host.shadowRoot, visibleFrame: !!document.querySelector('.private-ask-frame') };
    }), { openShadow: false, visibleFrame: false });
    // Playwright reads the consumed fragment from bleib's frame for the replay case.
    for (const fragment of ['', '#' + '0'.repeat(32), address.hash]) {
      const url = new URL(address);
      url.hash = fragment;
      const attached = page.waitForEvent('frameattached');
      await page.evaluate(href => {
        const sibling = document.createElement('iframe');
        sibling.id = 'unregistered-frame';
        sibling.src = href;
        document.body.append(sibling);
      }, url.href);
      const sibling = await attached;
      await sibling.waitForURL(loaded => loaded.protocol === 'chrome-extension:' &&
        loaded.pathname === url.pathname && loaded.hash === url.hash, { timeout: 5000 });
      await sibling.waitForLoadState();
      await delay(350);
      assert.equal(await sibling.getByRole('button', { name: 'Share', exact: true }).count(), 0);
      assert.equal(await sibling.locator('body').innerText(), '', 'an unregistered frame was given the ask');
      await page.locator('#unregistered-frame').evaluate(node => node.remove());
    }
    assert.match(await frame.locator('.private-notice').innerText(), /asthma/iu, 'another frame replaced bleib’s ask');

    // The same Private detail picked at the empty composer, with words two and a half times as long, at a phone's width, in a bleib of their own:
    // bleib's frame and layer keep exactly the same size, so the size tells the page nothing about the words.
    const picked = async (t, query) => {
      const view = await chatPage(t.context, 'https://chatgpt.com/' + query);
      await view.page.setViewportSize({ width: 360, height: 760 });
      await view.editor.click();
      await invokeAddDetails(t.owner, view.page);
      await view.click('menuitem', 'Health · Private');
      const frame = await askFrame(view.page);
      // Frame layout rounds the viewport to whole CSS pixels. Allow for that conversion while comparing each
      // frame with its notice, then compare the outer dimensions of the two asks exactly.
      await Promise.all([frame.evaluate(async () => { await document.fonts.ready; }),
        view.page.evaluate(async () => { await document.fonts.ready; })]);
      await waitFor(async () => {
        const notice = await frame.locator('.private-notice').boundingBox();
        const box = await (await frame.frameElement()).boundingBox();
        return notice && box && Math.abs(box.width - notice.width) < 1 && box.height === Math.ceil(notice.height);
      }, 'the private frame did not settle to its drawn notice');
      await view.page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return { view, frame, box: await (await frame.frameElement()).boundingBox(), host: await view.page.locator('html > div[popover]').boundingBox() };
    };
    const short = await picked(s, '?pick-short');
    assert.match(await short.frame.locator('.private-notice').innerText(), /asthma/iu);
    const t = await session(build);
    try {
      await memories(t, longAsthma);
      const long = await picked(t, '?pick-long');
      assert.match(await long.frame.locator('.private-pill .pill-detail').getAttribute('aria-label'), /coeliac/u, 'the long words are missing from the preview');
      assert.deepEqual([long.box.width, long.box.height], [short.box.width, short.box.height], 'the frame’s size follows the words');
      assert.deepEqual(long.host, short.host, 'bleib’s layer’s size follows the words');
      assert.deepEqual(await long.view.page.evaluate(probe, 'coeliac'), { dom: false, find: false, framed: false, titled: false }, 'the page read the long words');
    } finally { await t.close(); }
  } finally { await s.close(); }
}

export async function checkPrivateAskLock(build) {
  for (const end of ['lock', 'session']) {
    const s = await session(build);
    try {
      await memories(s);
      const { page, editor } = await chat(s, '?private-lock');
      await editor.pressSequentially(hike);
      const frame = await askFrame(page);
      assert.match(await frame.locator('.private-notice').innerText(), /asthma/iu);
      if (end === 'lock') assert.equal((await s.call({ action: 'lock' })).state, 'owner_ok');
      else await s.owner.evaluate(() => chrome.storage.session.remove('vaultUnlock'));
      await waitFor(async () => frame.isDetached() || !(await frame.locator('body').textContent())?.includes('asthma'),
        'the private words are still visible after ' + end);
      assert.doesNotMatch(await editor.innerText(), /asthma/u);
    } finally { await s.close(); }
  }
}

// LOOPFIX 8 P0-1, as the real-site run met it: a fresh install, then Create, then Paste Memories with a Private line and
// Leave On, then Chat Access, then a private task in a chat on the same session, with no reload and no restart. The ask
// shows in bleib's frame, and Share puts the words in.
export async function checkPrivateFirstSession(build) {
  const s = await session(build);
  try {
    const pasted = JSON.stringify({ format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en',
      about: ['I live in Lisbon with my partner Sam.'], preferences: ['I like spicy food.', 'I cook for two most evenings.'],
      memories: ['I am training for a half marathon in May.', 'I had knee surgery last year and avoid running downhill.'] });
    await s.owner.goto(`${s.base}/owner.html#review`);
    await s.owner.getByRole('button', { name: 'Import', exact: true }).click();
    await s.owner.getByRole('menuitem', { name: 'Paste Memories', exact: true }).click();
    const sheet = s.owner.getByRole('dialog', { name: 'Paste memories', exact: true });
    await sheet.locator('textarea').fill(pasted);
    await sheet.getByRole('button', { name: 'Review Memories and Preferences', exact: true }).click();
    const reveal = s.owner.locator('dialog.import-reveal[open]');
    await reveal.getByRole('button', { name: 'Leave ChatGPT’s Memory On', exact: true }).click();
    await reveal.waitFor({ state: 'detached', timeout: 15_000 });
    assert.equal((await s.owner.evaluate(() => chrome.runtime.sendMessage({ action: 'consent-accept' }))).state, 'consent_granted');
    const { page, editor } = await chat(s, '?first-session');
    await editor.pressSequentially('Make me a running plan for a half marathon.');
    const frame = await askFrame(page);
    assert.match(await frame.locator('.private-pill .pill-detail').getAttribute('aria-label'), /knee surgery/u, 'the sealed detail preview lacks the Private words');
    await pressShare(page);
    await waitFor(async () => /knee surgery/u.test(await editor.innerText()), 'Share did not put the Private detail in');
  } finally { await s.close(); }
}

// LOOPFIX 8 P0-1: a frame that never pairs (here the browser never loads it) never costs the everyday details. They are
// offered as always, with "Open bleib to share your private detail", which opens the same ask in bleib's own window;
// Share there puts in everything. The page still never holds the Private words or their category.
export async function checkPrivateUnpaired(build) {
  const s = await session(build);
  try {
    await memories(s);
    const { page, editor } = await chat(s, '?unpaired');
    const cdp = await s.context.newCDPSession(page);
    // The frame loads, but the worker never pairs with it, as on the real-site run's first session.
    const worker = s.context.serviceWorkers().find(item => item.url().startsWith(s.base));
    await worker.evaluate(() => chrome.runtime.onConnect.addListener(port => {
      if (port.name.startsWith('private-ask#')) port.disconnect();
    }));
    await editor.pressSequentially(hike);
    const waiting = await waitFor(async () => {
      const nodes = (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored);
      return nodes.find(node => node.role?.value === 'button' && node.name?.value === 'Open bleib to share your private detail') ? nodes : undefined;
    }, 'a frame that never paired left no everyday ask and no way to share the Private detail', 12_000);
    assert.ok(waiting.some(node => node.role?.value === 'button' && node.name?.value === 'Add'), 'the everyday detail went with the frame');
    assert.deepEqual(await page.evaluate(probe, 'asthma'), { dom: false, find: false, framed: false, titled: false }, 'the page read the words');
    assert.deepEqual(await page.evaluate(probe, 'Health'), { dom: false, find: false, framed: false, titled: false }, 'the page read the category');
    const button = waiting.find(node => node.role?.value === 'button' && node.name?.value === 'Open bleib to share your private detail');
    const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: button.backendDOMNodeId });
    const [window] = await Promise.all([
      s.context.waitForEvent('page', { timeout: 10_000 }),
      page.mouse.click((border[0] + border[4]) / 2, (border[1] + border[5]) / 2),
    ]);
    await window.waitForURL(/private-ask\.html\?window$/u);
    const share = window.getByRole('button', { name: 'Share', exact: true });
    await share.waitFor();
    assert.match(await window.locator('.private-pill .pill-detail').getAttribute('aria-label'), /asthma/u, 'bleib’s window does not keep the exact Private words');
    await delay(700);
    await share.click();
    await waitFor(async () => /asthma/u.test(await editor.innerText()) && /10k/u.test(await editor.innerText()), 'Share in bleib’s window did not put the ask in');
  } finally { await s.close(); }
}

// 0.9.11 P2: on real Claude the frame clipped the notice's bottom corners: bleib's frame drew its notice taller than
// the page's stand-in. Here the frame draws 24 px taller than the stand-in, as a different font would: the frame grows
// to hold the whole notice, rounded corners included.
export async function checkPrivateAskFit(build) {
  const s = await session(build);
  try {
    await memories(s);
    const { page, editor } = await chat(s, '?fit');
    await editor.pressSequentially(hike);
    const frame = await askFrame(page);
    await frame.evaluate(() => {
      const style = document.createElement('style');
      style.textContent = '.private-notice { padding-block-end: calc(var(--private-inset) + 24px) !important; }';
      document.head.append(style);
    });
    await waitFor(async () => {
      const drawn = await frame.locator('.private-notice').evaluate(node => Math.ceil(node.getBoundingClientRect().height));
      const box = await (await frame.frameElement()).boundingBox();
      return box && box.height >= drawn - 0.5;
    }, 'bleib’s frame is shorter than the notice it draws, so the page clips it');
  } finally { await s.close(); }
}

// LOOPFIX 8 P1-3 (brief P1-5): with the browser in English and bleib set to Deutsch, the chat's ask and bleib's private
// frame speak German; set back to the system's language, they speak the browser's again.
export async function checkChatLanguage(build) {
  const s = await session(build);
  try {
    await memories(s);
    assert.equal((await s.call({ action: 'new-memory', body: 'I like spicy food.', kind: 'preferences', category: 'food', sensitive: false })).state, 'owner_ok');
    const choose = async label => {
      await s.owner.goto(`${s.base}/owner.html#settings`);
      await s.owner.locator('.language-menu .menu-trigger').click();
      await s.owner.getByRole('menuitemradio', { name: label, exact: true }).click();
      await s.owner.waitForFunction(lang => document.documentElement.lang === lang, label === 'Deutsch' ? 'de' : 'en');
    };
    await choose('Deutsch');
    const asked = async (query, task) => {
      const view = await chatPage(s.context, 'https://chatgpt.com/' + query);
      await view.editor.pressSequentially(task);
      return view;
    };
    const everyday = await asked('?de-everyday', 'What should I cook tonight?');
    await waitFor(() => everyday.find('button', 'Hinzufügen'), 'with bleib in German, the ask’s Add is not German');
    await waitFor(async () => (await everyday.nodes()).some(node => node.name?.value === 'Zu deiner Nachricht hinzufügen?'), 'the ask’s title is not German');
    const secret = await asked('?de-private', hike);
    const frame = await askFrame(secret.page);
    assert.equal(await frame.locator('.private-title').textContent(), 'Mit ChatGPT teilen?', 'bleib’s private frame ignores bleib’s language');
    assert.equal(await frame.locator('html').getAttribute('lang'), 'de');
    await choose('Gerätesprache');
    await s.owner.getByRole('menuitemradio').first().waitFor({ state: 'detached' }).catch(() => {});
    const english = await asked('?en-everyday', 'What should I cook tonight?');
    await waitFor(() => english.find('button', 'Add'), 'back on the system language, the ask is not English');
  } finally { await s.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  const build = resolve(dir, 'dist/chrome');
  const only = process.argv[2];
  if (!only || only === 'look') {
    await checkPrivateAskLook(build);
    await checkPrivateAskLook(build, 'de-DE');
    console.log('private ask: neutral glass, exact words and one tap, EN and DE');
  }
  if (!only || only === 'leaks') { await checkPrivateAskLeaks(build); console.log('private ask: the page never reads the words'); }
  if (!only || only === 'clickjack') { await checkPrivateClickjack(build); console.log('private ask: only the person’s own press shares'); }
  if (!only || only === 'first-session') { await checkPrivateFirstSession(build); console.log('private ask: shows in the session the bleib was made in'); }
  if (!only || only === 'lock') { await checkPrivateAskLock(build); console.log('private ask: cleared after lock and session loss'); }
  if (!only || only === 'fit') { await checkPrivateAskFit(build); console.log('private ask: the frame holds its whole notice'); }
  if (!only || only === 'language') { await checkChatLanguage(build); console.log('private ask: the chat follows bleib’s language'); }
  if (!only || only === 'unpaired') { await checkPrivateUnpaired(build); console.log('private ask: a frame that never pairs keeps the everyday ask'); }
}
