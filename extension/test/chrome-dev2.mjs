import assert from 'node:assert/strict';
import { expectComposerAsk } from './ay-chat.mjs';
import { fixturePaths } from './fixtures.mjs';

export async function checkLearnedRule({ context, origin, locale, capture }) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const page = await context.newPage();
  const composer = page.getByRole('textbox', { name: 'Message' });
  const selector = '.working-rule-ask';
  const ask = page.locator(selector);
  async function type(site, value) {
    await page.goto(origin + fixturePaths[site].chat + '?memoryOff=1');
    await page.bringToFront();
    await page.locator('html > div[popover]').waitFor({ state: 'attached' });
    await composer.pressSequentially(value);
  }
  try {
    await type('chatgpt', t('Do it how Apple would', 'Mach es wie Apple'));
    await page.waitForTimeout(800);
    assert.equal(await ask.count(), 0);
    await type('claude', t('Make it look like Apple would', 'Gestalte es im Stil von Apple'));
    await ask.getByRole('heading', { name: t('You often say this. Make it a rule for all your AIs?', 'Das sagst du öfter. Soll das für alle deine KIs gelten?') }).waitFor();
    assert.ok(await composer.evaluate(node => node === document.activeElement));
    await expectComposerAsk(page, selector);
    await capture(page, locale, 'dev2-working-rule', selector, 'moments');
    await composer.press('Escape');
    await ask.waitFor({ state: 'detached' });
    await type('gemini', t('Always make it look like Apple would', 'Ab jetzt mach es wie Apple'));
    await page.waitForTimeout(800);
    assert.equal(await ask.count(), 0);
    await type('gemini', t('From now on use human language', 'Ab jetzt schreib in menschlicher Sprache'));
    const editing = ask.getByRole('textbox', { name: t('Suggested rule', 'Vorgeschlagene Regel') });
    const replacement = t('Use plain words.', 'Schreib verständliche Worte.');
    await editing.fill(replacement);
    if (de) await editing.press('Enter');
    else await ask.getByRole('button', { name: 'Save Rule', exact: true }).click();
    const confirmation = page.locator('.chat-tells').filter({ hasText: replacement });
    await confirmation.waitFor();
    await confirmation.getByRole('button', { name: t('Undo saved rule', 'Regel rückgängig machen') }).click();
    await confirmation.waitFor({ state: 'hidden' });
  } finally { await page.close(); }
}
