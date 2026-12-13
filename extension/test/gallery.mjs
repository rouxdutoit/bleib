import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { checkDesktopDesign, checkStyleOwnership, forcedColoursIssues, reviewSizes } from './design-check.mjs';
import { checkTokenDocs } from './design-tokens.mjs';
import { checkDesignRules } from './design-rules.mjs';
import { crossInkIssues } from './cross-ink.mjs';
import { geometryIssues } from './geometry.mjs';
import { readPillPalettes } from './chat-pill-palette.mjs';
import { checkSidebar } from './sidebar.mjs';
import { checkSheets } from './sheets.mjs';

const extension = fileURLToPath(new URL('..', import.meta.url));
const artifacts = process.env.BLEIB_ARTIFACTS ?? resolve(extension, 'test/artifacts/phase07/ak/after/gallery');
const languages = process.env.BLEIB_GALLERY_LANGUAGE ? [process.env.BLEIB_GALLERY_LANGUAGE] : ['en', 'de'];
const appearances = process.env.BLEIB_GALLERY_APPEARANCE ? [process.env.BLEIB_GALLERY_APPEARANCE] : ['light', 'dark'];
assert.ok(languages.every(language => ['en', 'de'].includes(language)));
assert.ok(appearances.every(appearance => ['light', 'dark'].includes(appearance)));
await checkStyleOwnership();
await checkTokenDocs();
await checkDesignRules();
execFileSync(process.execPath, ['build.mjs'], { cwd: extension, env: { ...process.env, BLEIB_UI_GALLERY: '1' } });
for (const target of ['chrome', 'firefox']) {
  await assert.rejects(access(resolve(extension, 'dist', target, 'ui-gallery.html')), { code: 'ENOENT' });
}
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch(process.env.BLEIB_CHROMIUM ? { executablePath: process.env.BLEIB_CHROMIUM } : {});
let audits = 0;
let checks = 0;
const axe = async page => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  audits++;
};
async function checkPillPalette(page) {
  const samples = await page.locator('#tells .chat-card-sample .pill:not(summary), .chat-suggestion.chat-card-sample .pill:not(summary)')
    .evaluateAll(readPillPalettes);
  assert.equal(samples.length, 10);
  for (const { label, distinct, lighter, health, textRatio, symbolRatio } of samples) {
    assert.ok(distinct, `Pill fill equals its card fill: ${label}`);
    if (!health) assert.ok(lighter, `Pill fill must be lighter than its card: ${label}`);
    assert.ok(textRatio >= 4.5, `Pill text contrast ${textRatio}: ${label}`);
    assert.ok(symbolRatio >= 3, `Pill symbol contrast ${symbolRatio}: ${label}`);
  }
}

try {
  for (const language of languages) for (const colorScheme of appearances) for (const [width, height] of reviewSizes) {
    console.log(`Checking gallery ${language} ${colorScheme} ${width}px`);
    const context = await browser.newContext({ colorScheme, viewport: { width, height }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    await page.goto(pathToFileURL(resolve(extension, 'dist/ui-dev/ui-gallery.html')) + '?language=' + language);
    await page.locator('.gallery-title').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const file = resolve(artifacts, `${language}-${colorScheme}-gallery-${width}.png`);
    await page.screenshot({ path: file, fullPage: true });
    await axe(page);
    await checkPillPalette(page);
    const band = await page.locator('.chat-suggestion.chat-card-sample .compact-pills').evaluate(node => {
      const rail = node.getBoundingClientRect();
      const items = [...node.children].filter(row => !row.hidden).map(row => row.getBoundingClientRect());
      return { overflow: items.some(item => item.left < rail.left - .5 || item.right > rail.right + .5),
        more: node.querySelector('.compact-more:not([hidden])') !== null };
    });
    assert.equal(band.overflow, false, 'compact pills must fit in the card');
    if (width === 360) assert.ok(band.more, 'the narrow gallery ask must offer +N');
    const stacked = await page.locator('.stacked-rows .owner-cell').evaluateAll(rows => rows.map(row => {
      const [label, value] = [...row.children].map(node => node.getBoundingClientRect());
      return label.left === value.left && label.bottom <= value.top;
    }));
    assert.deepEqual(stacked, [true, true]);
    if (width !== 360) {
      await checkDesktopDesign(page, 'gallery ' + language + ' ' + width);
      checks++;
      // The components sheet measures itself: every reading equals the token it names.
      await page.waitForFunction(() => document.querySelectorAll('.gallery-measure[data-match]').length >= 100);
      assert.deepEqual(await page.locator('.gallery-measure[data-match=false]').allTextContents(), [], 'measured sizes match their tokens');
    }
    if (language === 'en' && colorScheme === 'light' && width === 1280) {
      // Light and dark come from design.css's own blocks: the dark palette shows the dark tokens on a light page,
      // and choosing Dark themes the whole sheet, which still passes the computed-value check.
      assert.equal(await page.locator('.gallery-theme[data-appearance=dark] .gallery-chip').first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(27, 27, 27)');
      await page.locator('.gallery-appearance').getByRole('radio', { name: 'Dark', exact: true }).check();
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(27, 27, 27)');
      await checkDesktopDesign(page, 'gallery forced dark');
      await page.screenshot({ path: file.replace(/\.png$/u, '-forced-dark.png'), fullPage: true });
      await page.locator('.gallery-appearance').getByRole('radio', { name: 'System', exact: true }).check();
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(247, 247, 247)');
      const oneOff = await page.addStyleTag({ content: '#states .gallery-state > .primary[data-state=hover] { background-color: rgb(1, 2, 3); }' });
      await assert.rejects(checkDesktopDesign(page, 'one-off state colour'), /one-off state colour/u);
      await oneOff.evaluate(node => node.remove());
      const mutation = await page.addStyleTag({ content: '#buttons .primary { font-size: 19px; padding-left: 7px; background: red; }' });
      await assert.rejects(checkDesktopDesign(page, 'intentional fixture drift'), /intentional fixture drift/u);
      await mutation.evaluate(node => node.remove());
      const oversized = await page.addStyleTag({ content: '.search-field .owner-icon { inline-size: 300px; block-size: 300px; }' });
      await assert.rejects(checkDesktopDesign(page, 'oversized search glyph'), /component bounds/u);
      await oversized.evaluate(node => node.remove());
      const tallAsk = await page.addStyleTag({ content: '.chat-ask:not(.chat-suggestion) { block-size: 45px; }' });
      await assert.rejects(checkDesktopDesign(page, 'oversized chat ask'), /compact chat ask/u);
      await tallAsk.evaluate(node => node.remove());
      const inlineDetails = await page.addStyleTag({ content: '.chat-suggestion .chat-ask-info { transform: translateY(-32px); }' });
      await assert.rejects(checkDesktopDesign(page, 'details overlapping header'), /chat suggestion/u);
      await inlineDetails.evaluate(node => node.remove());
      const backing = await page.addStyleTag({ content: '.owner .row-symbol { background: var(--selection-fill); }' });
      await assert.rejects(checkDesktopDesign(page, 'symbol backing fixture'), /symbol has a backing shape/u);
      await backing.evaluate(node => node.remove());
      const subtitle = page.locator('#display .grouped-list .cell-copy .secondary');
      const subtitleText = await subtitle.textContent();
      await subtitle.evaluate(node => {
        const heading = node.closest('.grouped-list').querySelector('.group-heading');
        node.textContent = `${heading.textContent} · ${node.textContent}`;
      });
      await assert.rejects(checkDesktopDesign(page, 'repeated group heading fixture'), /secondary text must not repeat the section heading/u);
      await subtitle.evaluate((node, original) => { node.textContent = original; }, subtitleText);
      const misaligned = await page.addStyleTag({ content: '.menu-trigger .button-icon { transform: translateY(1px); }' });
      await assert.rejects(checkDesktopDesign(page, 'misaligned button icon'), /button icon optical centre differs by over 0.5 px/u);
      await misaligned.evaluate(node => node.remove());
      const oversize = await page.addStyleTag({ content: '#split-example .split-view { --memory-list-width: 400px; }' });
      await assert.rejects(checkDesktopDesign(page, 'oversize memory pane'), /requires a 320–380 px list/u);
      await oversize.evaluate(node => node.remove());
      const icon = await page.getByRole('button', { name: 'Edit answer', exact: true }).elementHandle();
      await icon.evaluate(control => control.removeAttribute('aria-label'));
      await assert.rejects(checkDesktopDesign(page, 'unnamed icon fixture'), /icon button needs an accessible name/u);
      await icon.evaluate(control => control.setAttribute('aria-label', 'Edit answer'));
      const primary = page.locator('#buttons .primary').first();
      await primary.scrollIntoViewIfNeeded();
      const before = await primary.boundingBox();
      const checkHover = () => primary.evaluate(node => {
        const original = node.style.backgroundColor;
        node.style.backgroundColor = 'var(--button-primary-hover)';
        const expected = getComputedStyle(node).backgroundColor;
        node.style.backgroundColor = original;
        return getComputedStyle(node).backgroundColor === expected;
      });
      assert.equal(await checkHover(), false);
      await primary.hover();
      assert.equal(await checkHover(), true);
      await page.mouse.down();
      assert.equal(await primary.evaluate(node => getComputedStyle(node).opacity), '0.8');
      assert.deepEqual(await primary.boundingBox(), before);
      await page.mouse.up();
      // bleib.dev's command pill: an icon-only Copy whose glyph becomes the tick, then comes back.
      const copy = page.getByRole('button', { name: 'Copy', exact: true });
      assert.equal(await copy.getAttribute('title'), 'Copy');
      assert.equal((await copy.boundingBox()).height, 32);
      await copy.click();
      const copied = page.locator('.copy-command.done');
      const outcome = await Promise.race([copied.waitFor().then(() => 'copied'),
        page.getByText('Couldn’t copy the command.', { exact: true }).waitFor().then(() => 'failed')]);
      assert.equal(outcome, 'copied');
      assert.equal(await page.locator('.copy-announce').textContent(), 'Copied');
      await page.waitForFunction(() => {
        const tick = document.querySelector('.copy-command.done .copy-tick');
        return tick && getComputedStyle(tick).opacity === '1';
      });
      await copied.waitFor({ state: 'detached', timeout: 3000 });
      assert.equal(await page.locator('.copy-announce').textContent(), '');
      // The sidebar's disclosure chevron shows while the pointer is over its section: a 24 px accessory, measured as such.
      await page.locator('#sidebar .sidebar-section').first().hover();
      await page.locator('#sidebar .sidebar-disclosure').first().waitFor({ state: 'visible' });
      await checkDesktopDesign(page, 'sidebar disclosure on hover');
      await page.mouse.move(0, 0);
      await page.emulateMedia({ contrast: 'more' });
      const material = page.locator('.notification').first();
      assert.equal(await material.evaluate(node => getComputedStyle(node).backdropFilter), 'none');
      await page.emulateMedia({ contrast: 'no-preference' });
      // Loop 4 design P2-1: a real pointer press on a pill's × shows the approved pressed fill, not the hover fill.
      const cross = page.locator('#chat .chat-ask .pill .notice-x, .chat-ask .pill .notice-x').first();
      await cross.scrollIntoViewIfNeeded();
      const fill = token => cross.evaluate((node, token) => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = `var(${token})`;
        node.parentElement.append(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
      }, token);
      await cross.hover();
      assert.equal(await cross.evaluate(node => getComputedStyle(node).backgroundColor), await fill('--notice-x-hover'));
      await page.mouse.down();
      assert.equal(await cross.evaluate(node => getComputedStyle(node).backgroundColor), await fill('--notice-x-active'), 'the pressed × shows the hover fill');
      await page.mouse.move(0, 0);
      await page.mouse.up();
      // Loop 4 design P2-3: at 32 px the segmented control and the pop-ups share one shape.
      const radius = selector => page.locator(selector).first().evaluate(node => getComputedStyle(node).borderTopLeftRadius);
      assert.equal(await radius('.segmented'), await radius('#menus .menu-trigger:not(.more-menu, .add-menu)'), 'segmented control and pop-up differ in shape');
      // The compact ask fits a single chip band and gives overflow an accessible disclosure.
      const band = page.locator('.chat-ask .compact-pills').first();
      assert.equal(await band.evaluate(node => getComputedStyle(node).flexWrap), 'nowrap');
      const more = band.locator('summary');
      assert.ok(await more.getAttribute('aria-label'));
      // Loop 4 design P1-1: forced colours keep every selection and every control's edge, and the check catches a lost one.
      await page.locator('#split-example .memory-choice').first().click();
      await page.emulateMedia({ forcedColors: 'active' });
      assert.ok(await page.locator('#sidebar .nav-item[aria-current="page"]').count(), 'the sidebar demo has a selection to check');
      assert.deepEqual(await page.evaluate(forcedColoursIssues), [], 'forced colours');
      await page.screenshot({ path: file.replace(/\.png$/u, '-forced-colours.png'), fullPage: true });
      const lost = await page.addStyleTag({ content: '@media (forced-colors: active) { .owner .memory-choice[aria-pressed="true"] { background: Canvas !important; } .pill { border: 0 !important; } }' });
      assert.equal((await page.evaluate(forcedColoursIssues)).length >= 2, true, 'the forced-colours check misses a lost selection and edge');
      await lost.evaluate(node => node.remove());
      await page.emulateMedia({ forcedColors: 'none' });
    }
    const menu = page.locator('#menus .menu-trigger:not(.more-menu, .add-menu)');
    await menu.click();
    await page.getByRole('menu').waitFor();
    assert.equal(await page.getByRole('menu').evaluate(panel => [...panel.querySelectorAll('button')].some(item =>
      item.matches(':focus-visible') || getComputedStyle(item).backgroundColor !== 'rgba(0, 0, 0, 0)')), false);
    await page.keyboard.press('Escape');
    await menu.press('ArrowDown');
    await page.getByRole('menu').waitFor();
    assert.equal(await page.getByRole('menu').locator('button:not(:disabled)').first().evaluate(item => item === document.activeElement), true);
    if (width !== 360) {
      await checkDesktopDesign(page, 'open gallery menu');
      checks++;
    }
    await axe(page);
    await page.screenshot({ path: file.replace(/\.png$/u, '-menu.png'), fullPage: true });
    await page.keyboard.press(language === 'en' ? 'T' : 'R');
    assert.equal(await page.locator('[role=menuitemradio]:focus').innerText(), language === 'en' ? 'Travel' : 'Reisen');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowUp');
    const unavailable = page.getByRole('menuitem', { name: language === 'en' ? 'Unavailable' : 'Nicht verfügbar', exact: true });
    assert.equal(await unavailable.evaluate(item => item === document.activeElement && item.getAttribute('aria-disabled') === 'true'), true);
    assert.equal(await unavailable.evaluate(item => {
      const detail = document.createElement('span');
      detail.className = 'menu-detail';
      item.append(detail);
      const matches = getComputedStyle(detail).color === getComputedStyle(item).color;
      detail.remove();
      return matches;
    }), true, 'a focused unavailable item keeps its details legible');
    if (width !== 360) {
      await checkDesktopDesign(page, 'focused unavailable gallery menu item');
      checks++;
    }
    await page.screenshot({ path: file.replace(/\.png$/u, '-menu-unavailable.png'), fullPage: true });
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('menu').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await menu.evaluate(item => item === document.activeElement), true);
    await menu.press('Shift+F10');
    await page.getByRole('menu').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: language === 'en' ? 'About Receipts' : 'Über Belege' }).press('Enter');
    await page.getByRole('dialog').waitFor();
    await axe(page);
    if (width !== 360) {
      await checkDesktopDesign(page, 'gallery popover');
      checks++;
    }
    await page.screenshot({ path: file.replace(/\.png$/u, '-popover.png'), fullPage: true });
    await page.keyboard.press('Escape');
    await page.locator('#dialogs button').first().press('Enter');
    await page.getByRole('dialog').waitFor();
    if (width !== 360) await page.waitForFunction(() => [...document.querySelectorAll('#dialogs .gallery-measure')]
      .some(node => node.dataset.token === '--sheet-width' && node.dataset.match === 'true'));
    if (width !== 360) {
      await checkDesktopDesign(page, 'gallery sheet');
      checks++;
    }
    await axe(page);
    await page.screenshot({ path: file.replace(/\.png$/u, '-sheet.png'), fullPage: true });
    await page.keyboard.press('Escape');
    await page.locator('#dialogs button').nth(1).press('Enter');
    await page.getByRole('alertdialog').waitFor();
    if (width !== 360) {
      await checkDesktopDesign(page, 'gallery destructive alert');
      checks++;
    }
    await axe(page);
    await page.screenshot({ path: file.replace(/\.png$/u, '-alert.png'), fullPage: true });
    await page.keyboard.press('Escape');
    await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
    // A sheet's next step, as an import ends in its reveal.
    await page.getByRole('button', { name: language === 'en' ? 'Show Next Step' : 'Nächsten Schritt zeigen', exact: true }).press('Enter');
    await page.getByRole('button', { name: language === 'en' ? 'Save to bleib' : 'In bleib speichern', exact: true }).press('Enter');
    await page.locator('dialog.import-reveal .sheet-note').waitFor();
    if (width !== 360) {
      await checkDesktopDesign(page, 'gallery next step');
      checks++;
    }
    await axe(page);
    await page.screenshot({ path: file.replace(/\.png$/u, '-next-step.png'), fullPage: true });
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    const toggle = page.getByRole('switch').first();
    assert.equal(await toggle.isChecked(), true);
    await toggle.press('Space');
    assert.equal(await toggle.isChecked(), false);
    assert.deepEqual(await toggle.evaluate(input => {
      const track = getComputedStyle(input.nextElementSibling);
      return [track.outlineStyle, track.transitionDuration];
    }), ['solid', '0s']);
    await toggle.press('Space');
    const chatOpen = page.locator('#dialogs').getByRole('button', {
      name: language === 'en' ? 'Open Composer' : 'Eingabe öffnen', exact: true,
    });
    await chatOpen.press('Enter');
    const chat = page.locator('dialog.chat-sheet');
    await chat.waitFor();
    await chat.evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
    await axe(page);
    if (width !== 360) {
      await checkDesktopDesign(page, 'gallery chat sheet');
      checks++;
    }
    if (language === 'en' && colorScheme === 'light' && width === 1280) {
      const drift = await page.addStyleTag({ content: '.switch-track::after { width: 25px; } .site-composer { border-radius: 18px; } .bleib-card { padding: 4px; }' });
      // Two sentences run together on one line in a short block (founder, loop 5: one sentence per line).
      await chat.evaluate(sheet => {
        const joined = document.createElement('p');
        joined.className = 'secondary drift-sentences';
        joined.textContent = 'bleib saved it. You can change it later.';
        sheet.querySelector('.bleib-card, .chat-card')?.append(joined) ?? sheet.append(joined);
      });
      await assert.rejects(checkDesktopDesign(page, 'site geometry drift'), error =>
        /switch must use/u.test(error.message) && /composer must match/u.test(error.message) &&
        /notification must use the website BleibCard/u.test(error.message) && /one sentence per line/u.test(error.message));
      await drift.evaluate(node => node.remove());
      await chat.evaluate(sheet => sheet.querySelector('.drift-sentences')?.remove());
    }
    await page.screenshot({ path: file.replace(/\.png$/u, '-chat.png') });
    await page.keyboard.press('Escape');
    await chat.waitFor({ state: 'detached' });
    assert.equal(await chatOpen.evaluate(item => item === document.activeElement), true);
    await page.getByRole('button', { name: language === 'en' ? 'Show the Guide' : 'Hinweis zeigen' }).press('Enter');
    await page.locator('.guide-outline').waitFor({ state: 'visible' });
    await axe(page);
    if (width !== 360) {
      await checkDesktopDesign(page, 'guide outline');
      checks++;
    }
    await page.screenshot({ path: file.replace(/\.png$/u, '-guide.png') });
    if (language === 'en' && colorScheme === 'light' && width === 1280) {
      const change = await page.addStyleTag({ content: '.guide-outline { pointer-events: auto !important; }' });
      await assert.rejects(checkDesktopDesign(page, 'guide outline drift'), /pointer-transparent/u);
      await change.evaluate(node => node.remove());
    }
    const buttons = page.locator('#buttons');
    const save = buttons.getByRole('button', { name: language === 'en' ? 'Save' : 'Speichern', exact: true });
    await save.press('Enter');
    await buttons.getByRole('button', { name: language === 'en' ? 'Saved' : 'Gespeichert', exact: true }).waitFor();
    await context.close();
  }
  // Every × (pill, ask, warning, tell and tip) is measured in pixels at 1× and 2×, light and dark (founder item 2).
  let crosses = 0;
  for (const colorScheme of ['light', 'dark']) for (const deviceScaleFactor of [1, 2]) {
    const context = await browser.newContext({ colorScheme, deviceScaleFactor, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(pathToFileURL(resolve(extension, 'dist/ui-dev/ui-gallery.html')).href);
    await page.locator('.gallery-title').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole('button', { name: 'Show Popover Tip', exact: true }).click();
    await page.locator('.tip-popover:popover-open .tip-dismiss').waitFor();
    const where = `${colorScheme} ${deviceScaleFactor}× `;
    const { issues, measured } = await crossInkIssues(page, '.notice-x', where);
    const measuredIssues = () => page.evaluate(`(${geometryIssues.toString()})()`);
    const placed = (await measuredIssues()).filter(issue => issue.includes('×')).map(issue => where + issue);
    assert.deepEqual([...issues, ...placed], [], 'Every × is centred in its circle');
    // Toolbar search and counted pills: the fill and no edge, light and dark, at 1× and 2× (founder: no border, no grey ring).
    const toolbarIssue = issue => /search field|magnifier|pill/u.test(issue);
    assert.deepEqual((await measuredIssues()).filter(toolbarIssue), [], where + 'toolbar search and pills');
    if (colorScheme === 'light' && deviceScaleFactor === 1) {
      const drift = await page.addStyleTag({ content: '.search-field input { border: 1px solid gray; } .category-pill[aria-pressed=true] .pill { box-shadow: inset 0 0 0 1px gray; } .category-pill:hover { background: gray; }' });
      await page.locator('#pills .category-pill[aria-pressed=true]').first().hover();
      const found = (await measuredIssues()).filter(toolbarIssue);
      assert.ok(found.some(issue => issue.includes('search field draws an edge')) && found.some(issue => issue.includes('pill draws an edge')) &&
        found.some(issue => issue.includes('target draws around the pill')), 'the toolbar check catches an edge and a ring');
      await drift.evaluate(node => node.remove());
      await page.mouse.move(0, 0);
    }
    // Every pop-up, a select or a menu pop-up in each state, left to right and right to left: the title and the macOS
    // up/down chevrons centred, equal insets, the secondary button fill; a pull-down keeps its one down chevron.
    const popUpIssue = issue => /pop-up|pull-down/u.test(issue);
    assert.deepEqual((await measuredIssues()).filter(popUpIssue), [], where + 'pop-up buttons');
    assert.ok(await page.locator('select:has(> .pop-up-face)').count() >= 8 && await page.locator('.menu-trigger.pop-up').count() >= 6);
    if (colorScheme === 'light' && deviceScaleFactor === 1) {
      const drift = await page.addStyleTag({ content: '.pop-up-chevrons { translate: 0 1px; } select { border: 1px solid gray; } select::picker-icon { display: block !important; }' });
      const found = (await measuredIssues()).filter(popUpIssue);
      assert.ok(found.some(issue => issue.includes('pop-up chevron is')) && found.some(issue => issue.includes('pop-up draws an edge')) &&
        found.some(issue => issue.includes('browser\'s ▼')), 'the pop-up check catches a low chevron, an edge and the ▼');
      await drift.evaluate(node => node.remove());
    }
    assert.ok(measured >= 4, `measured ${measured} × circles`);
    crosses += measured;
    await context.close();
  }
  console.log(`Measured ${crosses} × circles in pixels at 1× and 2×.`);
  await checkSidebar(browser, pathToFileURL(resolve(extension, 'dist/ui-dev/ui-gallery.html')).href);
  console.log('The sidebar lists the categories with counts, one Tab stop, arrow keys and a folding section; the narrow pop-up lists them too.');
  await checkSheets(browser, pathToFileURL(resolve(extension, 'dist/ui-dev/ui-gallery.html')).href);
  console.log('Sheets and alerts: window inert, footer order, Tab kept inside, Return confirms, Escape cancels, focus returned.');
} finally {
  await browser.close();
}
console.log(`Gallery passed ${checks} desktop design checks and ${audits} axe and reflow checks.`);
