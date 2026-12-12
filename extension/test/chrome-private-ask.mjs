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
import { askFrame, pressFrameButton, pressShare, privateNoticeGeometry, probe } from './private-ask-helpers.mjs';
import { checkPrivateClickjack } from './chrome-clickjack.mjs';
import { shadowTools } from './composer-placement.mjs';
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
// This supported longer detail falls back to the category in the pill and keeps the full preview.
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
    share: { text: root.querySelector('.chat-ask-button.primary').textContent, ...style('.private-share', 'backgroundColor', 'color', 'paddingInline') },
    pills: [...root.querySelectorAll('span.pill')].map(pill => ({
      private: pill.classList.contains('private-pill'),
      symbol: pill.querySelector('svg[data-symbol]')?.dataset.symbol,
      exact: pill.querySelector('.pill-detail')?.getAttribute('aria-label'),
      words: pill.querySelector('.private-words')?.textContent,
      wordsColor: pill.querySelector('.private-words') && getComputedStyle(pill.querySelector('.private-words')).color,
      background: getComputedStyle(pill).backgroundColor, color: getComputedStyle(pill).color,
      symbolColor: getComputedStyle(pill.querySelector('.symbol')).color,
      x: style(pill.classList.contains('private-pill') ? '.private-pill .notice-x' : '.context-pill .notice-x', 'backgroundColor', 'color'),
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
        color: dark ? 'rgb(20, 20, 20)' : 'rgb(255, 255, 255)', paddingInline: '10px' });
      const health = rendered.pills.find(item => item.private);
      const { symbol, exact, words } = health;
      assert.deepEqual({ symbol, exact, words }, {
        symbol: 'lock', exact: t('Health', 'Gesundheit') + ': ' + asthma, words: t('Health', 'Gesundheit') + ' · Asthma',
      }, 'the private pill shows a lock and short label, and its sealed preview has the exact words');
      const everyday = rendered.pills.find(item => !item.private);
      assert.ok(everyday && everyday.symbol && everyday.symbol !== 'lock', 'an everyday pill keeps its usual symbol');
      assert.deepEqual([health.background, health.color, health.wordsColor, health.symbolColor, health.x],
        [everyday.background, everyday.color, everyday.color, everyday.symbolColor, everyday.x],
        'the Private and everyday capsules use the same fill, ink, symbol ink and dismiss colours');
      assert.deepEqual([health.background, health.color, health.x.backgroundColor, health.x.color],
        ['rgba(255, 255, 255, 0.64)', 'rgb(37, 37, 37)', 'rgba(10, 10, 10, 0.14)', 'rgba(10, 10, 10, 0.85)']);
    };
    palette(drawn, false);
    const notice = frame.locator('.private-notice');
    const fits = async () => {
      const shape = await notice.evaluate(privateNoticeGeometry);
      return shape.contained && !shape.truncated && Math.abs(shape.spare) <= 0.5 && Math.abs(shape.leading) <= 0.5;
    };
    await waitFor(fits, 'the Private capsule does not hug its words');
    const zoom = factor => s.owner.evaluate(async ({ href, factor }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === href);
      if (tab?.id === undefined) throw new Error('The fixture chat tab was not found');
      await chrome.tabs.setZoom(tab.id, factor);
    }, { href: page.url(), factor });
    await zoom(2);
    await waitFor(fits, 'the Private capsule is clipped at 200% browser zoom');
    await zoom(1);
    await waitFor(fits, 'the Private capsule did not settle after zoom');
    await page.emulateMedia({ colorScheme: 'dark' });
    await delay(300);
    palette(await look(frame), true);
    await page.emulateMedia({ colorScheme: 'light' });
    const element = await frame.frameElement();
    const before = await element.boundingBox();
    const painted = await notice.boundingBox();
    const pixel = async (x, y) => [...PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).data.subarray(0, 3)];
    assert.deepEqual(await pixel(before.x + 1, before.y + 1), await pixel(before.x - 4, before.y + 1),
      'the frame draws a box around the notice’s rounded corner');
    assert.ok(painted.width < before.width - 4, 'the painted card fills the reserved rectangle');
    const clearPoint = { x: before.x + before.width - 2, y: before.y + 20 };
    const outsidePoint = { x: before.x + before.width + 2, y: clearPoint.y };
    assert.deepEqual(await pixel(clearPoint.x, clearPoint.y), await pixel(outsidePoint.x, outsidePoint.y),
      'the unused frame area is opaque');
    await page.evaluate(() => {
      window.outsideClicks = 0;
      document.addEventListener('click', () => window.outsideClicks++);
    });
    await page.mouse.click(outsidePoint.x, outsidePoint.y);
    assert.equal(await page.evaluate(() => window.outsideClicks), 1, 'the transparent area outside the sealed rectangle blocks the page');
    await frame.evaluate(() => { window.fixtureClicks = 0; document.addEventListener('click', () => window.fixtureClicks++); });
    // Move the pointer in from the composer after the media change settles, then click the drawn and clear areas.
    await page.mouse.move(painted.x + 12, clearPoint.y);
    await delay(150);
    await page.mouse.click(painted.x + 12, clearPoint.y);
    await page.mouse.click(clearPoint.x, clearPoint.y);
    assert.equal(await frame.evaluate(() => window.fixtureClicks), 2, 'the painted and clear areas did not both receive clicks inside the frame');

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
    // The page listens for messages from the ask. Its window.frames cannot address the closed shadow frame;
    // the unregistered-frame checks below exercise the boundary, and chrome-clickjack.mjs checks Share consent.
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

    // Compare the entire outer rect and literal stand-in markup. DevTools can inspect the closed shadow root;
    // the page's ordinary JavaScript cannot. The two rendered cards use the same public inputs and different words.
    const picked = async t => {
      const view = await chatPage(t.context, 'https://chatgpt.com/?pick-private');
      await view.page.setViewportSize({ width: 360, height: 760 });
      await view.editor.click();
      await invokeAddDetails(t.owner, view.page);
      await view.click('menuitem', 'Health · Private');
      const frame = await askFrame(view.page);
      const tools = await shadowTools(view.page, t.context);
      await Promise.all([frame.evaluate(async () => { await document.fonts.ready; }),
        view.page.evaluate(async () => { await document.fonts.ready; })]);
      await waitFor(() => tools.read(`root => {
        const replica = root.querySelector('.private-ask > .private-notice[aria-hidden]');
        return replica?.querySelector('.compact-pills')?.style.getPropertyValue('--compact-pills-width');
      }`), 'the page stand-in did not settle');
      await view.page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const outer = await tools.read(`root => {
        const frame = root.querySelector('.private-ask-frame');
        const replica = frame.previousElementSibling;
        return { frame: frame.getBoundingClientRect().toJSON(), replica: replica.outerHTML, rect: replica.getBoundingClientRect().toJSON() };
      }`);
      assert.ok(outer);
      return { view, frame, outer, host: await view.page.locator('html > div[popover]').boundingBox() };
    };
    const short = await picked(s);
    assert.match(await short.frame.locator('.private-words').innerText(), /asthma/iu);
    const t = await session(build);
    try {
      await memories(t, longAsthma);
      const long = await picked(t);
      assert.match(await long.frame.locator('.private-pill .pill-detail').getAttribute('aria-label'), /coeliac/u);
      const shape = await long.frame.locator('.private-notice').evaluate(privateNoticeGeometry);
      assert.ok(shape.contained && (shape.truncated && shape.ellipsis ||
        (await long.frame.locator('.private-words').innerText()) === 'Health'), 'the long detail lacks a readable compact label');
      assert.notEqual((await long.frame.locator('.private-pill').boundingBox()).width, (await short.frame.locator('.private-pill').boundingBox()).width,
        'the two sealed pills should paint at different widths');
      assert.deepEqual(long.outer, short.outer, 'the frame rect or the replica exposes the Private words’ length');
      assert.deepEqual(long.host, short.host, 'bleib’s layer’s size follows the words');
      assert.deepEqual(await long.view.page.evaluate(probe, 'coeliac'), { dom: false, find: false, framed: false, titled: false }, 'the page read the long words');
    } finally { await t.close(); }
  } finally { await s.close(); }
  await checkPrivateAskFootprint(build);
}

function observeAskHost() {
  const host = document.querySelector('html > div[popover]');
  const sizes = [];
  const observer = new ResizeObserver(entries => {
    for (const { contentRect } of entries) sizes.push([contentRect.width, contentRect.height]);
  });
  observer.observe(host);
  window.readAskFootprint = () => {
    const rect = host.getBoundingClientRect();
    const hitMap = [];
    for (let y = 0; y < innerHeight; y += 4) {
      let row = '';
      for (let x = 0; x < innerWidth; x += 4) row += document.elementFromPoint(x, y) === host ? '1' : '0';
      hitMap.push(row);
    }
    return {
      rect: [rect.x, rect.y, rect.width, rect.height],
      size: [host.offsetWidth, host.offsetHeight, host.scrollWidth, host.scrollHeight],
      scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      hitMap,
      sizes,
    };
  };
}

async function checkPrivateAskFootprint(build) {
  const samples = [
    [asthma],
    [longAsthma],
    // Keep a recognised injury phrase so the synthetic labels exercise layout through a real suggestion.
    ['I have a knee injury called Pneumonoultramicroscopicsilicovolcanoconiosislikecondition.'],
    ['I have 喘息喘息喘息喘息.'],
    ['I have a knee injury called ربو.'],
    ['I have a knee injury called ⿕龘龘.'],
    [asthma, 'I have diabetes.'],
    [asthma, 'I have diabetes.', 'I have epilepsy.'],
  ];
  const baseline = new Map();
  for (const [sample, words] of samples.entries()) {
    const s = await session(build);
    try {
      for (const body of words) {
        const saved = await s.call({ action: 'new-memory', body, kind: 'health', sensitive: true });
        assert.equal(saved.state, 'owner_ok');
      }
      await giveChatAccess(s.owner);
      for (const width of [360, 1280]) {
        const { page, editor } = await chat(s, '?private-footprint', { width, height: 760 });
        const label = `case ${sample + 1} at ${width}px`;
        try {
          await page.evaluate(observeAskHost);
          await editor.pressSequentially(hike);
          const frame = await askFrame(page).catch(error => { throw new Error(`${label}: ${error.message}`, { cause: error }); });
          await Promise.all([page.evaluate(async () => { await document.fonts.ready; }),
            frame.evaluate(async () => { await document.fonts.ready; })]);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const privatePills = frame.locator('.compact-pills:not(.compact-measure) .private-pill .pill-detail');
          const labels = await privatePills.evaluateAll(pills => pills.map(pill => pill.getAttribute('aria-label')));
          assert.equal(labels.length, words.length, `case ${sample + 1} at ${width}px must show every Private detail or keep it in +N`);
          for (const body of words) assert.ok(labels.some(label => label?.includes(body.normalize('NFKC'))), body);

          const outer = await (await frame.frameElement()).boundingBox();
          const measured = await page.evaluate(() => window.readAskFootprint());
          assert.ok(outer && outer.width > 0 && outer.height > 0, label);
          assert.ok(measured.hitMap.some(row => row.includes('1')), `${label}: page hit map must see the ask`);
          assert.ok(measured.sizes.length > 0, `${label}: ResizeObserver must have delivered`);
          const expected = baseline.get(width);
          if (!expected) baseline.set(width, { outer, measured });
          else {
            assert.deepEqual(outer, expected.outer, `${label}: sealed viewport changed`);
            assert.deepEqual(measured.rect, expected.measured.rect, `${label}: host rect changed`);
            assert.deepEqual(measured.size, expected.measured.size, `${label}: host scroll or offset size changed`);
            assert.deepEqual(measured.scroll, expected.measured.scroll, `${label}: document scroll size changed`);
            assert.ok(measured.hitMap.every((row, index) => row === expected.measured.hitMap[index]), `${label}: host hit map changed`);
            assert.deepEqual(measured.sizes, expected.measured.sizes, `${label}: host resize events changed`);
          }
        } finally { await page.close(); }
      }
    } finally { await s.close(); }
  }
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
