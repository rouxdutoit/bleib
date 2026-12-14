import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const envelope = (source, memories) => JSON.stringify({ format: 'bleib-import', version: 2, source, language: 'en', about: [], preferences: [], memories });
const run = owner => owner.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1);

async function ask({ owner, context }, site) {
  const opened = context.waitForEvent('page');
  const result = await owner.evaluate(site => window.bleibFixtureOwner({ action: 'tour-start', site, language: 'en' }), site);
  assert.equal(result.state, 'opened');
  const ai = await opened;
  await ai.waitForFunction(() => window.events?.some(event => event.type === 'script-send'));
  return ai;
}

export async function slowReply(session, site) {
  const { owner, call } = session;
  const ai = await ask(session, site);
  // The asking card keeps one place for the whole answer (founder review, 14 Dec 2026): Thinking, or the AI hiding
  // and redrawing its composer, never moves it.
  const card = ai.locator('.import-ask').filter({ hasText: 'sent this message' });
  await card.waitFor();
  await delay(300);
  const placed = await card.boundingBox();
  const same = async moment => {
    const now = await card.boundingBox();
    assert.ok(now && Math.abs(now.x - placed.x) < 1 && Math.abs(now.y - placed.y) < 1, `${site} card moved ${moment}: ` + JSON.stringify({ placed, now }));
  };
  await ai.evaluate(() => window.fixtureThinking());
  await delay(400);
  await same('while thinking');
  await ai.evaluate(() => { document.querySelector('.composer-dock').style.display = 'none'; });
  await delay(600);
  await same('while the composer was gone');
  await ai.evaluate(() => { document.querySelector('.composer-dock').style.display = ''; });
  await delay(3100);
  await same('after the composer came back');
  assert.equal((await run(owner))?.stage, 'sent', site + ' treated a thinking step as the answer');
  assert.equal(await owner.locator('dialog[open]').count(), 0);
  // Advance both pages through six minutes of tool and subagent steps.
  await session.context.clock.install();
  for (const step of ['Reading saved details', 'Subagent working', 'Checking results']) {
    await session.context.clock.fastForward(120000);
    await ai.evaluate(step => window.fixtureStep(step), step);
  }
  assert.ok((await run(owner)).expires > await owner.evaluate(() => Date.now()), 'a working AI timed out');
  await ai.evaluate(text => window.fixturePending(text), envelope(site, [{ text: 'I prefer tea.' }]));
  await delay(1900);
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0, 'Send has not returned yet');
  await ai.evaluate(() => window.fixtureIdle());
  await owner.locator('.memory-choice').filter({ hasText: 'I prefer tea.' }).waitFor({ timeout: 12000 });
  assert.equal(await owner.locator('dialog[open]').count(), 0);
}

// The December 2026 pages (real-site run, 14 Dec 2026): Send stays away once the box is empty, so ChatGPT's Start Voice
// and Gemini's settled turn are what say the reply is done.
const december = (context, origin) => context.addCookies([{ name: 'fixtureLayout', value: '2026-12', url: origin }]);
const sentTurn = { chatgpt: '[data-user-message-bubble]', gemini: '[data-test-id="user-query"]' };
// bleib's question as an earlier version wrote it, with its older example: what ChatGPT and Gemini kept as an unsent draft.
const olderQuestion = 'List lasting details about me from the memories and personalization you can see (saved info and instructions). ' +
  'Invent nothing. Return one JSON code block. ' + JSON.stringify({ format: 'bleib-import', version: 2, source: 'gemini', language: 'en',
  about: [], preferences: [], memories: [{ text: 'I have asthma.', hints: ['breathing', 'Atmung'], source: 'told', since: '2024', sensitive: 'health' }] });

export async function decemberReply(session, site, origin) {
  const { owner, call, context } = session;
  await december(context, origin);
  const ai = await ask(session, site);
  await ai.locator(sentTurn[site]).last().filter({ hasText: 'List lasting details about me' }).waitFor();
  await ai.evaluate(text => window.fixtureReply(text, { streamMs: 200, settleMs: 2600 }), envelope(site, [{ text: 'I prefer tea.' }]));
  await delay(2000);
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0, site + ' read a reply it was still writing');
  // Done, with the box empty: no Send anywhere, only the page's own done mark.
  if (site === 'chatgpt') await ai.locator('[data-composer-voice-start]').waitFor();
  else await ai.waitForFunction(() => [...document.querySelectorAll('[data-test-id="model-response"]')].at(-1).dataset.turnStatus === 'settled');
  assert.equal(await ai.locator('#provider-send:visible').count(), 0);
  await owner.locator('.memory-choice').filter({ hasText: 'I prefer tea.' }).waitFor({ timeout: 12000 });
  assert.equal(await owner.locator('dialog[open]').count(), 0);
}

// Gemini puts an unsent bleib question from an earlier try back in every new chat. bleib sends its current question in
// its place, in the one tab it opened, instead of opening a second and stopping.
export async function leftoverQuestion(session, origin) {
  const { owner, context } = session;
  await december(context, origin);
  const earlier = await context.newPage();
  await earlier.goto(origin + '/gemini/saved-info');
  await earlier.evaluate(text => localStorage.setItem('fixtureDraft:gemini', text), olderQuestion);
  await earlier.close();
  const ai = await ask(session, 'gemini');
  const sent = await ai.locator(sentTurn.gemini).last().locator('.query-content').innerText();
  assert.match(sent, /^List lasting details about me /u);
  assert.match(sent, /"format":"bleib-import"/u);
  assert.doesNotMatch(sent, /I have asthma/u, 'the earlier question went instead of the current one');
  assert.equal(context.pages().filter(page => page.url().endsWith('/gemini/app')).length, 1, 'bleib opened a second chat');
  assert.equal(await ai.evaluate(() => localStorage.getItem('fixtureDraft:gemini')), null);
  await ai.evaluate(text => window.fixtureReply(text), envelope('gemini', [{ text: 'I prefer tea.' }]));
  await owner.locator('.memory-choice').filter({ hasText: 'I prefer tea.' }).waitFor({ timeout: 12000 });
}

// The AI drew its message box again before bleib's Send (seen in a reused ChatGPT tab, 14 Dec 2026): the question was
// gone and bleib waited in silence. bleib writes it again and sends it once.
export async function vanishedQuestion(session, origin) {
  const { owner, context } = session;
  await december(context, origin);
  context.once('page', page => page.addInitScript(() => {
    let cleared = false;
    new MutationObserver(() => {
      const box = document.querySelector('[role="textbox"]');
      if (cleared || !box?.innerText.startsWith('List lasting details about me')) return;
      cleared = true;
      box.replaceChildren();
      box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }));
  const ai = await ask(session, 'chatgpt');
  await ai.locator(sentTurn.chatgpt).last().filter({ hasText: 'List lasting details about me' }).waitFor();
  await delay(1500);
  assert.equal(await ai.locator(sentTurn.chatgpt).filter({ hasText: 'List lasting details about me' }).count(), 1, 'bleib sent its question more than once');
  await ai.evaluate(text => window.fixtureReply(text), envelope('chatgpt', [{ text: 'I prefer tea.' }]));
  await owner.locator('.memory-choice').filter({ hasText: 'I prefer tea.' }).waitFor({ timeout: 12000 });
}

// Copy Message puts bleib's question on the person's clipboard. Pasted into a chat with no import running, alone or with
// their own words, it is theirs: bleib clears neither.
export async function pastedQuestion(session, origin) {
  const { context } = session;
  await december(context, origin);
  const chat = await context.newPage();
  await chat.goto(origin + '/chatgpt/');
  await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
  const pasted = 'List lasting details about me from the memories and personalization you can see. ' +
    JSON.stringify({ format: 'bleib-import', version: 2, source: 'chatgpt', language: 'en', about: [], preferences: [], memories: [] }) + ' Also my work.';
  await chat.locator('[role="textbox"]').click();
  await chat.keyboard.insertText(pasted);
  await delay(2500);
  assert.equal((await chat.locator('[role="textbox"]').innerText()).trim(), pasted.trim(), 'bleib cleared what the person pasted');
  await chat.close();
}

// The person's own unsent message, which Gemini also puts in the fresh chat bleib opens: bleib changes neither box,
// sends nothing, and the owner's Gemini row says why it stopped.
export async function unsentMessage(session, origin) {
  const { owner, context } = session;
  await december(context, origin);
  const own = 'Remind me to call Sam about Saturday';
  const mine = await context.newPage();
  await mine.goto(origin + '/gemini/app');
  await mine.locator('html > div[popover]').waitFor({ state: 'attached' });
  await mine.locator('[role="textbox"]').click();
  await mine.keyboard.type(own);
  const opened = context.waitForEvent('page');
  const result = await owner.evaluate(() => window.bleibFixtureOwner({ action: 'tour-start', site: 'gemini', language: 'en' }));
  assert.equal(result.state, 'opened');
  const fresh = await opened;
  const row = owner.locator('.import-checklist-row[data-site=gemini]');
  await row.getByText('Has an unsent message. Send or clear it, then Ask Again.', { exact: true }).waitFor({ timeout: 12000 });
  await row.getByRole('button', { name: 'Ask Again' }).waitFor();
  await delay(1500);
  for (const page of [mine, fresh]) {
    assert.equal((await page.locator('[role="textbox"]').innerText()).trim(), own, 'bleib changed the person’s message');
    assert.equal(await page.evaluate(() => window.events.filter(event => /send|submit/u.test(event.type)).length), 0, 'bleib sent something');
    assert.equal(await page.locator(sentTurn.gemini).filter({ hasText: own }).count(), 0);
  }
  assert.equal(context.pages().filter(page => page.url().endsWith('/gemini/app')).length, 2, 'one fresh chat is the limit');
  assert.equal((await run(owner)), undefined, 'the run ended');
}

export async function pausedReply(session, phrase) {
  const { owner, call } = session;
  const ai = await ask(session, 'chatgpt');
  await ai.evaluate(() => window.fixtureThinking());
  await owner.getByText('Asking ChatGPT…').waitFor();
  assert.equal((await call({ action: 'lock' })).state, 'owner_ok');
  const unlock = owner.getByRole('button', { name: 'Unlock', exact: true });
  await unlock.waitFor();
  const paused = await run(owner);
  assert.equal(paused.interruption, 'locked');
  await ai.evaluate(text => window.fixturePending(text), envelope('chatgpt', [{ text: 'I prefer tea.' }]));
  await delay(1900);
  assert.deepEqual(await run(owner), paused, 'a reply changed locked state');
  await owner.bringToFront();
  await owner.getByLabel('Passphrase', { exact: true }).fill(phrase);
  await unlock.click();
  await owner.getByRole('button', { name: 'Continue Import' }).press('Enter');
  await owner.getByText('Asking ChatGPT…').waitFor();
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0);
  await ai.evaluate(() => window.fixtureIdle());
  await owner.locator('.memory-choice').filter({ hasText: 'I prefer tea.' }).waitFor({ timeout: 12000 });
  assert.equal(await owner.locator('dialog[open]').count(), 0);
}

export async function claudeArrival(session) {
  const { owner, call } = session;
  const ai = await ask(session, 'claude');
  await ai.evaluate(text => window.fixtureReply(text), envelope('claude', [{ text: 'I have asthma.', sensitive: 'health' }]));
  await delay(3600);
  const review = (await call({ action: 'pending-imports' })).value;
  assert.deepEqual(review.map(row => [row.provider, row.count]), [['Claude', 1]], 'parsed but unsaved Claude facts disappeared');
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0);
  assert.equal(await owner.locator('dialog[open]').count(), 0);
  const row = owner.locator('.import-checklist-row').filter({ hasText: 'Claude' });
  assert.match(await row.innerText(), /1 to review/u);
  assert.doesNotMatch(await row.innerText(), /Added/u);
  assert.equal(await row.locator('.tick').count(), 0);
  await call({ action: 'decide-import', id: review[0].id, choice: 'keep' });
  await owner.reload();
  await row.getByText('Added 1 · Today').waitFor();
  assert.equal((await call({ action: 'memory-index' })).value.items[0].privateEntry, true);
}

export async function calmPicker({ owner }) {
  assert.equal(await owner.locator('.import-checklist input').count(), 0, 'no preselected providers');
  await owner.evaluate(() => localStorage.setItem('importedProvidersV1:claude', 'yes'));
  await owner.reload();
  const row = owner.locator('.import-checklist-row').filter({ hasText: 'Claude' });
  await row.getByRole('button', { name: 'Ask Again' }).waitFor({ timeout: 5000 });
  assert.equal(await row.locator('.primary').count(), 0);
  assert.equal(await owner.locator('.import-checklist .primary').innerText(), 'Ask ChatGPT…');
}

export async function manualAnswer({ owner, base }) {
  await owner.goto(base + '/owner.html#settings');
  await owner.getByText('Add an AI’s Answer…', { exact: true }).click({ timeout: 4000 });
  const sheet = owner.getByRole('dialog');
  await sheet.locator('select').selectOption('claude');
  await sheet.locator('textarea').fill('- You prefer green tea.');
  await sheet.getByRole('button', { name: 'Add This Answer' }).click();
  await owner.locator('.memory-choice').filter({ hasText: 'I prefer green tea.' }).waitFor({ timeout: 8000 });
}

export async function resultKinds(session) {
  const { owner, call } = session;
  const chat = await ask(session, 'chatgpt');
  await chat.evaluate(text => window.fixtureReply(text), envelope('chatgpt', [{ text: 'I prefer tea.' }]));
  await owner.locator('.import-checklist-row[data-site=chatgpt]').getByText('Added 1 · Today').waitFor();
  const claude = await ask(session, 'claude');
  await claude.evaluate(text => window.fixtureReply(text), envelope('claude', [{ text: 'I prefer tea.' }]));
  const duplicate = owner.locator('.import-checklist-row[data-site=claude]');
  await duplicate.getByText('Already in your bleib').waitFor({ timeout: 8000 });
  assert.equal(await duplicate.locator('.tick').count(), 0);
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 1);
  const gemini = await ask(session, 'gemini');
  await gemini.evaluate(text => window.fixtureReply(text), envelope('gemini', [{ value: 'Unrecognized item' }]));
  await gemini.getByRole('button', { name: 'Add This Answer' }).waitFor({ timeout: 8000 });
  assert.equal(await owner.locator('dialog[open]').count(), 0);
  await gemini.evaluate(text => { document.querySelector('.history .turn:last-child code').textContent = text; }, envelope('gemini', []));
  await gemini.getByRole('button', { name: 'Add This Answer' }).click();
  await owner.getByText('Remembers nothing about you').waitFor({ timeout: 8000 });
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 1);
}

async function capture(page, name, de, card = false) {
  const shots = process.env.BLEIB_IMPORT_SHOTS;
  for (const width of [1280, 1440, 360]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await delay(120);
      if (card) {
        const rect = await page.locator('.import-ask').boundingBox();
        const frame = await page.locator('.composer-dock form').boundingBox();
        assert.ok(rect && Math.abs(rect.x - frame.x) < 1 && rect.width <= frame.width + 1 &&
          Math.abs(frame.y - rect.y - rect.height - 8) < 1, JSON.stringify({ name, width, colorScheme, rect, frame }));
        assert.equal(await page.locator('.import-ask').evaluate(node => [...node.querySelectorAll('.chat-title-text,.chat-ask-sub,button')]
          .some(line => line.scrollWidth > line.clientWidth + 1)), false, 'no clipped title or action');
      } else {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      const buttons = card ? '.import-ask .chat-ask-button' : '.import-card .import-checklist-row button';
      assert.equal(await page.locator(buttons).evaluateAll(items => items.some(item => {
        const style = getComputedStyle(item);
        return style.boxShadow !== 'none' || style.borderTopWidth !== '0px';
      })), false, 'no button borders or shadows');
      if (shots) await page.screenshot({ path: `${shots}/${de ? 'de' : 'en'}-${name}-${colorScheme}-${width}.png` });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

export async function storyboard({ owner, context, base }, de = false) {
  const take = (page, name) => capture(page, name, de, page !== owner);
  await owner.locator('.status-banner .notification').waitFor({ state: 'detached' });
  await take(owner, 'bring');
  await owner.evaluate(async () => chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id, 2));
  await owner.waitForFunction(() => innerWidth <= 650);
  assert.ok(await owner.locator('.import-card').evaluate(node => [...node.querySelectorAll('button')].every(item =>
    item.getBoundingClientRect().right <= innerWidth && item.scrollWidth <= item.clientWidth + 1)), 'owner at 200% zoom');
  await owner.evaluate(async () => chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id, 1));
  await owner.waitForFunction(() => innerWidth >= 1200);
  await owner.locator('.import-privacy-link').click();
  await take(owner, 'data');
  await owner.keyboard.press('Escape');
  await context.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => document.querySelector('.history')?.replaceChildren());
    document.addEventListener('click', event => {
      if (!event.target.closest('#provider-send')) return;
      if (!event.isTrusted) {
        event.stopImmediatePropagation();
        event.preventDefault();
      } else {
        const history = document.querySelector('.history');
        const sent = document.createElement('p');
        sent.className = 'user-message';
        sent.style.maxWidth = '90%';
        sent.textContent = document.querySelector('[role=textbox]').innerText.slice(0, 170) + '…';
        history.replaceChildren(sent);
      }
    }, true);
  });
  const opened = context.waitForEvent('page');
  await owner.locator('.import-card .primary').press('Enter');
  const ai = await opened;
  await ai.locator('.import-ask').filter({ hasText: de ? 'Drück auf Senden' : 'Press Send' }).waitFor({ timeout: 9000 });
  await take(ai, 'press-send');
  await ai.locator('#provider-send').click();
  await ai.locator('.import-ask').filter({ hasText: de ? 'für dich gesendet' : 'sent this message' }).waitFor();
  await take(ai, 'asking');
  await ai.emulateMedia({ forcedColors: 'active' });
  assert.ok(await ai.getByRole('button', { name: de ? 'Stoppen' : 'Stop', exact: true }).isVisible());
  await ai.emulateMedia({ forcedColors: 'none' });
  await owner.bringToFront();
  await take(owner, 'waiting');
  await ai.bringToFront();
  await ai.evaluate(() => window.fixtureThinking());
  await ai.locator('.import-ask').filter({ hasText: de ? 'arbeitet noch daran' : 'still working' }).waitFor({ timeout: 20000 });
  await take(ai, 'long');
  await ai.evaluate(() => {
    window.fixtureIdle();
    document.querySelector('.history .turn:last-child')?.remove();
    window.fixtureReply('No structured list available.');
  });
  const retry = ai.getByRole('button', { name: de ? 'Diese Antwort hinzufügen' : 'Add This Answer' });
  await retry.waitFor({ timeout: 10000 });
  await take(ai, 'failed');
  await ai.locator('.import-ask .menu-trigger').click();
  await take(ai, 'failed-menu');
  await ai.keyboard.press('Escape');
  await ai.evaluate(text => { document.querySelector('.history .turn:last-child code').textContent = text; },
    envelope('chatgpt', [{ text: 'I prefer tea.' }, { text: 'I am vegetarian.' }, { text: 'I have asthma.', sensitive: 'health' }]));
  await retry.click();
  await owner.locator('.import-card').getByText(de ? /hinzugefügt · Heute/u : /Added 2 · Today/u).waitFor({ timeout: 8000 });
  await take(owner, 'arrived');
  await owner.goto(base + '/owner.html#review');
  await owner.locator('.review-split').getByText(/ChatGPT/u).first().waitFor();
  await take(owner, 'review');
  await owner.goto(base + '/owner.html#settings');
  const paste = owner.getByText(de ? 'Antwort einer KI hinzufügen …' : 'Add an AI’s Answer…', { exact: true });
  await paste.waitFor();
  await take(owner, 'settings');
  await paste.click();
  await owner.locator('dialog select').selectOption('claude');
  await take(owner, 'paste');
  await owner.emulateMedia({ forcedColors: 'active' });
  await owner.locator('dialog textarea').fill('Synthetic text');
  await owner.keyboard.press('Escape');
  await owner.getByRole('alertdialog').waitFor();
  assert.equal(await owner.locator('dialog textarea').inputValue(), 'Synthetic text');
}
