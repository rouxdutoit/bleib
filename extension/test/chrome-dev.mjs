import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkDesktopDesign } from './design-check.mjs';

const privateFixture = 'password: test-only-secret-123';

export async function checkWorkingRules(page, locale, photo) {
  const t = (en, de) => locale.startsWith('de') ? de : en;
  const scope = t('Working Rules', 'Arbeitsregeln');
  const text = t('Design: Use compact controls.', 'Design: Nutze kompakte Bedienelemente.');
  const tell = page.getByRole('dialog', { name: t('Tell bleib', 'Erzähl bleib'), exact: true });
  const more = tell.getByRole('button', { name: t('More', 'Mehr'), exact: true });
  const openTell = () => page.locator('.memory-add').click();
  const done = tell.getByRole('button', { name: t('Done', 'Fertig'), exact: true });
  await openTell();
  // One dismissal (Done) and the rules menu in the composer's leading slot (P1-12).
  assert.deepEqual(await tell.locator('.chat-sheet-header button').evaluateAll(nodes => nodes.map(node => node.textContent)), [t('Done', 'Fertig')]);
  assert.ok(await more.evaluate(node => node.closest('.site-composer')?.firstElementChild === node.closest('.menu-anchor')));
  await more.press('Enter');
  await page.getByRole('menuitem', { name: t('Add a Working Rule…', 'Arbeitsregel hinzufügen …'), exact: true }).press('Enter');
  // One sheet at a time (journey C P1-18): the rule form takes the conversation's place in Tell bleib, with Back and Save.
  const editor = page.getByRole('dialog', { name: t('Add a working rule', 'Arbeitsregel hinzufügen'), exact: true });
  await editor.getByRole('textbox', { name: t('Rule', 'Regel'), exact: true }).fill(text);
  assert.equal(await page.locator('dialog[open]').count(), 1, 'Add a Working Rule replaces Tell bleib in place');
  assert.deepEqual(await editor.locator('.sheet-actions button').allTextContents(), [t('Back', 'Zurück'), t('Save', 'Speichern')]);
  await editor.getByLabel(t('Applies to', 'Gilt für')).selectOption('coding');
  // The project fields wait behind Only for a Project… (journey loop 4 P2-15).
  assert.equal(await editor.getByLabel(t('Project type', 'Projektart')).isVisible(), false);
  assert.equal(await editor.getByRole('button', { name: t('Only for a Project…', 'Nur für ein Projekt …'), exact: true }).isVisible(), true);
  await photo('working-rule-edit');
  await editor.getByRole('button', { name: t('Save', 'Speichern'), exact: true }).click();
  // Saved, the conversation comes back and answers with the rule (decision 4).
  await tell.locator('.chat-saved').filter({ hasText: text }).waitFor();
  assert.equal(await tell.getByRole('textbox', { name: t('Rule', 'Regel'), exact: true }).count(), 0);
  await done.click();
  await page.locator('.memory-detail-title').filter({ hasText: text }).waitFor();
  assert.equal(await page.locator('.sidebar-children .nav-item').filter({ hasText: new RegExp(scope, 'u') }).count(), 1);
  await photo('working-rule-detail');

  await openTell();
  await more.press('Enter');
  await page.getByRole('menuitem', { name: t('Import working rules…', 'Arbeitsregeln importieren …'), exact: true }).press('Enter');
  // Importing is its own sheet, so Tell bleib closes before it opens.
  const sheet = page.getByRole('dialog', { name: t('Import working rules', 'Arbeitsregeln importieren'), exact: true });
  await sheet.waitFor();
  await tell.waitFor({ state: 'detached' });
  assert.equal(await page.locator('dialog[open]').count(), 1, 'the import does not open on top of Tell bleib');
  await sheet.locator('input[type=file]').setInputFiles({ name: 'AGENTS.md', mimeType: 'text/markdown',
    buffer: Buffer.from('# Copy\n- Use human words.\n- ' + privateFixture) });
  await sheet.getByRole('button', { name: t('Review Rules', 'Regeln prüfen'), exact: true }).click();
  const redacted = sheet.getByText(t('Secret left out', 'Geheimnis ausgelassen'), { exact: true });
  await redacted.waitFor();
  assert.equal(await sheet.getByRole('checkbox').count(), 1);
  assert.equal(await sheet.getByRole('button', { name: t('Cancel', 'Abbrechen'), exact: true }).count(), 1);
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
  await sheet.waitFor({ state: 'detached' });

  const packText = 'Design: Follow the team style.';
  await openTell();
  await dropPack(page, tell, packText);
  await sheet.getByRole('button', { name: t('Review Rules', 'Regeln prüfen'), exact: true }).click();
  await sheet.getByRole('checkbox', { name: packText, exact: true }).waitFor();
  await sheet.getByRole('button', { name: t('Save to bleib', 'In bleib speichern'), exact: true }).click();
  await sheet.getByRole('button', { name: t('Done', 'Fertig'), exact: true }).click();
  await page.locator('.memory-choice').filter({ hasText: packText }).click();
  await page.locator('.memory-detail-title').filter({ hasText: packText }).waitFor();
  await page.getByText(t('Your personal rule takes precedence.', 'Deine persönliche Regel hat Vorrang.'), { exact: true }).waitFor();
  assert.equal(await page.locator('.memory-detail-toolbar').getByRole('button', { name: t('Edit', 'Bearbeiten'), exact: true }).count(), 0);
  const enabled = page.getByRole('switch', { name: t('Enabled', 'Aktiv'), exact: true });
  assert.ok(await enabled.isChecked());
  await photo('working-rule-pack');
  await enabled.press('Space');
  await page.locator('.memory-detail-content input[role=switch]:not(:checked)').waitFor({ state: 'attached' });

  // An instruction told to Tell bleib is saved as a rule at once, with Undo (journey loop 4 P2-15).
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await openTell();
  const told = t('When I ask for code, always use TypeScript.', 'Wenn ich nach Code frage, nutze TypeScript.');
  await tell.getByRole('textbox').fill(told);
  await tell.getByRole('textbox').press('Enter');
  await tell.locator('.chat-saved[data-told="rule"]').getByRole('heading', { name: t('Saved as a rule', 'Als Regel gespeichert'), exact: true }).waitFor();
  await photo('working-rule-told');
  await done.click();
  await page.locator('.memory-detail-title').filter({ hasText: told }).waitFor();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

async function dropPack(page, sheet, text) {
  const dir = await mkdtemp(join(tmpdir(), 'bleib-pack-drop-'));
  const path = join(dir, 'bleib-rules.json');
  const cdp = await page.context().newCDPSession(page);
  try {
    await writeFile(path, JSON.stringify({ format: 'bleib-rules', version: 1, name: 'Team style', publisher: 'Pilot',
      revision: 1, rules: [{ text }] }));
    const { x, y, width, height } = await sheet.boundingBox();
    const data = { files: [path], dragOperationsMask: 1, items: [{ mimeType: 'text/uri-list', data: pathToFileURL(path).href }] };
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await cdp.send('Input.dispatchDragEvent', { type, data, x: x + width / 2, y: y + height / 2 });
    }
    await page.getByRole('dialog').getByText('bleib-rules.json', { exact: true }).waitFor();
  } finally {
    await cdp.detach();
    page.once('close', () => { void rm(dir, { recursive: true, force: true }); });
  }
}
