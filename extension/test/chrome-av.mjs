import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { checkDesktopDesign } from './design-check.mjs';

export async function checkChatSheet(page, locale, photo) {
  const t = (en, de) => locale.startsWith('de') ? de : en;
  const belongs = page.locator('.owner-nav').getByRole('link', { name: t('Your bleib', 'Dein bleib'), exact: true });
  await belongs.click();
  const add = page.locator('.memory-add');
  const sheet = page.getByRole('dialog', { name: t('Tell bleib', 'Erzähl bleib'), exact: true });
  const draft = sheet.getByRole('textbox');
  const active = control => control.evaluate(node => node === document.activeElement);
  const done = sheet.getByRole('button', { name: t('Done', 'Fertig'), exact: true });
  const send = sheet.getByRole('button', { name: t('Send', 'Senden'), exact: true });
  const note = t('I like jasmine tea.', 'Ich mag Kaffee.');
  const ownerCall = command => page.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
  const has = async title => (await ownerCall({ action: 'memory-index' })).value.items.some(item => item.title === title);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.bringToFront();
  await add.press('Control+n');
  await draft.waitFor();
  assert.ok(await active(draft));
  // Reading order: Done, then the composer's + menu, then the draft.
  const more = sheet.locator('.site-composer .menu-trigger');
  await draft.press('Shift+Tab');
  assert.ok(await active(more));
  await more.press('Shift+Tab');
  assert.ok(await active(done));
  await done.press('Tab');
  assert.ok(await active(more));
  await more.press('Tab');
  assert.ok(await active(draft));
  assert.equal(await send.isEnabled(), false);
  assert.deepEqual(await sheet.evaluate(dialog => {
    const box = dialog.getBoundingClientRect();
    const style = getComputedStyle(dialog);
    return [Math.round(box.width), Math.abs(box.left + box.width / 2 - innerWidth / 2),
      Math.abs(box.top + box.height / 2 - innerHeight / 2), style.scale, style.transitionProperty,
      getComputedStyle(dialog, '::backdrop').backdropFilter];
  }), [608, 0, 0, '1', 'opacity, display, overlay', 'blur(8px)']);
  await photo('av-chat-empty');
  await checkDesktopDesign(page, `${locale} empty chat sheet`);
  await draft.fill(note);
  assert.equal(await send.isEnabled(), true);
  await photo('av-chat-typing');
  const confirmation = page.getByRole('alertdialog');
  await page.keyboard.press('Escape');
  await confirmation.getByRole('button', { name: t('Keep Writing', 'Weiterschreiben') }).click();
  assert.equal(await draft.inputValue(), note);
  assert.ok(await active(draft));
  await page.mouse.click(20, 20);
  await confirmation.getByRole('button', { name: t('Discard', 'Verwerfen'), exact: true }).click();
  await sheet.waitFor({ state: 'hidden' });
  assert.ok(await active(add));
  assert.equal(await has(note), false);

  await add.click();
  await draft.fill(note);
  await send.click();
  const saved = sheet.locator('.chat-saved');
  await saved.waitFor();
  assert.ok(await active(draft));
  assert.ok(await has(note));
  await photo('av-chat-saved');
  const sensitive = t('I have diabetes.', 'Ich habe Diabetes.');
  await draft.fill(sensitive);
  await draft.press('Enter');
  // Telling bleib is saving (journey loop 4 P1-6): a Private sentence is saved at once, as Private, with Undo.
  const privately = sheet.locator('.chat-saved[data-told="private"]');
  await privately.getByRole('heading', { name: t('Saved as private', 'Als privat gespeichert'), exact: true }).waitFor();
  assert.equal(await sheet.getByRole('heading', { name: t('Save to bleib?', 'In bleib speichern?') }).count(), 0);
  assert.ok(await has(sensitive));
  await photo('av-chat-sensitive');
  await checkDesktopDesign(page, `${locale} sensitive chat sheet`);
  const undo = row => row.locator('.pill-remove');
  await undo(saved.last()).click();
  await page.waitForFunction(() => document.querySelectorAll('.chat-saved').length === 1);
  assert.equal(await has(sensitive), false);

  const previous = 'I prefer aisle seats.';
  const replacement = t('I prefer window seats.', 'Ich bevorzuge einen Fensterplatz.');
  // Seed via chat capture so this is the same preference slot a chat would replace.
  assert.equal((await ownerCall({ action: 'capture-memory', note: previous })).value.state, 'saved');
  await draft.fill(replacement);
  await draft.press('Enter');
  const change = saved.filter({ hasText: t('Replaced: ', 'Ersetzt: ') + previous });
  await change.waitFor();
  await undo(change).click();
  await change.waitFor({ state: 'detached' });
  assert.ok(await has(previous));
  assert.equal(await has(replacement), false);

  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await sheet.evaluate(node => node.getBoundingClientRect().height), 800);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(violations.map(item => item.id), []);
  await page.setViewportSize({ width: 1280, height: 800 });
  await done.click();
  await sheet.waitFor({ state: 'hidden' });
  await page.locator('.memory-detail-title').filter({ hasText: note }).waitFor();
  assert.ok(await active(add));
  // Passwords model: the read view states Private as text; the switch lives in the Edit sheet.
  await page.locator('.memory-detail-toolbar').getByRole('button', { name: t('Edit', 'Bearbeiten'), exact: true }).click();
  const edit = page.getByRole('dialog', { name: t('Edit memory', 'Erinnerung bearbeiten'), exact: true });
  const privacy = edit.getByRole('switch', { name: t('Private', 'Privat'), exact: true });
  await privacy.waitFor();
  assert.equal(await privacy.isChecked(), false);
  await photo('av-switch-off');
  await privacy.press('Space');
  await privacy.locator('xpath=..').locator('input:checked').waitFor({ state: 'attached' });
  await photo('av-switch-on');
  await checkDesktopDesign(page, `${locale} memory privacy switch`);
  await privacy.press('Space');
  assert.equal(await privacy.isChecked(), false);
  await page.keyboard.press('Escape');
  await edit.waitFor({ state: 'hidden' });
}
