// Reproduce the continuing provider layouts with the unpacked store extension and no network.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { session } from './chrome-loop5.mjs';
import { shadowTools, wait } from './composer-placement.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { readPillPalettes } from './chat-pill-palette.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const urls = {
  chatgpt: ['https://chatgpt.com/', '/c/j63-fixture'],
  claude: ['https://claude.ai/new', '/chat/j63-fixture'],
  gemini: ['https://gemini.google.com/app', '/app/j63-fixture'],
};
const fact = 'I like spicy food.';
const output = process.env.BLEIB_ONGOING_SHOTS;
const check = `root => {
  const ask = root.querySelector('.chat-suggestion:not([data-refreshing])');
  const pill = ask?.querySelector('.context-pill');
  if (!pill) return;
  const box = node => node.getBoundingClientRect().toJSON();
  const shown = node => node.checkVisibility({ visibilityProperty: true });
  const frame = document.querySelector('.composer-dock :is(.gemini-field,form,fieldset,rich-textarea)');
  const actions = document.querySelector('.reply-actions');
  const scroller = document.querySelector('.conversation-scroll, .history');
  const surface = ask.closest('.surface');
  const palette = (${readPillPalettes})([pill])[0];
  return { ask: box(ask), composer: box(frame), pill: box(pill), palette, shown: shown(ask),
    dock: surface.dataset.dock ?? 'above', noRoom: surface.hasAttribute('data-no-room'),
    key: shown(root.querySelector('.composer-no-room')),
    actions: actions && box(actions.querySelector('button')), scrolled: scroller?.scrollTop > 0,
    hasSharedScroller: scroller?.contains(frame) && scroller.contains(actions) };
}`;

function anchored(value, label) {
  const { ask, composer, palette } = value;
  assert.ok(value.shown && !value.noRoom && !value.key, label + ' needs a visible ask');
  assert.ok(Math.abs(ask.left - composer.left) <= .5, label + ' leading edge');
  assert.ok(Math.abs(composer.top - ask.bottom - 8) <= .5, label + ' gap');
  assert.ok(ask.width <= composer.width + .5, label + ' width cap');
  if (composer.width > 400) assert.ok(ask.width < composer.width - 1, label + ' sizes from content');
  assert.ok(palette.lighter && palette.textRatio >= 4.5 && palette.symbolRatio >= 3, JSON.stringify(palette));
}

async function open(context, site, continuing, theme, width) {
  const page = await context.newPage();
  const [fresh, route] = urls[site];
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(continuing ? new URL(route + '?ongoing', fresh).href : fresh + '?greeting=centred');
  const editor = page.getByRole('textbox', { name: 'Message', exact: true });
  const tools = await shadowTools(page, context);
  await editor.focus();
  await wait(tools.ready, site + ' fixture ready');
  return { page, editor, tools };
}

async function putPersistentControlInBand(editor, inComposer) {
  await editor.evaluate((editor, inComposer) => {
    const frame = editor.closest('form,fieldset');
    const bounds = frame.getBoundingClientRect();
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Provider action';
    if (inComposer) {
      // The non-fixed control is in the composer's own sticky branch of the scroller.
      button.style.cssText = 'position:absolute;top:-80px;left:48px;height:24px';
      frame.parentElement.append(button);
    } else {
      // A fixed control nested inside a plain history branch is still persistent.
      button.style.cssText = `position:fixed;top:${bounds.top - 80}px;left:${bounds.left + 48}px;height:24px`;
      document.querySelector('.reply-actions').append(button);
    }
  }, inComposer);
}

async function checkNewChatScroller(context, task, mode) {
  const { page, editor, tools } = await open(context, 'chatgpt', false, 'light', 360);
  try {
    const layout = await editor.evaluate((editor, mode) => {
      const dock = editor.closest('.composer-dock');
      const frame = editor.closest('form');
      const before = frame.getBoundingClientRect();
      const wrapper = document.createElement('div');
      wrapper.style.cssText = `position:fixed;top:${before.top - 64}px;left:${before.left}px;width:${before.width}px`;
      dock.before(wrapper);
      const scroller = document.createElement('section');
      scroller.style.cssText = 'height:280px;overflow-y:auto';
      if (mode !== 'escaped') scroller.style.position = 'relative';
      wrapper.append(scroller);
      const chip = document.createElement('button');
      chip.textContent = 'Starter chip';
      chip.style.cssText = mode === 'escaped' ? 'position:absolute;top:0;left:0;height:28px' : 'display:block;height:28px';
      scroller.append(chip);
      if (mode === 'shared') {
        dock.querySelectorAll('.greeting, .greeting-note').forEach(node => node.remove());
        dock.style.cssText = 'position:relative;inset:auto;translate:none;width:100%;margin-top:44px';
        scroller.append(dock);
      }
      const filler = document.createElement('div');
      filler.style.height = mode === 'short' ? '254px' : '500px';
      scroller.append(filler);
      const composer = frame.getBoundingClientRect();
      const button = chip.getBoundingClientRect();
      return { overflow: scroller.scrollHeight - scroller.clientHeight, shared: scroller.contains(dock),
        top: composer.top, chip: button.toJSON(), inside: scroller.contains(chip.offsetParent),
        pinned: ['sticky', 'fixed'].includes(getComputedStyle(dock).position) };
    }, mode);
    assert.equal(layout.shared, mode === 'shared');
    assert.equal(layout.pinned, mode !== 'shared');
    assert.equal(layout.inside, mode !== 'escaped');
    assert.ok(mode === 'short' ? layout.overflow === 2 : layout.overflow > 100, JSON.stringify(layout));
    await editor.focus();
    await editor.pressSequentially(task);
    const value = await wait(() => tools.read(check), mode + ' new-chat scroller');
    assert.ok(layout.chip.top < layout.top - 8 && layout.chip.bottom > layout.top - 8 - value.ask.height, JSON.stringify(layout));
    assert.ok(value.shown && !value.noRoom && value.dock === 'below', mode + ' must reserve the chip’s band');
    assert.ok(Math.abs(value.ask.top - value.composer.bottom - 8) <= .5, mode + ' below gap');
  } finally { await page.close(); }
}

async function exercise(dist, baseline) {
  const records = {};
  for (const locale of ['en-US', 'de-DE']) {
    const s = await session(dist, { locale });
    try {
      await giveChatAccess(s.owner);
      assert.equal((await s.call({ action: 'new-memory', body: fact, kind: 'preferences', category: 'food', sensitive: false })).state, 'owner_ok');
      await s.context.route(/^https?:\/\//u, route => {
        const url = new URL(route.request().url());
        const site = Object.keys(urls).find(key => new URL(urls[key][0]).origin === url.origin);
        if (!site) return route.abort();
        const local = new URL(fixturePaths[site].chat + url.search, 'http://127.0.0.1:65522');
        return route.fulfill({ contentType: 'text/html', body: fixture(local) });
      });
      const task = locale === 'de-DE' ? 'Was soll ich heute kochen?' : 'What should I cook tonight?';
      for (const site of Object.keys(urls)) for (const continuing of [true, false]) {
        for (const theme of ['light', 'dark']) for (const width of [360, 1280, 1440]) {
          const label = [locale, site, continuing ? 'ongoing' : 'new', theme, width].join('-');
          const { page, editor, tools } = await open(s.context, site, continuing, theme, width);
          try {
            await editor.pressSequentially(task);
            const value = await wait(() => tools.read(check), label);
            records[label] = value;
            assert.equal(await editor.innerText(), task);
            if (continuing && site !== 'gemini') {
              assert.ok(value.hasSharedScroller && value.scrolled, label + ' shared overflow fixture');
              const { actions, composer, ask } = value;
              const offset = composer.top - actions.top;
              assert.ok(offset >= 70 && offset <= 100 && actions.bottom > composer.top - 8 - ask.height &&
                actions.right > composer.left && actions.left < composer.left + ask.width, label + ' history must overlap the upper band');
              if (baseline) assert.ok(!value.shown && value.noRoom && value.key, label + ' base must reproduce the key');
            }
            if (continuing && site === 'gemini' && baseline) {
              assert.ok(Math.abs(value.ask.left - value.composer.left - 55) <= .5, label + ' base inner offset');
              if (locale === 'en-US' || width > 360) assert.ok(value.shown, label + ' base ask');
            }
            if (baseline && !continuing) assert.ok(value.shown && Math.abs(value.ask.left - value.composer.left) <= .5, label);
            if (!baseline) anchored(value, label);
            if (output && continuing && locale === 'en-US' && width !== 1440) {
              await page.screenshot({ path: resolve(output, baseline ? 'before' : 'after', label + '.png') });
              if (site === 'gemini' && theme === 'dark') {
                const { ask } = value;
                await page.screenshot({ path: resolve(output, baseline ? 'before' : 'after', label + '-pills.png'),
                  clip: { x: Math.floor(ask.x), y: Math.floor(ask.y), width: Math.ceil(ask.width), height: Math.ceil(ask.height) } });
              }
            }
            if (baseline && continuing && site !== 'gemini' && locale === 'en-US' && theme === 'light' && width === 1280) {
              await page.addStyleTag({ content: '.reply-actions { visibility: hidden; }' });
              await page.evaluate(() => window.dispatchEvent(new Event('resize')));
              await wait(async () => (await tools.read(check))?.shown, site + ' base must recover without the historical actions');
              console.log(site + ': hiding only the historical actions restores the baseline ask');
            }
          } finally { await page.close(); }
        }
      }
      if (!baseline) for (const mode of ['shared', 'short', 'escaped']) {
        await checkNewChatScroller(s.context, task, mode);
      }
      if (!baseline) for (const inComposer of [false, true]) {
        const label = locale + (inComposer ? ' sticky composer branch' : ' fixed control within history');
        const { page, editor, tools } = await open(s.context, 'claude', true, 'light', 1280);
        try {
          await putPersistentControlInBand(editor, inComposer);
          await editor.pressSequentially(task);
          const value = await wait(() => tools.read(check), label);
          assert.ok(!value.shown && value.noRoom && value.key, label);
        } finally { await page.close(); }
      }
    } finally { await s.close(); }
  }
  if (output) await writeFile(resolve(output, baseline ? 'before' : 'after', 'metrics.json'), JSON.stringify(records, null, 2));
  console.log(`${baseline ? 'Base' : 'Candidate'}: ${Object.keys(records).length} provider/route/locale/theme/viewport cases; ${baseline ? 'known continuing-chat geometry reproduced' : 'placement, palette, four persistent-control cases and six new-chat scroller cases passed'}`);
  return records;
}

if (output) for (const phase of ['before', 'after']) await mkdir(resolve(output, phase), { recursive: true });
const before = process.env.BLEIB_ONGOING_BASE;
const baseline = before && await exercise(before, true);
const candidate = await exercise(resolve(dir, 'dist/chrome'), false);
if (baseline) for (const [label, value] of Object.entries(baseline).filter(([label]) => label.includes('-new-'))) {
  assert.deepEqual(candidate[label].composer, value.composer, label + ' composer moved');
  assert.deepEqual(candidate[label].ask, value.ask, label + ' ask geometry changed');
}
