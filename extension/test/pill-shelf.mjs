// The category shelf in real Chrome (founder: "we can't scroll the categories"): a wheel, Shift-wheel and a
// trackpad move it; chevrons show only on an overflowing edge under the pointer; arrow keys move one Tab stop.
import assert from 'node:assert/strict';

const visible = locator => locator.evaluate(node => {
  const style = getComputedStyle(node);
  return style.visibility === 'visible' && style.opacity === '1';
});
const inside = pill => pill.evaluate(node => {
  const box = node.getBoundingClientRect();
  const frame = node.parentElement.getBoundingClientRect();
  return box.left >= frame.left - 1 && box.right <= frame.right + 1;
});

export async function checkPillShelf(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.gallery-title').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const region = page.locator('[data-sample=library-toolbar] .category-pill-region');
    const pills = region.locator('.category-pills');
    const start = region.locator('.shelf-start');
    const end = region.locator('.shelf-end');
    const position = () => pills.evaluate(node => node.scrollLeft);
    const classes = () => region.evaluate(node => [node.classList.contains('has-previous-pills'), node.classList.contains('has-more-pills')]);
    await region.scrollIntoViewIfNeeded();
    assert.ok(await pills.evaluate(node => node.scrollWidth > node.clientWidth), 'the gallery shelf overflows');
    assert.equal(await pills.evaluate(node => getComputedStyle(node).scrollbarWidth), 'none', 'no visible scrollbar');
    assert.deepEqual(await classes(), [false, true], 'only the end fades at rest');
    await page.mouse.move(0, 0);
    assert.deepEqual([await visible(start), await visible(end)], [false, false], 'no chevrons without the pointer');

    await pills.hover();
    assert.deepEqual([await visible(start), await visible(end)], [false, true], 'the end chevron shows on hover');
    // A plain mouse wheel moves the shelf, not the page.
    const pageTop = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(node => node.scrollLeft > 0, await pills.elementHandle());
    assert.equal(await page.evaluate(() => scrollY), pageTop, 'the wheel over the shelf leaves the page in place');
    assert.deepEqual(await classes(), [true, true]);
    assert.deepEqual([await visible(start), await visible(end)], [true, true], 'both chevrons in the middle');
    // Shift-wheel and a trackpad's sideways swipe.
    let before = await position();
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 40);
    await page.keyboard.up('Shift');
    await page.waitForFunction(([node, last]) => node.scrollLeft > last, [await pills.elementHandle(), before]);
    before = await position();
    await page.mouse.wheel(40, 0);
    await page.waitForFunction(([node, last]) => node.scrollLeft > last, [await pills.elementHandle(), before]);
    // The start chevron pages back; the end chevron pages on to the end.
    before = await position();
    await start.click();
    await page.waitForFunction(([node, last]) => node.scrollLeft < last, [await pills.elementHandle(), before]);
    const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    for (let turn = 0; turn < 12 && (await classes())[1]; turn++) {
      await end.click();
      await settle();
    }
    assert.deepEqual(await classes(), [true, false], 'the end chevron reaches the end');
    assert.equal(await visible(end), false, 'no end chevron at the end');
    // At the end the wheel goes back to the page.
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(last => scrollY > last, pageTop);

    // One Tab stop; arrows, Home and End move between pills and keep the focused pill clear of the fades.
    const all = region.locator('[data-category=all]');
    await all.focus();
    assert.equal(await position(), 0);
    await page.keyboard.press('ArrowRight');
    assert.equal(await region.locator('[data-category=activities]').evaluate(node => node === document.activeElement), true);
    assert.deepEqual(await pills.locator('button').evaluateAll(nodes => nodes.map(node => node.tabIndex).filter(index => index === 0).length), 1);
    await page.keyboard.press('End');
    const last = region.locator('[data-category=working-rules]');
    assert.equal(await last.evaluate(node => node === document.activeElement), true);
    assert.equal(await inside(last), true, 'End scrolls the last pill into view');
    await page.keyboard.press('Home');
    assert.equal(await all.evaluate(node => node === document.activeElement), true);
    assert.equal(await position(), 0);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    const food = region.locator('[data-category=food]');
    assert.equal(await food.getAttribute('aria-pressed'), 'true');
    assert.equal(await food.evaluate(node => node === document.activeElement), true, 'focus stays on the chosen pill');

    // Right to left: the selection is scrolled into view on load, and arrows and the wheel follow the reading order.
    const rtl = page.locator('[data-sample=library-toolbar-rtl] .category-pill-region');
    const travel = rtl.locator('[data-category=travel]');
    await rtl.scrollIntoViewIfNeeded();
    assert.equal(await travel.getAttribute('aria-pressed'), 'true');
    assert.equal(await inside(travel), true, 'the selected pill is scrolled into view');
    assert.ok(await rtl.locator('.category-pills').evaluate(node => node.scrollLeft < 0));
    await travel.focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await rtl.locator('[data-category=work]').evaluate(node => node === document.activeElement), true, 'ArrowLeft moves on in RTL');
    await page.keyboard.press('ArrowRight');
    assert.equal(await travel.evaluate(node => node === document.activeElement), true);
    const rtlPills = rtl.locator('.category-pills');
    before = await rtlPills.evaluate(node => node.scrollLeft);
    await rtlPills.hover();
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(([node, previous]) => node.scrollLeft < previous, [await rtlPills.elementHandle(), before]);

    // A shelf that fits never fades or offers chevrons.
    const fitting = page.locator('#split-example .category-pill-region');
    await fitting.scrollIntoViewIfNeeded();
    await fitting.hover();
    assert.deepEqual(await fitting.evaluate(node => [node.classList.contains('has-previous-pills'), node.classList.contains('has-more-pills')]), [false, false]);
    assert.deepEqual([await visible(fitting.locator('.shelf-start')), await visible(fitting.locator('.shelf-end'))], [false, false]);
  } finally {
    await context.close();
  }
}
