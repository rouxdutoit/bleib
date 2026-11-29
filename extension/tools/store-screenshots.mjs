import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chooseOwnPassphrase } from '../test/setup-helpers.mjs';

const script = fileURLToPath(import.meta.url);
const adjacentWorktree = fileURLToPath(new URL('../..', import.meta.url));
const root = resolve(process.env.BLEIB_SHOTS_WORKTREE ??
  (await access(join(adjacentWorktree, 'extension', 'build.mjs')).then(() => true, () => false)
    ? adjacentWorktree : process.cwd()));
const output = resolve(process.argv[2] ?? join(root, 'extension', 'store', 'art'));
const { version } = JSON.parse(await readFile(join(root, 'extension/package.json'), 'utf8'));
const lockup = await readFile(join(root, 'brand/bleib-lockup.svg'), 'utf8');
const profileRoot = join(homedir(), '.cache', 'bleib-codex-tmp', 'shots');
const extension = join(root, 'extension');
const extensionModule = relative => import(pathToFileURL(join(extension, relative)));
const { brandedChrome } = await extensionModule('test/chrome-session.mjs');
const { fixture } = await extensionModule('test/fixtures.mjs');
const { answerItems, chatgptAnswer } = await extensionModule('tools/store-answer.mjs');
const viewport = { width: 1080, height: 548 };
const provider = 'https://chatgpt.com';
const releaseCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const localFont = await readFile(join(root, 'site/src/assets/fonts/inter-latin-variable.woff2'));
const headlines = {
  en: [
    'Your memories, in one private place.',
    'Bring what ChatGPT already knows.',
    'Each AI gets just what it needs.',
    'Tell an AI once. bleib remembers.',
    'Your API key stays with you.',
  ],
  de: [
    'Deine Erinnerungen bleiben bei dir.',
    'Nimm mit, was ChatGPT schon weiß.',
    'Deine KI erfährt nur, was sie braucht.',
    'Sag’s einmal. bleib merkt es sich.',
    'Dein API-Schlüssel bleibt bei dir.',
  ],
};
const files = ['01-your-bleib', '02-import', '03-add', '04-saved', '05-before-you-send'];
const byName = (page, name) => page.getByRole('button', { name, exact: true });
const asks = 'aside:not(.chat-tells) > .chat-card';
const tells = '.chat-tells > .bleib-card';

function prepareBuild() {
  assert.equal(execFileSync(process.env.BLEIB_CHROME ?? '/opt/google/chrome/chrome', ['--version'], { encoding: 'utf8' })
    .trim().split(' ')[2].split('.')[0], '158', 'Use Google Chrome 158');
}

async function setupOwner(context, id, t) {
  const ownerUrl = `chrome-extension://${id}/owner.html`;
  const owner = context.pages().find(page => page.url() === ownerUrl) ?? await context.newPage();
  await owner.setViewportSize(viewport);
  if (owner.url() !== ownerUrl) await owner.goto(ownerUrl);
  const passkey = byName(owner, t('Continue with Passkey', 'Mit Passkey fortfahren'));
  const create = byName(owner, t('Create Your bleib', 'Dein bleib erstellen'));
  await passkey.or(create).waitFor();
  if (await passkey.isVisible()) {
    await byName(owner, t('Other Options', 'Weitere Optionen')).click();
    await owner.getByRole('menuitem', { name: t('Use a Passphrase Instead', 'Passphrase verwenden') }).click();
  }
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill('Fictional screenshots only. A picnic by the river.');
  await owner.getByLabel(t('Confirm', 'Bestätigen'), { exact: true }).fill('Fictional screenshots only. A picnic by the river.');
  await create.click();
  const bring = owner.getByRole('region', { name: t('Bring Your Memories', 'Erinnerungen mitnehmen') });
  await bring.waitFor();
  await byName(bring, t('Not Now', 'Nicht jetzt')).click();
  await owner.locator('.owner-nav').waitFor();
  return owner;
}

async function ownerCommand(owner, command) {
  const result = await owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
  assert.equal(result.state, 'owner_ok', command.action);
  return result.value;
}

async function memory(owner, body, category) {
  return ownerCommand(owner, { action: 'new-memory', body, category, kind: 'preferences', sensitive: false });
}

async function allowChatGPT(context, owner, id) {
  // Set site access through Chrome's own extension settings in this disposable profile.
  const settings = await context.newPage();
  try {
    await settings.goto(`chrome://extensions/?id=${id}`);
    await settings.evaluate(async ({ id, provider }) => {
      await chrome.developerPrivate.addHostPermission(id, provider + '/*');
    }, { id, provider });
  } finally {
    await settings.close();
  }
  await owner.bringToFront();
  const cdp = await context.newCDPSession(owner);
  try {
    const grant = await cdp.send('Runtime.evaluate', {
      expression: 'chrome.permissions.request({ origins: ["https://chatgpt.com/*"] })',
      awaitPromise: true, userGesture: true,
    });
    assert.equal(grant.result.value, true, JSON.stringify(grant));
  } finally {
    await cdp.detach();
  }
  const result = await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'consent-accept', site: 'chatgpt' }));
  assert.equal(result.state, 'consent_granted');
}

async function library(owner, t, capture) {
  const statements = [
    [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'), undefined],
    [t('I always book a window seat.', 'Ich buche immer einen Fensterplatz.'), 'travel'],
    [t('I like spicy food.', 'Ich mag es scharf.'), 'food'],
    [t('I am vegetarian.', 'Ich esse vegetarisch.'), 'food'],
    [t('I prefer metric units.', 'Ich bevorzuge metrische Einheiten.'), undefined],
  ];
  for (const [body, category] of statements) await memory(owner, body, category);
  await owner.reload();
  if (t('en', 'de') === 'de') await owner.getByRole('searchbox', { name: 'Erinnerungen suchen' }).fill('Ich');
  const selected = statements[0][0];
  await owner.locator('.memory-choice').filter({ hasText: selected }).click();
  await owner.locator('.memory-detail-heading h2').filter({ hasText: selected }).waitFor();
  await capture(owner, 0, 'bleib');
  const index = await ownerCommand(owner, { action: 'memory-index' });
  return { diet: index.items.find(item => item.title === statements[3][0]),
    travel: index.items.find(item => item.title === statements[1][0]) };
}

async function reviewImport(context, owner, lang, t, capture) {
  await owner.goto(new URL('#bring', owner.url()).href);
  await owner.getByRole('checkbox', { name: 'ChatGPT', exact: true }).check();
  for (const other of ['Claude', 'Gemini']) await owner.getByRole('checkbox', { name: other, exact: true }).uncheck();
  // Start asks for the AIs and paste access in one prompt, which a headless profile can't answer; the site access is
  // already granted, and these scenes paste by hand.
  await owner.evaluate(() => {
    const request = chrome.permissions.request.bind(chrome.permissions);
    chrome.permissions.request = permissions => request({ origins: permissions.origins });
  });
  const [chat] = await Promise.all([
    context.waitForEvent('page'),
    byName(owner, t('Continue', 'Weiter')).click(),
  ]).catch(async error => {
    await owner.screenshot({ path: join(output, 'start-failed.png') });
    throw new Error('Start opened no chat: ' + (await owner.locator('dialog[open], .setup-panel').first().innerText().catch(() => '')), { cause: error });
  });
  try {
    await chat.waitForURL(provider + '/');
    await chat.setViewportSize(viewport);
    const controls = await closedShadow(chat, context);
    const editor = chat.locator('[role="textbox"][data-composer-markdown]');
    await editor.filter({ hasText: 'bleib-import' }).waitFor();
    await chat.locator('#provider-send').click();
    await controls.click('aside button:not(:disabled)', t('Review the Answer', 'Antwort prüfen'));
    await owner.bringToFront();
    const sheet = owner.getByRole('dialog');
    await sheet.getByRole('heading', { name: t('From ChatGPT', 'Von ChatGPT'), exact: true }).waitFor();
    // A rich, everyday answer from ChatGPT (store-answer.mjs), pasted as the person pastes it, so the parser, the review
    // and the reveal run their real path and the shot shows how much an AI really keeps.
    const items = answerItems(lang);
    const total = items.about.length + items.preferences.length + items.memories.length;
    const health = [t('I have asthma.', 'Ich habe Asthma.'), t('I am allergic to penicillin.', 'Ich bin allergisch gegen Penicillin.')];
    await sheet.getByRole('textbox', { name: t('ChatGPT’s answer', 'Antwort von ChatGPT'), exact: true }).fill(chatgptAnswer(lang));
    await byName(sheet, t('Review Memories and Preferences', 'Erinnerungen und Vorlieben prüfen')).click();
    // The reveal is the review (journey loop 4 P1-1): it opens on the answer with bleib's ticks and saves on the person's choice.
    await sheet.getByRole('heading', { name: t('This is what ChatGPT kept about you.', 'Das hat ChatGPT über dich gespeichert.'), exact: true }).waitFor();
    const rows = sheet.locator('.import-review-row');
    await rows.nth(total - 1).waitFor();
    assert.equal(await rows.count(), total);
    // Everything is kept by default; the health details are kept Private (journey A P0-3), and nothing went unread.
    assert.equal(await rows.locator('input:checked').count(), total);
    for (const line of health) assert.match(await rows.filter({ hasText: line }).innerText(), lang === 'de' ? /Privat/u : /Private/u);
    assert.equal(await sheet.getByRole('button', { name: /Show Lines|Zeilen anzeigen/u }).count(), 0, 'every line of the answer was read');
    // The shot is the reveal, the moment the import is for: what ChatGPT kept, and one click to switch its memory off.
    assert.equal(await sheet.locator('.sheet-description-row > p').textContent(), t('18 memories, 5 preferences', '18 Erinnerungen, 5 Vorlieben'));
    assert.equal(await sheet.locator('.reveal-figure').textContent(), String(total));
    // The list runs on past the footer: the soft scroll edge shows there is more.
    await until(async () => await sheet.locator('.sheet-body[data-more-below]').count() === 1, 'the reveal’s list scrolls on under the footer');
    await capture(owner, 1, 'bleib');
    // The reveal saves nothing until the person chooses (loop 5 security P1-1); with every row unticked, Not Now (Escape)
    // keeps the same empty bleib for the next shots.
    assert.equal(await owner.locator('.memory-row').count(), 0, 'the reveal saved before the person chose');
    for (const box of await rows.locator('input:checked').all()) await box.uncheck();
    await owner.keyboard.press('Escape');
    await until(async () => await owner.locator('dialog[open]').count() === 0 || (await owner.keyboard.press('Escape'), false), 'the import sheet stays open');
    assert.equal(await owner.locator('.memory-row').count(), 0, 'Not Now saved unticked rows');
  } finally {
    await chat.close();
  }
}

async function until(check, label, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await delay(40);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function closedShadow(page, context) {
  const cdp = await context.newCDPSession(page);
  const root = await until(async () => {
    const { root } = await cdp.send('DOM.getDocument', { depth: 2, pierce: true });
    return root.children?.find(node => node.nodeName === 'HTML')?.children
      ?.flatMap(node => node.shadowRoots ?? []).find(node => node.shadowRootType === 'closed');
  }, 'bleib’s shadow root');
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: root.backendNodeId });
  async function locate(selector, name) {
    const response = await cdp.send('Runtime.callFunctionOn', {
      objectId: object.objectId, returnByValue: true,
      functionDeclaration: function (selector, name) {
        return [...this.querySelectorAll(selector)].flatMap(node => {
          const box = node.getBoundingClientRect();
          const text = (node.getAttribute('aria-label') ?? node.innerText).trim();
          if (!box.width || !box.height || getComputedStyle(node).visibility !== 'visible' ||
              name !== null && text !== name) return [];
          return [{ ...box.toJSON(), text }];
        });
      }.toString(),
      arguments: [{ value: selector }, { value: name ?? null }],
    });
    assert.ok(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  const wait = (selector, name) => until(async () => (await locate(selector, name))[0], name ?? selector);
  async function point(action, selector, name) {
    const { x, y, width, height } = await wait(selector, name);
    await page.mouse[action](x + width / 2, y + height / 2);
  }
  return { wait, locate, click: (selector, name) => point('click', selector, name),
    hover: selector => point('move', selector) };
}

async function openChat(context, scene, t) {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await page.goto(`${provider}/?scene=${scene}`);
  await page.bringToFront();
  const controls = await closedShadow(page, context);
  // Use from bleib rests at the composer while it is focused and empty, as AutoFill's key does.
  await page.locator('[role="textbox"][data-composer-markdown]').focus();
  await controls.wait('aside .composer-use', t('Use from bleib', 'Aus bleib einfügen'));
  return { page, controls, editor: page.locator('[role="textbox"][data-composer-markdown]') };
}

async function expectComposerAsk(page, controls) {
  const ask = await controls.wait(asks);
  const box = await page.locator('.composer-dock form').boundingBox();
  const send = await page.locator('#provider-send').boundingBox();
  assert.ok(Math.abs(box.y - ask.bottom - 8) < 0.5, JSON.stringify({ box, ask }));
  assert.ok(Math.abs(box.x - ask.left) < 0.5 && ask.width <= box.width && ask.bottom < send.y);
  return ask;
}

async function addMoment(context, owner, t, capture) {
  await memory(owner, t('I prefer aisle seats.', 'Ich bevorzuge einen Gangplatz.'), 'travel');
  const { page, controls, editor } = await openChat(context, 'add', t);
  try {
    const draft = t('Plan a weekend in Lisbon', 'Plane ein Wochenende in Lissabon');
    await editor.pressSequentially(draft);
    await controls.wait('.chat-add h2', t('Add to your message?', 'Zu deiner Nachricht hinzufügen?'));
    assert.equal(await editor.innerText(), draft);
    const ask = await expectComposerAsk(page, controls);
    assert.ok(ask.bottom - ask.top <= 44);
    assert.equal((await controls.locate(`${asks} .receipt-popover, .composer-control`)).length, 0);
    await capture(page, 2, 'ChatGPT');
  } finally {
    await page.close();
  }
}

async function typeLocalized(context, page, editor, text) {
  if (/^[\x20-\x7e]+$/u.test(text)) return editor.pressSequentially(text);
  // Quiet capture requires a key event for each character, including umlauts.
  const cdp = await context.newCDPSession(page);
  try {
    await editor.focus();
    for (const segment of text.split(/([^\x20-\x7e])/u).filter(Boolean)) {
      if (/^[\x20-\x7e]+$/u.test(segment)) await page.keyboard.type(segment);
      else {
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: segment, text: segment });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: segment });
      }
    }
  } finally {
    await cdp.detach();
  }
}

async function savedMoment(context, t, capture) {
  const { page, controls, editor } = await openChat(context, 'saved', t);
  try {
    // bleib saves what the person said once the message is sent (loop 1 P1-7), so the scene sends one line and the
    // tell names only what that line said.
    const title = t('Saved. It’s yours now.', 'Gespeichert. Jetzt gehört es dir.');
    const statement = t('I like green tea in the morning.', 'Ich trinke morgens gern grünen Tee.');
    const pills = `${tells} .pill-remove`;
    // The German tell with its tip is taller; the staged conversation starts lower so the tell covers none of it.
    await page.addStyleTag({ content: '.history{padding-top:184px}' });
    await editor.press('ControlOrMeta+a');
    await editor.press('Backspace');
    await typeLocalized(context, page, editor, statement);
    await page.locator('#provider-send').click();
    await page.evaluate(text => {
      const line = document.createElement('p');
      line.className = 'user-message';
      line.textContent = text;
      document.querySelector('.history').append(line);
    }, statement);
    await controls.wait(`${tells} h2`, title);
    await until(async () => (await controls.locate(pills)).length === 1, 'one saved pill');
    assert.equal((await editor.innerText()).trim(), '');
    const tell = await controls.wait(tells);
    assert.ok(Math.abs(viewport.width - tell.right - tell.left) < 1 && tell.top <= 12.5, JSON.stringify(tell));
    for (const message of await page.locator('.user-message').all()) assert.ok(tell.bottom < (await message.boundingBox()).y);
    await controls.hover(tells);
    await capture(page, 3, 'ChatGPT');
  } finally {
    await page.close();
  }
}

async function warningMoment(context, t, capture) {
  const { page, controls, editor } = await openChat(context, 'warning', t);
  try {
    const key = 'ghp_' + createHash('sha256').update('bleib store screenshot synthetic data').digest('hex').slice(0, 36);
    const draft = t('Here’s my test API key: ', 'Hier ist mein Test-API-Schlüssel: ') + key;
    await editor.focus();
    await page.keyboard.insertText(draft);
    await controls.wait('.draft-warning .chat-ask-full-label', t('Possible API key', 'Möglicher API-Schlüssel'));
    assert.equal(await editor.innerText(), draft);
    await expectComposerAsk(page, controls);
    await capture(page, 4, 'ChatGPT');
    assert.ok(await page.evaluate(() => window.events.every(event => !/script-send|submit/u.test(event.type))));
  } finally {
    await page.close();
  }
}

function chatFixture(scene, lang, t) {
  const history = {
    import: '',
    intro: '',
    add: '',
    saved: t(
      '<p class="user-message">What goes well with a slice of lemon cake?</p><p class="assistant-message">Try a cup of coffee, an Earl Grey, or a glass of iced tea with mint.</p>',
      '<p class="user-message">Was passt zu einem Stück Zitronenkuchen?</p><p class="assistant-message">Dazu passen Kaffee, Earl Grey oder ein Glas Eistee mit Minze.</p>'),
    warning: t(
      '<p class="user-message">Can you help me connect my test app to an API?</p><p class="assistant-message">Sure. What are you trying to connect, and where are you stuck?</p>',
      '<p class="user-message">Kannst du mir helfen, meine Test-App mit einer API zu verbinden?</p><p class="assistant-message">Klar. Was willst du verbinden, und wo kommst du gerade nicht weiter?</p>'),
  }[scene];
  const home = t('What can I help with?', 'Wobei kann ich dir helfen?');
  const navigation = `<nav class="provider-nav" aria-label="${t('Sidebar', 'Seitenleiste')}">
    <div class="nav-brand">ChatGPT</div>
    <div class="nav-new"><span aria-hidden="true">＋</span> ${t('New chat', 'Neuer Chat')}</div>
    <div class="nav-label">${t('Your chats', 'Deine Chats')}</div>
    <div class="nav-entry${scene === 'saved' ? ' current' : ''}">${t('Coffee and cake', 'Kaffee und Kuchen')}</div>
    <div class="nav-entry${scene === 'warning' ? ' current' : ''}">${t('Test app', 'Test-App')}</div>
    <div class="nav-entry">${t('A day by the sea', 'Ein Tag am Meer')}</div>
    <a class="profile" data-testid="accounts-profile-button" data-account-id="account-demo-01"
      data-workspace-id="workspace-demo-01" href="/w/workspace-demo-01/account-demo-01">
      <span aria-hidden="true">M</span>Mika
    </a>
  </nav>`;
  return fixture(new URL('http://offline.test/chatgpt/'))
    .replace('<html lang="en">', `<html lang="${lang}">`)
    .replace('<title>Local fixture</title>', '<title>ChatGPT</title>')
    .replace('aria-label="Message"', `aria-label="${t('Message', 'Nachricht')}"`)
    .replace('aria-label="Send"', `aria-label="${t('Send', 'Senden')}"`)
    .replace('data-placeholder="Ask anything"', `data-placeholder="${t('Ask anything', 'Stell eine Frage')}"`)
    .replace('aria-label="ChatGPT conversation"', `aria-label="${t('ChatGPT conversation', 'Chat mit ChatGPT')}"`)
    .replace(/(<section class="history"[^>]*>).*?(<\/section>)/su,
      `$1${history || `<p class="welcome">${home}</p>`}$2`)
    .replace('<h1>ChatGPT</h1>', navigation + '<h1>ChatGPT <span aria-hidden="true">⌄</span></h1>')
    .replace('</head>', `<style>
      :root { --page: #fff; --ink: #222; --panel: #fff; --line: #dedede; --bubble: #f3f3f3;
        --column: 620px; --sidebar: 204px; }
      .provider-nav { position: fixed; inset: 0 auto 0 0; width: var(--sidebar); box-sizing: border-box;
        padding: 17px 12px; background: #f8f8f8; border-right: 1px solid #eee; color: #303030; font-size: 14px; }
      .nav-brand { padding: 0 9px 24px; font-size: 17px; font-weight: 650; }
      .nav-new { padding: 8px 9px; }
      .nav-new span { margin-right: 4px; }
      .nav-label { margin-top: 26px; padding: 6px 9px; color: #666; font-size: 12px; font-weight: 600; }
      .nav-entry { padding: 6px 9px; border-radius: 8px; line-height: 21px; }
      .nav-entry.current { background: #ededed; }
      .profile { position: absolute; inset: auto 12px 19px; display: flex; align-items: center; gap: 9px;
        padding: 5px 7px; font-weight: 600; color: inherit; text-decoration: none; }
      .profile span { display: grid; place-items: center; width: 27px; height: 27px; border-radius: 50%;
        background: #ebe3f5; color: #634d80; font-size: 13px; }
      .conversation > h1 { left: var(--sidebar); font-size: 18px; font-weight: 600; padding: 16px 24px; }
      .conversation > h1 span { margin-left: 3px; color: #777; }
      .history { margin-left: var(--sidebar); padding: 102px calc((100vw - var(--sidebar) - var(--column)) / 2) 210px; }
      .history p { margin-bottom: 24px; }
      .history .assistant-message { line-height: 1.55; }
      .history .welcome { max-width: none; margin: 28px 0 0; text-align: center; font-size: 29px; font-weight: 600; letter-spacing: -.03em; }
      .composer-dock { bottom: 32px; left: calc(50% + var(--sidebar) / 2); }
      .composer-dock form { border-radius: 24px; min-height: 55px; padding: 9px 11px 9px 16px;
        box-shadow: 0 2px 10px rgb(0 0 0 / .055); }
      .composer-dock [contenteditable] { min-height: 42px; align-self: center; outline: none; }
      ${scene === 'saved' ? '.history { padding-top: 146px; } .composer-dock { bottom: 68px; }' : ''}
    </style></head>`);
}

async function compose(art, capture, headline, lang, tab, size) {
  const native = { width: 1280, height: 800 };
  await art.setViewportSize(size);
  const zoom = size.width / native.width;
  await art.setContent(`<!doctype html><html lang="${lang}"><meta charset="utf-8">
    <style>
      @font-face { font-family: Inter; src: url(data:font/woff2;base64,${localFont.toString('base64')}); font-weight: 100 900; }
      body { margin: 0; background: #f6e79a; color: #0a0a0a; }
      main { width: 1280px; height: 800px; box-sizing: border-box; display: grid; grid-template-rows: 66px auto;
        justify-items: center; align-content: start; row-gap: 41px; padding-top: 55px; zoom: ${zoom}; }
      h1 { margin: 0; align-self: center; font: 600 57px/1.04 Inter, system-ui, sans-serif; letter-spacing: -.035em;
        font-feature-settings: 'ss01', 'cv11'; text-align: center; }
      figure { margin: 0; overflow: clip; border-radius: 20px; background: white;
        box-shadow: 0 30px 80px -30px rgb(10 10 10 / .32), 0 2px 6px rgb(10 10 10 / .10); }
      figcaption { height: 42px; display: flex; gap: 12px; align-items: center; padding: 0 14px;
        background: #f1f1f3; border-bottom: 1px solid #e4e4e7; box-sizing: border-box; }
      .lights { display: flex; gap: 6px; }
      .lights i { width: 10px; height: 10px; border-radius: 50%; background: #ff5f57; }
      .lights i:nth-child(2) { background: #febc2e; }
      .lights i:nth-child(3) { background: #28c840; }
      .tab { display: grid; place-items: center; height: 27px; padding: 0 13px; border-radius: 8px;
        background: white; box-shadow: 0 0 0 .5px #dddde0, 0 1px 2px rgb(0 0 0 / .08);
        font: 500 13px/1 Inter, system-ui, sans-serif; }
      .tab svg { display: block; width: 48px; height: 16px; }
      img { display: block; width: ${viewport.width}px; height: ${viewport.height}px; }
    </style>
    <main><h1>${headline}</h1>
      <figure><figcaption><span class="lights" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="tab" aria-label="${tab}">${tab === 'bleib' ? lockup : tab}</span></figcaption>
        <img src="data:image/png;base64,${capture.toString('base64')}" alt="">
      </figure>
    </main></html>`);
  await art.evaluate(async () => {
    await document.fonts.ready;
    await document.images[0].decode();
  });
  const png = await art.screenshot({ animations: 'disabled', scale: 'css' });
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size.width, size.height]);
  return png;
}

async function shootLanguage(lang, submission) {
  const t = (en, de) => lang === 'de' ? de : en;
  const browser = await brandedChrome(t('en-US', 'de-DE'), 'light', true, profileRoot);
  try {
    const { context } = browser;
    context.setDefaultTimeout(10000);
    await context.route(/^https?:/u, route => {
      const url = new URL(route.request().url());
      return url.origin === provider && url.pathname === '/'
        ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: chatFixture(url.searchParams.get('scene') ?? 'import', lang, t) })
        : route.abort();
    });
    const id = await browser.install(submission);
    const owner = await setupOwner(context, id, t);
    const frames = [];
    async function capture(page, index, tab) {
      if (index !== 3) await page.mouse.move(2, 2);
      frames[index] = { image: await page.screenshot({ animations: 'disabled', caret: 'hide' }), tab };
      console.log(`Captured ${lang}/${files[index]}`);
    }
    await allowChatGPT(context, owner, id);
    // The import comes first, into a new bleib, so screenshot 2 shows what a first import really shows: the reveal over
    // the library that fills in behind it with just what was imported (loop 3 P1-1).
    await reviewImport(context, owner, lang, t, capture);
    const { diet, travel } = await library(owner, t, capture);
    await ownerCommand(owner, { action: 'delete', id: travel.id, version: travel.version });
    await ownerCommand(owner, { action: 'delete', id: diet.id, version: diet.version });
    await addMoment(context, owner, t, capture);
    await savedMoment(context, t, capture);
    await warningMoment(context, t, capture);
    const art = await context.newPage();
    const sizes = [
      [lang, { width: 1280, height: 800 }],
      [lang + '-640', { width: 640, height: 400 }],
    ];
    for (const [folder, size] of sizes) {
      await mkdir(join(output, folder), { recursive: true });
      for (const [index, { image, tab }] of frames.entries()) {
        const png = await compose(art, image, headlines[lang][index], lang, tab, size);
        await writeFile(join(output, folder, files[index] + '.png'), png);
      }
    }
  } finally {
    await browser.close();
  }
}

function changeLog() {
  const sections = Object.entries(headlines).map(([lang, titles]) => `## ${lang.toUpperCase()}\n\n` +
    '| 1280 × 800 | 640 × 400 | Headline |\n| --- | --- | --- |\n' +
    files.map((file, i) => `| [${lang}/${file}.png](${lang}/${file}.png) | [${lang}-640/${file}.png](${lang}-640/${file}.png) | ${titles[i]} |`).join('\n'));
  return `# bleib ${version} store screenshots

Captured in Google Chrome 158 using the Chrome Web Store package from release commit \`${releaseCommit}\`. The provider scenes use an offline ChatGPT fixture with fictional data. The yellow backgrounds, headlines and window frames surround screenshots of the running extension.

${sections.join('\n\n')}

## Reproduce

Run \`npm ci\` in \`wallet/\` and \`extension/\` in the release worktree. Run \`node extension/tools/store-screenshots.mjs\` from that worktree, or run the [copied script](store-screenshots.mjs) with \`BLEIB_SHOTS_WORKTREE\` set to its path. The script accepts an optional output directory. Set \`BLEIB_SHOTS_ARCHIVE\` to use a Chrome Web Store ZIP at a different path.
`;
}

prepareBuild();
await mkdir(profileRoot, { recursive: true });
const submission = await mkdtemp(join(profileRoot, 'submission-'));
try {
  const archive = resolve(process.env.BLEIB_SHOTS_ARCHIVE ?? join(extension, 'dist', 'store', `bleib-${version}-chrome-web-store.zip`));
  execFileSync('unzip', ['-q', archive, '-d', submission]);
  const manifest = JSON.parse(await readFile(join(submission, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, version);
  for (const lang of ['en', 'de']) await shootLanguage(lang, submission);
} finally {
  await rm(submission, { recursive: true, force: true });
}
if (output !== join(extension, 'store', 'art')) {
  await writeFile(join(output, 'README.md'), changeLog());
  const scriptCopy = join(output, 'store-screenshots.mjs');
  if (script !== scriptCopy) await writeFile(scriptCopy, await readFile(script));
}
