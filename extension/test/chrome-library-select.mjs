// LOOPFIX 6 group D in Google Chrome on the store build, offline (the routed chatgpt.com fixture, synthetic memories).
// - Finding 27: "Search Your bleib…" in the composer's menu searches in place, in a sheet at the key: no tab opens, the
//   AI's page never sees the typing, results and the empty state show, a Private match is named by its category, and a
//   chosen row is offered to the draft as a pick is.
// - Finding 31: Your bleib selects many memories (Select, click, Shift-click, ⌘A/Ctrl+A), deletes them after one alert
//   and brings back exactly those with one Undo; one AI's whole import goes from its source in one step; a selection
//   that changed meanwhile deletes nothing and says so in the alert.
// node test/chrome-library-select.mjs [unpacked-dir] [search|select] (chrome.mjs runs it in the gate on dist/chrome).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chatPage, session } from './chrome-loop5.mjs';
import { checkDesktopDesign } from './design-check.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { invokeAddDetails } from './chrome-session.mjs';

const shots = process.env.BLEIB_SBS_DIR;

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value) return value;
    await delay(60);
  } while (performance.now() < expires);
  throw new Error(message);
}

// bleib's layer on an AI's page is a closed shadow root: read it as a screen reader does.
async function axNodes(page) {
  const cdp = await page.context().newCDPSession(page);
  try { return (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored); } finally { await cdp.detach(); }
}
const named = async (page, role, pattern) => (await axNodes(page)).filter(node => node.role?.value === role && pattern.test(node.name?.value ?? ''));
const spoken = async page => (await axNodes(page)).map(node => node.name?.value ?? '').join(' | ');

async function picture(page, name) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await delay(150);
    await page.screenshot({ path: resolve(shots, `${name}-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

export async function checkComposerSearch(build, locale = 'en-US') {
  const de = locale.startsWith('de');
  const t = (en, german) => de ? german : en;
  // A pick's label is in the page's language: "Aisle seat", "Gangplatz".
  const aisle = de ? /gangplatz/iu : /aisle/iu;
  const s = await session(build, { locale });
  try {
    for (const [body, kind, sensitive, category] of [['I prefer aisle seats.', 'preferences', false], ['I have asthma.', 'health', true],
      ['I live in Hamburg.', 'location', false], ['I had knee surgery last year and avoid running downhill.', 'health', true]]) {
      assert.equal((await s.call({ action: 'new-memory', body, kind, sensitive, ...(category && { category }) })).state, 'owner_ok');
    }
    await giveChatAccess(s.owner);
    const chat = await chatPage(s.context, 'https://chatgpt.com/?search');
    await chat.page.evaluate(() => {
      window.seenKeys = [];
      document.addEventListener('keydown', event => window.seenKeys.push(event.key));
    });
    await chat.editor.click();
    await invokeAddDetails(s.owner, chat.page);
    const tabs = s.context.pages().length;
    const [menuPick] = await waitFor(async () => {
      const rows = await named(chat.page, 'menuitem', aisle);
      return rows.length ? rows : undefined;
    }, 'the quick menu did not show the everyday memory');
    assert.equal(menuPick.description?.value, 'I prefer aisle seats');
    await picture(chat.page, `${locale}-composer-menu`);
    assert.equal((await named(chat.page, 'searchbox', /./u)).length, 0, 'the closed search sheet is on screen');
    await chat.click('menuitem', t('Search Your bleib…', 'In deinem bleib suchen …'));
    // With nothing typed the sheet lists what Use from bleib lists.
    await waitFor(async () => (await named(chat.page, 'button', aisle)).length, 'the search sheet listed nothing');
    const [searchPick] = await named(chat.page, 'button', aisle);
    assert.equal(searchPick.description?.value, 'I prefer aisle seats');
    await picture(chat.page, `${locale}-composer-search-open`);
    await chat.page.keyboard.type('aisle');
    await waitFor(async () => (await named(chat.page, 'button', aisle)).length && !(await named(chat.page, 'button', /hamburg/iu)).length,
      'finding 27: typing did not search in place');
    assert.equal(s.context.pages().length, tabs, 'finding 27: Search Your bleib opened a tab');
    assert.deepEqual(await chat.page.evaluate(() => window.seenKeys), [], 'the AI’s page saw the search typing');
    await picture(chat.page, `${locale}-composer-search-results`);
    await chat.page.keyboard.type('zzz');
    const none = t('No memories match “aislezzz”.', 'Keine Erinnerung passt zu „aislezzz“.');
    await waitFor(async () => (await spoken(chat.page)).includes(none), 'the search showed no empty state');
    await picture(chat.page, `${locale}-composer-search-empty`);
    // Escape clears the field first, then closes the sheet.
    await chat.page.keyboard.press('Escape');
    await waitFor(async () => (await named(chat.page, 'button', /hamburg/iu)).length, 'Escape did not clear the search');
    await chat.page.keyboard.type('asthma');
    const [asthma] = await waitFor(async () => {
      const rows = await named(chat.page, 'button', new RegExp(t('Private', 'Privat'), 'u'));
      return rows.length ? rows : undefined;
    }, 'a Private match was not listed by its category');
    assert.doesNotMatch(asthma.name.value, /asthma/iu, 'a Private match showed its words');
    // 0.9.11 P2: a Private memory that matches but isn't offered here is never a bare "No memories match".
    await chat.page.keyboard.press('Escape');
    await chat.page.keyboard.type('knee');
    const hidden = t('Private details don’t show here.', 'Private Angaben erscheinen hier nicht.');
    await waitFor(async () => (await spoken(chat.page)).includes(hidden), 'a hidden Private match left only “No memories match”');
    await chat.page.keyboard.press('Escape');
    await chat.page.keyboard.type('aisle');
    await waitFor(async () => (await named(chat.page, 'button', aisle)).length && !(await named(chat.page, 'button', /hamburg/iu)).length,
      'the search did not narrow again');
    // Return chooses the first row, which is offered to the draft as a pick is.
    await chat.page.keyboard.press('Enter');
    await waitFor(async () => /aisle/iu.test(await chat.editor.innerText()) || (await named(chat.page, 'button', new RegExp(`^${t('Add', 'Hinzufügen')}`, 'u'))).length,
      'finding 27: choosing a result offered nothing to the draft');
    await picture(chat.page, `${locale}-composer-search-chosen`);
    assert.equal(s.context.pages().length, tabs, 'choosing a result left the chat');
    await chat.page.close();
  } finally { await s.close(); }
}

const ownFacts = ['I prefer aisle seats.', 'I drink green tea.'];
const importFacts = ['I read before bed.', 'I prefer oat flat whites.', 'I cycle on weekends.', 'I work as an editor.', 'I like rail travel.',
  'I prefer short answers.', 'I live in Hamburg.', 'I speak German and English.', 'I have a cat named Pixel.', 'I grow tomatoes on my balcony.',
  'I am learning Italian.', 'I take the train to work.'];

async function liveCount(s) {
  let total = 0;
  for (let offset = 0; offset !== null && offset !== undefined;) {
    const page = (await s.call({ action: 'memory-index', offset })).value;
    total += page.items.length;
    offset = page.next;
  }
  return total;
}

export async function checkLibrarySelect(build, locale = 'en-US') {
  const de = locale.startsWith('de');
  const t = (en, german) => de ? german : en;
  const s = await session(build, { locale });
  try {
    const plan = await s.call({ action: 'guided-import-preview', facts: importFacts });
    assert.equal((await s.call({ action: 'guided-import-save', provider: 'ChatGPT', facts: importFacts, revision: plan.value.revision,
      selection: importFacts.map((_, index) => ({ index })) })).state, 'owner_ok');
    for (const body of ownFacts) assert.equal((await s.call({ action: 'new-memory', body, sensitive: false })).state, 'owner_ok');
    const total = await liveCount(s);
    const imported = (await s.call({ action: 'import-sources' })).value.find(item => item.source === 'ChatGPT').items.length;
    assert.ok(imported >= 10 && total === imported + ownFacts.length, `unexpected corpus: ${imported} imported of ${total}`);
    const owner = s.owner;
    await owner.setViewportSize({ width: 1280, height: 860 });
    await owner.goto(`${s.base}/owner.html`);
    await owner.locator('.owner-nav').getByRole('link', { name: t('Your bleib', 'Dein bleib'), exact: true }).click();
    const rows = owner.locator('.memory-choice');
    await waitFor(async () => await rows.count() === total, 'the library did not list every memory');

    // Select: click one, Shift-click a range, ⌘A/Ctrl+A for all; the count and Delete follow.
    await owner.getByRole('button', { name: t('Select', 'Auswählen'), exact: true }).click();
    const bar = owner.locator('.memory-select-toolbar');
    const footer = owner.locator('.memory-select-footer');
    const erase = footer.getByRole('button', { name: t('Delete', 'Löschen'), exact: true });
    await bar.waitFor();
    assert.equal(await erase.getAttribute('aria-disabled'), 'true');
    const boxes = owner.getByRole('checkbox');
    await boxes.nth(0).click();
    await boxes.nth(3).click({ modifiers: ['Shift'] });
    assert.equal(await owner.locator('.memory-choice[aria-checked=true]').count(), 4);
    assert.equal(await footer.locator('.memory-select-count').innerText(), t('4 selected', '4 ausgewählt'));
    // 0.9.11 P2: every row in Select leads with its selection circle, filled with a tick once chosen.
    const circles = await rows.evaluateAll(nodes => nodes.map(node => {
      const circle = node.firstElementChild?.matches('.select-circle') ? node.firstElementChild : undefined;
      const style = circle && getComputedStyle(circle);
      return circle && { chosen: node.getAttribute('aria-checked') === 'true', round: style.borderRadius !== '0px',
        width: circle.getBoundingClientRect().width, filled: style.backgroundColor !== 'rgba(0, 0, 0, 0)' };
    }));
    assert.ok(circles.every(Boolean), 'a row in Select has no selection circle');
    assert.ok(circles.every(circle => circle.round && circle.width >= 16 && circle.filled === circle.chosen), 'selection circles: ' + JSON.stringify(circles.slice(0, 6)));
    await picture(owner, `${locale}-library-select`);
    await checkDesktopDesign(owner, `${locale} library select`);
    // At 360 px the list alone fills the window and Select keeps its two bars.
    await owner.setViewportSize({ width: 360, height: 780 });
    assert.ok(await erase.isVisible() && await bar.getByRole('button', { name: t('Done', 'Fertig'), exact: true }).isVisible());
    await picture(owner, `${locale}-library-select-360`);
    await owner.setViewportSize({ width: 1280, height: 860 });
    await boxes.nth(1).click({ modifiers: ['ControlOrMeta'] });
    assert.equal(await owner.locator('.memory-choice[aria-checked=true]').count(), 3);
    await boxes.nth(1).focus();
    await owner.keyboard.press('ControlOrMeta+A');
    assert.equal(await footer.locator('.memory-select-count').innerText(), t(`${total} selected`, `${total} ausgewählt`));

    // An error answers in the alert, where it happened, and deletes nothing (storage full, as the wallet reports it).
    await owner.evaluate(() => {
      const original = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message, callback) => message?.command?.action === 'delete-many' && !window.failedOnce
        ? (window.failedOnce = true, callback({ state: 'storage_full' })) : original(message, callback);
    });
    await erase.click();
    const alert = owner.getByRole('alertdialog');
    await alert.getByRole('heading', { name: t(`Delete ${total} memories?`, `${total} Erinnerungen löschen?`) }).waitFor();
    await picture(owner, `${locale}-library-delete-alert`);
    await checkDesktopDesign(owner, `${locale} library delete alert`);
    await alert.getByRole('button', { name: t('Delete', 'Löschen'), exact: true }).click();
    await alert.getByRole('alert').filter({ hasText: /\S/u }).waitFor();
    await picture(owner, `${locale}-library-delete-error`);
    assert.equal(await liveCount(s), total, 'a failed Delete deleted something');
    await alert.getByRole('button', { name: t('Cancel', 'Abbrechen'), exact: true }).click();
    // A memory edited elsewhere while selected goes as it is now.
    const first = (await s.call({ action: 'memory-index', offset: 0 })).value.items[0];
    assert.equal((await s.call({ action: 'edit', id: first.id, version: first.version, title: first.title, body: first.title, kind: first.kind,
      sensitive: false })).state, 'owner_ok');

    // The whole selection goes in one step, and one ⌘Z/Ctrl+Z brings back exactly those.
    await erase.click();
    await alert.getByRole('button', { name: t('Delete', 'Löschen'), exact: true }).click();
    await alert.waitFor({ state: 'detached' });
    await waitFor(async () => await liveCount(s) === 0, 'finding 31: one Delete did not take out the selection');
    const banner = owner.locator('.status-banner');
    const countLabel = banner.locator('.pill .pill-preview-label');
    await countLabel.waitFor();
    assert.equal(await countLabel.innerText(), t(`${total} memories`, `${total} Erinnerungen`));
    // The tell stays while the pointer rests on it, as a macOS banner does; a slow run would otherwise outlast it.
    await banner.hover();
    await picture(owner, `${locale}-library-deleted-undo`);
    // The keyboard stays in the library (on Add a Memory, now that it is empty), so ⌘Z reaches the tell's Undo.
    await waitFor(() => owner.evaluate(() => document.activeElement?.matches('.memory-list-body .empty-state button')), 'the keyboard left the library after Delete');
    // 0.9.11 P2: an empty bleib leads with Bring Your Memories as its primary, Add a Memory beside it.
    assert.deepEqual(await owner.locator('.memory-list-body .empty-state button').evaluateAll(nodes => nodes.map(node => [node.textContent, node.classList.contains('primary')])),
      [[t('Add a Memory', 'Erinnerung hinzufügen'), false], [t('Bring Your Memories', 'Erinnerungen mitnehmen'), true]], 'the empty library offers only Add a Memory');
    await owner.keyboard.press('ControlOrMeta+Z');
    await waitFor(async () => await liveCount(s) === total, 'finding 31: Undo did not restore the whole selection');
    await waitFor(async () => await rows.count() === total, 'the restored memories are not listed');
    await owner.locator('.split-detail .memory-detail-title').waitFor();

    // On the source: everything ChatGPT's import brought goes in one step, with one Undo.
    // Delete's places (founder decision 3): the Edit sheet's foot and the context menu.
    await rows.filter({ hasText: 'I read before bed' }).click();
    await owner.locator('.memory-detail-toolbar').getByRole('button', { name: t('Edit', 'Bearbeiten'), exact: true }).click();
    const editSheet = owner.locator('dialog.memory-edit-sheet');
    const removeAll = editSheet.getByRole('button', { name: t('Remove Everything from ChatGPT’s Import…', 'Alles aus dem Import von ChatGPT entfernen …'), exact: true });
    await removeAll.waitFor();
    await picture(owner, `${locale}-library-import-source`);
    await removeAll.click();
    await alert.getByRole('heading', { name: t('Remove everything from ChatGPT’s import?', 'Alles aus dem Import von ChatGPT entfernen?') }).waitFor();
    await picture(owner, `${locale}-library-import-alert`);
    await alert.getByRole('button', { name: t('Remove', 'Entfernen'), exact: true }).click();
    await waitFor(async () => await liveCount(s) === ownFacts.length, 'the source did not remove its whole import');
    await editSheet.waitFor({ state: 'detached' });
    const undoImport = banner.getByRole('button', { name: t(`Undo: ${imported} memories`, `Rückgängig: ${imported} Erinnerungen`) });
    await undoImport.waitFor();
    await banner.hover();
    await undoImport.click();
    await waitFor(async () => await liveCount(s) === total, 'Undo did not bring the import back');

    // The same from an imported memory's context menu.
    await waitFor(async () => await rows.count() === total, 'the restored import is not listed');
    // Undo opens the first memory it restored; the context menu waits for that to settle.
    await owner.locator('.split-detail .memory-detail-title').waitFor();
    const fromImport = owner.getByRole('menuitem', { name: t('Remove Everything from ChatGPT’s Import…', 'Alles aus dem Import von ChatGPT entfernen …'), exact: true });
    await waitFor(async () => {
      if (!await fromImport.isVisible()) await rows.filter({ hasText: 'I cycle on weekends' }).click({ button: 'right' });
      return fromImport.isVisible();
    }, 'an imported memory’s context menu has no Remove Everything from its import');
    await owner.keyboard.press('Escape');
    // ⌘-click from the list starts Select with the open memory and the clicked one.
    await rows.filter({ hasText: 'I like rail travel' }).click({ modifiers: ['ControlOrMeta'] });
    await bar.waitFor();
    assert.equal(await owner.locator('.memory-choice[aria-checked=true]').count(), 2);
    await owner.keyboard.press('Escape');
    await bar.waitFor({ state: 'hidden' });
    assert.equal(await owner.locator('.memory-choice[aria-checked]').count(), 0);
  } finally { await s.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const build = resolve(process.argv[2] ?? resolve(dir, 'dist/chrome'));
  const only = process.argv[3];
  for (const locale of ['en-US', 'de-DE']) {
    if (!only || only === 'search') { await checkComposerSearch(build, locale); console.log(`finding 27 (${locale}): Search Your bleib searches in place`); }
    if (!only || only === 'select') { await checkLibrarySelect(build, locale); console.log(`finding 31 (${locale}): select, delete and undo many memories`); }
  }
}
