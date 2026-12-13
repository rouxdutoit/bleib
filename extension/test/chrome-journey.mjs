// The journey reviews' P0 steps replayed in real Chrome on the offline provider fixtures (reviews/journey a, b, c).
// Each check reproduces the step a person took and fails on the behaviour the review found.
// node test/chrome-journey.mjs [--only=a1,a2,…]   BLEIB_JOURNEY_PORT picks the fixture port (default 65430; harness ports stay in 65000–65535).
import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { attachPopup, brandedChrome, invokeAddDetails } from './chrome-session.mjs';
import { fixture, fixturePaths, memorySwitchLabels } from './fixtures.mjs';
import { checkKeyedInput } from './keyed-input-journey.mjs';
import { chooseManualAdding, chooseChatFeedback, skipFirstImport } from './first-import.mjs';
import { titleCaseIssues } from './title-case.mjs';
import { giveChatAccess, setPolicyKeys } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';
import { askFrame, pressFrameButton, pressShare } from './private-ask-helpers.mjs';
import { checkEverydayReceipts, confirmedEmptyAdd, confirmedSend, confirmedUndo, receiptQuery } from './composer-receipt-journey.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.BLEIB_JOURNEY_PORT ?? 65430);
let origin;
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
    const label = memorySwitchLabels[site]?.[0];
    if (!label) {
      response.writeHead(404).end();
      return;
    }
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
  if (new URL(location.href).searchParams.has('feedbackDock')) {
    document.addEventListener('keydown', event => {
      const editor = event.target;
      if (!event.isTrusted || event.key !== 'Enter' || event.shiftKey || !editor.matches('.composer-dock [contenteditable]')) return;
      event.preventDefault();
      window.events.push({ type: 'user-enter', value: editor.innerText });
      editor.replaceChildren();
      editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
      document.querySelectorAll('.greeting, .greeting-note').forEach(node => node.remove());
      document.querySelector('.composer-dock').classList.remove('centred');
      history.pushState({}, '', '/chatgpt/c/feedback-dock');
    });
  }
</script></main>`));
  });
  server.listen(port, '127.0.0.1');
  return server;
}

async function bleib({ skip = true, memories = [], locale = 'en-US', color = 'light', beforeImport } = {}) {
  const de = locale === 'de-DE';
  const browser = await brandedChrome(locale, color, true);
  await browser.context.route(/^https?:\/\//u, route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const id = await browser.install(`${dir}/dist/fixture-chrome`);
  const base = `chrome-extension://${id}`;
  const owner = await waitFor(() => browser.context.pages().find(page => page.url() === base + '/owner.html'), 'Setup tab', 15_000);
  await byName(owner, de ? 'Weitere Optionen' : 'Other Options').click();
  await owner.getByRole('menuitem', { name: de ? 'Passphrase verwenden' : 'Use a Passphrase Instead' }).click();
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
  await byName(owner, de ? 'Dein bleib erstellen' : 'Create Your bleib').click();
  if (beforeImport) await beforeImport(owner);
  else await chooseChatFeedback(owner, 'full');
  if (skip) await skipFirstImport(owner);
  else await owner.getByRole('region', { name: 'Bring your memories' }).waitFor();
  const call = command => owner.evaluate(command => window.bleibFixtureOwner({ action: 'owner', command }), command);
  // Tell bleib sends the person's Private choice; everything else is bleib's default for the sentence.
  for (const [body, kind, category, sensitive = false] of memories) {
    assert.equal((await call({ action: 'new-memory', body, ...(kind && { kind }), ...(category && { category }), sensitive })).state, 'owner_ok');
  }
  await giveChatAccess(owner);
  await chooseManualAdding(owner);
  return { browser, context: browser.context, owner, base, call };
}

async function chat(context, site = 'chatgpt', query = '') {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin + fixturePaths[site].chat + query);
  await page.locator('html > div[popover]').waitFor({ state: 'attached' });
  return page;
}

const feedbackWords = {
  en: { opener: 'Preview Chat Notifications', dialog: 'Chat notifications', done: 'Done', cancel: 'Cancel',
    quiet: 'Quiet', logo: 'Icon', full: 'Details', context: 'I usually cook for two.' },
  de: { opener: 'Hinweise im Chat ansehen', dialog: 'Hinweise im Chat', done: 'Fertig', cancel: 'Abbrechen',
    quiet: 'Leise', logo: 'Symbol', full: 'Details', context: 'Ich koche meistens für zwei.' },
};

const savedFeedback = owner => owner.evaluate(async () => (await chrome.storage.local.get('chatFeedback')).chatFeedback);

async function openFeedbackPreview(page, words, scope = page) {
  const opener = byName(scope, words.opener);
  await opener.click();
  const dialog = page.getByRole('dialog', { name: words.dialog, exact: true });
  await dialog.waitFor();
  return { opener, dialog };
}

async function checkFeedbackPreview(dialog, words, mode) {
  const stage = dialog.locator(`[data-feedback-preview][data-mode="${mode}"]`);
  await stage.waitFor();
  const selector = dialog.getByRole('group', { name: words.dialog, exact: true });
  assert.equal(await selector.getByRole('radio', { name: words[mode], exact: true }).isChecked(), true);
  const [controls, sample] = await Promise.all([selector.boundingBox(), stage.boundingBox()]);
  assert.ok(controls && sample && controls.y + controls.height <= sample.y, 'the selector is not above the sample');
  assert.equal(await stage.evaluate(node => {
    const style = getComputedStyle(node);
    return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth]
      .every(width => width === '0px');
  }), true, 'the sample background still has an outline');
  const draft = stage.locator('[data-feedback-draft]');
  const notice = stage.locator('.automatic-add-notice');
  await draft.waitFor();
  const context = draft.locator('[data-feedback-context]');
  assert.ok((await context.innerText()).includes(words.context), 'the preview is missing the added context');
  const reduced = await context.evaluate(node => ({
    active: matchMedia('(prefers-reduced-motion: reduce)').matches,
    animations: node.getAnimations().length,
    opacity: Number(getComputedStyle(node).opacity),
  }));
  if (reduced.active) {
    assert.equal(reduced.animations, 0, 'the context animates with reduced motion');
    assert.equal(reduced.opacity, 1, 'reduced motion does not show the context immediately');
  }
  if (mode === 'quiet') {
    assert.equal(await notice.count(), 0, 'quiet preview contains a notification');
  } else {
    const expanded = mode === 'full';
    await notice.waitFor();
    if (reduced.active) {
      const arrival = stage.locator('.feedback-preview-arrival');
      assert.deepEqual(await arrival.evaluate(node => ({
        opacity: Number(getComputedStyle(node).opacity), animations: node.getAnimations().length,
      })), { opacity: 1, animations: 0 }, 'reduced motion does not show the notice immediately');
    }
    const toggle = notice.locator('.automatic-add-toggle');
    const details = notice.locator('.automatic-add-details .bleib-card');
    assert.equal(await toggle.getAttribute('aria-expanded'), String(expanded));
    assert.equal(await details.isVisible(), expanded, 'the preview disagrees with its expanded state');
    const [above, below] = await Promise.all([(expanded ? details : toggle).boundingBox(), draft.boundingBox()]);
    assert.ok(above && below && above.y + above.height <= below.y, 'the notification preview is not above the draft');
  }
  return { text: await draft.innerText(), bounds: await draft.boundingBox() };
}

function chooseOnboardingFeedback(mode, locale) {
  return async owner => {
    const de = locale === 'de-DE';
    const words = de ? feedbackWords.de : feedbackWords.en;
    const step = owner.getByRole('region', { name: de ? 'Erinnerungen mitnehmen' : 'Bring your memories', exact: true });
    await byName(step, words.opener).waitFor();
    assert.equal(await step.getByRole('radio').count(), 0, 'the import page contains inline notification choices');
    assert.equal(await owner.getByRole('dialog', { name: words.dialog, exact: true }).count(), 0, 'notification choices opened automatically');
    assert.equal(await savedFeedback(owner), undefined, 'onboarding wrote a preference before any choice');
    if (mode === 'quiet') {
      await shot(owner, `feedback-onboarding-${locale}-${mode}`);
      return;
    }

    const { opener, dialog } = await openFeedbackPreview(owner, words, step);
    assert.equal(await dialog.getByRole('radio').count(), 3);
    const draft = await checkFeedbackPreview(dialog, words, 'logo');
    await dialog.getByRole('radio', { name: words.quiet, exact: true }).check();
    await checkFeedbackPreview(dialog, words, 'quiet');
    await shot(owner, `feedback-preview-${locale}-quiet`);
    await dialog.getByRole('radio', { name: words.quiet, exact: true }).focus();
    await owner.keyboard.press('ArrowRight');
    assert.deepEqual(await checkFeedbackPreview(dialog, words, 'logo'), draft, 'switching to Icon shifted or edited the draft');
    await shot(owner, `feedback-preview-${locale}-logo`);
    await owner.keyboard.press('ArrowRight');
    assert.deepEqual(await checkFeedbackPreview(dialog, words, 'full'), draft, 'switching to Details shifted or edited the draft');
    await shot(owner, `feedback-preview-${locale}-full`);

    const viewport = owner.viewportSize();
    await owner.setViewportSize({ width: 360, height: 640 });
    const panel = await dialog.boundingBox();
    assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= 360, 'the preview is clipped in a narrow window');
    await checkFeedbackPreview(dialog, words, 'full');
    const audit = await new AxeBuilder({ page: owner }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    assert.deepEqual(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), [], 'notification preview accessibility');
    await shot(owner, `feedback-preview-${locale}-narrow`);
    await owner.setViewportSize(viewport);

    assert.equal(await savedFeedback(owner), undefined, 'previewing a mode changed the preference');
    await owner.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await waitFor(() => opener.evaluate(button => button === document.activeElement), 'the preview did not restore focus');
    assert.equal(await savedFeedback(owner), undefined, 'Escape saved a preview choice');

    await opener.dblclick();
    await checkFeedbackPreview(dialog, words, 'logo');
    assert.equal(await dialog.count(), 1, 'repeated activation opened more than one preview');
    await dialog.getByRole('radio', { name: words[mode], exact: true }).check();
    await byName(dialog, words.done).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await savedFeedback(owner), mode === 'logo' ? undefined : mode, 'Done did not save the selected notification mode');
    results.push(`${locale}: the optional preview shows three visuals, keeps the sample draft, and Escape discards the choice`);
  };
}

async function checkFeedbackSetting(owner, words, mode) {
  const section = owner.locator('.chat-feedback-setting');
  const menu = section.locator('.menu-trigger');
  await menu.getByText(words[mode], { exact: true }).waitFor();
  const summary = section.locator('summary');
  const stage = section.locator(`[data-feedback-preview][data-mode="${mode}"]`);
  if (!await stage.isVisible()) await summary.click();
  await stage.waitFor();
  assert.equal(await owner.getByRole('dialog').count(), 0);
  assert.match(await stage.innerText(), new RegExp(words.context, 'u'));
  assert.equal(await stage.locator('.automatic-add-notice').count(), mode === 'quiet' ? 0 : 1);
  return section;
}

async function setFeedbackSetting(owner, mode, words) {
  const section = owner.locator('.chat-feedback-setting');
  await section.locator('.menu-trigger').click();
  await owner.getByRole('menuitemradio', { name: words[mode], exact: true }).click();
  await waitFor(async () => await savedFeedback(owner) === mode, `Appearance did not save ${mode}`);
  await checkFeedbackSetting(owner, words, mode);
}

async function openFeedbackSettings({ owner, base }, words, mode) {
  await owner.goto(base + '/owner.html#settings/appearance');
  await checkFeedbackSetting(owner, words, mode);
}

async function checkFeedbackChoice(session, mode, words) {
  await openFeedbackSettings(session, words, mode);
  const { owner } = session;
  await owner.getByRole('button', { name: /^(?:Back to Settings|Zurück zu den Einstellungen)$/u }).click();
  await owner.locator('[data-settings-pane="overview"] [data-settings-link="appearance"]').click();
  await checkFeedbackSetting(owner, words, mode);
  await setFeedbackSetting(owner, 'quiet', words);
  await owner.reload();
  await checkFeedbackSetting(owner, words, 'quiet');
  results.push(`Appearance applies the ${mode} choice followed by Quiet directly and keeps it after reload`);
}

async function checkFeedbackMotion({ owner, base }) {
  const words = feedbackWords.en;
  await owner.emulateMedia({ reducedMotion: 'no-preference' });
  const { dialog } = await openFeedbackPreview(owner, words);
  await dialog.getByRole('radio', { name: words.quiet, exact: true }).check();
  const stage = dialog.locator('[data-feedback-preview]');
  const draft = stage.locator('[data-feedback-draft]');
  const context = draft.locator('[data-feedback-context]');
  await context.waitFor();
  const bounds = await draft.boundingBox();
  const checkAnimation = async mode => {
    assert.equal(await stage.getAttribute('data-mode'), mode);
    const motion = await stage.evaluate(node => {
      const read = selector => [...node.querySelectorAll(selector)].flatMap(element => element.getAnimations().map(animation => {
        const { delay, duration, iterations } = animation.effect.getTiming();
        const frames = animation.effect.getKeyframes();
        return { delay, duration, iterations, from: Number(frames[0].opacity), to: Number(frames.at(-1).opacity) };
      }).filter(animation => Number.isFinite(animation.from) && Number.isFinite(animation.to)));
      return { context: read('[data-feedback-context]'), arrival: read('.feedback-preview-arrival') };
    });
    assert.equal(motion.context.length, 1, `${mode} should animate the context once`);
    const [addition] = motion.context;
    assert.ok(addition.duration > 0 && addition.iterations === 1 && addition.from === 0 && addition.to === 1,
      `${mode} does not reveal the context once`);
    if (mode === 'quiet') assert.equal(motion.arrival.length, 0, 'Quiet still animates a notification');
    else {
      assert.equal(motion.arrival.length, 1, `${mode} should animate the notice once`);
      const [arrival] = motion.arrival;
      assert.ok(arrival.duration > 0 && arrival.iterations === 1 && arrival.from === 0 && arrival.to === 1,
        `${mode} does not reveal the notice once`);
      assert.ok(arrival.delay < addition.delay, `${mode} shows the context before the notice`);
    }
    assert.deepEqual(await draft.boundingBox(), bounds, 'the animation shifts the draft');
  };
  const contextVisible = () => context.evaluate(node => Number(getComputedStyle(node).opacity) === 1);
  await checkAnimation('quiet');
  await waitFor(contextVisible, 'the context did not finish appearing in Quiet');
  await dialog.getByRole('radio', { name: words.quiet, exact: true }).focus();
  await owner.keyboard.press('ArrowRight');
  await checkAnimation('logo');
  const leaving = await context.elementHandle();
  await owner.keyboard.press('ArrowRight');
  assert.equal(await leaving.evaluate(node => node.isConnected), false, 'a previous animation can still affect the draft');
  await checkAnimation('full');
  await waitFor(contextVisible, 'the latest context did not finish appearing after a rapid switch');
  await checkFeedbackPreview(dialog, words, 'full');
  await byName(dialog, words.cancel).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await savedFeedback(owner), undefined, 'previewing and canceling motion saved a choice');

  await owner.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
  await skipFirstImport(owner);
  await owner.goto(base + '/owner.html#settings/appearance');
  await checkFeedbackSetting(owner, words, 'logo');
  results.push('Notification preview: the selector is above a borderless sample, motion replays in sequence, and reduced motion shows the complete draft immediately');
}

async function checkChatFeedback(session) {
  const { owner, context, call } = session;
  const editorFor = page => page.getByRole('textbox', { name: 'Message', exact: true });
  const words = feedbackWords.en;
  await openFeedbackSettings(session, words, 'logo');
  const setFeedback = mode => setFeedbackSetting(owner, mode, words);
  await setFeedback('quiet');
  await owner.reload();
  await checkFeedbackSetting(owner, words, 'quiet');

  // Automatic mode is the default; the fixture setup opted into manual mode for the other journeys.
  await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'ask-preference-change',
    change: { type: 'ask-before-adding', enabled: false } }));
  assert.equal((await call({ action: 'new-memory', body: 'I have asthma.', kind: 'health', sensitive: true })).state, 'owner_ok');

  for (const mode of ['quiet', 'logo', 'full']) {
    if (mode !== 'quiet') {
      await setFeedback(mode);
      await owner.reload();
      await checkFeedbackSetting(owner, words, mode);
    }

    const ai = await chat(context, 'chatgpt', '?feedbackDock=1&greeting=centred');
    const editor = editorFor(ai);
    const notice = ai.locator('.automatic-add-notice');
    const toggle = notice.locator('.automatic-add-toggle');
    const details = notice.locator('.automatic-add-details');
    const composer = ai.locator('form[data-type="unified-composer"]');
    await editor.focus();
    assert.equal(await ai.locator('.composer-use:visible').count(), 0, `${mode} has a resting icon`);
    const checkNotice = async () => {
      if (mode === 'quiet') {
        assert.equal(await notice.count(), 0, 'quiet renders automatic feedback');
        assert.equal(await ai.locator('.composer-use:visible').count(), 0, 'quiet renders a logo');
        return;
      }
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute('aria-expanded'), String(mode === 'full'));
      let closed;
      if (mode === 'logo') {
        assert.equal(await details.evaluate(node => node.inert), true);
        const [mark, input] = await Promise.all([toggle.boundingBox(), composer.boundingBox()]);
        assert.ok(mark && input && Math.abs(mark.x - input.x) <= 1 && Math.abs(input.y - mark.y - mark.height - 8) <= 1,
          'the closed mark must sit at the leading edge, 8 px above the composer');
        const paint = await toggle.evaluate(node => ({ outline: getComputedStyle(node).outlineStyle, shadow: getComputedStyle(node).boxShadow }));
        assert.deepEqual(paint, { outline: 'none', shadow: 'none' }, 'the resting mark has an outline or shadow');
        closed = mark;
        await toggle.click();
      }
      const card = details.locator('.bleib-card');
      await card.waitFor();
      const [shown, input] = await Promise.all([card.boundingBox(), composer.boundingBox()]);
      assert.ok(Math.abs(input.y - shown.y - shown.height - 8) < 1, `${mode} feedback is not 8px above the composer`);
      assert.ok(Math.abs(input.x - shown.x) < 1 && shown.width <= input.width + 1, `${mode} feedback does not align with the composer`);
      if (closed) {
        const tile = await card.locator('.bleib-card-mark').boundingBox();
        // Open, the mark is the card's own leading tile: inside the card, in its leading quarter.
        assert.ok(tile && tile.x >= shown.x - 1 && tile.x + tile.width <= shown.x + shown.width + 1 &&
          tile.y >= shown.y - 1 && tile.y + tile.height <= shown.y + shown.height + 1 && tile.x - shown.x < shown.width / 4,
          'the open card must show the mark as its own leading tile');
      }
      assert.equal(await card.getByRole('button', { name: 'View Receipt', exact: true }).count(), 0);
      if (mode === 'logo') await toggle.press('Escape');
    };
    await editor.pressSequentially('Plan a long weekend in Amsterdam.');
    await waitFor(async () => /About me: .*aisle seats/u.test(await editor.innerText()), `${mode} did not add opted-in context`);
    await checkNotice();
    await shot(ai, `feedback-${mode}-centred`);
    const before = await composer.boundingBox();
    await editor.press('Enter');
    await ai.waitForURL(/\/chatgpt\/c\/feedback-dock$/u);
    assert.ok((await composer.boundingBox()).y > before.y + 100, 'pressing Enter did not dock the composer');
    assert.equal(await editor.innerText(), '');
    assert.deepEqual(await ai.evaluate(() => window.events.filter(event => event.type === 'user-enter' || event.type === 'script-send').map(event => event.type)), ['user-enter']);
    await waitFor(async () => receiptList(await call({ action: 'receipts', offset: 0 }))[0]?.insertion === 'sent', 'the trusted Enter did not mark the receipt sent');
    await editor.pressSequentially('Plan a weekend in Vienna.');
    await waitFor(async () => /About me: .*aisle seats/u.test(await editor.innerText()), `${mode} lost automatic context after Enter`);
    await checkNotice();
    await shot(ai, `feedback-${mode}-docked`);
    if (mode === 'full') {
      const draft = await editor.innerText();
      const latest = async () => receiptList(await call({ action: 'receipts', offset: 0 }))[0];
      const { receipt_id: receipt } = await latest();
      await setFeedback('logo');
      await waitFor(async () => await toggle.getAttribute('aria-expanded') === 'false', 'changing to Small icon did not collapse the open notice');
      assert.equal(await details.evaluate(node => node.inert), true);
      await setFeedback('quiet');
      await notice.waitFor({ state: 'detached' });
      await setFeedback('full');
      await notice.waitFor();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true', 'Details did not show the current draft’s context');
      assert.equal(await editor.innerText(), draft, 'changing notifications altered the open draft');
      assert.equal((await latest()).receipt_id, receipt, 'changing notifications altered the Activity receipt');
      results.push('An open notification collapses or disappears immediately; changing modes keeps the draft and Activity receipt');
    }
    await ai.close();

    const privateChat = await chat(context);
    const privateDraft = editorFor(privateChat);
    await privateDraft.pressSequentially('Plan a hike for this weekend.');
    const frame = await askFrame(privateChat);
    await frame.getByRole('button', { name: 'Share', exact: true }).waitFor();
    assert.doesNotMatch(await privateDraft.innerText(), /asthma/u, `${mode} touched private content before consent`);
    await shot(privateChat, `feedback-${mode}-private`);
    await privateDraft.fill('');
    await waitFor(() => frame.isDetached(), `${mode} did not cancel its private ask after clearing the composer`);
    await privateDraft.pressSequentially('My key is ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8');
    const keyWarning = privateChat.getByRole('heading', { name: 'Possible API key', exact: true });
    await keyWarning.waitFor();
    assert.doesNotMatch(await privateDraft.innerText(), /^(?:About me|I have asthma)/u, `${mode} mixed saved context into a credential draft`);
    if (mode === 'full') {
      await byName(privateChat, 'Not Now').click();
      await keyWarning.waitFor({ state: 'hidden' });
      await privateDraft.press('Control+a');
      await privateChat.keyboard.insertText('My other key is ghp_' + 'z1Y2x3W4v5U6t7S8r9Q0p1O2n3M4l5K6j7I8' + ' ordinary'.repeat(2500));
      await keyWarning.waitFor();
      await byName(privateChat, 'Not Now').click();
      await privateDraft.press('End');
      await privateChat.keyboard.type('!');
      await keyWarning.waitFor();
      await byName(privateChat, 'Replace with Placeholder').click();
      await privateChat.getByText('Replaced in this draft.', { exact: true }).waitFor();
      assert.match(await privateDraft.innerText(), /\[API key removed\]/u);
      await privateDraft.press('End');
      await privateChat.keyboard.type('?');
      await privateChat.getByRole('heading', { name: 'Only the start of this long draft was checked.', exact: true }).waitFor();
      results.push('A second synthetic API key still warns after dismissal, including in the checked start of a long draft');
    }
    await privateChat.close();
    results.push(`${mode}: automatic sharing before and after trusted Enter, private cancellation, and API-key warning`);
  }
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
  // LOOPFIX 6: one AI here; the whole run (every AI asked before any reveal) is the import tour's own suite.
  for (const name of ['Claude', 'Gemini']) await owner.getByRole('checkbox', { name, exact: true }).uncheck();
  const opened = context.waitForEvent('page');
  await byName(owner, 'Continue').click();
  const ai = await opened;
  await ai.waitForURL(origin + fixturePaths.chatgpt.chat);
  // LOOPFIX 6 finding 3: Continue was the consent; bleib sends its question itself and reads the answer, nobody copies it.
  await ai.waitForFunction(() => window.events.some(event => event.type === 'script-send'));
  await ai.locator('.tour-card').waitFor({ state: 'detached' });
  assert.equal(await ai.evaluate(() => window.events.filter(event => event.type === 'script-send').length), 1, 'bleib did not send its prompt itself');
  await ai.evaluate(text => window.fixtureReply(text), JSON.stringify(answer));
  const reveal = owner.getByRole('dialog', { name: 'This is what ChatGPT kept about you.', exact: true });
  await reveal.waitFor({ timeout: 10_000 });
  // P0-3: everything is kept by default, ticked in the reveal itself; the health detail is kept as Private, not dropped.
  const facts = [...answer.about, ...answer.preferences, ...answer.memories];
  for (const fact of facts) assert.equal(await reveal.getByRole('checkbox', { name: fact, exact: true }).isChecked(), true, `A P0-3: "${fact}" is ticked`);
  const asthma = reveal.locator('.import-reveal-row').filter({ hasText: 'I have asthma.' });
  assert.match(await asthma.innerText(), /Private/u, 'A P0-3: the health detail is marked Private');
  for (const fact of ['I work as a product designer.', 'I live in Berlin.']) {
    assert.doesNotMatch(await reveal.locator('.import-reveal-row').filter({ hasText: fact }).innerText(), /Private/u, `B P0-4: "${fact}" is an everyday fact`);
  }
  // The reveal (founder, 28 Nov) waits for the person; its one primary switches ChatGPT's Memory off.
  assert.equal(await reveal.locator('.reveal-figure').textContent(), '6');
  assert.equal(await reveal.locator('.sheet-accessible-description').textContent(), '5 memories, 1 preference');
  // Loop 5 security P1-1: opening the reveal saves nothing; the person's choice does.
  await delay(3000);
  assert.equal(await reveal.isVisible(), true, 'A: the reveal stays until the person chooses');
  for (const fact of facts) assert.equal(await rows(owner).filter({ hasText: fact }).count(), 0, `loop 5 security P1-1: "${fact}" was saved before the person chose`);
  await byName(reveal, 'Switch Off ChatGPT’s Memory').click();
  // bleib switched ChatGPT's memory off itself after the tap, in ChatGPT's tab, and the reveal says so (LOOPFIX 6 finding 10).
  await reveal.locator('.setup-success').filter({ hasText: 'ChatGPT’s memory is off.' }).waitFor({ timeout: 10_000 });
  // Loop 3 P1-1: behind the summary, the library is full, not empty.
  const summary = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
  await summary.waitFor({ timeout: 10_000 });
  await waitFor(async () => (await rows(owner).count()) >= facts.length, 'loop 3 P1-1: bleib looks empty after Switch Off', 5000);
  assert.equal(await owner.getByText('Your memories will appear here.', { exact: true }).count(), 0);
  results.push('loop 5 security P1-1 the reveal saves nothing until Switch Off; the library is full behind the summary');
  await byName(summary, 'Try It in ChatGPT').click();
  await ai.bringToFront();
  const practiceDraft = await ai.getByRole('textbox', { name: 'Message' }).innerText();
  await byName(ai, 'Add').click();
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  await ai.locator('.chat-tells .pill-remove').first().click();
  await waitFor(async () => await ai.getByRole('textbox', { name: 'Message' }).innerText() === practiceDraft, 'Undo did not restore the practice draft');
  await delay(5000);
  assert.equal(ai.isClosed(), false, 'Undo ended practice automatically');
  assert.equal(await ai.locator('.chat-tells .pill-remove').count(), 0);
  results.push('A P0-3 import keeps every fact by default and keeps the health detail Private; job and city stay everyday');
  results.push('A P0-2 Undo restores the practice draft and Done stays in bleib');
  await owner.bringToFront();
  await waitFor(async () => (await rows(owner).count()) >= facts.length, 'A P0-1: the library is empty after the import until a reload', 5000);
  results.push('A P0-1 the library shows the imported memories on return, without a reload');
  await byName(summary, 'Done').click();
  await waitFor(() => ai.isClosed(), 'the practice tab was not given back', 10_000);
  await summary.waitFor({ state: 'detached' });
  results.push('LOOPFIX 6 bleib sends its own prompt, reads the answer, switches memory off in view on the AI’s settings page, and gives the tab back');
}


// LOOPFIX 8 P0-2, the real-site steps: an import run, then Lock, Forgot Passphrase?, Erase bleib and Start Over, then Create.
// Erase leaves nothing of the old bleib anywhere bleib keeps things: the window's localStorage and sessionStorage (the
// import's checklist and counts), storage.local and storage.session, every IndexedDB database, Chat Access and its
// registered scripts. The new bleib starts at Bring your memories with no counts, and its Not Now works.
async function e1(session) {
  const { owner, context, base } = session;
  for (const name of ['Claude', 'Gemini']) await owner.getByRole('checkbox', { name, exact: true }).uncheck();
  const opened = context.waitForEvent('page');
  await byName(owner, 'Continue').click();
  const ai = await opened;
  await ai.waitForFunction(() => window.events.some(event => event.type === 'script-send'));
  await ai.locator('.tour-card').waitFor({ state: 'detached' });
  await ai.evaluate(text => window.fixtureReply(text), JSON.stringify({ format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en',
    about: [], preferences: ['I prefer short answers.'], memories: ['I am vegetarian.', 'I have asthma.'] }));
  const reveal = owner.getByRole('dialog', { name: 'This is what ChatGPT kept about you.', exact: true });
  await reveal.waitFor({ timeout: 10_000 });
  await byName(reveal, 'Leave ChatGPT’s Memory On').click();
  const summary = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
  await summary.getByText('Your memories are in your bleib.', { exact: true }).waitFor({ timeout: 10_000 });
  const kept = () => owner.evaluate(async () => {
    const names = (await indexedDB.databases()).map(item => item.name);
    const filled = [];
    for (const name of names) {
      const db = await new Promise(resolve => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); request.onerror = () => resolve(undefined); });
      if (!db) continue;
      for (const store of db.objectStoreNames) {
        const count = await new Promise(resolve => { const request = db.transaction(store).objectStore(store).count(); request.onsuccess = () => resolve(request.result); });
        if (count) filled.push(`${name}/${store}`);
      }
      db.close();
    }
    return { local: Object.keys(localStorage), session: Object.keys(sessionStorage), storageLocal: Object.keys(await chrome.storage.local.get()),
      storageSession: Object.keys(await chrome.storage.session.get()), databases: filled,
      scripts: (await chrome.scripting.getRegisteredContentScripts()).map(item => item.id).filter(id => id !== 'bleib-installation-marker') };
  });
  const before = await kept();
  assert.ok(before.local.some(key => /import/iu.test(key)), 'the import left nothing in the window to erase: ' + JSON.stringify(before));
  assert.ok(before.scripts.length, 'Chat Access registered no scripts to erase');
  await byName(summary, 'Done').click();
  await summary.waitFor({ state: 'detached' });
  await owner.locator('.memory-choice').filter({ hasText: 'I am vegetarian.' }).click();
  const selected = await owner.evaluate(() => sessionStorage.getItem('bleib-selected-memory'));
  assert.ok(selected, 'the first owner has a selected memory');
  const secondOpened = context.waitForEvent('page');
  await owner.evaluate(() => window.open('about:blank', '_blank'));
  const second = await secondOpened;
  assert.equal(await second.evaluate(() => sessionStorage.getItem('bleib-selected-memory')), selected, 'a second owner inherits the selection');
  // A dormant owner misses the live lock event but retains its own sessionStorage when it reloads.
  const dormant = await context.newCDPSession(second);
  await dormant.send('Emulation.setScriptExecutionDisabled', { value: true });
  await second.goto(base + '/owner.html');
  await owner.bringToFront();
  await owner.locator('.toolbar-lock').click();
  await byName(owner.locator('.lock-card'), 'Forgot Passphrase?').click();
  await byName(owner.getByRole('alertdialog', { name: 'Erase bleib and start over?', exact: true }), 'Erase bleib and Start Over').click();
  await byName(owner, 'Continue with Passkey').waitFor({ timeout: 15_000 });
  const after = await kept();
  assert.deepEqual(after, { local: [], session: [], storageLocal: [], storageSession: [], databases: [], scripts: [] },
    'Erase bleib and Start Over left something behind: ' + JSON.stringify(after));
  assert.equal(owner.url(), base + '/owner.html', 'the bleib window did not open again on Create');
  await dormant.send('Emulation.setScriptExecutionDisabled', { value: false });
  await second.reload();
  await byName(second, 'Continue with Passkey').waitFor({ timeout: 15_000 });
  assert.equal(await second.evaluate(() => sessionStorage.getItem('bleib-selected-memory')), null, 'the other owner kept an erased memory ID');
  await owner.bringToFront();
  // A true first start: Bring your memories with no counts from the old run, and Not Now goes on to the empty library.
  await byName(owner, 'Other Options').click();
  await owner.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel('Confirm').fill(phrase);
  await byName(owner, 'Create Your bleib').click();
  const bring = owner.getByRole('region', { name: 'Bring your memories' });
  await bring.waitFor({ timeout: 20_000 });
  assert.doesNotMatch(await owner.locator('main').innerText(), /kept|Your memories are in your bleib/u, 'the new bleib shows the old run');
  await byName(bring, 'Not Now').click();
  await owner.getByText('Your memories will appear here.', { exact: true }).waitFor({ timeout: 10_000 });
  await second.reload();
  await second.getByText('Your memories will appear here.', { exact: true }).waitFor({ timeout: 10_000 });
  assert.equal(await second.evaluate(() => sessionStorage.getItem('bleib-selected-memory')), null, 'recreating bleib revived the other owner’s selection');
  assert.equal(await second.locator('.memory-choice').count(), 0, 'the other owner revived erased memories');
  await dormant.detach();
  await second.close();
  results.push('LOOPFIX 8 P0-2 Erase bleib and Start Over after an import leaves nothing behind; the new bleib starts fresh');
}

// Close keeps an unanswered run available; Skip stops that AI, and Done ends its checklist so another import can start.
async function e2({ owner, context, call }) {
  const ai = await context.newPage();
  await ai.goto(origin + fixturePaths.chatgpt.chat + '?owned-original');
  const open = async () => {
    await owner.bringToFront();
    await byName(owner, 'Bring Your Memories').click();
  };
  await open();
  for (const name of ['Claude', 'Gemini']) await owner.getByRole('checkbox', { name, exact: true }).uncheck();
  await byName(owner, 'Continue').click();
  await ai.waitForFunction(() => window.events?.some(event => event.type === 'script-send'));
  const sheet = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
  await byName(sheet, 'Close').click();
  await sheet.waitFor({ state: 'detached' });
  const run = () => owner.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1);
  assert.equal((await run()).stage, 'sent', 'Close cancelled the unanswered run');
  await open();
  await byName(sheet, 'Close').waitFor();
  assert.equal(await byName(ai, 'Skip This AI').count(), 0);
  await byName(sheet, 'Skip This AI').click();
  await byName(sheet, 'Done').waitFor();
  await ai.waitForURL(/owned-original/u);
  await ai.evaluate(text => window.fixtureReply(text), JSON.stringify({ format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en',
    about: [], preferences: ['I prefer short answers.'], memories: [] }));
  await delay(1200);
  assert.equal((await run()).stage, 'done', 'a late reply reopened a skipped AI');
  assert.equal(await owner.getByRole('dialog', { name: 'This is what ChatGPT kept about you.', exact: true }).count(), 0);
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0, 'a skipped reply saved memories');
  await byName(sheet, 'Done').click();
  await sheet.waitFor({ state: 'detached' });
  await open();
  await owner.getByRole('checkbox', { name: 'ChatGPT', exact: true }).waitFor({ timeout: 5000 });
  assert.equal(await run(), undefined, 'Done left the previous run active');
  for (const name of ['ChatGPT', 'Claude', 'Gemini']) await owner.getByRole('checkbox', { name, exact: true }).setChecked(name === 'ChatGPT');
  await byName(owner, 'Continue').click();
  await waitFor(async () => (await run())?.stage === 'sent', 'the person could not start another import');
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0);
  results.push('Close preserves an unanswered run; Skip ignores late replies, and Done allows a fresh import');
}

// The deadline itself emits no storage event: the owner clock must retire the last Reading frame and offer a retry.
async function e3({ owner, context, base, call }) {
  await owner.clock.install();
  await owner.goto(base + '/owner.html#bring');
  for (const name of ['Claude', 'Gemini']) await owner.getByRole('checkbox', { name, exact: true }).uncheck();
  const opened = context.waitForEvent('page');
  await byName(owner, 'Continue').click();
  const ai = await opened;
  await ai.waitForFunction(() => window.events?.some(event => event.type === 'script-send'));
  const sheet = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
  await sheet.getByText('Reading…', { exact: true }).waitFor();
  const read = () => owner.evaluate(async () => ({ now: Date.now(), run: (await chrome.storage.session.get('importTourV1')).importTourV1 }));
  const before = await read();
  await owner.clock.fastForward(before.run.expires - before.now + 2000);
  const after = await read();
  assert.equal(after.run.expires, before.run.expires, 'the expiry regression changed storage instead of advancing the owner clock');
  assert.ok(after.now > after.run.expires);
  assert.doesNotMatch(await sheet.innerText(), /Reading…|Waiting/u, 'the expired owner sheet kept its running copy');
  await sheet.getByText('The import took too long in ChatGPT.', { exact: true }).waitFor();
  const retry = byName(sheet, 'Ask Again');
  await retry.waitFor();
  await byName(sheet, 'Close').waitFor();
  assert.equal(await byName(sheet, 'Continue').count(), 0, 'expiry still offers the old Continue action');
  assert.equal((await call({ action: 'memory-index' })).value.items.length, 0, 'a no-answer expiry saved memories');
  assert.doesNotMatch(await sheet.innerText(), /Your AIs remember nothing about you\./u, 'no answer became an empty success');
  const settledCopy = await sheet.locator('.import-checklist-row .cell-copy').first().elementHandle();
  await retry.focus();
  await owner.clock.fastForward(5000);
  assert.equal(await settledCopy.evaluate(node => node.isConnected), true, 'the expired sheet kept rebuilding its rows');
  assert.equal(await retry.evaluate(node => document.activeElement === node), true, 'the expired sheet lost keyboard focus');
  results.push('An unchanged no-answer deadline retires Reading, explains the timeout and offers Ask Again without saving memories');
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

// B P0-2: repeated Adds stay manual, then the owner can restore automatic adding.
async function b2({ context, owner }) {
  const draftText = page => page.getByRole('textbox', { name: 'Message' }).innerText();
  for (const question of ['Plan a weekend in Lisbon', 'Plan a trip to Rome in May', 'Plan a weekend in Copenhagen']) {
    const ai = await chat(context, 'chatgpt');
    try {
      await ai.getByRole('textbox', { name: 'Message' }).pressSequentially(question, { delay: 15 });
      await byName(ai, 'Add').click();
      await waitFor(async () => /About me/u.test(await draftText(ai)), 'manual Add left the draft unchanged');
      await ai.waitForTimeout(500);
      assert.equal(await ai.locator('[data-question=always], .added-question').count(), 0);
      assert.equal(await ai.getByText('Always add these?', { exact: true }).count(), 0);
    } finally { await ai.close(); }
  }
  const fourth = await chat(context, 'chatgpt');
  try {
    await fourth.getByRole('textbox', { name: 'Message' }).pressSequentially('Plan a long weekend in Amsterdam');
    await byName(fourth, 'Add').waitFor();
    assert.doesNotMatch(await draftText(fourth), /About me/u, 'manual mode added without consent');
    await fourth.locator('.chat-add .more-menu').click();
    assert.equal(await fourth.getByRole('menuitem', { name: 'Always Add', exact: true }).count(), 0);
  } finally { await fourth.close(); }
  await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'ask-preference-change',
    change: { type: 'ask-before-adding', enabled: false } }));
  const automatic = await chat(context, 'chatgpt');
  try {
    await automatic.getByRole('textbox', { name: 'Message' }).pressSequentially('Plan a weekend in Vienna');
    await waitFor(async () => /About me/u.test(await draftText(automatic)), 'default automatic mode did not add');
  } finally { await automatic.close(); }
  results.push('B P0-2 repeated manual Adds do not offer Always Add; the owner can restore automatic adding');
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
  // The ask holds the private detail, so it is bleib's own frame.
  const frame = await askFrame(ai);
  const pills = frame.locator('span.pill');
  assert.equal(await pills.count(), 2, 'two details are offered');
  assert.equal(await frame.locator('.private-pill').count(), 1, 'the private detail asks first');
  await pressFrameButton(ai, /^Leave out [^:]+$/u);
  await waitFor(async () => await pills.count() === 1, 'the × did not leave the everyday detail out');
  assert.equal(await focusedDraft(ai), true, 'B P0-3: a click on a pill’s × in bleib’s frame moved the keyboard out of the composer');
  await ai.keyboard.type(' soon', { delay: 15 });
  assert.match(await draftText(ai), /Lisbon soon/u, 'B P0-3: typing after a click on × reaches the draft');
  // One tap on Share puts the private detail in; the caret stays in the draft.
  await pressShare(ai);
  await waitFor(async () => /aisle/iu.test(await draftText(ai)), 'the tap did not add the private detail');
  assert.equal(await focusedDraft(ai), true, 'B P0-3: Share moved the keyboard out of the composer');
  await ai.keyboard.type(' with friends', { delay: 15 });
  assert.match(await draftText(ai), /with friends/u, 'B P0-3: typing after Share reaches the draft');
  await ai.close();
  results.push('B P0-3 a click on × or Add, and on a private ask’s × or Share, leave the caret in the draft');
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
  // On an AI's page a pill's label is generated content (loop 4 security P2-2); its text is in a hidden copy.
  const offered = await row.locator('span.pill').allTextContents();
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
  // Delete deletes at once and the tell carries Undo; no alert asks first (journey loop 4 P2-12).
  await owner.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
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

// C P0-2: a memory an AI has seen never reads "Not shared yet", even once it is Private.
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
  await detail.getByText('Sharing', { exact: true }).waitFor();
  assert.equal(await detail.getByText('Not shared yet', { exact: true }).count(), 0, 'C P0-2: a shared memory says it was never shared');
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

// C P1-13 (loop 1 P1-11): Chat Access is a settings pane, as System Settings' Bluetooth: one main switch, then one switch
// per AI with a footer. No info card, no extra headings, no push buttons, and the list lives only here.
async function c13({ owner, base }) {
  await owner.goto(base + '/owner.html#settings/chatAccess');
  const pane = owner.locator('[data-settings-pane="chatAccess"]');
  const main = pane.getByRole('switch', { name: 'Chat access', exact: true });
  await main.waitFor();
  const site = name => pane.getByRole('switch', { name, exact: true });
  await waitFor(async () => await site('ChatGPT').count() === 1, 'C P1-13: the pane has no per-site switches');
  assert.equal(await pane.getByRole('button').count(), 0, 'C P1-13: the pane still has push buttons');
  assert.equal(await pane.getByRole('switch').count(), 4, 'C P1-13: one main switch and one per AI');
  assert.equal(await pane.locator('.group-heading').count(), 0, 'C P1-13: the pane repeats headings');
  const text = await pane.innerText();
  assert.equal(text.match(/chat access/giu)?.length, 1, 'C P1-13: “Chat access” repeats in the pane: ' + text);
  assert.doesNotMatch(text, /\bOn\b|Remove Access/u, 'C P1-13: rows still say On next to a Remove Access button');
  await pane.getByText('Let bleib check your drafts in these AIs on this device.', { exact: true }).waitFor();
  for (const name of ['ChatGPT', 'Claude', 'Gemini']) assert.equal(await site(name).isChecked(), true, `C P1-13: ${name} starts off`);
  const access = () => owner.evaluate(async () => {
    const muted = (await chrome.storage.local.get('muted:chatgpt'))['muted:chatgpt'] === true;
    return muted ? 'off' : 'on';
  });
  // Off takes bleib out of the site (the fixture's host is granted at install, so it is muted rather than removed).
  await site('ChatGPT').click();
  await waitFor(async () => await access() === 'off', 'C P1-13: switching ChatGPT off leaves bleib working there');
  await delay(300);
  assert.equal(await site('ChatGPT').isChecked(), false, 'C P1-13: the ChatGPT switch springs back on');
  assert.equal(await site('Claude').isChecked(), true, 'C P1-13: switching ChatGPT off changed Claude');
  // On asks the browser from the same click. Headless Chrome has no prompt to answer, so stand in for a person who allows it.
  await owner.evaluate(() => {
    const request = chrome.permissions.request.bind(chrome.permissions);
    window.siteRequests = [];
    chrome.permissions.request = async query => {
      window.siteRequests.push({ origins: query.origins, gesture: navigator.userActivation.isActive });
      chrome.permissions.request = request;
      return true;
    };
  });
  await site('ChatGPT').click();
  const requests = await waitFor(() => owner.evaluate(() => window.siteRequests.length && window.siteRequests), 'C P1-13: switching ChatGPT on never asks the browser');
  assert.equal(requests[0].gesture, true, 'C P1-13: the site request runs outside the click');
  assert.deepEqual(requests[0].origins, ['http://127.0.0.1/*'], 'C P1-13: the request names another site');
  await waitFor(async () => await access() === 'on' && await site('ChatGPT').isChecked(), 'C P1-13: switching ChatGPT on does not turn it on');
  // The main switch turns chat access off everywhere, and back on with the sites that kept their permission.
  await main.click();
  await waitFor(async () => await owner.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length === 0),
    'C P1-13: the main switch leaves the chat script registered');
  await waitFor(async () => !await main.isChecked() && !await main.isDisabled(), 'C P1-13: the main switch does not turn off');
  // The switch confirms itself (founder rule, 28 Nov): no line appears under it.
  assert.equal(await pane.locator('.secondary').count(), 0, 'switching chat access off inserted text');
  await waitFor(async () => !await site('Claude').isChecked(), 'C P1-13: with chat access off, a site still reads on');
  await main.click();
  await waitFor(async () => await main.isChecked() && await site('Claude').isChecked(), 'C P1-13: the main switch does not turn back on');
  // With chat access off, switching one AI on turns chat access back on for it, in one step.
  await main.click();
  await waitFor(async () => !await main.isChecked() && !await main.isDisabled() && !await site('Gemini').isChecked(),
    'C P1-13: chat access and Gemini do not turn off');
  await owner.evaluate(() => { chrome.permissions.request = async () => true; });
  await site('Gemini').click();
  await waitFor(async () => await main.isChecked() && await site('Gemini').isChecked(), 'C P1-13: switching an AI on leaves chat access off');
  // The per-site list lives only here, not again in AIs and Tools.
  await owner.goto(base + '/owner.html#settings/ais');
  await owner.locator('[data-settings-pane="ais"] .grouped-list').first().waitFor();
  assert.equal(await owner.locator('[data-settings-pane="ais"] [data-chat-access], [data-settings-pane="ais"] [data-chat-access-sites]').count(), 0,
    'C P1-13: AIs and Tools repeats the per-site list');
  results.push('C P1-13 Chat Access is one main switch and one switch per AI with a footer; on asks the browser from the click, off gives the site back');
}

// Loop 1 P2-12: each Switch Off Memory row carries one control, Check in {AI}, which opens that AI's Memory setting.
async function p12({ owner, base }) {
  const choices = value => owner.evaluate(async value => {
    const { importTourChoicesV1: before } = await chrome.storage.local.get('importTourChoicesV1');
    await chrome.storage.local.set({ importTourChoicesV1: value });
    return before ?? {};
  }, value);
  const kept = await choices({});
  await owner.goto(base + '/owner.html#settings/providerMemory');
  const rows = owner.locator('[data-settings-pane="providerMemory"] [data-provider-memory]');
  await waitFor(async () => await rows.count() === 3, 'P2-12: the pane has no provider rows');
  for (const row of await rows.all()) {
    const controls = await row.locator('button, a').evaluateAll(nodes => nodes.map(node => node.textContent.trim() || node.getAttribute('aria-label')));
    assert.equal(controls.length, 1, 'P2-12: a Memory row carries more than one control: ' + controls.join(' | '));
    assert.match(controls[0], /^Check in (?:ChatGPT|Claude|Gemini)$/u);
  }
  assert.match(await rows.first().innerText(), /Switch off/u, 'P2-12: the row does not say the step left');
  assert.equal(await owner.locator('[data-settings-pane="providerMemory"] .group-heading').count(), 0, 'P2-12: the pane repeats its title as a heading');
  // Journey loop 4 P2-18: an AI whose Memory bleib saw off, or where you said Done, says so.
  await choices({ chatgpt: 'off', claude: 'done', gemini: 'later' });
  await owner.reload();
  await waitFor(async () => await rows.count() === 3, 'loop 4 P2-18: the pane has no provider rows');
  const said = await rows.evaluateAll(nodes => nodes.map(node => [node.dataset.providerMemory, node.hasAttribute('data-memory-off'), node.innerText]));
  assert.deepEqual(said.map(([site, off]) => [site, off]), [['chatgpt', true], ['claude', true], ['gemini', false]], 'loop 4 P2-18: ' + JSON.stringify(said));
  assert.match(said[0][2], /ChatGPT’s memory is off/u);
  assert.match(said[2][2], /Switch off/u);
  // 0.9.11 P2: each row says its AI's memory state, and Claude's row says "Your bleib already has what you brought
  // over." only when something was brought over from Claude.
  assert.match(said[2][2], /Gemini’s memory is on\./u, 'an AI left on does not say so');
  const brought = await owner.evaluate(() => {
    const keep = Object.fromEntries(Object.entries(localStorage).filter(([key]) => /^(?:importedProvidersV1|bleib-import-checklist)/u.test(key)));
    for (const key of Object.keys(keep)) localStorage.removeItem(key);
    return keep;
  });
  await choices({});
  await owner.reload();
  await waitFor(async () => await rows.count() === 3, 'the pane has no provider rows');
  const claude = rows.filter({ hasText: 'Claude' });
  assert.match(await claude.innerText(), /bleib hasn’t seen Claude’s memory setting yet\./u, 'an AI bleib has not seen says no state');
  assert.doesNotMatch(await claude.innerText(), /already has what you brought over/u, 'Claude’s row claims what was never brought over');
  await owner.evaluate(() => localStorage.setItem('importedProvidersV1:claude', 'yes'));
  await owner.reload();
  await waitFor(async () => await rows.count() === 3, 'the pane has no provider rows');
  assert.match(await rows.filter({ hasText: 'Claude' }).innerText(), /Your bleib already has what you brought over\./u);
  await owner.evaluate(brought => {
    localStorage.removeItem('importedProvidersV1:claude');
    for (const [key, value] of Object.entries(brought)) localStorage.setItem(key, value);
  }, brought);
  await choices(kept);
  results.push('P2-12 each Switch Off Memory row has one control and says the step left, or that Memory is off');
}

// Loop 1 P2-14: a duplicate's Review row carries the memory's category glyph, and Merge says how many items it merges.
async function p14({ owner, base }) {
  await owner.goto(base + '/owner.html#review');
  const row = owner.locator('.review-split .split-list .memory-choice').filter({ hasText: '2 copies' });
  await row.waitFor();
  assert.equal(await row.locator('.row-symbol').getAttribute('data-symbol'), 'restaurant', 'P2-14: the duplicate row shows the Review tool glyph, not the memory’s');
  await row.click();
  await owner.locator('.review-split .split-detail').getByRole('button', { name: 'Merge 2 Items', exact: true }).waitFor();
  results.push('P2-14 a duplicate in Review shows its category glyph and Merge 2 Items');
}

// Loop 1 P2-16: a memory nobody has seen says so in one grouped row under Shared with, never as bare text between groups.
async function p16({ owner }) {
  await owner.reload();
  await rows(owner).filter({ hasText: 'I am vegetarian.' }).click();
  const detail = owner.locator('.memory-detail-content');
  const group = detail.locator('.grouped-list').filter({ has: owner.getByRole('heading', { name: 'Sharing', exact: true }) });
  await group.waitFor();
  assert.equal(await group.locator('.group-rows .owner-cell').getByText('Not shared yet', { exact: true }).count(), 1,
    'P2-16: Shared with is not one grouped row reading “Not shared yet”');
  assert.equal(await group.locator(':scope > p').count(), 0, 'P2-16: Shared with still has bare text');
  results.push('P2-16 Shared with is one grouped row, “Not shared yet”');
}

// Loop 1 P2-19: Activity shows its filters only once there is a receipt to filter; then the segments and pop-ups share one height.
async function p19({ owner, context, base }) {
  await owner.goto(base + '/owner.html#receipts');
  await owner.locator('.activity-inspector .empty-state').waitFor();
  assert.equal(await owner.locator('.receipt-filters').isHidden(), true, 'P2-19: Activity shows filters with zero receipts');
  const ai = await chat(context, 'chatgpt');
  await ai.getByRole('textbox', { name: 'Message' }).click();
  await ai.keyboard.type('What should I cook tonight?', { delay: 15 });
  await byName(ai, 'Add').click();
  await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  await ai.close();
  const saved = await chat(context, 'chatgpt');
  await saved.getByRole('textbox', { name: 'Message' }).click();
  await saved.keyboard.type('I like green tea in the morning.', { delay: 15 });
  await saved.locator('#provider-send').click();
  await saved.close();
  await owner.reload();
  await owner.locator('.receipt-filters .menu-trigger').first().waitFor();
  await owner.locator('.recent-chat-saves .owner-cell').first().waitFor();
  const alignedInsets = () => owner.evaluate(() => {
    const widget = document.querySelector('.weekly-widget');
    const rows = document.querySelector('.recent-chat-saves .group-rows');
    const heading = widget.querySelector('.widget-heading');
    const text = rows.querySelector('.owner-cell .cell-copy');
    return Math.abs((heading.getBoundingClientRect().left - widget.getBoundingClientRect().left) -
      (text.getBoundingClientRect().left - rows.getBoundingClientRect().left)) < .5;
  });
  assert.ok(await alignedInsets(), 'Activity summary and recently saved rows use the same inset');
  const weekly = owner.locator('.weekly-widget');
  await weekly.getByText('bleib added details to a draft. The AI website could read them.', { exact: true }).waitFor();
  assert.equal(await weekly.locator('.weekly-total').count(), 0, 'an unsent insertion appears in the sent total');
  assert.ok(await weekly.evaluate(node => {
    const box = node.getBoundingClientRect();
    const list = document.querySelector('.activity-inspector .split-list').getBoundingClientRect();
    return box.width > list.width && box.left < list.right;
  }), 'the weekly summary spans the Activity pane instead of the list column');
  const sizes = await owner.locator('.receipt-filters :is(.segmented, .menu-trigger)').evaluateAll(items => items.map(item => {
    const box = item.getBoundingClientRect();
    return [box.height, box.y + box.height / 2];
  }));
  assert.equal(sizes.length, 3);
  assert.ok(sizes.every(([height, centre]) => Math.abs(height - sizes[0][0]) <= 0.5 && Math.abs(centre - sizes[0][1]) <= 0.5), JSON.stringify(sizes));
  // Loop 1 P1-13: the segments and the pop-ups beside them share one style, title case ("By AI | By Memory", "All Categories").
  assert.deepEqual(await owner.evaluate(titleCaseIssues), [], 'P1-13: Activity mixes title and sentence case');
  assert.deepEqual(await owner.locator('.receipt-filters .segmented .filter-pill > span').allInnerTexts(), ['By AI', 'By Memory']);
  // 0.9.11 P2: a draft never sent folds into one Not Sent group (its rows don't repeat it), and a filter with nothing
  // in it names the filter.
  const groups = await owner.locator('.activity-inspector .split-list .grouped-list').evaluateAll(nodes => nodes.map(node =>
    [node.querySelector('.group-heading')?.textContent, [...node.querySelectorAll('.memory-choice .secondary')].map(line => line.textContent)]));
  assert.deepEqual(groups.map(([heading]) => heading), ['Not sent'], 'an unsent draft is not folded under Not sent: ' + JSON.stringify(groups));
  assert.ok(groups[0][1].every(line => !/Not sent/u.test(line)), 'a Not Sent row repeats it: ' + groups[0][1].join(' | '));
  await owner.locator('.receipt-filters .menu-trigger').nth(1).click();
  await owner.getByRole('menuitemradio', { name: 'Money', exact: true }).click();
  await owner.locator('.activity-inspector .empty-state').getByText('No receipts for Money.', { exact: true }).waitFor();
  await owner.locator('.activity-inspector .empty-state').getByRole('button', { name: 'Clear Filters', exact: true }).click();
  await owner.locator('.activity-inspector .memory-choice').first().waitFor();
  // A compact receipt is a drill-down: its overview and filters return when Back returns to the list.
  await owner.setViewportSize({ width: 360, height: 800 });
  await owner.reload();
  const overview = owner.locator('.activity-overview');
  const filters = owner.locator('.receipt-filters');
  await owner.locator('.activity-inspector .memory-choice').first().waitFor();
  assert.equal(await overview.isVisible(), true);
  assert.equal(await filters.isVisible(), true);
  await owner.locator('.recent-chat-saves .owner-cell').first().waitFor();
  assert.ok(await alignedInsets(), 'compact Activity cards use the same text inset');
  await owner.locator('.activity-inspector .memory-choice').first().click();
  await owner.locator('.activity-inspector .receipt-card').waitFor();
  assert.equal(await overview.isHidden(), true, 'compact receipt detail must not be crowded by the overview');
  assert.equal(await filters.isHidden(), true, 'compact receipt detail must not be crowded by the filters');
  await shot(owner, 'activity-compact-detail');
  await owner.getByRole('button', { name: 'Back to receipts', exact: true }).click();
  assert.equal(await overview.isVisible(), true, 'Back restores the activity overview');
  assert.equal(await filters.isVisible(), true, 'Back restores the activity filters');
  await owner.setViewportSize({ width: 1280, height: 800 });
  await owner.locator('.activity-inspector .memory-choice').first().click();
  assert.equal(await overview.isVisible(), true, 'desktop detail keeps the activity overview');
  results.push('P2-19 Activity hides its filters until the first receipt, then shows them on one line');
}

// C P1-14 and journey loop 4 P1-4, as the founder changed them on 30 Nov: a Private detail goes in on the person's own
// tap on Add, in place: no window, no passkey or passphrase, no owner tab, no Check Again.
async function c14({ owner, context }) {
  const ai = await chat(context, 'chatgpt');
  const editor = ai.getByRole('textbox', { name: 'Message' });
  await editor.click();
  await ai.keyboard.type('What should I cook tonight?', { delay: 15 });
  const ownerUrl = owner.url();
  let windows = 0;
  const opened = () => { windows++; };
  context.on('page', opened);
  // The private ask is bleib's own frame; one tap on its Share is the consent.
  const frame = await pressShare(ai);
  await waitFor(async () => /About me: I am vegetarian/u.test(await editor.innerText()), 'C P1-14: the tap did not add the Private detail');
  await frame.getByRole('heading', { name: 'Added', exact: true }).waitFor();
  context.off('page', opened);
  assert.equal(windows, 0, 'P1-4: a Private detail still opened a bleib window');
  assert.equal(await byName(ai, 'Check Again').count(), 0, 'C P1-14: the chat still asks the person to Check Again');
  assert.equal(owner.url(), ownerUrl, 'P1-4: the bleib tab was brought forward for a Private detail');
  await ai.close();
  results.push('P1-4 a Private detail goes in on the person’s own tap on Share, with no window');
}

// C P1-16: a rule pack names who made it and says plainly when nobody signed it, in the one sheet that lists its rules
// and asks; once added, Remove Pack takes out every rule it brought, and Undo brings them back.
async function c16({ owner, base }) {
  const pack = { format: 'bleib-rules', version: 1, name: 'Team style', publisher: 'Verlag Nord', revision: 1,
    rules: [{ text: 'Design: Follow the team style.' }, { text: 'Copy: Use simple words.' }] };
  await owner.goto(base + '/owner.html#review');
  await byName(owner, 'Import').click();
  await owner.getByRole('menuitem', { name: 'Import working rules…' }).click();
  const importer = owner.getByRole('dialog', { name: /^Import working rules$/iu });
  await importer.locator('input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await byName(importer, 'Review Rules').click();
  const error = importer.getByText('Choose a supported rules file up to 24 KiB, or a skill zip.', { exact: true });
  await error.waitFor();
  await importer.locator('input[type=file]').setInputFiles({ name: 'bleib-rules.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pack)) });
  assert.equal(await error.count(), 0, 'C P1-16: the last file’s error stays after a new choice');
  await byName(importer, 'Review Rules').click();
  const provenance = importer.locator('[data-rule-pack="unsigned"]');
  await provenance.waitFor().catch(async () => { throw new Error('C P1-16: the sheet never says who made the pack or that it is unsigned: ' + await importer.innerText()); });
  assert.match(await provenance.innerText(), /Team style\s+Unsigned · Verlag Nord · Version 1/u);
  await provenance.getByText('bleib can’t confirm who made this pack. Add it only if you trust Verlag Nord. You can remove it any time.', { exact: true }).waitFor();
  assert.equal(await provenance.locator('[data-symbol="warning"]').count(), 1, 'C P1-16: an unsigned pack has no caution glyph');
  for (const rule of pack.rules) await importer.getByText(rule.text, { exact: true }).waitFor();
  await shot(owner, 'c16-review');
  assert.deepEqual(await owner.evaluate(titleCaseIssues), [], 'P1-13: the rules import sheet mixes title and sentence case');
  await importer.getByRole('button', { name: /^Save to bleib$/iu }).click();
  await importer.waitFor({ state: 'detached' });
  // The pack's rule shows its source and Remove Pack removes both rules directly.
  await owner.goto(base + '/owner.html#your/working-rules');
  await rows(owner).filter({ hasText: 'Copy: Use simple words.' }).click();
  const detail = owner.locator('.memory-detail-content');
  await detail.getByText('Unsigned · Verlag Nord · Version 1', { exact: true }).waitFor();
  await shot(owner, 'c16-detail');
  assert.deepEqual(await owner.evaluate(titleCaseIssues), [], 'P1-13: a working rule’s detail mixes title and sentence case (“All Tools” / “All Projects”)');
  await detail.getByText('All Projects', { exact: true }).waitFor();
  await detail.getByRole('button', { name: 'Remove Pack', exact: true }).click();
  await waitFor(async () => await rows(owner).filter({ hasText: /Design: Follow the team style\.|Copy: Use simple words\./u }).count() === 0,
    'C P1-16: the pack’s rules are still in the library');
  assert.equal(await owner.getByRole('alertdialog').count(), 0);
  assert.equal(await owner.locator('.status-banner .pill-remove').count(), 0);
  await shot(owner, 'c16-pack-removed');
  await owner.locator('[data-owner-undo]').click();
  await owner.goto(base + '/owner.html#your/working-rules');
  await waitFor(async () => await rows(owner).filter({ hasText: /Design: Follow the team style\.|Copy: Use simple words\./u }).count() === 2,
    'C P1-16: Undo did not bring the pack’s rules back');
  results.push('C P1-16 an unsigned pack is named and flagged before it is added; Remove Pack takes all its rules out, and Undo brings them back');
}

// A P0-4: Use from bleib at an empty composer lists what fits, in place, and one choice adds it; no retype tab.
async function a4({ context, owner, call }) {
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
  assert.equal(await ai.locator('aside .composer-use:visible').count(), 0);
  await invokeAddDetails(owner, ai);
  const menu = ai.getByRole('menu');
  await menu.getByText('From Your bleib', { exact: true }).waitFor();
  await shot(ai, 'a4-menu');
  // Menu labels on an AI's page are generated content (loop 4 security P2-2); each item is named by its aria-label.
  const items = await menu.getByRole('menuitem').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label') ?? ''));
  assert.ok(items.some(item => /aisle/iu.test(item)), 'A P0-4: the menu lists the aisle seat: ' + items.join(' | '));
  await menu.getByRole('menuitem', { name: /aisle/iu }).click();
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
  const pillTexts = row => row.locator('span.pill').evaluateAll(pills => pills.map(pill => pill.querySelector('.pill-preview-label, :scope > span:not(.symbol)')?.textContent));
  for (const site of ['chatgpt', 'claude', 'gemini']) {
    for (const [question, expected] of reviewDrafts[locale]) {
      const ai = await chat(context, site);
      await ai.getByRole('textbox', { name: 'Message' }).click();
      await typeKeys(ai, question);
      const row = ai.locator('aside .chat-ask.chat-add');
      await row.waitFor({ timeout: 5000 }).catch(() => { throw new Error(`P1-3: no ask on ${site} for "${question}"`); });
      assert.deepEqual((await pillTexts(row)).sort(), [...expected].sort(), `P1-3/P2-3: ${site} "${question}"`);
      // Every pill is a short label, never a sentence (the review measured "I work as a product designer" pills).
      const widths = await row.locator('.pill:visible').evaluateAll(pills => pills.map(pill => Math.round(pill.getBoundingClientRect().width)));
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
  const activity = await context.newPage();
  await activity.goto(new URL('/owner.html#receipts', owner.url()).href);
  await activity.locator('.recent-chat-saves').getByText(de ? 'Ich trinke morgens gern grünen Tee.' : 'I like green tea in the morning.', { exact: true }).waitFor();
  const recent = activity.locator('.recent-chat-saves');
  assert.equal(await recent.locator('.group-heading').textContent(), de ? 'Kürzlich gespeichert' : 'Recently saved');
  assert.ok(await recent.locator('.group-rows > li > .owner-cell').count() >= 1, 'recent saves use grouped rows');
  const geometry = await recent.evaluate(node => {
    const group = node.querySelector('.group-rows');
    const row = node.querySelector('.owner-cell');
    return { inset: node.getBoundingClientRect().left, height: row.getBoundingClientRect().height,
      radius: getComputedStyle(group).borderRadius, fill: getComputedStyle(group).backgroundColor };
  });
  assert.ok(geometry.inset >= 16 && geometry.height >= 48 && geometry.radius === '12px' && geometry.fill !== 'rgba(0, 0, 0, 0)',
    `recent saves need an inset and a grouped row: ${JSON.stringify(geometry)}`);
  if (shots) for (const width of [360, 1280]) for (const color of ['light', 'dark']) {
    await activity.setViewportSize({ width, height: 800 });
    await activity.emulateMedia({ colorScheme: color });
    await shot(activity, `${locale}-${color}-recent-saves-${width}`);
  }
  assert.equal(await tea.locator('aside .chat-saved').count(), 0);
  await activity.close();
  await tea.close();
  const partner = await chat(context, 'claude');
  await partner.getByRole('textbox', { name: 'Message' }).click();
  await typeKeys(partner, de ? 'Mein Partner heißt Sam.' : 'My partner is called Sam.');
  await partner.locator('#provider-send').click();
  const offer = partner.locator('aside .save-offer');
  await offer.waitFor({ timeout: 5000 }).catch(() => { throw new Error('P1-3: no save offer for the partner’s name'); });
  const frame = await askFrame(partner);
  await frame.locator('.private-pill [data-symbol=lock]').waitFor();
  assert.match(await frame.locator('.pill-detail').getAttribute('aria-label'), /Sam/u);
  // P2-4: the private save names what it saves, in its compact form, with the lock, on the neutral card.
  const shown = await frame.locator('.private-notice').first().evaluate(notice => {
    const pill = notice.querySelector('.private-pill');
    const words = pill?.querySelector('.private-words');
    const style = getComputedStyle(notice);
    return { label: words?.checkVisibility() ? words.textContent : '', lock: Boolean(pill?.querySelector('svg[data-symbol="lock"]')?.checkVisibility()),
      save: notice.hasAttribute('data-save'), fill: style.backgroundColor, filter: style.backdropFilter };
  });
  assert.match(shown.label, /^Sam · Partner$/u, 'P2-4: the private save names what it saves: ' + JSON.stringify(shown));
  assert.deepEqual({ lock: shown.lock, save: shown.save, filter: shown.filter }, { lock: true, save: true, filter: 'none' }, 'P2-4: the private save shows the lock');
  assert.equal(shown.fill, 'rgb(222, 222, 222)', 'P2-4: the save question uses the shared neutral notice');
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
  const sent = await add('chatgpt', 'What should I cook tonight?');
  assert.equal(await byName(sent, 'View Receipt').count(),0,'Added still exposes a receipt action');
  assert.equal(receiptList(await call({action:'receipts'}))[0]?.insertion,'unsent');
  await sent.locator('#provider-send').click();
  await waitFor(async () => receiptList(await call({ action: 'receipts' }))[0]?.insertion === 'sent', 'P1-8: Send is never recorded');
  await sent.close();
  const unsent = await add('claude', 'What should I cook tonight?');
  await waitFor(async () => receiptList(await call({ action: 'receipts' }))[0]?.insertion === 'unsent',
    'P1-8: the unsent draft is never confirmed');
  await unsent.close();
  const undone = await add('gemini', 'What should I cook tonight?');
  await undone.locator('.chat-tells .pill-remove').first().click();
  await waitFor(async () => await undone.getByRole('textbox', { name: 'Message' }).innerText() === 'What should I cook tonight?', 'Undo did not restore the typed draft');
  assert.equal(await undone.locator('.chat-tells .pill-remove').count(), 0);
  // Sending what is left after Undo never counts the add.
  await undone.locator('#provider-send').click();
  await delay(800);
  await undone.close();
  const popup = await context.newPage();
  await popup.goto(base + '/popup.html');
  await popup.locator('.popup-main').waitFor();
  assert.equal(await popup.locator('.popup-status, .guidance-tip').count(), 0);
  await popup.close();
  const items = receiptList(await call({ action: 'receipts' }));
  assert.deepEqual(items.map(item => item.insertion), ['unsent', 'unsent', 'sent'], 'P1-8: receipts by sent state');
  const owner = await context.newPage();
  await owner.goto(base + '/owner.html#receipts');
  await owner.getByText('Not sent', { exact: false }).first().waitFor();
  await owner.close();
  results.push('Loop 1 P1-8 Activity preserves sent state after the popup drops the weekly summary');
}

// Loop 2 P1-4 (founder item 19): Protect your bleib is offered where it is taught. With three memories the library
// shows its Protect tip by day 2 at the latest, exactly once, and the offer is recorded only when the tip was on
// screen: asking whether it is due never uses it up while another tip holds the band.
async function p4({ owner, context, base }) {
  const read = () => owner.evaluate(async () => {
    const { bleibTipsV1: tips, vaultRecovery: recovery } = await chrome.storage.local.get(['bleibTipsV1', 'vaultRecovery']);
    return { protect: tips?.displays?.protect ?? 0, offered: Boolean(recovery?.protectionContextShown),
      showing: document.querySelector('.library-tip [data-tip]')?.dataset.tip ?? 'none' };
  });
  const visit = async () => {
    await owner.reload();
    await owner.locator('.memory-row').first().waitFor();
    // The library settles its one band once the welcome is gone; then the record is read.
    await delay(1500);
    return read();
  };
  // Chat access not given yet, as on the review's day 1: its tip outranks the rest and holds the band.
  const consent = await owner.evaluate(async () => (await chrome.storage.local.get('providerTextConsentV1')).providerTextConsentV1);
  await setPolicyKeys(owner, { providerTextConsentV1: undefined });
  const day1 = await visit();
  assert.equal(day1.offered, day1.protect > 0, `P1-4: day 1 recorded the offer ${day1.offered ? 'without' : 'with'} its tip on screen (${day1.showing})`);
  // A day later: the tips' clock and the offer's mark move back, a new generation so no open tab merges them back.
  await owner.evaluate(async () => {
    const { bleibTipsV1: tips, vaultRecovery: recovery } = await chrome.storage.local.get(['bleibTipsV1', 'vaultRecovery']);
    for (const key of Object.keys(tips.lastShown)) tips.lastShown[key] -= 2 * 864e5;
    for (const key of ['protectionNotice', 'protectionPopup']) if (recovery[key]) recovery[key] -= 2 * 864e5;
    await chrome.storage.local.set({ bleibTipsV1: { ...tips, generation: (tips.generation ?? 0) + 1 }, vaultRecovery: recovery });
  });
  const day2 = await visit();
  if (!day1.protect) assert.equal(day2.showing, 'protect', `P1-4: day 2 shows ${day2.showing}, not Protect your bleib`);
  assert.equal(day2.protect, 1, `P1-4: Protect showed ${day2.protect} times by day 2`);
  assert.equal(day2.offered, true, 'P1-4: Protect showed but the offer was not recorded');
  const day3 = await visit();
  assert.equal(day3.protect, 1, 'P1-4: Protect showed again after it was offered');
  assert.notEqual(day3.showing, 'protect', 'P1-4: Protect is still in the library after its offer');
  // The popup too: the offer is due again, but the popup can't show its tip (here its tip was closed, as when the popup
  // shuts before the tip mounts). Asking must not use the offer up; only a Protect tip on the popup's screen does.
  await owner.evaluate(async () => {
    const { vaultRecovery: recovery } = await chrome.storage.local.get('vaultRecovery');
    for (const key of ['protectionNotice', 'protectionContextShown', 'protectionPopup']) delete recovery[key];
    // Chat access back, so the popup shows its commands rather than the consent screen.
    const { bleibTipsV1: tips } = await chrome.storage.local.get('bleibTipsV1');
    tips.closed = [...new Set([...tips.closed, 'protect'])];
    await chrome.storage.local.set({ vaultRecovery: recovery, bleibTipsV1: { ...tips, generation: (tips.generation ?? 0) + 1 } });
  });
  await setPolicyKeys(owner, { providerTextConsentV1: consent });
  const popup = await context.newPage();
  await popup.goto(base + '/popup.html');
  await popup.locator('.popup-main').waitFor();
  await delay(500);
  const popupState = await popup.evaluate(async () => {
    const tip = document.querySelector('[data-tip]')?.dataset.tip ?? 'none';
    const { vaultRecovery: recovery } = await chrome.storage.local.get('vaultRecovery');
    const asked = await chrome.runtime.sendMessage({ action: 'needs-protection' });
    return { tip, recorded: Boolean(recovery?.protectionNotice), due: asked?.state === 'tip' };
  });
  await popup.close();
  assert.ok(popupState.due || popupState.recorded, 'P1-4: the popup check needs the Protect offer due');
  assert.equal(popupState.tip, 'none', `P1-4: the popup showed ${popupState.tip} although its Protect tip was closed`);
  assert.equal(popupState.recorded, popupState.tip === 'protect',
    `P1-4: the popup ${popupState.recorded ? 'used up' : 'kept'} the offer while showing ${popupState.tip}`);
  results.push(`Loop 2 P1-4 Protect your bleib shows once by day 2 (day 1: ${day1.showing}), recorded only when on screen, in the popup too (${popupState.tip})`);
}

// LOOPFIX 6 P1-3 (real-site finding 16): the Add tap is the consent for an everyday detail. On a page whose account
// bleib can't read (real ChatGPT's profile button carries no account id), the first Add and every later one go in
// with no bleib window: typing → Add → Send is 2 clicks. A Private detail still opens the approval window.
async function f16({ context }) {
  const budget = [];
  const unknownChat = async () => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(origin + fixturePaths.chatgpt.chat + '?unknownAccount=1');
    await page.locator('html > div[popover]').waitFor({ state: 'attached' });
    return page;
  };
  const send = async (question, label) => {
    const ai = await unknownChat();
    let clicks = 0;
    let windows = 0;
    const opened = () => { windows++; };
    context.on('page', opened);
    await ai.getByRole('textbox', { name: 'Message' }).click();
    await ai.keyboard.type(question, { delay: 15 });
    clicks++;
    const approval = context.waitForEvent('page', { timeout: 2500 }).catch(() => undefined);
    await byName(ai, 'Add').click();
    const window = await approval;
    if (window) {
      // The old path: Allow Once in the separate bleib window, then back to the chat.
      await window.waitForLoadState();
      clicks++;
      await byName(window, 'Allow Once').click();
      await ai.bringToFront();
    }
    await ai.getByRole('heading', { name: 'Added', exact: true }).waitFor();
    assert.match(await ai.getByRole('textbox', { name: 'Message' }).innerText(), /spicy food/u, `${label}: the detail is not in the draft`);
    clicks++;
    await ai.locator('#provider-send').click();
    context.off('page', opened);
    budget.push(`${label}: ${clicks} clicks, ${windows} bleib window${windows === 1 ? '' : 's'}`);
    await ai.close();
  };
  await send('What should I cook tonight?', 'first Add');
  await send('What should I cook for dinner on Sunday?', 'next chat');
  console.log('Click budget (typing → Add → Send): ' + budget.join('; '));
  assert.deepEqual(budget, ['first Add: 2 clicks, 0 bleib windows', 'next chat: 2 clicks, 0 bleib windows'],
    'P1-3: an everyday Add needs a separate bleib window');
  // A Private detail is bleib's own frame on the page (founder, 30 Nov): one tap on Share, and no window.
  const trip = await unknownChat();
  await trip.getByRole('textbox', { name: 'Message' }).click();
  await trip.keyboard.type('Plan a weekend in Lisbon', { delay: 15 });
  let tripWindows = 0;
  const counted = () => { tripWindows++; };
  context.on('page', counted);
  await pressShare(trip);
  await waitFor(async () => /aisle/iu.test(await trip.getByRole('textbox', { name: 'Message' }).innerText()), 'P1-3: one tap did not add the Private detail');
  context.off('page', counted);
  assert.equal(tripWindows, 0, 'P1-3: a Private detail opened a bleib window');
  await trip.close();
  results.push('LOOPFIX 6 P1-3 everyday Add is the consent: ' + budget.join('; ') + '; a Private detail goes in on one tap, with no window');
}

async function checkClaudeKeys({ context, owner }) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const checks = await checkKeyedInput((site, query) => chat(context, site, query), {
    async paste(page, editor, text) {
      await page.evaluate(value => navigator.clipboard.writeText(value), text);
      await editor.press('Control+v');
    },
    setMuted: value => setPolicyKeys(owner, { 'muted:claude': value }),
  });
  results.push(...checks.map(label => 'Keyed input: ' + label));
}

async function undoEmptyClaudeAdd(page, browser, base) {
  const pillUndo = page.locator('.chat-tells .pill-remove');
  if (await pillUndo.isVisible()) { await pillUndo.click(); return; }
  // If the Added tell is no longer visible, the toolbar still offers Undo for the current draft.
  await page.bringToFront();
  const worker = browser.context.serviceWorkers()[0] ?? await browser.context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.action.openPopup());
  const command = await waitFor(() => attachPopup(browser.protocol, base + '/popup.html').catch(() => undefined), 'Undo popup');
  const read = async expression => (await command('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  try {
    const point = await waitFor(() => read(`(() => {
      const undo = [...document.querySelectorAll('button')].find(button => button.textContent === 'Remove added details');
      if (!undo) return null;
      const box = undo.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`), 'Remove added details');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await command('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
    await waitFor(async () => await read("document.querySelector('.popup-feedback')?.textContent") === 'Removed from your draft.', 'Undo did not complete');
  } finally { await read('window.close()').catch(() => {}); }
}

async function claudeReceipts({ browser, context, owner, base, call }) {
  const read = async () => receiptList(await call({ action: 'receipts' }))[0];
  const open = (site, query) => chat(context, site, query);
  for (const [question, undo] of [['What should I cook tonight?', false], ['What should I cook tonight?', true], [undefined, true]]) {
    const empty = await open('claude', receiptQuery);
    const retry = () => invokeAddDetails(owner, empty);
    try {
      await confirmedEmptyAdd(empty, async editor => {
        await editor.focus();
        await retry();
        await empty.getByRole('menuitem', { name: /vegetarian/iu }).click();
        const add = byName(empty, 'Add').and(empty.locator('.share-confirm:not([aria-disabled])'));
        await add.or(editor.locator(':scope > p:nth-child(2)')).first().waitFor();
        if (await add.isVisible()) await add.click();
      }, 'I am vegetarian.', read, { question, retry, undo: undo ? () => undoEmptyClaudeAdd(empty, browser, base) : undefined });
    } finally { await empty.close(); }
  }
  const undone = await open('claude', receiptQuery);
  await confirmedUndo(undone, 'What should I cook tonight?', read);
  await undone.close();
  await checkEverydayReceipts(open, read, 'What should I cook tonight?', 'I am vegetarian.');

  const previous = (await read()).receipt_id;
  const page = await open('claude', receiptQuery);
  const question = 'Plan a weekend in Lisbon';
  await page.getByRole('textbox', { name: 'Message' }).pressSequentially(question, { delay: 15 });
  await pressShare(page);
  await confirmedSend(page, 'claude', question, 'I prefer aisle seats. I am vegetarian.', previous, read);
  await page.close();

  await owner.goto(base + '/owner.html#receipts');
  await owner.locator('.activity-inspector .split-list .memory-choice').filter({ hasText: 'Claude' }).first().click();
  await owner.locator('.receipt-card').getByText('Sent with your message', { exact: true }).waitFor();
  results.push('Claude receipts: Empty-composer Add survives typing and a second shortcut, then counts after Enter or undoes back to the typed draft. Private Share and everyday Add count after Enter, and changed text, non-paragraph children and non-Claude paragraph tolerance stay unconfirmed. ChatGPT and Gemini sends still count.');
}

const draftMemory = 'I am vegetarian.';
const draftHistorySetup = (locale, color) => () => ({ locale, color, memories: [[draftMemory, 'preferences', 'food']] });

async function memoryDraftHistory({ context, owner, base, call }, de = false) {
  const page = await chat(context, 'claude', receiptQuery);
  try {
    const editor = page.getByRole('textbox', { name: 'Message' });
    await editor.pressSequentially('What should I cook tonight?', { delay: 15 });
    await byName(page, de ? 'Hinzufügen' : 'Add').click();
    await waitFor(async () => (await editor.innerText()).includes(draftMemory), 'the memory did not enter the draft');
    await waitFor(async () => {
      const [receipt] = receiptList(await call({ action: 'receipts' }));
      return receipt?.insertion === 'unsent';
    }, 'the draft insertion was not confirmed');
    assert.deepEqual(await page.evaluate(() => window.events.filter(event => /^user-(?:enter|send)$/u.test(event.type))), []);

    await owner.goto(base + '/owner.html#your');
    const memory = owner.locator('.memory-choice').filter({ hasText: draftMemory });
    await memory.getByText(de ? /^Verwendet /u : /^Used /u).waitFor();
    await memory.click();
    const detail = owner.locator('.memory-detail-content');
    const label = de ? 'Zu einem Entwurf hinzugefügt · nicht gesendet' : 'Added to a draft · not sent';
    await detail.getByText(label, { exact: false }).waitFor();
    await byName(detail, de ? 'Ansehen' : 'View').waitFor();
    results.push('Memory history shows a confirmed draft addition before Send in ' + (de ? 'German' : 'English'));
  } finally { await page.close(); }
}

async function ownerFriction({ owner, base, call, context }, locale) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const capture = name => shot(owner, `fr-d2-${locale}-${name}`);
  const result = command => call(command).then(reply => {
    assert.equal(reply.state, 'owner_ok', command.action);
    return reply.value;
  });

  await owner.goto(base + '/owner.html#settings/appearance');
  const words = de ? feedbackWords.de : feedbackWords.en;
  await setFeedbackSetting(owner, 'quiet', words);
  await capture('feedback-preview');
  await owner.setViewportSize({ width: 360, height: 800 });
  await owner.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await checkFeedbackSetting(owner, words, 'quiet');
  const audit = await new AxeBuilder({ page: owner }).include('.chat-feedback-setting').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  assert.deepEqual(audit.violations.map(item => item.id), []);
  await capture('feedback-360-forced-colors');
  await owner.emulateMedia({ forcedColors: 'none' });
  await owner.setViewportSize({ width: 1440, height: 900 });

  await owner.goto(base + '/owner.html#settings/defaults');
  await owner.locator('[data-settings-pane="ais"]').waitFor();
  await byName(owner, t('More Sharing Settings', 'Weitere Einstellungen zum Teilen')).click();
  const advanced = owner.getByRole('dialog');
  const setting = advanced.getByRole('switch', { name: t('Preferences', 'Vorlieben'), exact: true });
  const previously = (await result({ action: 'private-kinds' })).includes('preferences');
  await setting.setChecked(!previously);
  await waitFor(async () => (await result({ action: 'private-kinds' })).includes('preferences') !== previously,
    'Private switch did not apply');
  assert.equal(await advanced.getByRole('checkbox').count(), 0);
  await setting.setChecked(previously);
  await byName(advanced, t('Save', 'Speichern')).click();
  await waitFor(async () => (await result({ action: 'rules' })).length > 0, 'rule was not saved directly');
  assert.equal(await owner.getByRole('dialog').count(), 1);
  await capture('advanced');
  await owner.keyboard.press('Escape');

  await owner.goto(base + '/owner.html#your');
  await owner.locator('.memory-add').click();
  const composer = owner.locator('dialog.memory-composer');
  const draft = composer.locator('textarea');
  const wordsToKeep = t('I enjoy reading poetry.', 'Ich lese gern Gedichte.');
  await draft.fill(wordsToKeep);
  await owner.keyboard.press('Escape');
  await composer.waitFor({ state: 'hidden' });
  assert.equal(await owner.getByRole('alertdialog').count(), 0);
  assert.equal((await result({ action: 'memory-index' })).items.some(item => item.title === wordsToKeep), false);
  await owner.reload();
  await owner.locator('.memory-add').click();
  await owner.waitForFunction(value => document.querySelector('dialog.memory-composer[open] textarea')?.value === value, wordsToKeep);
  await capture('draft-restored');
  await draft.fill('');
  await owner.keyboard.press('Escape');
  await composer.waitFor({ state: 'hidden' });

  const previous = await result({ action: 'new-memory', body: 'I am vegetarian.', kind: 'preferences', category: 'food', sensitive: false });
  await delay(50);
  const recent = await result({ action: 'new-memory', body: 'I eat fish now.', kind: 'preferences', category: 'food', sensitive: false });
  await owner.goto(base + '/owner.html#review');
  await owner.locator('[data-owner-undo]').waitFor();
  assert.equal((await result({ action: 'memory-index' })).items.some(entry => entry.id === previous.id), false);
  assert.equal((await result({ action: 'memory-index' })).items.some(entry => entry.id === recent.id), true);
  assert.equal(await owner.locator('.review-split .tidy-suggestion, .status-banner .pill-remove, .guidance-tip').count(), 0);
  await capture('review-after-conflict');
  if (de) await owner.locator('[data-owner-undo]').click();
  else {
    await owner.goto(base + '/owner.html#receipts');
    await byName(owner, 'More').click();
    await owner.getByRole('menuitem', { name: 'Changes to your memories…', exact: true }).click();
    const history = owner.getByRole('dialog');
    await history.getByText(/I am vegetarian.*I eat fish now/u).waitFor();
    await capture('contradiction-history');
    await byName(history, 'Restore').click();
    await history.getByText('Restored', { exact: true }).waitFor();
    await owner.keyboard.press('Escape');
  }
  await waitFor(async () => (await result({ action: 'memory-index' })).items.some(entry => entry.id === previous.id),
    'Undo did not restore the superseded memory');

  await owner.goto(base + '/owner.html#receipts');
  await owner.locator('.activity-inspector').waitFor();
  assert.equal(await owner.locator('.guidance-tip').count(), 0);
  await capture('activity');
  const popup = await context.newPage();
  try {
    await popup.setViewportSize({ width: 344, height: 600 });
    await popup.goto(base + '/popup.html');
    await popup.locator('.popup-main').waitFor();
    assert.equal(await popup.locator('.guidance-tip, .popup-status').count(), 0);
    await shot(popup, `fr-d2-${locale}-popup`);
  } finally { await popup.close(); }
  results.push(`${locale}: immediate settings, draft restoration, contradiction history and the quiet owner surfaces passed`);
}

const checks = {
  'fr-d2-en': { setup: () => ({}), run: session => ownerFriction(session, 'en-US') },
  'fr-d2-de': { setup: () => ({ locale: 'de-DE', color: 'dark' }), run: session => ownerFriction(session, 'de-DE') },
  'draft-history-en': { setup: draftHistorySetup('en-US', 'light'), run: memoryDraftHistory },
  'draft-history-de': { setup: draftHistorySetup('de-DE', 'dark'), run: session => memoryDraftHistory(session, true) },
  'claude-receipts': { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food'],
    ['I prefer aisle seats.', 'preferences', 'travel', true]] }), run: claudeReceipts },
  'claude-keys': { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel']] }), run: checkClaudeKeys },
  'feedback': { setup: () => ({ beforeImport: chooseOnboardingFeedback('quiet', 'en-US'),
    memories: [['I prefer aisle seats.', 'preferences', 'travel']] }), run: checkChatFeedback },
  'feedback-logo': { setup: () => ({ beforeImport: chooseOnboardingFeedback('logo', 'en-US') }),
    run: session => checkFeedbackChoice(session, 'logo', feedbackWords.en) },
  'feedback-full': { setup: () => ({ locale: 'de-DE', color: 'dark', beforeImport: chooseOnboardingFeedback('full', 'de-DE') }),
    run: session => checkFeedbackChoice(session, 'full', feedbackWords.de) },
  'feedback-motion': { setup: () => ({ skip: false, beforeImport: chooseOnboardingFeedback('quiet', 'en-US') }), run: checkFeedbackMotion },
  f16: { setup: () => ({ memories: [['I like spicy food.', 'preferences', 'food'], ['I prefer aisle seats.', 'preferences', 'travel', true]] }), run: f16 },
  p4: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food'],
    ['I prefer short answers.', 'preferences']] }), run: p4 },
  a8: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food']] }), run: a8 },
  a1: { setup: () => ({}), run: a1 },
  a2: { setup: () => ({ skip: false }), run: a2 },
  e1: { setup: () => ({ skip: false }), run: e1 },
  e2: { setup: () => ({}), run: e2 },
  e3: { setup: () => ({}), run: e3 },
  a4: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']] }), run: a4 },
  b1: { setup: () => ({}), run: b1 },
  b3: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel', true], ['I am vegetarian.', 'preferences', 'food']] }), run: b3 },
  b4: { setup: () => ({ memories: [['I work as a product designer.'], ['I live in Berlin.'], ['I have asthma.']] }), run: b4 },
  c1: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']] }), run: c1 },
  c2: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food']] }), run: c2 },
  c3: { setup: () => ({}), run: c3 },
  c13: { setup: () => ({}), run: c13 },
  p12: { setup: () => ({}), run: p12 },
  p16: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food']] }), run: p16 },
  p19: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food']] }), run: p19 },
  c14: { setup: () => ({ memories: [['I am vegetarian.', 'preferences', 'food', true]] }), run: c14 },
  c16: { setup: () => ({}), run: c16 },
  p14: { setup: () => ({ memories: [['I like dark chocolate.', 'preferences', 'food'], ['I like dark chocolate.', 'preferences', 'food', true]] }), run: p14 },
  b2: { setup: () => ({ memories: [['I prefer aisle seats.', 'preferences', 'travel']] }), run: b2 },
  r1en: { setup: () => ({ memories: reviewMemories['en-US'].map(body => [body]) }), run: session => relevance('en-US', session) },
  r1de: { setup: () => ({ locale: 'de-DE', color: 'dark', memories: reviewMemories['de-DE'].map(body => [body]) }), run: session => relevance('de-DE', session) },
};

const server = serve();
await once(server, 'listening');
origin = `http://127.0.0.1:${server.address().port}`;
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
