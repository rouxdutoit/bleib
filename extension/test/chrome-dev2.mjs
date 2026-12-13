import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { fixturePaths } from './fixtures.mjs';

export async function checkLearnedRule({ context, origin, locale, owner }) {
  const de = locale === 'de-DE';
  const page = await context.newPage();
  const composer = page.getByRole('textbox', { name: 'Message' });
  const first = de ? 'Mach es wie Apple' : 'Do it how Apple would';
  const second = de ? 'Gestalte es im Stil von Apple' : 'Make it look like Apple would';
  const rules = async () => {
    const reply = await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'owner', command: { action: 'memory-index' } }));
    assert.equal(reply.state, 'owner_ok');
    return reply.value.items.filter(item => item.kind === 'working-rules').map(item => item.title);
  };
  async function send(site, value) {
    await page.goto(origin + fixturePaths[site].chat + '?memoryOff=1');
    await page.bringToFront();
    await page.locator('html > div[popover]').waitFor({ state: 'attached' });
    await composer.pressSequentially(value);
    await delay(800);
    assert.equal(await page.locator('.working-rule-ask').count(), 0, 'typing opened a working rule ask');
    assert.ok(!(await rules()).includes(value + '.'), 'typing saved a working rule before Send');
    await page.locator('#provider-send').click();
    assert.equal((await composer.innerText()).trim(), '');
  }
  try {
    await send('chatgpt', first);
    assert.ok(!(await rules()).includes(first + '.'), 'a single ordinary instruction saved a rule');
    await send('claude', second);
    const deadline = performance.now() + 10_000;
    while (!(await rules()).includes(second + '.')) {
      assert.ok(performance.now() < deadline, 'the second sent instruction did not save a rule');
      await delay(100);
    }
    assert.equal(await page.locator('.working-rule-ask, .chat-tells .working-rule-ask').count(), 0);
  } finally { await page.close(); }
}
