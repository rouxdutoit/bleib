import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { launchFirefox } from './firefox.mjs';
import { privateSettle } from './private-ask-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const origin = 'http://127.0.0.1:65410';

// Sample the guard on empty elements in a standalone document.
function sampleLayers(clear, guardHost) {
  const block = 'display:block;position:fixed;inset:30px auto auto 30px;margin:0;width:90px;height:60px';
  const host = document.body.appendChild(document.createElement('div'));
  host.popover = 'manual';
  host.style.cssText = block;
  const target = host.attachShadow({ mode: 'closed' }).appendChild(document.createElement('div'));
  target.style.cssText = 'width:100%;height:100%';
  guardHost(host);
  host.showPopover();
  const result = { clear: clear(target, host) };

  for (const mode of ['open', 'closed']) {
    const outer = document.body.appendChild(document.createElement('div'));
    const inner = outer.attachShadow({ mode: 'closed' }).appendChild(document.createElement('div'));
    const layer = inner.attachShadow({ mode }).appendChild(document.createElement('div'));
    layer.style.cssText = block + ';pointer-events:none';
    layer.popover = 'manual';
    layer.showPopover();
    result[mode] = clear(target, host);
    outer.remove();
  }
  const parent = document.body.appendChild(document.createElement('div'));
  const dialog = parent.attachShadow({ mode: 'closed' }).appendChild(document.createElement('dialog'));
  dialog.style.cssText = block;
  dialog.showModal();
  result.modal = clear(target, host);
  parent.remove();

  host.hidePopover();
  document.body.appendChild(document.createElement('div')).style.cssText = block;
  result.stillLaidOut = target.getBoundingClientRect().width > 0;
  result.closedHost = clear(target, host);
  document.documentElement.dataset.layerChecks = JSON.stringify(result);
}

// Feed browser visibility samples into the real notice code. The stand-in port records only when Share would be sent.
function stubFrame() {
  if (self === top) return;
  let listener;
  let observer;
  let shares = 0;
  let ready = false;
  const port = {
    onMessage: { addListener(fn) { listener = fn; } }, onDisconnect: { addListener() {} },
    postMessage({ type }) {
      if (type === 'ready') ready = true;
      if (type === 'share') shares++;
    },
  };
  globalThis.chrome = {
    runtime: { connect: () => port },
    storage: { local: { get: async () => ({}) }, onChanged: { addListener() {}, removeListener() {} } },
  };
  globalThis.IntersectionObserverEntry = class { get isVisible() { return true; } };
  globalThis.IntersectionObserver = class {
    constructor(callback, options) { observer = this; this.callback = callback; this.options = options; }
    disconnect() { this.target = undefined; }
    takeRecords() { return []; }
    observe(target) { this.target = target; }
  };
  globalThis.noticeTest = {
    show() { listener({ type: 'view', view: { state: 'ask', provider: 'Test', pills: [] } }); },
    arm() { listener({ type: 'armed' }); },
    sample(intersectionRatio, isVisible = true) {
      observer.callback([{ target: observer.target, isVisible, isIntersecting: intersectionRatio > 0, intersectionRatio, time: performance.now() }]);
    },
    get target() { return observer.target.className; },
    get threshold() { return observer.options.threshold; },
    get trackVisibility() { return observer.options.trackVisibility; },
    get ready() { return ready; },
    get shares() { return shares; },
  };
}

async function fixture(temp, firefox) {
  const addon = join(temp, 'addon');
  await mkdir(addon);
  const items = await Promise.all([
    build({ stdin: {
      contents: "import { clearOfPageLayers, guardHost } from './src/ui/click-guard';" +
        "if (location.pathname === '/layers') (" + sampleLayers + ')(clearOfPageLayers, guardHost);',
      resolveDir: dir,
    }, bundle: true, write: false, define: { FIREFOX: String(firefox) } }),
    build({ entryPoints: [join(dir, 'src/private-ask.ts')], bundle: true, write: false }),
  ]);
  await Promise.all([
    writeFile(join(addon, 'guard.js'), items[0].outputFiles[0].contents),
    writeFile(join(addon, 'manifest.json'), JSON.stringify({
      manifest_version: 3, name: 'Private ask guard fixture', version: '1.0',
      content_scripts: [{ matches: [origin.replace(/:\d+$/u, '') + '/*'], js: ['guard.js'] }],
      ...(firefox && { browser_specific_settings: { gecko: { id: 'bleib@bleib.dev' } } }),
    })),
  ]);
  const profile = join(temp, 'profile');
  let context;
  if (firefox) {
    const loaded = await launchFirefox(profile, addon);
    loaded.driver.close();
    context = loaded.context;
  } else {
    context = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, reducedMotion: 'reduce',
      args: ['--disable-extensions-except=' + addon, '--load-extension=' + addon] });
  }
  await context.route(/^https?:\/\//u, route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/notice.js') return route.fulfill({ contentType: 'text/javascript', body: items[1].outputFiles[0].text });
    const body = url.pathname === '/framed' ? '<iframe src="/notice"></iframe>' :
      url.pathname === '/notice' ? '<script defer src="/notice.js"></script>' : '';
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' + body });
  });
  return context;
}

for (const name of ['Chromium', 'Firefox']) {
  test(name, async t => {
    const temp = await mkdtemp(join(tmpdir(), 'bleib-private-guard-'));
    let context;
    try {
      context = await fixture(temp, name === 'Firefox');
      const layers = await context.newPage();
      await layers.goto(origin + '/layers');
      const samples = JSON.parse(await layers.locator('html[data-layer-checks]').getAttribute('data-layer-checks'));
      await layers.close();
      for (const [label, expected] of Object.entries({ clear: true, open: false, closed: false, modal: false, stillLaidOut: true, closedHost: false })) {
        await t.test(label, () => assert.equal(samples[label], expected));
      }
      const page = await context.newPage();
      await page.addInitScript(stubFrame);
      await page.goto(origin + '/framed');
      const frame = page.frames().find(frame => frame.url() === origin + '/notice');
      await frame.waitForFunction(() => window.noticeTest.ready);
      const show = () => frame.evaluate(() => window.noticeTest.show());
      await show();
      await t.test('observes the whole notice at threshold 1', async () => {
        assert.deepEqual(await frame.evaluate(() => {
          const { target, threshold, trackVisibility } = window.noticeTest;
          return [target, [threshold].flat(), trackVisibility];
        }), ['private-notice', [1], true]);
      });
      for (const key of ['Enter', 'Space']) {
        await t.test(key + ' requires full visibility', async () => {
          await show();
          const before = await frame.evaluate(key => {
            window.noticeTest.arm();
            if (key === 'Enter') window.noticeTest.sample(1, window.noticeTest.target === 'private-share');
            else window.noticeTest.sample(0.5);
            return window.noticeTest.shares;
          }, key);
          await delay(privateSettle + 100);
          await page.keyboard.press(key);
          assert.equal(await frame.evaluate(() => window.noticeTest.shares), before);
        });
      }
      await t.test('Space must begin after the settle interval', async () => {
        await show();
        const before = await frame.evaluate(() => {
          window.noticeTest.arm();
          window.noticeTest.sample(1);
          return window.noticeTest.shares;
        });
        await page.keyboard.down('Space');
        await delay(privateSettle + 100);
        await page.keyboard.up('Space');
        assert.equal(await frame.evaluate(() => window.noticeTest.shares), before);
      });
      await t.test('full visibility starts a fresh settle interval', async () => {
        await show();
        const before = await frame.evaluate(() => {
          window.noticeTest.arm();
          window.noticeTest.sample(0.5);
          return window.noticeTest.shares;
        });
        await delay(privateSettle + 100);
        await frame.evaluate(() => {
          window.noticeTest.sample(0);
          window.noticeTest.sample(1);
        });
        await page.keyboard.press('Enter');
        assert.equal(await frame.evaluate(() => window.noticeTest.shares), before);
        // A refusal restarts the wait. The settled notice accepts the next key.
        await frame.evaluate(() => window.noticeTest.sample(1));
        await delay(privateSettle + 100);
        await page.keyboard.press('Enter');
        assert.equal(await frame.evaluate(() => window.noticeTest.shares), before + 1);
      });
    } finally {
      await context?.close();
      await rm(temp, { recursive: true, force: true });
    }
  });
}
