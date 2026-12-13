// Real-Chrome geometry gate (founder item 17) and surface captures, light and dark.
// node test/chrome-geometry.mjs [--report]   BLEIB_ARTIFACTS sets the capture folder.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { assertReceiptGeometry, receiptGeometry } from './receipt-geometry.mjs';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { geometryIssues } from './geometry.mjs';
import { selectedGlyphIssues, sidebarIssues } from './owner-design-check.mjs';
import { titleCaseIssues } from './title-case.mjs';
import { revealIssues, revealWords } from './import-reveal.mjs';
import { chatMoments } from './chrome-chat-moments.mjs';
import { chooseManualAdding, chooseChatFeedback, skipFirstImport } from './first-import.mjs';
import { giveChatAccess, setPolicyKeys } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';
import { askFrame, privateNoticeGeometry } from './private-ask-helpers.mjs';
import { checkAutomaticMarkGeometry } from './automatic-mark-geometry.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/geometry'));
const reportOnly = process.argv.includes('--report');
// --only=window runs just the owner window's locale checks (the Activity receipt and every switch), EN and DE.
const only = process.argv.find(value => value.startsWith('--only='))?.slice(7);
const providerHosts = { 'chatgpt.com': 'chatgpt' };
const marker = '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>';
const found = {};
let surfaces = 0;

async function popupSearchHeight(page, issues) {
  if (!page.url().includes('/popup.html')) return;
  const fields = await page.locator('.popup .search-field > input').evaluateAll(nodes => nodes
    .filter(node => node.getClientRects().length && node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map(node => ({ name: (node.getAttribute('aria-label') || node.textContent || node.className || node.tagName).trim().slice(0, 40),
      height: node.getBoundingClientRect().height })));
  // Blueprint 09 specifies a 36 px search in the compact popup; every other search keeps the shared regular-height check.
  for (const { name, height } of fields) {
    if (Math.abs(height - 36) > 0.5) issues.push(`${name}: the popup search is ${height} px tall, not 36 px`);
    else {
      const regular = issues.indexOf(`${name}: the search field is ${height} px tall, not the regular control height`);
      if (regular !== -1) issues.splice(regular, 1);
    }
  }
}

async function measure(page, name, color) {
  await page.evaluate(() => document.fonts.ready);
  await delay(250);
  surfaces++;
  await page.screenshot({ path: join(output, `${color}-${name}.png`), animations: 'disabled' });
  const issues = [...await page.evaluate(`(${geometryIssues.toString()})()`), ...await page.evaluate(titleCaseIssues)];
  await popupSearchHeight(page, issues);
  // The owner window never scrolls as a whole: each pane scrolls on its own (blueprint 01).
  if (page.url().includes('/owner.html')) {
    const [scroll, height, clipped] = await page.evaluate(() => [document.scrollingElement.scrollHeight, innerHeight,
      [...document.querySelectorAll('.split-workspace')].some(pane => pane.scrollHeight > pane.clientHeight)]);
    if (scroll !== height) issues.push(`the document scrolls: ${scroll} px tall in a ${height} px window`);
    // The selected sidebar item says where you are; the sidebar never shows a title that comes and goes (founder item 13).
    const sidebarTitle = await page.evaluate(() => document.querySelector('.owner-nav-heading')?.textContent.trim());
    if (sidebarTitle) issues.push(`the sidebar shows the title "${sidebarTitle}"`);
    // A split pane never scrolls as a whole and never cuts off what it holds.
    if (clipped) issues.push('a split pane is taller than the window');
    // One sheet at a time (HIG Sheets): an alert may sit on a sheet, a sheet never on a sheet (journey C P1-18).
    const sheets = await page.evaluate(() => document.querySelectorAll('dialog[open]:not([role=alertdialog])').length);
    if (sheets > 1) issues.push(`${sheets} sheets are open at once`);
    // One toolbar item style (macOS 27, loop 1 P2-18): every toolbar button, Back and Lock included, on the same capsule.
    // Pull-downs (View, Import) keep the one pop-up face of founder item 15.
    const toolbar = await page.evaluate(() => [...new Set([...document.querySelectorAll('.owner-toolbar button:not(.form-popup), ' +
      '.memory-detail-toolbar button, .memory-column-toolbar button:not(.form-popup)')].filter(node => node.checkVisibility() &&
      !node.matches(':hover, :active, :disabled, .primary') && !node.closest('.menu-items')).map(node => getComputedStyle(node).backgroundColor))]);
    if (toolbar.length > 1 || toolbar.includes('rgba(0, 0, 0, 0)')) issues.push('toolbar items differ: ' + toolbar.join(', '));
    // One accented selection at a time; the list not in use shows the inactive grey (P2-21).
    const accents = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.background = 'var(--selection-fill)';
      document.body.append(probe);
      const accent = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return [...document.querySelectorAll('.owner-nav .nav-item[aria-current="page"], .workspace .memory-choice[aria-pressed="true"]')]
        .filter(node => node.checkVisibility() && getComputedStyle(node).backgroundColor === accent).map(node => node.textContent.trim().slice(0, 30));
    });
    if (accents.length > 1) issues.push('two accented selections: ' + accents.join(', '));
    // Every category glyph in a list takes the same ink; none is coloured on its own (P2-22).
    const inks = await page.evaluate(() => [...new Set([...document.querySelectorAll('.workspace .memory-choice:not([aria-pressed="true"], [aria-checked="true"]) svg.row-symbol, ' +
      'dialog[open] .pill svg.symbol')].filter(node => node.checkVisibility() && !node.closest('.bleib-card')).map(node => node.closest('.pill')
      ? 'pill ' + getComputedStyle(node).color : 'row ' + getComputedStyle(node).color))]);
    if (inks.filter(ink => ink.startsWith('row')).length > 1 || inks.filter(ink => ink.startsWith('pill')).length > 1)
      issues.push('category glyphs differ: ' + inks.join(', '));
    issues.push(...await page.evaluate(tipIssues), ...await page.evaluate(tellIssues), ...await page.evaluate(sidebarIssues),
      ...await page.evaluate(selectedGlyphIssues));
  }
  if (issues.length) found[`${color} ${name}`] = issues;
}

// Setup Assistant keeps one panel width and the trailing primary in the same place.
const setupFrame = { width: 448, height: 496 };
let setupPrimary;
const setupLeading = {};
async function setupStep(page, name, color, loaded = false) {
  await measure(page, name, color);
  const step = await page.locator('.setup-flow').evaluate(panel => {
    const box = panel.getBoundingClientRect();
    const primary = panel.querySelector('.setup-actions > .primary')?.getBoundingClientRect();
    const focused = document.activeElement;
    return { width: box.width, height: box.height,
      primary: primary && { right: box.right - primary.right, bottom: box.bottom - primary.bottom,
      width: primary.width, height: primary.height }, focus: focused === document.body ? 'document' : focused.outerHTML.slice(0, 80),
      field: [...panel.querySelectorAll('input[type=password]')].filter(input => input.checkVisibility() && !input.closest('.visually-hidden')).length,
      // Setup Assistant: the mark and title centred (P2-9), and one bordered secondary leading every footer (P2-10).
      centred: [panel.querySelector('.setup-title svg, .setup-title .symbol'), panel.querySelector('.setup-title h1')].every(node => {
        const item = node.getBoundingClientRect();
        return Math.abs(item.left + item.width / 2 - (box.left + box.width / 2)) <= 0.5;
      }) && getComputedStyle(panel.querySelector('.setup-title h1')).textAlign === 'center',
      mark: Math.round(panel.querySelector('.setup-title svg, .setup-title .symbol').getBoundingClientRect().height),
      leading: (() => {
        const lead = panel.querySelector('.setup-actions > :first-child:not(:last-child)');
        const control = lead?.matches('.menu-anchor') ? lead.querySelector('button') : lead;
        return control ? getComputedStyle(control).backgroundColor : undefined;
      })(),
      scroll: (() => { const body = panel.querySelector('.setup-body'); return body ? body.scrollHeight - body.clientHeight : 0; })() };
  });
  const issues = [];
  // Only the shorter passkey step fits its contents. The picker has the standard panel now that its preview is separate.
  const heightFits = name === 'setup-passkey' ? step.height < setupFrame.height : step.height === setupFrame.height;
  if (step.width !== setupFrame.width || !heightFits)
    issues.push(`the setup panel is ${step.width} × ${step.height}`);
  if (!step.primary) issues.push('the setup panel has no trailing primary');
  else if (setupPrimary && JSON.stringify(step.primary) !== JSON.stringify(setupPrimary)) issues.push(`the primary moved to ${JSON.stringify(step.primary)}`);
  else setupPrimary ??= step.primary;
  if (loaded && step.focus !== 'document') issues.push(`focus moved on load to ${step.focus}`);
  // Only the steps that set a passphrase ask for one.
  if (step.field && !['setup-passphrase', 'setup-restore'].includes(name)) issues.push('a passphrase field appears on ' + name);
  if (!step.centred) issues.push('the setup mark and title are not centred');
  if (name !== 'setup-restore' && step.mark !== 64) issues.push(`the setup mark is ${step.mark} px, expected 64`);
  if (step.leading !== undefined && (step.leading === 'rgba(0, 0, 0, 0)' || setupLeading[color] && step.leading !== setupLeading[color]))
    issues.push(`the leading footer button is ${step.leading}`);
  else setupLeading[color] ??= step.leading;
  // Both panels show all of their content at this viewport.
  if (['setup-passkey', 'import-picker'].includes(name) && step.scroll > 0) issues.push(`the setup body scrolls by ${step.scroll} px`);
  if (issues.length) (found[`${color} ${name}`] ??= []).push(...issues);
}

// An import that conflicts with a saved memory shows the comparison as plain lines under its row (P1-15). Saving the
// rest shows the reveal (founder, 28 Nov), measured as a surface of its own.
async function importConflict(page, color) {
  await page.locator('.owner-toolbar').getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Import a Data Export', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Import a Data Export' });
  const file = JSON.stringify({ format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en',
    about: ['I grew up in Porto.'], preferences: ['I prefer long answers.'], memories: ['I prefer window seats.', 'I read https://news.example.com daily.'] });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet.getByRole('button', { name: 'Downloaded File', exact: true }).click()]);
  await chooser.setFiles({ name: 'bleib-import.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await sheet.getByRole('button', { name: 'Import Memories', exact: true }).click();
  const conflict = sheet.getByLabel('I prefer window seats.', { exact: true });
  await conflict.check();
  await measure(page, 'import-conflict', color);
  const nested = await sheet.locator('.import-review-extra').evaluateAll(nodes => nodes.flatMap(node =>
    [...node.querySelectorAll('ul, li, .card, section')].map(child => child.tagName + '.' + child.className)));
  if (nested.length) (found[`${color} import-conflict`] ??= []).push('the conflict nests ' + nested.join(', '));
  await conflict.uncheck();
  await sheet.getByRole('button', { name: /^Save \d+ Memor(?:y|ies)$/u }).click();
  const words = revealWords('en-US', 'ChatGPT');
  const reveal = page.getByRole('dialog', { name: words.title, exact: true });
  await reveal.locator('.sheet-note').waitFor();
  await measure(page, 'import-reveal', color);
  const issues = await page.evaluate(revealIssues);
  // The count says what the list shows: “How AIs should answer” rows are preferences, every other row a memory.
  const shown = await reveal.evaluate((node, answer) => {
    const sections = [...node.querySelectorAll('.sheet-body .grouped-list')];
    const rows = section => section.querySelectorAll('.import-reveal-row:not(.unread)').length;
    const preferences = sections.filter(section => section.querySelector('.group-heading')?.textContent === answer).reduce((sum, section) => sum + rows(section), 0);
    const memories = sections.reduce((sum, section) => sum + rows(section), 0) - preferences;
    const part = (count, one, many) => count ? [`${count} ${count === 1 ? one : many}`] : [];
    return { count: node.querySelector('.sheet-accessible-description')?.textContent,
      expected: [...part(memories, 'memory', 'memories'), ...part(preferences, 'preference', 'preferences')].join(', '),
      footer: [...node.querySelectorAll('.sheet-actions > *')].map(control => control.textContent.trim()) };
  }, words.groups.preferences);
  if (!shown.expected || shown.count !== shown.expected || JSON.stringify(shown.footer) !== JSON.stringify([words.notNow, words.primary])) issues.push('the reveal reads ' + JSON.stringify(shown));
  // A row left unticked and a line bleib couldn't read: the closing line never says "all", and Show Unread Line lists
  // the line under the list (promise audit 3 N21).
  const note = await reveal.locator('.sheet-note').textContent();
  if (note !== 'Now the ones you kept are yours.') issues.push('the closing line reads ' + JSON.stringify(note));
  const show = reveal.getByRole('button', { name: 'Show Unread Line', exact: true });
  if (!await show.count()) issues.push('the reveal has no Show Unread Line');
  else {
    await show.click();
    const unread = await reveal.locator('.import-reveal-row.unread > .cell-copy').allTextContents();
    if (JSON.stringify(unread) !== JSON.stringify(['I read https://news.example.com daily.'])) issues.push('the unread line reads ' + JSON.stringify(unread));
    await measure(page, 'import-reveal-unread', color);
    issues.push(...await page.evaluate(revealIssues));
  }
  if (issues.length) (found[`${color} import-reveal`] ??= []).push(...issues);
  await reveal.getByRole('button', { name: words.notNow, exact: true }).click();
  await reveal.waitFor({ state: 'detached' });
}

// Protect your bleib: the kit, then Time Machine's folder step (the chosen folder in the row, one action), then the moment.
async function protect(page, color) {
  await page.evaluate(() => { location.hash = 'protect'; });
  const sheet = page.getByRole('dialog', { name: 'Protect your bleib' });
  await sheet.getByLabel('Passphrase', { exact: true }).fill('offline geometry fixture passphrase');
  await measure(page, 'protect-kit', color);
  const [kit] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Save Recovery Kit', exact: true }).click()]);
  const choose = sheet.getByRole('button', { name: 'Choose…', exact: true });
  await choose.waitFor();
  if (await sheet.getByRole('switch').count()) (found[`${color} protect-folder`] ??= []).push('the folder step shows a switch');
  await measure(page, 'protect-folder', color);
  await choose.click();
  await sheet.getByRole('button', { name: 'Choose Again…', exact: true }).waitFor();
  await sheet.locator('.owner-cell').getByText('Backups', { exact: true }).waitFor();
  const footer = await sheet.locator('.sheet-actions button').evaluateAll(nodes => nodes.map(node => (node.querySelector('.action-label') ?? node).textContent));
  if (footer.join('|') !== 'Not Now|Back Up Automatically') (found[`${color} protect-folder`] ??= []).push('the footer reads ' + footer.join(', '));
  await measure(page, 'protect-folder-chosen', color);
  await sheet.getByRole('button', { name: 'Back Up Automatically', exact: true }).click();
  await sheet.getByRole('heading', { name: 'Backed up.', exact: true }).waitFor();
  await measure(page, 'protect-done', color);
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await sheet.waitFor({ state: 'detached' });
  return kit.path();
}

// Restore previews the missing memories and adds them from the same sheet after both files are verified.
async function restoreHere(page, color, kitPath, backupPath) {
  const index = await owner({ action: 'memory-index', offset: 0 }, page);
  const lost = index.items.find(item => item.title === 'I work as an editor.');
  await owner({ action: 'delete', id: lost.id, version: lost.version }, page);
  await page.locator('.owner-nav').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.locator('[data-settings-link="backup"]').click();
  const row = page.locator('[data-settings-pane="backup"] .owner-cell').filter({ hasText: 'Restore memories from a backup' });
  await row.getByRole('button', { name: 'Restore from Backup…', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Restore a Backup' });
  for (const [name, path] of [['Choose Encrypted Backup…', backupPath], ['Choose Recovery Kit…', kitPath]]) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet.getByRole('button', { name, exact: true }).click()]);
    await chooser.setFiles(path);
  }
  await sheet.getByRole('button', { name: 'Open Backup', exact: true }).click();
  await sheet.getByRole('listitem').filter({ hasText: /^I work as an editor\.$/u }).waitFor();
  await measure(page, 'restore-review', color);
  await sheetFooter(sheet, color, 'restore-review');
  if (await page.locator('dialog[open]').count() !== 1) (found[`${color} restore-review`] ??= []).push('the restore opens a second sheet');
  await sheet.getByRole('button', { name: 'Add Memories', exact: true }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await sheet.waitFor({ state: 'detached' });
  const back = await owner({ action: 'memory-index', offset: 0 }, page);
  if (!back.items.some(item => item.title === 'I work as an editor.')) (found[`${color} restore-review`] ??= []).push('the restore did not bring the memory back');
}

// TipKit: a popover tip shows all its text, stays in the window and covers no heading or Back; the list keeps one band.
function tipIssues() {
  const issues = [];
  for (const tip of document.querySelectorAll('.tip-popover:popover-open')) {
    const box = tip.getBoundingClientRect();
    if (tip.scrollWidth > tip.clientWidth + 1 || tip.scrollHeight > tip.clientHeight + 1) issues.push('a popover tip clips its text');
    if (box.left < 0 || box.right > innerWidth) issues.push('a popover tip leaves the window');
    for (const node of document.querySelectorAll('.pane-title, .detail-back, .memory-detail-title, .split-detail h1, .split-detail h2')) {
      const rect = node.getBoundingClientRect();
      if (!tip.contains(node) && node.checkVisibility() && rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top)
        issues.push('a popover tip covers ' + (node.getAttribute('aria-label') || node.textContent).trim().slice(0, 30));
    }
  }
  const bands = [...document.querySelectorAll('.memory-list-header > :is(.nudge-row, .library-tip, .memory-nudge)')]
    .filter(node => node.checkVisibility() && node.getBoundingClientRect().height > 0);
  if (bands.length > 1) issues.push(`${bands.length} bands sit above the list`);
  return issues;
}

// A window tell sits top right under the toolbar band (at the foot of a narrow window) and never covers the detail
// heading or a toolbar or band control (loop 1 P1-10).
function tellIssues() {
  const issues = [];
  const tells = [...document.querySelectorAll('.owner-window .status-banner > *, body.owner > .surface.chat-tells > *')]
    .filter(node => node.checkVisibility() && node.getBoundingClientRect().height > 0);
  // A heading is measured by its text, a control by its box.
  const extent = node => {
    if (node.matches('button')) return [node.getBoundingClientRect()];
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()];
  };
  for (const tell of tells) {
    const box = tell.getBoundingClientRect();
    if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight) issues.push('a tell leaves the window');
    for (const node of document.querySelectorAll('.split-detail h1, .memory-detail-title, .owner-toolbar button, ' +
      '.memory-detail-toolbar button, .memory-list-header button')) {
      if (node.checkVisibility() && extent(node).some(rect => rect.width && rect.left < box.right && rect.right > box.left &&
        rect.top < box.bottom && rect.bottom > box.top))
        issues.push('a tell covers ' + (node.getAttribute('aria-label') || node.textContent).trim().slice(0, 30));
    }
  }
  return issues;
}

// Paired sheet actions keep Cancel leading and the default trailing on one line.
async function sheetFooter(sheet, color, name, cancel = 'Cancel', primaryName) {
  const footer = await sheet.locator('.sheet-actions > button:not([hidden])').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    return { name: (node.querySelector('.action-label') ?? node).textContent.trim(), primary: node.classList.contains('primary'),
      top: box.top, left: box.left, right: box.right,
      trailing: Math.round(node.parentElement.getBoundingClientRect().right - box.right) };
  }));
  const last = footer.at(-1);
  if ((primaryName && footer.length !== 2) || footer[0]?.name !== cancel || !last?.primary ||
      (primaryName && last.name !== primaryName) || last.trailing !== 0 || footer[0].right > last.left ||
      footer.some(item => item.top !== footer[0].top))
    (found[`${color} ${name}`] ??= []).push('the footer reads ' + JSON.stringify(footer));
}

// Edit opens a sheet over the window (macOS 27). Delete in it deletes at once with Undo, so no alert opens (loop 4 P2-12).
async function sheets(page, color) {
  await page.locator('.memory-choice').filter({ hasText: 'I prefer aisle seats.' }).click();
  await page.locator('.memory-detail-title').filter({ hasText: /^I prefer aisle seats\.$/u }).waitFor();
  await page.locator('.memory-detail-toolbar').getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit memory', exact: true });
  await editor.locator('textarea').waitFor();
  await measure(page, 'memory-edit-sheet', color);
  await sheetFooter(editor, color, 'memory-edit-sheet');
  await page.setViewportSize({ width: 360, height: 800 });
  await measure(page, 'memory-edit-sheet-360', color);
  await sheetFooter(editor, color, 'memory-edit-sheet-360', 'Cancel', 'Done');
  const width = await editor.evaluate(node => node.getBoundingClientRect().width);
  if (width !== 360) (found[`${color} memory-edit-sheet-360`] ??= []).push(`the narrow sheet is ${width} px wide`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('Escape');
  await editor.waitFor({ state: 'detached' });
}

// The Activity receipt of a real three-detail add with a long purpose (loop 2 P1-3, P2-12): each label stays on one
// line, a value trails or wraps onto its own line leading-aligned, Why names the task, the list row says what went,
// Not shared lines up with what was sent, and Exact text and More details open with the Mac disclosure chevron.
async function activityReceipt(page, chat, cdp, say, color, base) {
  const key = `${color} ${say.locale} activity-receipt`;
  const inShadow = async (declaration, args = []) => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const roots = [];
    const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
    walk(root);
    for (const shadow of roots) {
      const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
      const { result } = await cdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
        arguments: [{ objectId: object.objectId }, ...args.map(value => ({ value }))], returnByValue: true });
      if (result.value !== undefined && result.value !== null) return result.value;
    }
  };
  await chat.getByRole('textbox', { name: 'Message' }).focus();
  // Each character as its own key, as a German keyboard sends ä.
  for (const letter of say.trip) {
    if (/^[\x20-\x7e]$/u.test(letter)) await chat.keyboard.press(letter);
    else for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, key: letter, ...(type === 'keyDown' && { text: letter, unmodifiedText: letter }) });
  }
  let add;
  for (let i = 0; i < 200 && !add; i++) {
    add = await inShadow('function (root) { const box = root.querySelector(".chat-add .share-confirm:not([aria-disabled], :disabled)")?.getBoundingClientRect(); return box && [box.left + box.width / 2, box.top + box.height / 2]; }');
    if (!add) await delay(50);
  }
  if (!add) throw new Error('no ask for the trip in ' + key);
  await chat.mouse.click(add[0], add[1]);
  const draft = chat.getByRole('textbox', { name: 'Message' });
  await draft.filter({ hasText: say.tripLine }).waitFor().catch(async error => {
    throw new Error(`${key} draft after Add: ${JSON.stringify(await draft.innerText())}`, { cause: error });
  });
  await chat.locator('#provider-send').click();
  for (let i = 0; i < 200; i++) {
    const items = await page.evaluate(() => chrome.runtime.sendMessage({ action: 'owner', command: { action: 'receipts', offset: 0 } }));
    if (items.value?.items?.[0]?.insertion === 'sent') break;
    await delay(50);
  }
  await page.goto(base + '/owner.html#receipts');
  const card = page.locator('.activity-inspector .receipt-card');
  await card.waitFor();
  await measure(page, `activity-receipt-${say.locale}`, color);
  const shape = await page.evaluate(() => {
    const card = document.querySelector('.activity-inspector .receipt-card');
    const lines = node => { const range = document.createRange(); range.selectNodeContents(node); return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size; };
    const rows = [...card.querySelectorAll('.text-rows .owner-cell')].map(cell => {
      const [label, value] = [cell.querySelector(':scope > .cell-copy'), cell.querySelector(':scope > .secondary')];
      const [l, v] = [label.getBoundingClientRect(), value.getBoundingClientRect()];
      return { label: label.textContent, value: value.textContent, labelLines: lines(label),
        placed: Math.abs(v.left - l.left) <= 0.5 && v.top >= l.bottom && getComputedStyle(value).textAlign === 'start' };
    });
    const pills = [...card.querySelectorAll('.shared-values')].map(list => Math.round(list.firstElementChild?.getBoundingClientRect().left ?? -1));
    const summaries = [...card.querySelectorAll('details > summary')].map(summary => ({ chevron: Boolean(summary.querySelector('.chevron')),
      marker: getComputedStyle(summary).display === 'list-item' }));
    return { rows, pills, summaries, subtitle: document.querySelector('.split-list .memory-choice[aria-pressed="true"] .secondary, .split-list .memory-choice .secondary')?.textContent };
  });
  const issues = [];
  for (const row of shape.rows) {
    if (row.labelLines !== 1) issues.push(`the ${row.label} label folds over ${row.labelLines} lines`);
    if (!row.placed) issues.push(`the ${row.label} value does not sit below its label`);
  }
  const why = shape.rows.find(row => row.label === say.why)?.value;
  if (why !== say.task) issues.push(`Why reads ${JSON.stringify(why)}, not the task`);
  if (shape.subtitle !== say.subtitle) issues.push(`the list row reads ${JSON.stringify(shape.subtitle)}`);
  if (shape.pills.length !== 2 || shape.pills[0] !== shape.pills[1]) issues.push(`Not shared and the sent pills start at ${shape.pills.join(' and ')}`);
  if (shape.summaries.length !== 2 || shape.summaries.some(item => !item.chevron || item.marker)) issues.push('a disclosure is not the Mac chevron: ' + JSON.stringify(shape.summaries));
  // A value too long for one line wraps under its label, leading-aligned, and the label still
  // doesn't fold: the review's "W / h / y".
  const long = await page.evaluate(() => {
    const value = document.querySelector('.activity-inspector .receipt-card .text-rows .owner-cell > .secondary');
    const label = value.previousElementSibling;
    const before = value.textContent;
    value.textContent = 'claude-code · claude-opus · api.anthropic.example · observed from the tool that asked for this detail, ' +
      'on this device, while you worked in the project folder';
    const [l, v] = [label.getBoundingClientRect(), value.getBoundingClientRect()];
    const result = { label: l.height, value: v.height, stacked: Math.abs(v.left - l.left) <= 0.5 && v.top >= l.bottom, start: getComputedStyle(value).textAlign === 'start' };
    value.textContent = before;
    return result;
  });
  if (long.value < 2 * long.label || long.label > 20 || !long.stacked || !long.start) issues.push('a long value does not wrap under its label, leading-aligned: ' + JSON.stringify(long));
  await page.locator('.receipt-disclosure summary').first().click();
  await measure(page, `activity-receipt-open-${say.locale}`, color);
  const turns = await page.evaluate(() => {
    const [open, closed] = ['[open]', ':not([open])'].map(state => document.querySelector(`.receipt-disclosure${state} > summary .chevron`));
    return Boolean(open && closed) && getComputedStyle(open).transform !== getComputedStyle(closed).transform;
  });
  if (!turns) issues.push('the open disclosure chevron does not turn');
  // The exact text reads as plain secondary text, as the chat receipt's does (loop 2 P2-3), never as a text field.
  const exact = await page.evaluate(() => {
    const text = document.querySelector('.receipt-disclosure[open] .receipt-exact');
    if (!text) return null;
    const style = getComputedStyle(text);
    return { border: style.borderTopWidth, background: style.backgroundColor, field: text.matches('pre, textarea, input') };
  });
  if (!exact || exact.border !== '0px' || exact.field || !/rgba\(0, 0, 0, 0\)|transparent/u.test(exact.background)) {
    issues.push('the exact text is drawn as a field: ' + JSON.stringify(exact));
  }
  const details = card.locator('.receipt-disclosure').last().locator('summary');
  await details.press('Enter');
  assert.equal(await details.evaluate(node => node.matches(':focus-visible')), true);
  await details.evaluate(node => node.blur());
  assertReceiptGeometry(await receiptGeometry(card));
  await page.setViewportSize({ width: 360, height: 800 });
  assertReceiptGeometry(await receiptGeometry(card));
  await measure(page, `activity-receipt-360-${say.locale}`, color);
  await page.setViewportSize({ width: 1280, height: 800 });
  if (issues.length) (found[key] ??= []).push(...issues);
}

// Every switch in the bleib window confirms itself, as in System Settings: flipping it moves no other row (±0.5 px),
// adds or removes nothing and changes no description. The checked switch uses the active accent. Each switch is put back as it was.
function switchSnapshot(scope) {
  const root = document.querySelector(scope);
  const nodes = [...root.querySelectorAll('.grouped-list, .group-rows > *, .owner-cell, .group-footer, .group-heading, .status, .alert, p, h2, h3')]
    .filter(node => node.checkVisibility());
  return { boxes: nodes.map(node => { const box = node.getBoundingClientRect(); return [box.x, box.y, box.width, box.height]; }),
    names: nodes.map(node => (node.className || node.tagName).toString().slice(0, 24)), text: root.innerText };
}

function switchInk(input) {
  const channels = value => (value.match(/[\d.]+/gu) ?? []).slice(0, 3).map(part => Number(part) / 255);
  const luminance = value => channels(value).map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
    .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
  const track = input.nextElementSibling;
  let cell = track;
  while (cell && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(cell).backgroundColor)) cell = cell.parentElement;
  const onCard = input.closest('.bleib-card, .chat-ask, .guidance-tip, .tour-card');
  const probe = document.createElement('span');
  probe.style.color = onCard ? 'var(--notice-ink)' : 'var(--system-green)';
  probe.style.backgroundColor = onCard ? 'var(--tell-fill)' : 'var(--switch-knob-color)';
  track.append(probe);
  const accent = getComputedStyle(probe).color;
  const knobColour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const fill = getComputedStyle(track).backgroundColor;
  const knob = getComputedStyle(track, '::after').backgroundColor;
  const surface = getComputedStyle(cell ?? document.body).backgroundColor;
  return { fill, accent, knob, knobColour, onCard: Boolean(onCard), knobOnFill: contrast(knob, fill), state: Math.max(contrast(fill, surface), contrast(knob, surface)) };
}

async function switchesIn(page, scope, where, key) {
  const problems = [];
  const switches = page.locator(`${scope} input[role=switch]`);
  const count = await switches.count();
  let flipped = 0;
  for (let index = 0; index < count; index++) {
    const control = switches.nth(index);
    const name = await control.getAttribute('aria-label');
    const target = page.locator(scope).getByRole('switch', { name, exact: true });
    const shell = page.locator(`${scope} .check`).filter({ has: page.getByRole('switch', { name, exact: true }) });
    if (!await shell.isVisible() || await target.isDisabled()) continue;
    const flip = async () => {
      await shell.click();
      for (let i = 0; i < 100 && await target.isDisabled().catch(() => false); i++) await delay(30);
      await delay(500);
    };
    const was = await target.isChecked();
    flipped++;
    const ink = async () => {
      let value = await target.evaluate(switchInk);
      // The working-rule detail can redraw the switch while Chrome is reading its computed colors.
      for (let attempt = 0; attempt < 5 && !value.fill; attempt++) {
        await delay(100);
        value = await target.evaluate(switchInk);
      }
      if (value.fill !== value.accent || value.knob !== value.knobColour || (value.knobOnFill < 3 || value.state < 3))
        problems.push(`${where} “${name}” on is not ${value.onCard ? 'notice ink with a 3:1 knob' : 'the accent with a 3:1 knob'}: ${JSON.stringify(value)}`);
    };
    if (was) await ink();
    const before = await page.evaluate(switchSnapshot, scope);
    await flip();
    const after = await page.evaluate(switchSnapshot, scope);
    const label = `${where} “${name}” ${was ? 'off' : 'on'}`;
    if (before.names.join() !== after.names.join()) problems.push(`${label} adds or removes rows: ${before.boxes.length} → ${after.boxes.length}`);
    else {
      const moved = before.boxes.flatMap((box, row) => box.some((value, side) => Math.abs(value - after.boxes[row][side]) > 0.5)
        ? [`${before.names[row]} ${box.join(',')} → ${after.boxes[row].join(',')}`] : []);
      if (moved.length) problems.push(`${label} moves ${moved.slice(0, 3).join('; ')}`);
    }
    if (before.text !== after.text) problems.push(`${label} changes the text: ${JSON.stringify(after.text.slice(0, 160))}`);
    // A switch that asks for more first (Automatic Backups' folder) opens its sheet; it is cancelled here.
    if (await page.locator('dialog[open]').count() && scope !== 'dialog[open]') {
      await page.keyboard.press('Escape');
      await page.locator('dialog[open]').waitFor({ state: 'detached' });
    }
    const checked = await target.isChecked();
    if (checked && !was) await ink();
    if (checked !== was) await flip();
    if (await target.isChecked() !== was) problems.push(`${where} “${name}” did not go back to ${was ? 'on' : 'off'}`);
  }
  if (problems.length) (found[key] ??= []).push(...problems);
  return flipped;
}

const windowWords = {
  'en-US': { locale: 'en-US', more: 'Other Options', passphrase: 'Use a Passphrase Instead', create: 'Create Your bleib',
    trip: 'Plan a long weekend in Lisbon in March', tripLine: 'About me: I prefer aisle seats. I am vegetarian. I prefer travelling by train.',
    why: 'Why', task: 'Trip planning', subtitle: 'Trip planning · Aisle seat, Vegetarian, Train', edit: 'Edit', rule: 'Use British spelling.',
    checks: { 'recovery-kit': ['Recovery kit', 'Not saved yet'], 'backup-recent': ['Backup', 'No backup yet'], 'ai:chatgpt': ['ChatGPT', 'Allowed'] },
    memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food'],
      ['I prefer travelling by train.', 'preferences', 'travel'], ['I work as an editor.', 'work'], ['I have asthma.', 'health']] },
  'de-DE': { locale: 'de-DE', more: 'Weitere Optionen', passphrase: 'Passphrase verwenden', create: 'Dein bleib erstellen',
    trip: 'Plane ein langes Wochenende in Lissabon im März', tripLine: 'Über mich: Ich bevorzuge einen Gangplatz. Ich esse vegetarisch. Ich reise am liebsten mit dem Zug.',
    why: 'Warum', task: 'Reiseplanung', subtitle: 'Reiseplanung · Gangplatz, Vegetarisch, Zug', edit: 'Bearbeiten', rule: 'Schreib in britischem Englisch.',
    checks: { 'recovery-kit': ['Wiederherstellungspaket', 'Noch nicht gesichert'], 'backup-recent': ['Sicherung', 'Noch keine Sicherung'], 'ai:chatgpt': ['ChatGPT', 'Erlaubt'] },
    memories: [['Ich bevorzuge einen Gangplatz.', 'preferences', 'travel'], ['Ich esse vegetarisch.', 'preferences', 'food'],
      ['Ich reise am liebsten mit dem Zug.', 'preferences', 'travel'], ['Ich arbeite als Redakteurin.', 'work'], ['Ich habe Asthma.', 'health']] },
};

async function measurePrivateAsk(context, locale, color) {
  const chat = await context.newPage();
  const key = `${color} ${locale} private-ask-360`;
  try {
    await chat.setViewportSize({ width: 360, height: 800 });
    await chat.goto('https://chatgpt.com/?geometry-private');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    const editor = chat.getByRole('textbox', { name: 'Message' });
    await editor.pressSequentially(locale === 'de-DE' ? 'Plane eine Wanderung fürs Wochenende.' : 'Plan a hike for this weekend.');
    const frame = await askFrame(chat);
    await frame.evaluate(async () => { await document.fonts.ready; });
    const notice = frame.locator('.private-notice');
    const shape = await notice.evaluate(privateNoticeGeometry);
    if (!shape.contained || shape.truncated || Math.abs(shape.spare) > 0.5 || Math.abs(shape.leading) > 0.5)
      (found[key] ??= []).push(`the short Private capsule does not fit its lock, label and ×: ${JSON.stringify(shape)}`);
    const box = await (await frame.frameElement()).boundingBox();
    const composer = await chat.locator('form[data-type="unified-composer"]').boundingBox();
    if (Math.abs(box.x - composer.x) > 0.5 || Math.abs(composer.y - box.y - box.height - 8) > 0.5 || box.width > composer.width + 0.5)
      (found[key] ??= []).push(`the sealed rectangle is outside the leading composer band: ${JSON.stringify({ box, composer })}`);
    await chat.screenshot({ path: join(output, `${color}-private-ask-360-${locale}.png`), animations: 'disabled' });
    surfaces++;
  } finally { await chat.close(); }
}

async function windowLocale(color, locale) {
  const say = windowWords[locale];
  const key = `${color} ${locale} switches`;
  const path = await mkdtemp(join(tmpdir(), 'bleib-geometry-'));
  const browser = await brandedChrome(locale, color, true);
  try {
    await cp(resolve(dir, 'dist/chrome'), path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      if (!providerHosts[url.host]) return route.abort();
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths.chatgpt.chat, url.origin)).replace('</main>', marker + '</main>') });
    });
    await browser.context.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Backups', { create: true });
    });
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    let page;
    for (let i = 0; i < 200 && !page; i++) {
      page = browser.context.pages().find(item => item.url() === base + '/owner.html');
      if (!page) await delay(30);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    // At 200% zoom long setup actions must stay inside the compact footer, including German labels.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.evaluate(async () => { const tab = await chrome.tabs.getCurrent(); await chrome.tabs.setZoom(tab.id, 2); });
    const setupFooter = page.locator('.setup-flow .setup-actions');
    await setupFooter.waitFor();
    await delay(250);
    surfaces++;
    await page.screenshot({ path: join(output, `${color}-setup-zoom-${locale}.png`), animations: 'disabled' });
    const zoomed = await setupFooter.evaluate(row => {
      const bounds = row.getBoundingClientRect();
      const controls = [...row.querySelectorAll(':scope > button, :scope > .menu-anchor > .menu-trigger')]
        .filter(node => node.checkVisibility());
      return { count: controls.length, clipped: controls.filter(node => {
          const box = node.getBoundingClientRect();
          return box.left < bounds.left - 0.5 || box.right > bounds.right + 0.5 ||
            node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1;
        }).map(node => node.textContent.trim()) };
    });
    if (zoomed.count !== 2) (found[`${color} ${locale} setup-zoom`] ??= []).push(`setup shows ${zoomed.count} actions at 200%`);
    if (zoomed.clipped.length) (found[`${color} ${locale} setup-zoom`] ??= []).push(`setup actions clip at 200%: ${zoomed.clipped.join(', ')}`);
    await page.evaluate(async () => { const tab = await chrome.tabs.getCurrent(); await chrome.tabs.setZoom(tab.id, 1); });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: say.more, exact: true }).click();
    await page.getByRole('menuitem', { name: say.passphrase }).click();
    await chooseOwnPassphrase(page);
    await page.getByLabel('Passphrase', { exact: true }).first().fill('offline geometry fixture passphrase');
    await page.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill('offline geometry fixture passphrase');
    await page.getByRole('button', { name: say.create, exact: true }).click();
    await skipFirstImport(page, { feedback: 'full' });
    await chooseManualAdding(page);
    for (const [body, kind, category] of say.memories) await owner({ action: 'new-memory', body, kind, category, sensitive: kind === 'health' }, page);
    await owner({ action: 'working-rule-save', text: say.rule, fields: { target: 'all' } }, page);
    await giveChatAccess(page);
    const chat = await browser.context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    await chat.goto('https://chatgpt.com/');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    await activityReceipt(page, chat, await browser.context.newCDPSession(chat), say, color, base);
    await chat.close();
    await measurePrivateAsk(browser.context, locale, color);
    // Setup Check names each item and puts its state underneath (loop 2 P2-9).
    await page.goto(base + '/owner.html#settings/setupCheck');
    await page.locator('[data-check-id]').first().waitFor();
    for (const [check, lines] of Object.entries(say.checks)) {
      const read = (await page.locator(`[data-check-id="${check}"] .cell-copy`).innerText()).split('\n');
      if (JSON.stringify(read) !== JSON.stringify(lines)) (found[`${color} ${locale} setup-check`] ??= []).push(`${check} reads ${read.join(' · ')}`);
    }
    await measure(page, `setup-check-${locale}`, color);
    let switches = 0;
    for (const pane of ['suggestions', 'backup', 'chatAccess', 'unlockMethods', 'ais']) {
      await page.goto(base + '/owner.html#settings/' + pane);
      await page.locator(`[data-settings-pane="${pane}"] .grouped-list`).first().waitFor();
      await page.locator(`[data-settings-pane="${pane}"] input[role=switch]`).first().waitFor();
      await delay(400);
      switches += await switchesIn(page, `[data-settings-pane="${pane}"]`, pane, key);
      // Escape from Automatic Backups' sheet rightly leaves its switch ringed; the capture is of the pane at rest.
      await page.evaluate(() => document.activeElement?.blur());
      await measure(page, `switches-${pane}-${locale}`, color);
      // Loop 4 design P1-2: every row command and pop-up in a pane is one secondary push button: the secondary fill, edgeless
      // (founder, 13 Dec: no borders).
      const looks = await page.evaluate(pane => [...new Set([...document.querySelectorAll(`[data-settings-pane="${pane}"] .owner-cell > :is(button, .action):not(.primary, .plain, .done, .owner-cell), [data-settings-pane="${pane}"] .owner-cell > .menu-anchor > .menu-trigger`)]
        .filter(node => node.checkVisibility()).map(node => { const css = getComputedStyle(node); return [css.backgroundColor, css.boxShadow, css.minHeight, css.font].join(' | '); }))], pane);
      if (looks.length > 1 || looks.some(look => look.split(' | ')[1] !== 'none')) (found[`${color} ${locale} ${pane} row commands`] ??= []).push(`row commands are drawn ${looks.length} ways: ${looks.join(' / ')}`);
    }
    // A working rule's Enabled, and a memory's Private in its Edit sheet.
    await page.goto(base + '/owner.html#your');
    await page.locator('.memory-choice').filter({ hasText: say.rule }).click();
    await page.locator('.memory-detail-content input[role=switch]').waitFor();
    switches += await switchesIn(page, '.memory-detail-content', 'working rule', key);
    await page.locator('.memory-choice').filter({ hasText: say.memories[0][0] }).click();
    await page.locator('.memory-detail-toolbar').getByRole('button', { name: say.edit, exact: true }).click();
    await page.locator('dialog[open] input[role=switch]').waitFor();
    switches += await switchesIn(page, 'dialog[open]', 'edit sheet', key);
    await page.setViewportSize({ width: 360, height: 800 });
    const edit = page.locator('dialog[open]');
    const editName = `memory-edit-sheet-360-${locale}`;
    await measure(page, editName, color);
    await sheetFooter(edit, color, editName, locale === 'de-DE' ? 'Abbrechen' : 'Cancel', locale === 'de-DE' ? 'Fertig' : 'Done');
    await page.keyboard.press('Escape');
    await page.locator('dialog[open]').waitFor({ state: 'detached' });
    if (switches < 11) (found[key] ??= []).push(`only ${switches} switches were flipped`);
  } finally {
    await browser.close();
    await rm(path, { recursive: true, force: true });
  }
}

async function owner(command, page) {
  const reply = await page.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
  assert.equal(reply.state, 'owner_ok', command.action);
  return reply.value;
}

async function run(color) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-geometry-'));
  const browser = await brandedChrome('en-US', color, true);
  try {
    await cp(resolve(dir, 'dist/chrome'), path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      const site = providerHosts[url.host];
      if (!site) return route.abort();
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths[site].chat, url.origin)).replace('</main>', marker + '</main>') });
    });
    // A folder in the origin's private file system stands in for the native folder picker.
    await browser.context.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Backups', { create: true });
    });
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    let page;
    for (let i = 0; i < 200 && !page; i++) {
      page = browser.context.pages().find(item => item.url() === base + '/owner.html');
      if (!page) await delay(30);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Continue with Passkey', exact: true }).waitFor();
    // Setup Assistant leaves focus on the document when a page loads (blueprint 07, founder item 6).
    await setupStep(page, 'setup-passkey', color, true);
    await page.getByRole('button', { name: 'Other Options', exact: true }).click();
    await page.getByRole('menu', { name: 'Other Options' }).waitFor();
    await measure(page, 'setup-other-options', color);
    await page.getByRole('menuitem', { name: 'Restore Your bleib' }).click();
    await page.getByRole('button', { name: 'Choose Encrypted Backup…', exact: true }).waitFor();
    await setupStep(page, 'setup-restore', color);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Other Options', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
    // bleib suggests the passphrase first (founder, loop 5): the same panel, its primary in the same place.
    await page.getByRole('button', { name: 'Use This Passphrase', exact: true }).waitFor();
    await setupStep(page, 'setup-suggested', color);
    await chooseOwnPassphrase(page);
    await page.getByLabel('Passphrase', { exact: true }).first().waitFor();
    await setupStep(page, 'setup-passphrase', color);
    await page.getByLabel('Passphrase', { exact: true }).first().fill('offline geometry fixture passphrase');
    await page.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill('offline geometry fixture passphrase');
    await page.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
    // Bringing memories in is Setup Assistant's last page, in the same panel, before the wallet opens.
    const picker = page.getByRole('region', { name: 'Bring your memories' });
    await picker.waitFor();
    await page.reload();
    await picker.waitFor();
    await setupStep(page, 'import-picker', color, true);
    await chooseChatFeedback(page, 'full');
    await picker.getByRole('button', { name: 'Not Now', exact: true }).click();
    await page.locator('.owner-nav').waitFor();
    await chooseManualAdding(page);
    // The setup moment is the window's tell (the one success primitive, loop 1 P1-12), never a HUD over the empty state,
    // and the library's first tip waits until it has gone (P2-8).
    const moment = page.locator('.status-banner .notification');
    await moment.getByRole('heading', { name: 'That’s it.', exact: true }).waitFor();
    await measure(page, 'setup-complete', color);
    const welcome = await page.evaluate(() => {
      const tell = document.querySelector('.status-banner .notification').getBoundingClientRect();
      const covered = [...document.querySelectorAll('.empty-state *, .library-tip > *')].filter(node => {
        const box = node.getBoundingClientRect();
        return box.width && box.left < tell.right && box.right > tell.left && box.top < tell.bottom && box.bottom > tell.top;
      });
      return { hud: document.querySelectorAll('.moment-overlay').length, covered: covered.map(node => node.textContent.trim().slice(0, 30)) };
    });
    if (welcome.hud || welcome.covered.length) (found[`${color} setup-complete`] ??= []).push('the setup moment: ' + JSON.stringify(welcome));
    await moment.waitFor({ state: 'detached', timeout: 10_000 });
    await measure(page, 'library-empty', color);
    for (const [body, kind, category, sensitive] of [['I prefer aisle seats.', 'preferences', 'travel'], ['I like dark chocolate.', 'preferences', 'food'],
      ['I work as an editor.', 'work'], ['I have asthma.', 'health'], ['I prefer short answers.', 'preferences'],
      // Copies that differ only in punctuation merge by themselves (review P2-15); one kept Private waits in Review.
      ['I like dark chocolate', 'preferences', 'food', true]]) {
      await owner({ action: 'new-memory', body, kind, category, sensitive: kind === 'health' || sensitive === true }, page);
    }
    // Adding the same sentence again finds the first (30fe3e2), so the identical copy comes from an edit, as from a restore.
    const copy = await owner({ action: 'new-memory', body: 'I prefer brief replies.', kind: 'preferences', sensitive: false }, page);
    await owner({ action: 'edit', id: copy.id, version: 1, title: 'I prefer short answers.', body: 'I prefer short answers.', kind: 'preferences', sensitive: false }, page);
    await owner({ action: 'working-rule-save', text: 'Use British spelling.', fields: { target: 'all' } }, page);
    await giveChatAccess(page);
    await page.reload();
    await page.locator('.memory-choice').first().waitFor();
    // The identical copies merge on load and say so in a tell, which the measure checks against the heading and controls.
    const merged = page.locator('.status-banner .notification').filter({ hasText: 'Identical copies merged.' });
    await merged.waitFor();
    // The pointer rests on it, which holds it as on a macOS banner, so it is still there for each measure.
    await merged.hover();
    await measure(page, 'library', color);
    await page.setViewportSize({ width: 360, height: 800 });
    await merged.hover();
    await measure(page, 'library-360', color);
    if (!await merged.isVisible()) (found[`${color} library-360`] ??= []).push('the tell left before it was measured at 360 px');
    await page.mouse.move(0, 400);
    // Without a sidebar the categories are one pop-up button, never a row of pills (founder decision, 27 Nov).
    // The selected memory fills a 360 px window, so Back leads to the list first.
    const backToList = page.locator('.split-back:visible');
    if (await backToList.isVisible()) await backToList.click();
    const categories = page.locator('.category-popup .menu-trigger.pop-up');
    await categories.waitFor();
    if (await categories.count() !== 1 || await page.locator('.category-pill, .category-pills').count()) {
      (found[`${color} library-360`] ??= []).push('the narrow library needs one category pop-up and no pills');
    }
    await categories.click();
    await page.getByRole('menu', { name: /^Category, / }).waitFor();
    await measure(page, 'library-360-categories', color);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 800 });
    // At desktop widths the sidebar lists them under Your bleib and the list column has no pop-up.
    if (await page.locator('.owner-nav .sidebar-children .nav-item').count() < 2 || await categories.isVisible()) {
      (found[`${color} library`] ??= []).push('the sidebar must list the categories and the list column must not');
    }
    await page.getByRole('button', { name: 'Sort and view', exact: true }).click();
    await page.getByRole('menu', { name: 'Sort and view' }).waitFor();
    await measure(page, 'library-view-menu', color);
    await page.keyboard.press('Escape');
    // Select (LOOPFIX 6 finding 31): Select All and Done in the toolbar band, the count and Delete in the bar under the list.
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('checkbox').nth(0).click();
    await page.getByRole('checkbox').nth(1).click({ modifiers: ['Shift'] });
    await page.locator('.memory-select-footer').getByRole('button', { name: 'Delete', exact: true }).waitFor();
    await measure(page, 'library-select', color);
    await page.keyboard.press('Escape');
    await page.locator('.memory-select-toolbar').waitFor({ state: 'hidden' });
    for (const [title, name] of [['I have asthma.', 'library-private'], ['Use British spelling.', 'library-rule']]) {
      await page.locator('.memory-choice').filter({ hasText: title }).click();
      await page.locator('.memory-detail-title').filter({ hasText: title }).waitFor();
      await measure(page, name, color);
      // A read view has no Delete (decision 3) and no switch that cannot move (blueprint 02). Its Details hold only the
      // category pop-up and the Private switch, so marking a memory Private is two clicks (journey loop 4 P2-12); no pill
      // or other control. A working rule keeps its Enabled switch.
      const stray = await page.locator('.memory-detail-content').evaluate((root, memory) =>
        [...root.querySelectorAll('.destructive, input:disabled' + (memory ? ', section.grouped-list:first-of-type :is(button:not(.form-popup), input:not([role=switch]), .pill)' : ''))]
          .map(node => node.outerHTML.slice(0, 80)), name === 'library-private');
      if (stray.length) (found[`${color} ${name}`] ??= []).push(...stray.map(html => 'read view shows ' + html));
    }
    await sheets(page, color);
    const nav = page.locator('.owner-nav');
    for (const [link, name] of [['Review', 'review'], ['Activity', 'activity'], ['Settings', 'settings']]) {
      await nav.getByRole('link', { name: link, exact: true }).click();
      await page.locator('.owner-toolbar h1').filter({ hasText: link === 'Activity' ? /Activity/u : link }).first().waitFor();
      if (name === 'review') await page.locator('.review-split .memory-choice').first().waitFor();
      await measure(page, name, color);
      if (name === 'review') {
        await page.setViewportSize({ width: 360, height: 800 });
        await measure(page, 'review-360', color);
        await page.setViewportSize({ width: 1280, height: 800 });
        await importConflict(page, color);
      }
    }
    // Passkey & Passphrase is a navigation row showing today's method, and one click opens its pane.
    const method = await page.locator('[data-settings-link="unlockMethods"]').evaluate(row =>
      [row.tagName, row.querySelector('.row-accessory .secondary')?.textContent, Boolean(row.querySelector('.chevron'))]);
    if (JSON.stringify(method) !== '["BUTTON","Passphrase",true]') (found[`${color} settings`] ??= []).push('Passkey & Passphrase row: ' + JSON.stringify(method));
    for (const pane of ['backup', 'suggestions', 'chatAccess', 'unlockMethods', 'providerMemory', 'ais']) {
      await page.locator(`[data-settings-link="${pane}"]`).click();
      await page.locator(`[data-settings-pane="${pane}"] .grouped-list`).first().waitFor();
      await measure(page, 'settings-' + pane, color);
      if (pane === 'backup') {
        // Back Up Now asks for proof in a sheet: the field, then Cancel and the default trailing.
        await page.getByRole('button', { name: 'Back Up Now', exact: true }).click();
        const backup = page.locator('dialog.sheet[open]');
        await backup.getByLabel('Passphrase', { exact: true }).waitFor();
        await measure(page, 'backup-sheet', color);
        await sheetFooter(backup, color, 'backup-sheet');
        await page.keyboard.press('Escape');
        await backup.waitFor({ state: 'detached' });
      }
      if (pane === 'ais') {
        await page.locator('.workspace').evaluate(pane => pane.scrollTo(0, pane.scrollHeight));
        await measure(page, 'settings-ais-end', color);
        await page.locator('.workspace').evaluate(pane => pane.scrollTo(0, 0));
        await page.locator('[data-settings-pane="ais"] button').filter({ hasText: 'Claude Code' }).click();
        await page.locator('dialog[open] [data-copy-command]').waitFor();
        await measure(page, 'connect-app', color);
        // A command cut by its pill fades where it is cut and names itself in full (P2-20).
        const command = await page.locator('dialog[open] [data-copy-command]').evaluate(node => ({ cut: node.scrollWidth > node.clientWidth,
          fades: getComputedStyle(node).maskImage.includes('gradient'), full: node.title === node.textContent }));
        if (command.cut && !command.fades || !command.full) (found[`${color} connect-app`] ??= []).push('the command pill: ' + JSON.stringify(command));
        await page.keyboard.press('Escape');
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
      }
      await page.goBack();
      await page.locator('[data-settings-link="backup"]').waitFor();
    }
    // Delete Everything is NSAlert at its wide size for the typed confirmation, opening on Cancel.
    await page.getByRole('button', { name: 'Delete Everything', exact: true }).click();
    const erase = page.getByRole('alertdialog', { name: 'Delete everything in your bleib?' });
    await erase.waitFor();
    await measure(page, 'delete-everything-alert', color);
    if (!await erase.getByRole('button', { name: 'Cancel', exact: true }).evaluate(node => node === document.activeElement))
      (found[`${color} delete-everything-alert`] ??= []).push('the alert does not open on Cancel');
    await page.keyboard.press('Escape');
    await erase.waitFor({ state: 'detached' });
    await nav.getByRole('link', { name: 'Your bleib', exact: true }).click();
    await page.getByRole('button', { name: 'New memory', exact: true }).click();
    await page.locator('dialog[open]').waitFor();
    await measure(page, 'tell-bleib', color);
    // Messages' field: no ring when the sheet opens; a food like is saved as Food and shown as the memory itself.
    const tell = page.locator('dialog.chat-sheet');
    const ring = await tell.locator('.site-composer').evaluate(node => getComputedStyle(node).outlineStyle);
    if (ring !== 'none') (found[`${color} tell-bleib`] ??= []).push('the composer shows a ring on open');
    await tell.locator('textarea').fill('I love anchovies');
    await tell.locator('textarea').press('Enter');
    // Telling bleib is saving: no Save to bleib? card in between (journey loop 4 P1-6).
    const saved = tell.locator('.chat-saved .pill');
    await saved.waitFor();
    const pill = await saved.evaluate(node => {
      const trigger = node.querySelector(':scope > .pill-preview-trigger');
      const label = trigger?.querySelector('.pill-preview-label');
      const preview = node.querySelector(':scope > .pill-detail');
      return { text: label?.textContent.trim(), visible: label?.checkVisibility({ visibilityProperty: true }),
        symbol: trigger?.querySelector('.symbol')?.dataset.symbol,
        exact: preview?.querySelector('.pill-detail-words')?.textContent.trim(),
        described: !!preview?.id && trigger?.getAttribute('aria-describedby') === preview.id };
    });
    // The full fact also lives in the tooltip and announcer metadata; only the short label is drawn on the pill.
    if (pill.text !== 'Anchovies' || !pill.visible || pill.symbol !== 'restaurant')
      (found[`${color} tell-bleib-saved`] ??= []).push('the saved pill reads ' + JSON.stringify(pill));
    if (pill.exact !== 'I love anchovies' || !pill.described)
      (found[`${color} tell-bleib-saved`] ??= []).push('the saved pill full preview reads ' + JSON.stringify(pill));
    await measure(page, 'tell-bleib-saved', color);
    await page.keyboard.press('Escape');
    const kitPath = await protect(page, color);
    // With a folder chosen, Back Up Now writes there at once (Time Machine): no proof sheet, and the row shows the time.
    await page.locator('.owner-nav').getByRole('link', { name: 'Settings', exact: true }).click();
    await page.locator('[data-settings-link="backup"]').click();
    const backUpNow = page.locator('[data-settings-pane="backup"] .complete-action').filter({ hasText: 'Back Up Now' });
    await backUpNow.waitFor();
    await measure(page, 'backup-now-folder', color);
    await backUpNow.click();
    await page.getByRole('button', { name: 'Backed Up', exact: true }).waitFor();
    if (await page.locator('dialog[open]').count()) (found[`${color} backup-now-folder`] ??= []).push('Back Up Now opened a sheet with a folder chosen');
    // The backup it wrote to the folder is the one the restore below opens.
    const backupPath = join(path, 'restore-backup.age');
    await writeFile(backupPath, Buffer.from(await page.evaluate(async () => {
      const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Backups');
      const files = [];
      for await (const handle of folder.values()) if (handle.kind === 'file' && handle.name.endsWith('.age')) files.push(await handle.getFile());
      const latest = files.sort((a, b) => b.lastModified - a.lastModified)[0];
      return [...new Uint8Array(await latest.arrayBuffer())];
    })));
    await page.goBack();
    await restoreHere(page, color, kitPath, backupPath);
    // A new passkey ends on the founder's success moment (decision 4); the lock then offers it first.
    const webauthn = await browser.context.newCDPSession(page);
    await webauthn.send('WebAuthn.enable');
    await webauthn.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'usb',
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasHmacSecret: true, automaticPresenceSimulation: true } });
    await nav.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.locator('[data-settings-link="unlockMethods"]').click();
    await page.getByRole('button', { name: 'Set Up a Passkey', exact: true }).click();
    const enroll = page.getByRole('dialog', { name: 'Set Up a Passkey' });
    await enroll.getByLabel('Passphrase', { exact: true }).fill('offline geometry fixture passphrase');
    await enroll.getByRole('button', { name: 'Set Up a Passkey', exact: true }).click();
    await enroll.getByRole('heading', { name: 'Passkey ready.', exact: true }).waitFor();
    await measure(page, 'passkey-ready', color);
    await enroll.getByRole('button', { name: 'Done', exact: true }).click();
    await enroll.waitFor({ state: 'detached' });
    // Lock ends the window toolbar; light clicks it, dark uses the navigation menu's Lock, which shows the browser key.
    if (color === 'dark') {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.getByRole('button', { name: 'Main navigation', exact: true }).click();
      const item = page.getByRole('menuitem', { name: 'Lock', exact: true });
      if (await item.getAttribute('aria-keyshortcuts') !== 'Alt+Shift+L') (found[`${color} lock-menu`] ??= []).push('Lock in the menu lacks Alt+Shift+L');
      await item.click();
      await page.setViewportSize({ width: 1280, height: 800 });
    } else await page.locator('.toolbar-lock').click();
    const passkeyUnlock = page.getByRole('button', { name: 'Unlock with Passkey', exact: true });
    await passkeyUnlock.waitFor();
    // The lock screen says what state bleib is in, as "Passwords Is Locked" (loop-1 P2-17).
    if (!await page.getByRole('heading', { name: 'bleib is locked', exact: true }).isVisible())
      (found[`${color} lock-passkey`] ??= []).push('the lock screen is not titled “bleib is locked”');
    // With a passkey set up, the lock screen leads with it: one tap, so short timers never hurt (Passwords).
    if (!await passkeyUnlock.evaluate(node => node === document.activeElement && node.classList.contains('primary')))
      (found[`${color} lock-passkey`] ??= []).push('the passkey is not the focused default');
    await measure(page, 'lock-passkey', color);
    // Passwords centres its locked state: the bleib mark, the title and its line sit on the card's centre (±0.5 px).
    const offCentre = await page.locator('.lock-card').evaluate(card => {
      const box = card.getBoundingClientRect();
      const centre = box.left + box.width / 2;
      return [...card.querySelectorAll(':scope > :is(.lock-mark, h1, .lock-line)')].map(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const ink = node.matches('.lock-mark') ? node.getBoundingClientRect() : range.getBoundingClientRect();
        return Math.abs(ink.left + ink.width / 2 - centre);
      }).filter(gap => gap > 0.5);
    });
    if (offCentre.length) (found[`${color} lock-passkey`] ??= []).push(`the lock card's header is ${offCentre.join(', ')} px off centre`);
    // The lock footer is Setup Assistant's: the alternative leading and the unlock action trailing on one line.
    const footer = await page.locator('.lock-card .setup-actions').evaluate(row => [...row.children].map(node => node.getBoundingClientRect())
      .map(box => ({ top: box.top, bottom: box.bottom, left: box.left })));
    if (footer.length !== 2 || footer[0].top !== footer[1].top || footer[0].left >= footer[1].left)
      (found[`${color} lock-passkey`] ??= []).push('the lock footer is not one line with the alternative leading');
    await page.getByRole('button', { name: 'Other Ways to Unlock', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Passphrase', exact: true }).click();
    await page.getByLabel('Passphrase', { exact: true }).waitFor();
    await measure(page, 'lock', color);
    await page.getByRole('button', { name: 'Other Ways to Unlock', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Open with Recovery Kit', exact: true }).click();
    // Recovery replaces the lock panel's contents; nothing stacks on the lock card.
    await page.getByRole('region', { name: 'Open with Recovery Kit' }).waitFor();
    if (await page.locator('dialog[open]').count()) (found[`${color} lock-recovery`] ??= []).push('recovery opens a sheet over the lock panel');
    await measure(page, 'lock-recovery', color);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByLabel('Passphrase', { exact: true }).first().fill('offline geometry fixture passphrase');
    await page.keyboard.press('Enter');
    await page.locator('.owner-nav').waitFor();
    // A successful passphrase unlock is remembered across reloads, including in the toolbar popup.
    await page.locator('.toolbar-lock').click();
    const phrase = page.locator('.lock-card').getByLabel('Passphrase', { exact: true });
    await phrase.waitFor();
    await page.reload();
    await phrase.waitFor();
    assert.equal(await phrase.evaluate(node => document.activeElement === node), true);
    const lockedPopup = await browser.context.newPage();
    await lockedPopup.goto(base + '/popup.html');
    await lockedPopup.locator('.lock-card').getByLabel('Passphrase', { exact: true }).waitFor();
    await lockedPopup.close();
    await page.bringToFront();
    await page.getByRole('button', { name: 'Other Ways to Unlock', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Unlock with Passkey', exact: true }).click();
    await passkeyUnlock.click();
    await page.locator('.owner-nav').waitFor();
    // The successful passkey now leads again and starts immediately in the chat's unlock window.
    await page.locator('.toolbar-lock').click();
    await passkeyUnlock.waitFor();
    await page.evaluate(() => { location.hash = '#unlock/chatgpt'; });
    if (!await page.locator('.owner-nav').waitFor({ timeout: 5000 }).then(() => true, () => false))
      (found[`${color} unlock-window`] ??= []).push('the chat’s unlock panel did not ask for the passkey at once');
    else if (!page.url().endsWith('#your')) (found[`${color} unlock-window`] ??= []).push('after unlocking in a tab the page stays on ' + page.url());

    const popup = await browser.context.newPage();
    await popup.setViewportSize({ width: 344, height: 600 });
    await popup.goto(base + '/popup.html');
    await popup.locator('main#app > *').first().waitFor();
    await measure(popup, 'popup', color);
    // Menu rows (Passwords' menu-bar window): the control height, text-led (macOS 27 hides menu-item symbols, loop 2
    // P2-6) with every label on one inset, a full-width highlight; the search is the quiet fill capsule with no edge,
    // also while typing.
    const menuRows = await popup.evaluate(() => {
      const rows = [...document.querySelectorAll('.popup-main > .module-list > .owner-cell')];
      const module = document.querySelector('.popup-module').getBoundingClientRect();
      const search = document.querySelector('.search-field input');
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      const style = getComputedStyle(search);
      return { heights: [...new Set(rows.map(row => row.getBoundingClientRect().height))],
        symbols: rows.filter(row => row.querySelector('.row-symbol')).length,
        labels: [...new Set(rows.map(row => Math.round(row.querySelector('strong').getBoundingClientRect().left)))],
        edges: [...new Set(rows.map(row => Math.round(row.getBoundingClientRect().left - module.left)))],
        searchEdge: style.borderTopWidth !== '0px' || style.boxShadow !== 'none' || style.outlineStyle !== 'none' && document.activeElement === search };
    });
    if (JSON.stringify(menuRows.heights) !== '[32]' || menuRows.symbols || menuRows.labels.length !== 1 || JSON.stringify(menuRows.edges) !== '[6]' || menuRows.searchEdge) {
      (found[`${color} popup`] ??= []).push('popup menu rows or search: ' + JSON.stringify(menuRows));
    }
    // No dead ends: another surface opens the exact place it names, in one click, in the one bleib window.
    for (const [place, hash, ready] of [['defaults', '#settings/defaults', '[data-settings-pane="defaults"] .grouped-list'],
      ['unlockMethods', '#settings/unlockMethods', '[data-settings-pane="unlockMethods"] .grouped-list'],
      ['setupCheck', '#settings/setupCheck', '[data-settings-pane="setupCheck"] .grouped-list'],
      ['whatsNew', '#settings/whatsNew', '[data-settings-pane="whatsNew"] .grouped-list'],
      ['working-rules', '#your/working-rules', '.owner-nav .nav-item[data-key="working-rules"][aria-current="page"]']]) {
      const reply = await popup.evaluate(place => chrome.runtime.sendMessage({ action: 'open-place', place }), place);
      await page.waitForURL(url => url.hash === hash).catch(() => {});
      const arrived = reply.state === 'opened' && new URL(page.url()).hash === hash &&
        await page.locator(ready).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
      if (!arrived) (found[`${color} one-click-${place}`] ??= []).push(`open-place ${place} answered ${reply.state} at ${page.url()}`);
    }
    if ((await popup.evaluate(() => chrome.runtime.sendMessage({ action: 'open-place', place: '../owner' }))).state !== 'invalid')
      (found[`${color} one-click`] ??= []).push('open-place accepts an unknown place');
    await popup.close();
    // While no AI is allowed the popup teaches Use bleib with an AI with a tip, its row staying in place (loop 2 P2-6);
    // its subview replaces the rows and fits 600 px in German too.
    const quiet = Object.fromEntries(['chatgpt', 'claude', 'gemini'].map(site => ['muted:' + site, true]));
    await setPolicyKeys(page, quiet);
    for (const german of [false, true]) {
      const view = await browser.context.newPage();
      if (german) await view.addInitScript(() => Object.defineProperty(navigator, 'language', { get: () => 'de-DE' }));
      await view.setViewportSize({ width: 344, height: 600 });
      await view.goto(base + '/popup.html');
      const suffix = german ? '-de' : '';
      const access = view.locator('.popup-main > .module-list > .owner-cell').filter({ hasText: german ? 'bleib mit einer KI nutzen' : 'Use bleib with an AI' });
      await access.waitFor();
      if (!german) {
        await view.locator('[data-tip="popup-chat-access"]').waitFor();
        if (!await access.evaluate(row => row === row.parentElement.lastElementChild))
          (found[`${color} popup-chat-access-tip`] ??= []).push('Use bleib with an AI moved from its place');
        await measure(view, 'popup-chat-access-tip', color);
      }
      await access.click();
      await view.getByRole('button', { name: german ? 'Zurück' : 'Back', exact: true }).waitFor();
      await view.getByRole('button', { name: 'ChatGPT', exact: true }).click();
      await view.getByRole('button', { name: german ? 'Zugriff erlauben' : 'Allow Access', exact: true }).waitFor();
      const subview = await view.evaluate(() => ({ rows: document.querySelector('.popup-main')?.checkVisibility() ?? false,
        height: document.scrollingElement.scrollHeight, back: document.querySelector('.popup-header .detail-back')?.getBoundingClientRect().height }));
      if (subview.rows) (found[`${color} popup-site-access${suffix}`] ??= []).push('the subview is appended under the main rows');
      if (subview.height > 600) (found[`${color} popup-site-access${suffix}`] ??= []).push(`the subview is ${subview.height} px tall`);
      if (subview.back !== 32) (found[`${color} popup-site-access${suffix}`] ??= []).push(`Back is ${subview.back} px`);
      await measure(view, 'popup-site-access' + suffix, color);
      await view.keyboard.press('Escape');
      await view.locator('.popup-main').waitFor();
      await view.close();
    }
    await setPolicyKeys(page, Object.fromEntries(Object.keys(quiet).map(key => [key, undefined])));

    const chat = await browser.context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    await chat.goto('https://chatgpt.com/');
    const cdp = await browser.context.newCDPSession(chat);
    // bleib's chat layer is a closed shadow root, reached through the DevTools protocol.
    const inShadow = async (declaration, args = []) => {
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const roots = [];
      const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
      walk(root);
      const results = [];
      for (const shadow of roots) {
        const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
        const { result } = await cdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
          arguments: [{ objectId: object.objectId }, ...args.map(value => ({ value }))], returnByValue: true });
        results.push(result.value);
      }
      return results;
    };
    const waitShadow = async selector => {
      for (let i = 0; i < 300; i++) {
        if ((await inShadow('function (root, selector) { return Boolean(root.querySelector(selector)); }', [selector])).some(Boolean)) return;
        await delay(50);
      }
      throw new Error('Missing ' + selector);
    };
    await waitShadow('aside');
    await chat.getByRole('textbox', { name: 'Message' }).pressSequentially('Plan a weekend in Lisbon');
    await waitShadow('.chat-ask');
    await delay(300);
    surfaces++;
    await chat.screenshot({ path: join(output, `${color}-chat-ask.png`), animations: 'disabled' });
    const shadowIssues = (await inShadow(`function (root) { return (${geometryIssues.toString()})(root); }`)).flat();
    if (shadowIssues.length) found[`${color} chat-ask`] = shadowIssues;
    await chat.close();

    // The compact ask stays in one band. A visible +N keeps overflow reachable, and Open bleib is the no-room fallback.
    await owner({ action: 'new-memory', body: 'I am planning a trip to Japan in October.', kind: 'activities', sensitive: false }, page);
    await owner({ action: 'new-memory', body: 'I prefer window seats on long flights.', kind: 'preferences', category: 'travel', sensitive: false }, page);
    for (const width of [360, 390]) {
      const narrow = await browser.context.newPage();
      await narrow.setViewportSize({ width, height: 760 });
      await narrow.goto('https://chatgpt.com/?narrow=' + width);
      const ncdp = await browser.context.newCDPSession(narrow);
      const narrowShadow = async declaration => {
        const { root } = await ncdp.send('DOM.getDocument', { depth: -1, pierce: true });
        const roots = [];
        const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
        walk(root);
        const results = [];
        for (const shadow of roots) {
          const { object } = await ncdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
          const { result } = await ncdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
            arguments: [{ objectId: object.objectId }], returnByValue: true });
          results.push(result.value);
        }
        return results.filter(Boolean);
      };
      let ready = false;
      for (let attempt = 0; attempt < 200 && !ready; attempt++) {
        [ready] = await narrowShadow('root => Boolean(root.querySelector("aside.quiet"))');
        if (!ready) await delay(50);
      }
      assert.ok(ready, 'bleib reached the narrow composer');
      await narrow.getByRole('textbox', { name: 'Message' }).pressSequentially('Book me a flight to Tokyo for my Japan trip');
      let measured;
      for (let i = 0; i < 200 && !measured; i++) {
        [measured] = await narrowShadow(`function (root) {
          const ask = root.querySelector('.chat-ask.chat-add');
          const shown = node => node?.checkVisibility({ visibilityProperty: true });
          if (!ask) return;
          const fallback = root.querySelector('.composer-no-room button');
          if (!shown(ask) && shown(fallback)) {
            const box = fallback.getBoundingClientRect();
            return { fallback: true, named: fallback.getAttribute('aria-label') === 'Open bleib',
              fits: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight };
          }
          if (!shown(ask)) return;
          const card = ask.getBoundingClientRect();
          const inside = box => box.left >= card.left - 0.5 && box.right <= card.right + 0.5 && box.top >= card.top - 0.5 && box.bottom <= card.bottom + 0.5 &&
            box.left >= 0 && box.right <= innerWidth;
          const scrollers = [ask, ...ask.querySelectorAll('*')].filter(shown)
            .filter(node => ['auto', 'scroll'].includes(getComputedStyle(node).overflowX) && node.scrollWidth > node.clientWidth + 1 ||
              ['auto', 'scroll'].includes(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 1).map(node => node.className);
          const pills = [...ask.querySelectorAll('.context-pill')].filter(shown);
          const overflow = [...ask.querySelectorAll('.compact-overflow .context-pill')];
          const more = ask.querySelector('.compact-more summary');
          const visible = shown(more) ? [...pills, more] : pills;
          const tops = visible.map(node => node.getBoundingClientRect().top);
          const add = ask.querySelector('.share-confirm');
          return { pills: pills.length, scrollers, cardRight: card.right, width: innerWidth,
            removesFit: pills.every(pill => {
              const remove = pill.querySelector('.notice-x');
              return shown(remove) && inside(remove.getBoundingClientRect());
            }),
            overflowReachable: overflow.length ? shown(more) && Number(more.textContent.slice(1)) === overflow.length &&
              overflow.every(pill => pill.querySelector('.notice-x')) : !shown(more),
            oneRow: Math.max(...tops) - Math.min(...tops) <= 1,
            add: shown(add) && inside(add.getBoundingClientRect()),
            cut: visible.filter(node => !inside(node.getBoundingClientRect())).length };
        }`);
        if (!measured) await delay(50);
      }
      surfaces++;
      await narrow.screenshot({ path: join(output, `${color}-chat-ask-${width}.png`), animations: 'disabled' });
      const problems = [];
      if (measured?.fallback) {
        if (!measured.named || !measured.fits) problems.push('Open bleib is unnamed or cut off');
      } else if (!measured?.pills) problems.push('no ask at ' + width + ' px');
      else {
        if (measured.scrollers.length) problems.push('a scrollbar inside the ask: ' + measured.scrollers.join(', '));
        if (measured.cardRight > measured.width) problems.push('the ask runs off the screen');
        if (!measured.removesFit) problems.push('a visible pill’s × is hidden or cut off');
        if (!measured.overflowReachable) problems.push('overflow pills are unreachable through +N');
        if (!measured.oneRow) problems.push('the pill band wraps');
        if (measured.cut) problems.push(`${measured.cut} pill(s) cut off`);
        if (!measured.add) problems.push('Add is cut off');
      }
      if (problems.length) found[`${color} chat-ask-${width}`] = problems;
      await narrow.close();
    }
  } finally {
    await browser.close();
    await rm(path, { recursive: true, force: true });
  }
}

if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
await mkdir(output, { recursive: true });
if (!only) for (const color of ['light', 'dark']) await run(color);
for (const color of ['light', 'dark']) for (const locale of ['en-US', 'de-DE']) await windowLocale(color, locale);
// Every in-page moment on the three provider fixtures, light and dark, English and German.
if (!only) for (const color of ['light', 'dark']) for (const locale of ['en-US', 'de-DE']) surfaces += await chatMoments({ color, locale, output, found });
if (!only) surfaces += await checkAutomaticMarkGeometry(resolve(dir, 'dist/chrome'));
await writeFile(join(output, 'geometry.json'), JSON.stringify(found, null, 2) + '\n');
const count = Object.values(found).flat().length;
console.log(JSON.stringify({ geometrySurfaces: surfaces, geometryIssues: count }));
if (!reportOnly) assert.deepEqual(found, {}, 'Measured spacing and centring');
