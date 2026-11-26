import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { checkDesktopDesign } from './design-check.mjs';

const privateFixture = 'password: test-only-secret-123';

export async function checkWorkingRules(page, locale, photo) {
  const t = (en, de) => locale.startsWith('de') ? de : en;
  const scope = t('How AIs should work with me', 'Wie KIs mit mir arbeiten sollen');
  const text = t('Design: Use compact controls.', 'Design: Nutze kompakte Bedienelemente.');
  const tell = page.getByRole('dialog', { name: t('Tell bleib', 'Erzähl bleib'), exact: true });
  const more = tell.getByRole('button', { name: t('More ways to add', 'Weitere Möglichkeiten'), exact: true });
  const openTell = () => page.locator('.memory-add').click();
  const done = tell.getByRole('button', { name: t('Done', 'Fertig'), exact: true });
  await openTell();
  await more.press('Enter');
  await page.getByRole('menuitem', { name: t('Add a working rule…', 'Arbeitsregel hinzufügen …'), exact: true }).press('Enter');
  const editor = page.getByRole('dialog', { name: t('Add a working rule', 'Arbeitsregel hinzufügen'), exact: true });
  await editor.getByRole('textbox', { name: t('Rule', 'Regel'), exact: true }).fill(text);
  await editor.getByLabel(t('Applies to', 'Gilt für')).selectOption('coding');
  await photo('working-rule-edit');
  await editor.getByRole('button', { name: t('Save', 'Speichern'), exact: true }).click();
  await editor.waitFor({ state: 'detached' });
  await done.click();
  await page.locator('.memory-detail-title').filter({ hasText: text }).waitFor();
  assert.equal(await page.locator('.category-pills').getByRole('button', { name: new RegExp(scope, 'u') }).count(), 1);
  await photo('working-rule-detail');

  await openTell();
  await more.press('Enter');
  await page.getByRole('menuitem', { name: t('Import working rules…', 'Arbeitsregeln importieren …'), exact: true }).press('Enter');
  const sheet = page.getByRole('dialog', { name: t('Import working rules', 'Arbeitsregeln importieren'), exact: true });
  await sheet.locator('input[type=file]').setInputFiles({ name: 'AGENTS.md', mimeType: 'text/markdown',
    buffer: Buffer.from('# Copy\n- Use human words.\n- ' + privateFixture) });
  await sheet.getByRole('button', { name: t('Review rules', 'Regeln prüfen'), exact: true }).click();
  const redacted = sheet.getByText(t('Secret left out', 'Geheimnis ausgelassen'), { exact: true });
  await redacted.waitFor();
  assert.equal(await sheet.getByRole('checkbox').count(), 1);
  assert.ok(await sheet.getByRole('checkbox', { name: 'Copy: Use human words.', exact: true }).isChecked());
  assert.doesNotMatch(await sheet.innerText(), /test-only-secret/u);
  await photo('working-rules-review');
  await checkDesktopDesign(page, locale + ' working-rules review');
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(await sheet.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(violations.map(item => item.id), []);
  await page.setViewportSize({ width: 1280, height: 800 });
  await sheet.getByRole('button', { name: t('Save to bleib', 'In bleib speichern'), exact: true }).click();
  await sheet.locator('.pill-remove').click();
  await sheet.getByText(t('Import undone', 'Import rückgängig gemacht'), { exact: false }).waitFor();
  await sheet.getByRole('button', { name: t('Done', 'Fertig'), exact: true }).click();
  await done.click();
  await tell.waitFor({ state: 'hidden' });
}
