// The journey reviews' P0 steps replayed in real Chrome on the offline provider fixtures (reviews/journey a, b, c).
// Each check reproduces the step a person took and fails on the behaviour the review found.
// node test/chrome-journey.mjs [--only=a1,a2,…]   BLEIB_JOURNEY_PORT picks the fixture port (default 59400).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.BLEIB_JOURNEY_PORT ?? 59400);
const origin = `http://127.0.0.1:${port}`;
const phrase = 'offline journey fixture passphrase';
const only = process.argv.find(value => value.startsWith('--only='))?.slice(7).split(',');
const results = [];
const shots = process.env.BLEIB_JOURNEY_SHOTS;
const shot = (page, name) => shots ? page.screenshot({ path: `${shots}/${name}.png` }) : undefined;
const byName = (scope, name) => scope.getByRole('button', { name, exact: true });

async function waitFor(read, message, timeout = 8000) {
  const expires = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(40);
  } while (performance.now() < expires);
  throw new Error(message);
}

// Signed-in account markers, as chrome-fin4.mjs draws them, so automatic adds know whose chat it is.
const markers = {
  chatgpt: '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>',
  claude: '<button data-testid="user-menu-trigger" data-account-id="account-a1" data-organization-id="workspace-a1">Profile</button>' +
    '<button data-testid="user-menu-button" data-account-id="account-a1" data-organization-id="workspace-a1">Account</button>',
  gemini: '<a href="https://accounts.google.com/SignOutOptions?authuser=0" aria-label="Google Account: Test (a@example.test)">Profile</a>',
};

// The fixture pages, with each AI's Memory switch on its settings page, as import-tour.mjs serves them.
function serve() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, origin);
    const site = url.pathname.split('/')[1];
    const label = { chatgpt: 'Enable memory', claude: 'Memory from chats', gemini: 'Past Gemini chats' }[site];
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(fixture(url).replace('</main>', `${markers[site] ?? ''}<script>
  const refresh = () => {
    document.getElementById('journey-settings')?.remove();
    if (!/settings|personalization-settings|saved-info/i.test(location.href)) return;
    const box = document.createElement(location.hash ? 'dialog' : 'section');
    box.id = 'journey-settings';
    if (location.hash) box.open = true;
    const control = document.createElement('button');
    control.role = 'switch';
    control.setAttribute('aria-checked', 'true');
    control.textContent = ${JSON.stringify(label)};
    control.setAttribute('aria-label', control.textContent);
    control.addEventListener('click', () => control.setAttribute('aria-checked', 'false'));
    box.append(control);
    document.querySelector('main').append(box);
  };
  refresh();
  addEventListener('hashchange', refresh);
</script></main>`));
  });
  server.listen(port, '127.0.0.1');
  return server;
}

async function bleib({ skip = true, memories = [], locale = 'en-US', color = 'light' } = {}) {
  const de = locale === 'de-DE';
  const browser = await brandedChrome(locale, color, true);
  await browser.context.route(/^https?:\/\//u, route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const id = await browser.install(`${dir}/dist/fixture-chrome`);
  const base = `chrome-extension://${id}`;
  const owner = await waitFor(() => browser.context.pages().find(page => page.url() === base + '/owner.html'), 'Setup tab', 15_000);
  await byName(owner, de ? 'Weitere Optionen' : 'Other Options').click();
  await owner.getByRole('menuitem', { name: de ? 'Passphrase verwenden' : 'Use a Passphrase Instead' }).click();
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
  await byName(owner, de ? 'Dein bleib erstellen' : 'Create Your bleib').click();
  if (skip) await skipFirstImport(owner);
  else await owner.getByRole('region', { name: 'Bring Your Memories' }).waitFor();
  const call = command => owner.evaluate(command => window.bleibFixtureOwner({ action: 'owner', command }), command);
  // Tell bleib sends the person's Private choice; everything else is bleib's default for the sentence.
  for (const [body, kind, category, sensitive = false] of memories) {
    assert.equal((await call({ action: 'new-memory', body, ...(kind && { kind }), ...(category && { category }), sensitive })).state, 'owner_ok');
  }
  await owner.evaluate(async () => {
    await chrome.storage.local.set({ providerTextConsentV1: true });
    await chrome.runtime.sendMessage({ action: 'consent-status' });
  });
  return { browser, context: browser.context, owner, base, call };
}

async function chat(context, site = 'chatgpt') {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin + fixturePaths[site].chat);
  await page.locator('html > div[popover]').waitFor({ state: 'attached' });
  return page;
}

const rows = owner => owner.locator('.memory-row');
const receiptList = reply => Array.isArray(reply.value) ? reply.value : reply.value.items;

// A P0-1: a memory saved somewhere else shows in an open bleib window without a reload.
async function a1(session) {
  const { owner, context, base } = session;
  await owner.getByText('Your memories will appear here.', { exact: true }).waitFor();
  const other = await context.newPage();
  await other.goto(base + '/owner.html');
  await other.locator('.owner-nav').waitFor();
  assert.equal((await other.evaluate(() => window.bleibFixtureOwner({ action: 'owner',
    command: { action: 'new-memory', body: 'I prefer aisle seats.', kind: 'preferences', category: 'travel', sensitive: false } }))).state, 'owner_ok');
  await other.close();
  await owner.bringToFront();
  await waitFor(async () => (await rows(owner).count()) === 1, 'A P0-1: the library still shows its empty state after a save elsewhere', 5000);
  results.push('A P0-1 the open library shows a memory saved in another bleib tab, without a reload');
}

// A P0-2 and P0-3, and P0-1 on the way back: the import tour from Bring Your Memories to the first Add and its Undo.
async function a2(session) {
  const { owner, context } = session;
  const answer = { format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en',
    about: ['My name is Sam.', 'I work as a product designer.'], preferences: ['I prefer short answers.'],
    memories: ['I am vegetarian.', 'I have asthma.', 'I live in Berlin.'] };
  const opened = context.waitForEvent('page');
  await byName(owner, 'Start').click();
  const ai = await opened;
  await ai.waitForURL(origin + fixturePaths.chatgpt.chat);
  await ai.getByText('bleib wrote this for you. Press Send.', { exact: true }).waitFor();
  await ai.locator('#provider-send').click();
  // A P1-5: after Send the card says the next step.
  await ai.getByText('Copy ChatGPT’s answer when it’s ready.', { exact: true }).waitFor({ timeout: 4000 });
  await byName(ai, 'Review the Answer').click();
  await owner.bringToFront();
  await byName(owner, 'Paste Manually').click();
  await owner.getByLabel('Paste the answer you copied').fill(JSON.stringify(answer));
  await byName(owner, 'Review Memories and Preferences').click();
  const sheet = owner.getByRole('dialog').filter({ has: owner.locator('.import-review-row') });
  await sheet.waitFor();
  // P0-3: everything is kept by default; the health detail is kept as Private, not dropped.
  const facts = [...answer.about, ...answer.preferences, ...answer.memories];
  for (const fact of facts) assert.equal(await owner.getByLabel(fact, { exact: true }).isChecked(), true, `A P0-3: "${fact}" is ticked`);
  const asthma = sheet.locator('.import-review-row').filter({ hasText: 'I have asthma.' });
  assert.match(await asthma.innerText(), /Private/u, 'A P0-3: the health detail is marked Private');
  for (const fact of ['I work as a product designer.', 'I live in Berlin.']) {
    assert.doesNotMatch(await sheet.locator('.import-review-row').filter({ hasText: fact }).innerText(), /Private/u, `B P0-4: "${fact}" is an everyday fact`);
  }
  await sheet.getByText(`${facts.length} found · ${facts.length} kept`, { exact: true }).waitFor();
  // Journey A target: one step saves and goes on to switching ChatGPT's Memory off.
  await byName(owner, 'Save and Switch Off Memory in ChatGPT').click();
  const memory = ai.getByRole('switch').last();
  await memory.waitFor();
  await memory.click();
  await byName(ai, 'Continue').click({ timeout: 1500 }).catch(() => {});
  await byName(ai, 'Add').click();
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  // P0-2: Undo on the staged Add keeps the tour's next step.
  await ai.locator('.chat-tells .pill-remove, .chat-tells button[aria-label^="Undo"]').first().click();
  await ai.getByText('Removed from your draft.', { exact: true }).waitFor();
  const next = byName(ai, 'Continue Tour');
  await next.waitFor();
  await delay(7000);
  assert.equal(await next.isVisible(), true, 'A P0-2: Continue Tour is still there after the tell would have faded');
  results.push('A P0-3 import keeps every fact by default and keeps the health detail Private; job and city stay everyday');
  results.push('A P0-2 Undo on the staged Add keeps Continue Tour');
  // P0-1: back in bleib through the tab bar, the library already shows the import.
  await owner.bringToFront();
  await waitFor(async () => (await rows(owner).count()) >= facts.length, 'A P0-1: the library is empty after the import until a reload', 5000);
  results.push('A P0-1 the library shows the imported memories on return, without a reload');
  await next.click();
  await owner.getByRole('dialog').getByRole('heading', { name: 'Bring Your Memories' }).waitFor();
  await ai.close();
}

// B P0-1: a secret typed key by key is flagged, and the warning survives Return while the secret is still in the draft.
async function b1({ context }) {
  const ai = await chat(context, 'gemini');
  const editor = ai.getByRole('textbox', { name: 'Message' });
  const warning = ai.getByRole('heading', { name: 'Possible API key', exact: true });
  await editor.click();
  await ai.keyboard.type('my key is ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8', { delay: 30 });
  await warning.waitFor({ timeout: 4000 }).catch(() => { throw new Error('B P0-1: a typed token is never flagged'); });
  assert.ok(await editor.evaluate(node => document.activeElement === node), 'B P0-1: the warning leaves focus in the composer');
  await ai.keyboard.press('Enter');
  await ai.keyboard.type('x', { delay: 30 });
  await delay(600);
  assert.equal(await warning.isVisible(), true, 'B P0-1: the warning is gone after Return while the token is still in the draft');
  await ai.close();
  const typed = await chat(context, 'claude');
  await typed.getByRole('textbox', { name: 'Message' }).click();
  await typed.keyboard.type('password: mJ3!D53zQ5y#', { delay: 60 });
  await typed.getByRole('heading', { name: 'Possible password', exact: true }).waitFor({ timeout: 4000 })
    .catch(() => { throw new Error('B P0-1: a typed password is never flagged'); });
  await typed.close();
  results.push('B P0-1 typed token and password are flagged, and the warning outlives Return');
}

// B P0-2: after Always Add, the next chat of that kind adds by itself and stops asking.
async function b2({ context }) {
  const draftText = page => page.getByRole('textbox', { name: 'Message' }).innerText();
  const ask = async question => {
    const ai = await chat(context, 'chatgpt');
    await ai.getByRole('textbox', { name: 'Message' }).click();
    await ai.keyboard.type(question, { delay: 15 });
    return ai;
  };
  for (const question of ['Plan a weekend in Lisbon', 'Plan a trip to Rome in May']) {
    const ai = await ask(question);
    await byName(ai, 'Add').click();
    await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
    await ai.close();
  }
  const third = await ask('Plan a weekend in Copenhagen');
  await byName(third, 'Always Add').click();
  await third.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  await third.close();
  const fourth = await ask('Plan a long weekend in Amsterdam');
  await waitFor(async () => /About me/u.test(await draftText(fourth)), 'B P0-2: after Always Add the next travel draft is not added automatically', 6000);
  assert.equal(await byName(fourth, 'Always Add').count(), 0, 'B P0-2: Always Add is still offered once it is on');
  await fourth.close();
  results.push('B P0-2 Always Add adds the next travel draft by itself and is not offered again');
}

// B P0-3: bleib never takes the keyboard from the composer: not on a private detail's approval, not after a click on ×.
async function b3({ context }) {
  const focusedDraft = page => page.getByRole('textbox', { name: 'Message' }).evaluate(node => document.activeElement === node);
  const draftText = page => page.getByRole('textbox', { name: 'Message' }).innerText();
  const first = await chat(context, 'chatgpt');
  await first.getByRole('textbox', { name: 'Message' }).click();
  await first.keyboard.type('What should I cook tonight?', { delay: 15 });
  await byName(first, 'Add').click();
  await first.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  await first.close();
  const ai = await chat(context, 'chatgpt');
  await ai.getByRole('textbox', { name: 'Message' }).click();
  await ai.keyboard.type('Plan a weekend in Lisbon', { delay: 15 });
  const row = ai.locator('aside .chat-ask.chat-add');
  await row.waitFor();
  assert.equal(await row.locator('.pill').count(), 2, 'two details are offered');
  // Leave out the everyday detail, so Add reaches the private one's approval.
  const privateDetail = row.locator('.pill').filter({ hasText: /ask/iu });
  assert.equal(await privateDetail.count(), 1, 'the private detail asks first');
  await row.locator('.pill').filter({ hasNotText: /ask/iu }).locator('.pill-remove').click();
  assert.equal(await focusedDraft(ai), true, 'B P0-3: a click on a pill’s × moved the keyboard out of the composer');
  await ai.keyboard.type(' soon', { delay: 15 });
  assert.match(await draftText(ai), /Lisbon soon/u, 'B P0-3: typing after a click on × reaches the draft');
  await byName(ai, 'Add').click();
  await ai.locator('aside .chat-ask').filter({ hasText: /review|check/iu }).first().waitFor();
  assert.equal(await focusedDraft(ai), true, 'B P0-3: Add moved the keyboard out of the composer');
  await ai.keyboard.type(' with friends', { delay: 15 });
  assert.match(await draftText(ai), /with friends/u, 'B P0-3: typing after Add reaches the draft');
  await ai.close();
  results.push('B P0-3 a click on × or Add, and a private detail’s approval, leave the caret in the draft');
}

// B P0-4: everyday memories typed into bleib are not Private, so a cover letter gets them in one tap.
async function b4({ context, owner }) {
  await owner.reload();
  await rows(owner).first().waitFor();
  for (const fact of ['I work as a product designer.', 'I live in Berlin.']) {
    assert.doesNotMatch(await rows(owner).filter({ hasText: fact }).innerText(), /Private/u, `B P0-4: "${fact}" became Private`);
  }
  assert.match(await rows(owner).filter({ hasText: 'I have asthma.' }).innerText(), /Private/u, 'a health detail stays Private');
  const ai = await chat(context, 'gemini');
  await ai.getByRole('textbox', { name: 'Message' }).click();
  await ai.keyboard.type('Help me write a cover letter for a senior design role', { delay: 15 });
  const row = ai.locator('aside .chat-card').filter({ has: ai.locator('.pill') });
  await row.waitFor();
  const offered = await row.locator('.pill').allInnerTexts();
  assert.ok(offered.some(text => /product designer/iu.test(text)), 'B P0-4: the job is offered: ' + offered.join(' | '));
  assert.ok(offered.every(text => !/ask/iu.test(text)), 'B P0-4: everyday details are offered as private details: ' + offered.join(' | '));
  await byName(ai, 'Add').click();
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  assert.match(await ai.getByRole('textbox', { name: 'Message' }).innerText(), /product designer/u);
  await ai.close();
  results.push('B P0-4 a typed job and city stay everyday, and a cover letter adds the job in one tap');
}

// C P0-1: a tell in the bleib window sits above every toolbar, shows its own headline and leaves on its own.
async function c1({ owner }) {
  await owner.reload();
  await rows(owner).first().waitFor();
  await rows(owner).filter({ hasText: 'I am vegetarian.' }).click();
  await owner.locator('.memory-detail-toolbar').getByRole('button', { name: 'Edit', exact: true }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await owner.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  const tell = owner.locator('.status-banner .bleib-card');
  await tell.getByText('Gone from your bleib.', { exact: true }).waitFor();
  const covered = await tell.evaluate(card => [card.querySelector('h2'), ...card.querySelectorAll('button')].filter(node => {
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !node.contains(top) && !top?.contains(node);
  }).map(node => node.textContent || node.getAttribute('aria-label')));
  assert.deepEqual(covered, [], 'C P0-1: the tell is covered by the window’s toolbars');
  const overlapsToolbar = await tell.evaluate(card => [...document.querySelectorAll('.owner-toolbar, .memory-detail-toolbar, .memory-column-toolbar')]
    .some(bar => { const a = card.getBoundingClientRect(); const b = bar.getBoundingClientRect(); return a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left; }));
  assert.equal(overlapsToolbar, false, 'C P0-1: the tell sits across a toolbar');
  await owner.mouse.move(5, 700);
  await tell.waitFor({ state: 'detached', timeout: 9000 }).catch(() => { throw new Error('C P0-1: the tell never leaves'); });
  results.push('C P0-1 the window’s tell sits under the toolbars, unobstructed, and leaves on its own');
}

// C P0-2: a memory an AI has seen never reads "Not shared with any AI yet", even once it is Private.
async function c2({ owner, context, call }) {
  const ai = await chat(context, 'chatgpt');
  await ai.getByRole('textbox', { name: 'Message' }).click();
  await ai.keyboard.type('What should I cook tonight?', { delay: 15 });
  await byName(ai, 'Add').click();
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  // The AI has seen it once the message is sent (loop 1 P1-8).
  await ai.locator('#provider-send').click();
  await waitFor(async () => receiptList(await call({ action: 'receipts' }))[0]?.insertion === 'sent', 'the receipt never reads sent');
  await ai.close();
  await owner.reload();
  await rows(owner).filter({ hasText: 'I am vegetarian.' }).click();
  await owner.locator('.memory-detail-toolbar').getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = owner.getByRole('dialog');
  await sheet.getByRole('switch', { name: 'Private' }).or(sheet.getByRole('checkbox', { name: 'Private' })).first().click();
  await sheet.getByRole('button', { name: /^(?:Save|Done)$/u }).click();
  await sheet.waitFor({ state: 'detached' });
  const detail = owner.locator('.memory-detail-content');
  await detail.getByText('Shared with', { exact: true }).waitFor();
  assert.equal(await detail.getByText('Not shared with any AI yet.', { exact: true }).count(), 0, 'C P0-2: a shared memory says it was never shared');
  assert.match(await detail.innerText(), /ChatGPT[\s\S]*Shared /u, 'C P0-2: Shared with names the AI that saw it');
  results.push('C P0-2 Shared with names the AI from the receipt, also after the memory turns Private');
}

// C P0-3: Chat Access never sends the person to the old options page.
async function c3({ owner, context, base }) {
  await owner.goto(base + '/owner.html#settings/chatAccess');
  const pane = owner.locator('[data-settings-pane="chatAccess"]');
  await pane.locator('.grouped-list').first().waitFor();
  assert.equal(await pane.getByRole('button', { name: 'Manage Chat Access', exact: true }).count(), 0, 'C P0-3: the pane still links the legacy page');
  const opened = [];
  context.on('page', page => opened.push(page));
  await owner.goto(base + '/owner.html');
  await owner.locator('.owner-nav').waitFor();
  assert.equal((await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'provider-settings' }))).state, 'opened');
  await waitFor(() => owner.url().endsWith('#settings/chatAccess'), 'C P0-3: chat access opens Settings → Chat Access in the bleib window');
  await delay(300);
  assert.deepEqual(opened.map(page => page.url()).filter(url => url.includes('options.html')), [], 'C P0-3: the legacy options page opened');
  results.push('C P0-3 Chat Access stays in Settings; no control opens the legacy options page');
}

// A P0-4: Use from bleib at an empty composer lists what fits, in place, and one choice adds it; no retype tab.
async function a4({ context, call }) {
  const first = await chat(context, 'chatgpt');
  await first.getByRole('textbox', { name: 'Message' }).click();
  await first.keyboard.type('What should I cook tonight?', { delay: 15 });
  await byName(first, 'Add').click();
  await first.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  await first.close();
  const ai = await chat(context, 'chatgpt');
  const opened = [];
  context.on('page', page => opened.push(page));
  const editor = ai.getByRole('textbox', { name: 'Message' });
  await editor.click();
  const key = ai.locator('aside .composer-use');
  await key.waitFor();
  await waitFor(async () => (await key.getAttribute('aria-haspopup')) !== null || await ai.locator('aside .composer-status-anchor .composer-use').count(),
    'A P0-4: Use from bleib has nothing to list in place');
  await key.click();
  const menu = ai.getByRole('menu');
  await menu.getByText('From Your bleib', { exact: true }).waitFor();
  await shot(ai, 'a4-menu');
  const items = await menu.getByRole('menuitem').allInnerTexts();
  assert.ok(items.some(item => /aisle/iu.test(item)), 'A P0-4: the menu lists the aisle seat: ' + items.join(' | '));
  await menu.getByRole('menuitem').filter({ hasText: /aisle/iu }).click();
  await waitFor(async () => /About me/u.test(await editor.innerText()), 'A P0-4: choosing a memory does not add it to the draft');
  assert.match(await editor.innerText(), /aisle/iu);
  await shot(ai, 'a4-added');
  assert.deepEqual(opened.map(page => page.url()), [], 'A P0-4: Use from bleib opened a tab');
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  assert.equal((await call({ action: 'verify-receipts' })).value.count, 2, 'A P0-4: the add from the menu has its receipt');
  await ai.close();
  results.push('A P0-4 Use from bleib lists memories at the composer and one choice adds it, with no new tab');
}

// A person types on their own keyboard: a German one sends ä, ü and ß as keys of their own (keydown, then the
// character), which Playwright's keyboard.type cannot do; it inserts them as text no key produced.
async function typeKeys(page, text) {
  const cdp = await page.context().newCDPSession(page);
  for (const key of text) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key, unmodifiedText: key });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    await delay(15);
  }
  await cdp.detach();
}

// The review's memories (both sessions of reviews/loop-1/session.mjs), saved as a person types them into bleib.
const reviewMemories = {
  'en-US': ['I prefer aisle seats.', 'I prefer travelling by train.', 'I live in Berlin.', 'I work as a product designer.',
    'I cook with a cast-iron pan.', 'I am vegetarian.', 'I prefer short answers.', 'I have asthma.'],
  'de-DE': ['Ich bevorzuge einen Gangplatz.', 'Ich reise am liebsten mit dem Zug.', 'Ich wohne in Berlin.', 'Ich arbeite als Produktdesignerin.',
    'Ich koche mit einer gusseisernen Pfanne.', 'Ich esse vegetarisch.', 'Ich mag kurze Antworten.', 'Ich habe Asthma.'],
};
const reviewDrafts = {
  'en-US': [['Plan a long weekend in Lisbon for me in March', ['Aisle seat', 'Vegetarian', 'Train']],
    ['How do I get from Lisbon to Porto?', ['Train']], ['What should I cook tonight?', ['Cast-iron pan', 'Vegetarian']],
    ['Write me a cover letter for a product design job', ['Berlin', 'Product designer']]],
  'de-DE': [['Plane ein langes Wochenende in Lissabon im März', ['Gangplatz', 'Vegetarisch', 'Zug']],
    ['Wie komme ich von Lissabon nach Porto?', ['Zug']], ['Was soll ich heute Abend kochen?', ['Gusseiserne Pfanne', 'Vegetarisch']],
    ['Schreib mir ein Anschreiben für eine Stelle als Designerin', ['Berlin', 'Produktdesignerin']]],
};

// Review loop 1, P1-2, P1-3, P2-3 and P2-4: everyday memories are not Private, the review's drafts get the pills that
// help on all three AIs in English and German, every pill is a short label, and a private save names what it saves.
async function relevance(locale, { context, owner }) {
  const de = locale === 'de-DE';
  await owner.reload();
  await rows(owner).first().waitFor();
  for (const fact of reviewMemories[locale]) {
    const row = await rows(owner).filter({ hasText: fact }).innerText();
    assert.equal(/Privat/u.test(row), /asthma/iu.test(fact), `P1-2: "${fact}" in the library reads ${JSON.stringify(row)}`);
  }
  const pillTexts = row => row.locator('.pill').evaluateAll(pills => pills.map(pill => pill.querySelector(':scope > span:not(.symbol)')?.textContent));
  for (const site of ['chatgpt', 'claude', 'gemini']) {
    for (const [question, expected] of reviewDrafts[locale]) {
      const ai = await chat(context, site);
      await ai.getByRole('textbox', { name: 'Message' }).click();
      await typeKeys(ai, question);
      const row = ai.locator('aside .chat-ask.chat-add');
      await row.waitFor({ timeout: 5000 }).catch(() => { throw new Error(`P1-3: no ask on ${site} for "${question}"`); });
      assert.deepEqual((await pillTexts(row)).sort(), [...expected].sort(), `P1-3/P2-3: ${site} "${question}"`);
      // Every pill is a short label, never a sentence (the review measured "I work as a product designer" pills).
      const widths = await row.locator('.pill').evaluateAll(pills => pills.map(pill => Math.round(pill.getBoundingClientRect().width)));
      assert.ok(widths.every(width => width <= 200), `P2-3: pill widths for "${question}" on ${site}: ${widths}`);
      await shot(ai, `relevance-${locale}-${site}-${reviewDrafts[locale].findIndex(([text]) => text === question)}`);
      await ai.close();
    }
  }
  // An everyday drink saves quietly and shows as a short label; a partner's name asks first and says what it saves.
  const tea = await chat(context, 'chatgpt');
  await tea.getByRole('textbox', { name: 'Message' }).click();
  await typeKeys(tea, de ? 'Ich trinke morgens gern grünen Tee.' : 'I like green tea in the morning.');
  // Loop 1 P1-7: bleib saves only once the message is sent.
  await tea.locator('#provider-send').click();
  const saved = tea.locator('aside .chat-saved');
  await saved.waitFor({ timeout: 5000 }).catch(() => { throw new Error('P1-2: the everyday drink did not save quietly'); });
  assert.deepEqual(await pillTexts(saved), [de ? 'Grüner Tee' : 'Green tea']);
  await tea.close();
  const partner = await chat(context, 'claude');
  await partner.getByRole('textbox', { name: 'Message' }).click();
  await typeKeys(partner, de ? 'Mein Partner heißt Sam.' : 'My partner is called Sam.');
  await partner.locator('#provider-send').click();
  const offer = partner.locator('aside .save-offer');
  await offer.waitFor({ timeout: 5000 }).catch(() => { throw new Error('P1-3: no save offer for the partner’s name'); });
  assert.deepEqual(await pillTexts(offer), [de ? 'Sam · Menschen' : 'Sam · People'], 'P2-4: the private save names what it saves');
  assert.equal(await offer.locator('.pill [data-symbol=lock]').count(), 1, 'P2-4: the private save shows the lock');
  await shot(partner, `relevance-${locale}-private-save`);
  await partner.close();
  results.push(`${locale} review P1-2/P1-3/P2-3/P2-4: everyday memories are not Private, the review's drafts get short, relevant pills on all three AIs, and a private save names what it saves`);
}

// Loop 1 P1-8 (journey A P1-8): an AI has seen an add only once its message is sent. One Add sent in ChatGPT and one
// left in an unsent Claude draft read "1 AI saw 1 detail", the unsent receipt says so, and Undo never counts.
async function a8({ context, base, call }) {
  const add = async (site, question) => {
    const ai = await chat(context, site);
    await ai.getByRole('textbox', { name: 'Message' }).click();
    await ai.keyboard.type(question, { delay: 15 });
    await byName(ai, 'Add').click();
    await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
    return ai;
  };
  const popupLine = async () => {
    const popup = await context.newPage();
    await popup.goto(base + '/popup.html');
    const line = popup.locator('.popup-status');
    await waitFor(async () => (await line.textContent())?.trim(), 'the popup shows no weekly line');
    const text = (await line.textContent()).trim();
    await popup.close();
    return text;
  };
  const sent = await add('chatgpt', 'What should I cook tonight?');
  await byName(sent, 'View Receipt').click();
  await sent.getByText('Added to a draft · not sent', { exact: true }).waitFor();
  await sent.keyboard.press('Escape');
  await sent.locator('#provider-send').click();
  await waitFor(async () => receiptList(await call({ action: 'receipts' }))[0]?.insertion === 'sent', 'P1-8: Send is never recorded');
  await sent.close();
  const unsent = await add('claude', 'What should I cook tonight?');
  await unsent.close();
  const undone = await add('gemini', 'What should I cook tonight?');
  await undone.locator('.chat-tells .pill-remove').first().click();
  await undone.getByText('Removed from your draft.', { exact: true }).waitFor();
  // Sending what is left after Undo never counts the add.
  await undone.locator('#provider-send').click();
  await delay(800);
  await undone.close();
  assert.match(await popupLine(), /^1 AI saw 1 detail\. Nothing sensitive\./u, 'P1-8: the popup counts an add whose message was never sent');
  const items = receiptList(await call({ action: 'receipts' }));
  assert.deepEqual(items.map(item => item.insertion), ['unsent', 'unsent', 'sent'], 'P1-8: receipts by sent state');
  const owner = await context.newPage();
  await owner.goto(base + '/owner.html#receipts');
  await owner.getByText('Not sent', { exact: false }).first().waitFor();
  await owner.close();
  results.push('Loop 1 P1-8 the popup counts only adds whose message was sent; an unsent or undone add reads not sent');
}

const checks = {
  a8: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food']] }), run: a8 },
  a1: { setup: () => ({}), run: a1 },
  a2: { setup: () => ({ skip: false }), run: a2 },
  a4: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']] }), run: a4 },
  b1: { setup: () => ({}), run: b1 },
  b3: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel', true], ['I am vegetarian.', 'preferences', 'food']] }), run: b3 },
  b4: { setup: () => ({ memories: [['I work as a product designer.'], ['I live in Berlin.'], ['I have asthma.']] }), run: b4 },
  c1: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']] }), run: c1 },
  c2: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food']] }), run: c2 },
  c3: { setup: () => ({}), run: c3 },
  b2: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']] }), run: b2 },
  r1en: { setup: () => ({ memories: reviewMemories['en-US'].map(body => [body]) }), run: session => relevance('en-US', session) },
  r1de: { setup: () => ({ locale: 'de-DE', color: 'dark', memories: reviewMemories['de-DE'].map(body => [body]) }), run: session => relevance('de-DE', session) },
};

const server = serve();
await once(server, 'listening');
try {
  if (process.env.BLEIB_SKIP_BUILD !== '1') execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit',
    env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: 'fixture' } });
  for (const [name, check] of Object.entries(checks)) {
    if (only && !only.includes(name)) continue;
    const session = await bleib(check.setup());
    try { await check.run(session); }
    finally { await session.browser.close(); }
  }
  console.log(results.join('\n'));
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
