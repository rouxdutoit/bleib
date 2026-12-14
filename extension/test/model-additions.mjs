import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { modelEvent, modelEvents, waitFor, workerMemory } from './model-lifecycle.mjs';

const question = 'Which units should I use for these measurements?';
const line = 'About me: I use metric units.';

// Use the same renderer clock for the trusted final key and the first animation
// frame containing the visible line. No Playwright round trip enters the timing.
async function measureLine(chat, editor) {
  await editor.evaluate((node, { question, line }) => {
    window.visibleAddition = undefined;
    function lastKey(event) {
      if (!event.isTrusted || event.key !== '?' || node.innerText.trim() !== question.slice(0, -1)) return;
      node.removeEventListener('keydown', lastKey, true);
      const keyAt = performance.now();
      function check() {
        if (node.innerText.startsWith(line) && node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
          const time = performance.now();
          window.visibleAddition = { keyAt: performance.timeOrigin + keyAt, visibleAt: performance.timeOrigin + time, ms: time - keyAt };
        } else if (node.isConnected && performance.now() - keyAt < 8000) requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    }
    node.addEventListener('keydown', lastKey, true);
  }, { question, line });
  await editor.pressSequentially(question);
  await chat.waitForFunction(() => window.visibleAddition);
  assert.deepEqual((await editor.innerText()).trim().split(/\n+/u), [line, question]);
  return chat.evaluate(() => window.visibleAddition);
}

export async function automaticSends(browser, owner, chat, origin, command) {
  const enabled = value => owner.evaluate(value => chrome.storage.local.set({ 'bleib-smarter-suggestions-v2': value }), value);
  const receipts = async () => (await command(owner, { action: 'receipts', offset: 0 })).items;
  await enabled(false);
  await owner.waitForFunction(async () => !(await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length);
  await chat.bringToFront();
  await chat.goto(origin + '/claude/new');
  await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
  const editor = chat.getByRole('textbox', { name: 'Message' });
  const initial = (await command(owner, { action: 'verify-receipts' })).count;
  const seen = new Set((await receipts()).map(item => item.receipt_id));
  let account;
  async function send() {
    const receipt = await waitFor(async () => (await receipts()).find(item => !seen.has(item.receipt_id) &&
      item.insertion === 'unsent'), 'a fresh receipt before Send', 8000);
    assert.equal(receipt.browser_share_mode, 'automatic');
    assert.equal(receipt.content, line);
    account ??= receipt.agent_id;
    assert.ok(account && receipt.agent_id === account, 'all ten receipts must use the same verified account');
    seen.add(receipt.receipt_id);
    await chat.locator('#provider-send').click();
    await waitFor(async () => (await receipts()).some(item => item.receipt_id === receipt.receipt_id &&
      item.insertion === 'sent'), 'a confirmed Send', 8000);
    assert.equal((await editor.innerText()).trim(), '');
  }

  const before = await owner.evaluate(() => performance.timeOrigin + performance.now());
  const { cold, idle } = await workerMemory(browser.protocol, async () => {
    await enabled(true);
    return measureLine(chat, editor);
  });
  const start = await modelEvent(owner, 'start', before);
  const ready = await modelEvent(owner, 'ready', start.at);
  assert.ok(cold.keyAt < ready.at && ready.at < cold.visibleAt, 'cold key must precede readiness and insertion must follow it');
  assert.equal((await modelEvent(owner, 'scored', ready.at)).count, 51);
  await send();
  await delay(21_000);
  const memory = await idle?.();
  const warm = await measureLine(chat, editor);
  assert.equal((await modelEvent(owner, 'scored', warm.keyAt)).count, 51);
  const events = (await modelEvents(owner)).filter(event => event.at > before);
  assert.equal(events.filter(event => event.kind === 'start').length, 1);
  assert.equal(events.filter(event => event.kind === 'stop').length, 0);
  assert.equal(events.filter(event => event.kind === 'score' && event.mode === 'request').length, 2);
  console.log(JSON.stringify({ coldMs: cold.ms, warmMs: warm.ms, pauseMs: warm.keyAt - cold.visibleAt, memory }));
  await send();
  // Same verified account, no manual resume. The site brake still covers ten sends.
  for (let count = 2; count < 10; count++) {
    await measureLine(chat, editor);
    await send();
  }
  assert.equal((await command(owner, { action: 'verify-receipts' })).count, initial + 10);
  await editor.pressSequentially(question);
  await chat.getByRole('heading', { name: 'Add to your message?' }).waitFor();
  assert.equal((await editor.innerText()).trim(), question);
  assert.equal((await command(owner, { action: 'verify-receipts' })).count, initial + 10);
  await enabled(false);
}
