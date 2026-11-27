// Your bleib's categories in the sidebar, in real Chrome (founder: categories as Passwords lists them): All first, a
// count trailing, the selection on one row at the heavier weight, one Tab stop with Up and Down, and Left and Right
// folding the section on its parent row, mirrored right to left.
import assert from 'node:assert/strict';

export async function checkSidebar(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.gallery-title').waitFor();
    const nav = page.getByRole('navigation', { name: 'Example sidebar', exact: true });
    await nav.scrollIntoViewIfNeeded();
    const parent = nav.getByRole('button', { name: 'Your bleib', exact: true });
    const group = nav.getByRole('group', { name: 'Categories', exact: true });
    const rows = group.locator('.nav-item');
    assert.deepEqual(await rows.evaluateAll(items => items.map(item => item.dataset.key)).then(keys => keys.slice(0, 2)), ['all', 'activities']);
    // Each row: symbol, name, count trailing in the secondary colour; the name ellipsizes, never wraps.
    const anatomy = await rows.evaluateAll(items => items.map(item => {
      const [icon, name, count] = item.children;
      const box = item.getBoundingClientRect();
      return { icon: icon.matches('svg.owner-icon'), ellipsis: getComputedStyle(name).textOverflow, height: box.height,
        trailing: Math.round(box.right - count.getBoundingClientRect().right), muted: getComputedStyle(count).color !== getComputedStyle(item).color };
    }));
    for (const row of anatomy) {
      assert.ok(row.icon && row.ellipsis === 'ellipsis' && row.height === 40, JSON.stringify(row));
    }
    assert.equal(new Set(anatomy.map(row => row.trailing)).size, 1, 'counts share one trailing edge');
    assert.ok(anatomy.slice(1).every(row => row.muted), 'counts are secondary');
    // The selection sits on All, not on Your bleib, with the heavier weight on that row alone.
    const weights = await nav.locator('.nav-item').evaluateAll(items => items.map(item => [item.getAttribute('aria-current'), getComputedStyle(item).fontWeight]));
    assert.deepEqual(weights.filter(([current]) => current).length, 1);
    assert.ok(weights.every(([current, weight]) => weight === (current ? '600' : '400')));
    assert.equal(await rows.first().getAttribute('aria-current'), 'page');
    // One Tab stop: the selected row; Up and Down move, Home and End jump.
    assert.deepEqual(await nav.locator('.nav-item').evaluateAll(items => items.filter(item => item.tabIndex === 0).map(item => item.dataset.key)), ['all']);
    await rows.first().focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await rows.nth(1).evaluate(node => node === document.activeElement), true, 'Down moves to the next row');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    assert.equal(await parent.evaluate(node => node === document.activeElement), true, 'Up reaches Your bleib');
    // Left folds the section and the parent takes the selection; Right unfolds it again.
    assert.equal(await parent.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await parent.getAttribute('aria-expanded'), 'false');
    assert.equal(await group.isVisible(), false);
    assert.equal(await parent.getAttribute('aria-current'), 'page');
    await page.keyboard.press('ArrowDown');
    assert.equal(await nav.getByRole('button', { name: 'Review', exact: true }).evaluate(node => node === document.activeElement), true,
      'a folded section is skipped');
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    assert.equal(await parent.getAttribute('aria-expanded'), 'true');
    assert.equal(await parent.getAttribute('aria-current'), null);
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.equal(await nav.getByRole('button', { name: 'Settings', exact: true }).getAttribute('aria-current'), 'page');
    assert.equal(await rows.first().getAttribute('aria-current'), null);
    // Choosing a category moves the selection to it.
    await rows.filter({ hasText: 'Food' }).click();
    assert.equal(await rows.filter({ hasText: 'Food' }).getAttribute('aria-current'), 'page');
    // The disclosure chevron is a pointer convenience: it shows with the pointer over the section and never takes focus.
    const chevron = nav.locator('.sidebar-disclosure');
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(0, 0);
    assert.equal(await chevron.evaluate(node => getComputedStyle(node).visibility), 'hidden');
    await parent.hover();
    await page.waitForFunction(node => getComputedStyle(node).visibility === 'visible', await chevron.elementHandle());
    assert.equal(await chevron.getAttribute('tabindex'), '-1');
    await chevron.click();
    assert.equal(await parent.getAttribute('aria-expanded'), 'false');
    await chevron.click();
    // Below 45em the library shows a pop-up button with the categories as menu items, not a row of pills.
    const picker = page.locator('[data-sample=library-toolbar] .category-popup .menu-trigger.pop-up');
    assert.equal(await picker.count(), 1);
    await picker.click();
    const menu = page.getByRole('menu').last();
    assert.equal(await menu.getByRole('menuitemradio').count(), 9);
    await menu.getByRole('menuitemradio', { name: 'Travel', exact: true }).click();
    assert.equal(await picker.textContent(), 'Travel');
  } finally {
    await context.close();
  }
}
