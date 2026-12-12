// Real extension and synthetic provider: the automatic mark uses the same composer band in both directions.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { session } from './chrome-loop5.mjs';
import { shadowTools, wait } from './composer-placement.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { componentBounds } from './component-bounds.mjs';

const snapshot = `root => {
  const toggle = root.querySelector('.automatic-add-toggle');
  if (!toggle) return;
  const frame = document.querySelector('form[data-type="unified-composer"]').getBoundingClientRect();
  const rect = node => node?.getBoundingClientRect().toJSON();
  const surface = toggle.closest('.surface');
  const fallback = root.querySelector('.composer-no-room');
  const style = getComputedStyle(toggle);
  const probe = document.createElement('span');
  probe.style.color = 'var(--focus)';
  probe.style.outline = 'var(--focus-ring-width) solid var(--focus)';
  probe.style.outlineOffset = 'var(--focus-ring-offset)';
  toggle.append(probe);
  const expected = getComputedStyle(probe);
  const focusInk = expected.color, focusWidth = expected.outlineWidth, focusOffset = expected.outlineOffset;
  probe.remove();
  return { frame: frame.toJSON(), mark: rect(toggle), tile: rect(root.querySelector('[data-automatic-context] .bleib-card-mark')),
    card: rect(root.querySelector('[data-automatic-context]')), direction: getComputedStyle(document.querySelector('form')).direction,
    shown: toggle.checkVisibility({visibilityProperty:true}), dock:surface.dataset.dock ?? 'above', noRoom:surface.hasAttribute('data-no-room'),
    expanded:toggle.getAttribute('aria-expanded'), focused:root.activeElement === toggle, visibleFocus:toggle.matches(':focus-visible'),
    outline:style.outlineStyle, outlineColor:style.outlineColor, outlineWidth:style.outlineWidth, outlineOffset:style.outlineOffset,
    focusInk, focusWidth, focusOffset, shadow:style.boxShadow, fallback: fallback && { shown:!fallback.hidden && !fallback.hasAttribute('data-no-room') &&
      fallback.querySelector('button').checkVisibility({visibilityProperty:true}), name:fallback.querySelector('button').getAttribute('aria-label') } };
}`;

const near = (a, b, message) => assert.ok(Math.abs(a - b) <= 1, `${message}: ${a} vs ${b}`);
const leading = (box, rtl) => rtl ? box.right : box.left;

function checkBand(value, dock, expanded = false) {
  assert.ok(value.shown && !value.noRoom && value.dock === dock, JSON.stringify(value));
  const rtl = value.direction === 'rtl';
  if (!expanded) {
    near(leading(value.mark, rtl), leading(value.frame, rtl), 'mark leading edge');
    near(dock === 'above' ? value.frame.top - value.mark.bottom : value.mark.top - value.frame.bottom, 8, 'mark/composer gap');
  } else {
    // Open, the tile is the card's own leading tile (blueprint 10): inside the card, nearer its leading edge than its trailing one.
    const { tile, card } = value;
    assert.ok(tile.left >= card.left - 1 && tile.right <= card.right + 1 && tile.top >= card.top - 1 && tile.bottom <= card.bottom + 1,
      `open tile must sit inside the card: ${JSON.stringify({ tile, card })}`);
    assert.ok(Math.abs(leading(tile, rtl) - leading(card, rtl)) < card.width / 4, 'open tile must lead the card');
    near(leading(value.card, rtl), leading(value.frame, rtl), 'card leading edge');
    near(dock === 'above' ? value.frame.top - value.card.bottom : value.card.top - value.frame.bottom, 8, 'card/composer gap');
  }
}

async function block(page, both = false) {
  await page.evaluate(both => {
    const frame = document.querySelector('form[data-type="unified-composer"]').getBoundingClientRect();
    const rtl = getComputedStyle(document.querySelector('form')).direction === 'rtl';
    for (const edge of both ? ['above', 'below'] : ['above']) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = 'Provider action';
      // When both bands are blocked, leave the 28 px Open bleib key room beside the wider mark.
      const left = both ? (rtl ? frame.right - 32 : frame.left + 30) : frame.left;
      control.style.cssText = `position:fixed;left:${left}px;top:${edge === 'above' ? frame.top - 40 : frame.bottom + 8}px;` +
        `width:${both ? 2 : frame.width}px;height:32px;overflow:hidden;padding:0;border:0`;
      document.body.append(control);
    }
  }, both);
  // A real resize makes the extension recheck provider controls against the candidate bands.
  const size = page.viewportSize();
  await page.setViewportSize({ ...size, width:size.width - 1 });
}

export async function checkAutomaticMarkGeometry(build = resolve('dist/chrome')) {
  const s = await session(build, { manual:false });
  try {
    await giveChatAccess(s.owner);
    await s.owner.evaluate(() => chrome.storage.local.remove('chatFeedback'));
    assert.equal((await s.call({ action:'new-memory', body:'I like spicy food.', kind:'preferences', category:'food', sensitive:false })).state, 'owner_ok');
    for (const direction of ['ltr', 'rtl']) for (const dock of ['above', 'below', 'fallback']) {
      const page = await s.context.newPage();
      try {
        await page.setViewportSize({ width:1280, height:900 });
        await page.emulateMedia({ colorScheme:direction === 'rtl' ? 'dark' : 'light' });
        await page.goto('https://chatgpt.com/?greeting=centred');
        await page.addStyleTag({ content:`form[data-type="unified-composer"] {direction:${direction}}` });
        const editor = page.getByRole('textbox', { name:'Message' });
        await editor.focus();
        const tools = await shadowTools(page, s.context);
        await wait(tools.ready, 'automatic mark fixture');
        await editor.pressSequentially('What should I cook tonight?');
        const initial = await wait(() => tools.read(snapshot), 'automatic mark');
        checkBand(initial, 'above');
        assert.deepEqual([initial.outline, initial.shadow], ['none', 'none'], 'resting mark has a ring or shadow');
        if (dock !== 'above') {
          await block(page, dock === 'fallback');
          if (dock === 'fallback') {
            const hidden = await wait(async () => { const value = await tools.read(snapshot); return value?.noRoom && value; }, 'both bands blocked');
            assert.deepEqual(hidden.fallback, { shown:true, name:'Open bleib' }, 'the quiet key must remain available');
            continue;
          }
        }
        const closed = await wait(async () => { const value = await tools.read(snapshot); return value?.dock === dock && value; }, `${dock} mark`);
        checkBand(closed, dock);
        await tools.click('.automatic-add-toggle');
        const opened = await wait(async () => { const value = await tools.read(snapshot); return value?.expanded === 'true' && value; }, 'open mark');
        checkBand(opened, dock, true);
        assert.deepEqual(await tools.read(`root => (${componentBounds.toString()})(root.querySelector('.chat-tells'))`), [],
          'the open mark must stay inside its component bounds');
        assert.equal(opened.outline, 'none', 'pointer focus drew an outline');
        await page.keyboard.press('Escape');
        await wait(async () => (await tools.read(snapshot))?.expanded === 'false', 'close mark');
        await tools.read(`root => { root.querySelector('.automatic-add-toggle').focus(); return true; }`);
        const scripted = await tools.read(snapshot);
        assert.equal(scripted.focused, true);
        assert.equal(scripted.visibleFocus, true, 'the fixture must exercise inherited :focus-visible');
        assert.equal(scripted.outline, 'none', 'programmatic focus drew an outline');
        await editor.focus();
        await page.keyboard.press('Alt+Shift+ArrowDown');
        const keyboard = await tools.read(snapshot);
        assert.ok(keyboard.focused && keyboard.visibleFocus && keyboard.outline === 'solid', 'keyboard focus needs an outline');
        assert.equal(keyboard.outlineColor, keyboard.focusInk, 'keyboard focus must use the focus ink token');
        assert.notEqual(keyboard.outlineColor, 'rgb(68, 91, 170)', 'keyboard focus must stay neutral');
        assert.equal(keyboard.outlineWidth, keyboard.focusWidth, 'keyboard focus width must use the shared token');
        assert.equal(keyboard.outlineOffset, keyboard.focusOffset, 'keyboard focus offset must use the shared token');
        await tools.click('.automatic-add-toggle');
        const pointer = await tools.read(snapshot);
        assert.equal(pointer.outline, 'none', 'pointer activation retained the keyboard ring');
        await page.locator('#provider-send').click();
      } finally { await page.close(); }
    }
  } finally { await s.close(); }
  return 6;
}
