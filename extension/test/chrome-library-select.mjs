// LOOPFIX 6 group D in Google Chrome on the store build, offline (the routed chatgpt.com fixture, synthetic memories).
// - Finding 27: "Search Your bleib…" in the composer's menu searches in place, in a sheet at the key: no tab opens, the
//   AI's page never sees the typing, results and the empty state show, a Private match is named by its category, and a
//   chosen row is offered to the draft as a pick is.
// node test/chrome-library-select.mjs [unpacked-dir] [search] (chrome.mjs runs it in the gate on dist/chrome).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chatPage, session } from './chrome-loop5.mjs';
import { giveChatAccess } from './policy-keys.mjs';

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
      ['I live in Hamburg.', 'location', false]]) {
      assert.equal((await s.call({ action: 'new-memory', body, kind, sensitive, ...(category && { category }) })).state, 'owner_ok');
    }
    await giveChatAccess(s.owner);
    const chat = await chatPage(s.context, 'https://chatgpt.com/?search');
    await chat.page.evaluate(() => {
      window.seenKeys = [];
      document.addEventListener('keydown', event => window.seenKeys.push(event.key));
    });
    await chat.editor.click();
    // The key opens its menu once it knows its picks.
    await waitFor(async () => (await named(chat.page, 'button', new RegExp(`^${t('Use from bleib', 'Aus bleib einfügen')}$`, 'u')))
      .some(node => node.properties?.some(item => item.name === 'hasPopup' && item.value.value === 'menu')), 'the key has no picks');
    await chat.click('button', t('Use from bleib', 'Aus bleib einfügen'));
    const tabs = s.context.pages().length;
    await picture(chat.page, `${locale}-composer-menu`);
    assert.equal((await named(chat.page, 'searchbox', /./u)).length, 0, 'the closed search sheet is on screen');
    await chat.click('menuitem', t('Search Your bleib…', 'In deinem bleib suchen …'));
    // With nothing typed the sheet lists what Use from bleib lists.
    await waitFor(async () => (await named(chat.page, 'button', aisle)).length, 'the search sheet listed nothing');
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const build = resolve(process.argv[2] ?? resolve(dir, 'dist/chrome'));
  const only = process.argv[3];
  for (const locale of ['en-US', 'de-DE']) {
    if (!only || only === 'search') { await checkComposerSearch(build, locale); console.log(`finding 27 (${locale}): Search Your bleib searches in place`); }
  }
}
