// Sheets and alerts in real Chromium, on the components sheet (blueprint 15, macOS 27 sheets and NSAlert): the window
// behind is inert, the footer trails Cancel then the default, Tab stays inside, Return presses the default from a
// field, Escape cancels, and focus goes back to what opened it. In a narrow window a sheet takes the full width.
import assert from 'node:assert/strict';
import { revealIssues } from './import-reveal.mjs';

const modalHit = dialog => dialog.evaluate(node => {
  // The window's corner is outside the sheet; a pointer there lands on the sheet's backdrop, never on the window.
  const hit = document.elementFromPoint(2, 2);
  return { modal: node.matches(':modal'), covered: hit === node || node.contains(hit) };
});

const footer = dialog => dialog.locator('.sheet-actions > button:not([hidden])').evaluateAll(nodes => {
  const row = nodes[0].parentElement.getBoundingClientRect();
  return nodes.map(node => {
    const box = node.getBoundingClientRect();
    return { name: node.textContent.trim(), primary: node.classList.contains('primary'), left: box.left, right: box.right,
      top: box.top, width: box.width, trailing: Math.round(row.right - box.right) };
  });
});

const focusedName = page => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent.trim()
  || document.activeElement?.tagName);

export async function checkSheets(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.locator('.gallery-title').waitFor();
    const opener = page.getByRole('button', { name: 'Open Sheet', exact: true });
    const outcome = page.locator('.sheet-outcome');

    // Sheet: modal over an inert window, Cancel leading and the default trailing.
    await opener.click();
    const sheet = page.getByRole('dialog', { name: 'Export Your bleib' });
    await sheet.waitFor();
    assert.deepEqual(await modalHit(sheet), { modal: true, covered: true }, 'the window behind a sheet is inert');
    const buttons = await footer(sheet);
    assert.deepEqual(buttons.map(item => [item.name, item.primary]), [['Cancel', false], ['Export', true]], 'Cancel, then the default primary');
    assert.ok(buttons[0].right <= buttons[1].left && buttons[0].top === buttons[1].top && buttons[1].trailing === 0,
      'the footer trails on one line: ' + JSON.stringify(buttons));
    assert.equal(await sheet.locator('.sheet-title').evaluate(node => getComputedStyle(node).fontSize), '22px');
    // Loop 4 design P1-2: Cancel in a sheet is the same bordered push button as Cancel in an alert, never quiet text.
    const bezel = node => { const css = getComputedStyle(node); return [css.backgroundColor, css.color, css.minHeight, css.paddingLeft, css.fontWeight]; };
    const sheetCancel = await sheet.getByRole('button', { name: 'Cancel', exact: true }).evaluate(bezel);
    assert.notEqual(sheetCancel[0], 'rgba(0, 0, 0, 0)', 'the sheet’s Cancel is quiet text');

    // Tab stays inside: past the last control it comes back to the first, and Shift-Tab goes the other way.
    await sheet.getByRole('button', { name: 'Export', exact: true }).focus();
    await page.keyboard.press('Tab');
    assert.equal(await sheet.evaluate(node => node.contains(document.activeElement)), true, 'Tab stays in the sheet');
    assert.equal(await page.evaluate(() => document.activeElement.matches('input[type=password]')), true, 'Tab wraps to the first field');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focusedName(page), 'Export', 'Shift-Tab wraps to the last control');

    // Return in a field presses the default; focus returns to the opener.
    await sheet.getByLabel('Passphrase', { exact: true }).fill('correct horse battery staple');
    await sheet.getByLabel('Passphrase', { exact: true }).press('Enter');
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await outcome.textContent(), 'Exported.', 'Return confirms');
    assert.equal(await opener.evaluate(node => node === document.activeElement), true, 'focus returns to the opener');

    // Escape cancels through the same request as Cancel, and focus returns.
    await opener.press('Enter');
    await sheet.waitFor();
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await outcome.textContent(), 'Cancelled.', 'Escape cancels');
    assert.equal(await opener.evaluate(node => node === document.activeElement), true, 'focus returns after Escape');

    // A sheet's next step (restageSheet), as an import ends in its reveal: the words, list, closing line and footer change
    // in place with the primary focused, the geometry holds, and Undo Import steps back to the step before, exactly.
    await page.getByRole('button', { name: 'Show Next Step', exact: true }).click();
    const step = page.getByRole('dialog', { name: 'From ChatGPT' });
    await step.waitFor();
    const before = await step.innerHTML();
    await step.getByRole('button', { name: 'Save to bleib', exact: true }).click();
    const reveal = page.getByRole('dialog', { name: 'This is what ChatGPT kept about you.' });
    await reveal.waitFor();
    assert.equal(await reveal.locator('.reveal-figure').textContent(), '2');
    assert.equal(await reveal.locator('.sheet-description-row > p').textContent(), 'memories');
    assert.equal(await reveal.locator('.sheet-accessible-description').textContent(), '2 memories');
    assert.equal(await reveal.locator('.sheet-note').textContent(), 'Now they’re yours.');
    assert.deepEqual((await reveal.locator('.sheet-actions > *').allTextContents()), ['Leave ChatGPT’s Memory On', 'Switch Off ChatGPT’s Memory']);
    assert.equal(await focusedName(page), 'Switch Off ChatGPT’s Memory', 'the next step focuses its primary');
    assert.deepEqual(await page.evaluate(revealIssues), [], 'the next step’s measured geometry');
    await page.setViewportSize({ width: 360, height: 800 });
    assert.ok(await reveal.locator('.sheet-actions').evaluate(footer => {
      const bounds = footer.getBoundingClientRect();
      const controls = [...footer.children];
      const boxes = controls.map(control => control.getBoundingClientRect());
      return controls.length === 2 && controls.at(-1).classList.contains('primary') && boxes.every((box, index) =>
        Math.abs(box.width - bounds.width) < 1 && (index === 0 || box.top >= boxes[index - 1].bottom));
    }), 'the narrow reveal keeps full-width actions in reading order');
    await page.setViewportSize({ width: 1280, height: 800 });
    await reveal.getByRole('button', { name: 'Undo Import', exact: true }).click();
    await step.waitFor();
    assert.equal(await step.innerHTML(), before, 'Undo steps back to the sheet as it was');
    assert.equal(await step.locator('.sheet-note').count(), 0);
    await page.keyboard.press('Escape');
    await step.waitFor({ state: 'detached' });

    // Alert: NSAlert's compact width, the mark, Cancel focused, equal buttons on one row, destructive never the default.
    const alertOpener = page.getByRole('button', { name: 'Show Alert', exact: true });
    await alertOpener.click();
    const alert = page.getByRole('alertdialog', { name: 'Delete this memory?' });
    await alert.waitFor();
    assert.deepEqual(await modalHit(alert), { modal: true, covered: true }, 'the window behind an alert is inert');
    const size = await alert.evaluate(node => {
      const probe = document.createElement('span');
      probe.style.inlineSize = 'var(--alert-compact-width)';
      probe.style.display = 'block';
      document.body.append(probe);
      const expected = probe.getBoundingClientRect().width;
      probe.remove();
      return { width: node.getBoundingClientRect().width, expected, glyph: Boolean(node.querySelector('.alert-glyph')),
        centred: getComputedStyle(node.querySelector('.sheet-header')).textAlign, described: node.getAttribute('aria-describedby') !== null };
    });
    assert.deepEqual(size, { width: size.expected, expected: size.expected, glyph: true, centred: 'center', described: true });
    assert.equal(await focusedName(page), 'Cancel', 'an alert opens on Cancel');
    const choices = await footer(alert);
    assert.deepEqual(choices.map(item => item.name), ['Cancel', 'Delete']);
    assert.ok(choices[0].top === choices[1].top && Math.abs(choices[0].width - choices[1].width) < 1, 'equal buttons on one row');
    await page.keyboard.press('Enter');
    await alert.waitFor({ state: 'detached' });
    assert.equal(await outcome.textContent(), 'Cancelled.', 'Return on an alert is the safe answer');
    assert.equal(await alertOpener.evaluate(node => node === document.activeElement), true, 'focus returns from the alert');
    await alertOpener.press('Enter');
    await alert.waitFor();
    await alert.getByRole('button', { name: 'Delete', exact: true }).click();
    await alert.waitFor({ state: 'detached' });
    assert.equal(await outcome.textContent(), 'Deleted.');

    // The same alert with an accessory (loop 1 P1-12): only wider. The mark, title and text stay centred, the field runs
    // the full width, and the destructive action sits on Cancel's bezel in destructive ink, neither of them filled.
    await page.getByRole('button', { name: 'Delete Everything…', exact: true }).click();
    const wide = page.getByRole('alertdialog', { name: 'Delete everything in your bleib?' });
    await wide.waitFor();
    const layout = await wide.evaluate(node => {
      const header = node.querySelector('.sheet-header');
      const centre = box => Math.round(box.left + box.width / 2);
      const field = node.querySelector('input').getBoundingClientRect();
      const [cancel, erase] = [...node.querySelectorAll('.sheet-actions > button')];
      const style = button => { const css = getComputedStyle(button); return { fill: css.backgroundColor, ink: css.color }; };
      const probe = document.createElement('span');
      probe.style.color = 'var(--danger)';
      node.append(probe);
      const danger = getComputedStyle(probe).color;
      probe.remove();
      return { align: getComputedStyle(header).textAlign,
        centred: [header.querySelector('.alert-glyph'), header.querySelector('.sheet-title')].map(item => centre(item.getBoundingClientRect()))
          .every(value => Math.abs(value - centre(node.getBoundingClientRect())) <= 1),
        fieldWidth: Math.round(field.width) === Math.round(header.getBoundingClientRect().width), primary: [cancel, erase].some(item => item.classList.contains('primary')),
        sameBezel: style(cancel).fill === style(erase).fill && style(cancel).fill !== 'rgba(0, 0, 0, 0)', danger: style(erase).ink === danger,
        equal: Math.abs(cancel.getBoundingClientRect().width - erase.getBoundingClientRect().width) < 1, disabled: erase.disabled };
    });
    assert.deepEqual(layout, { align: 'center', centred: true, fieldWidth: true, primary: false, sameBezel: true, danger: true, equal: true,
      disabled: true }, 'one alert layout with an accessory');
    assert.equal(await focusedName(page), 'Cancel', 'the wide alert opens on Cancel');
    assert.deepEqual(await wide.getByRole('button', { name: 'Cancel', exact: true }).evaluate(bezel), sheetCancel,
      'Cancel looks the same in a sheet and in an alert');
    await page.keyboard.press('Escape');
    await wide.waitFor({ state: 'detached' });

    // The one success primitive is the window's tell: the bleib card with the founder's headline as its title.
    const success = page.locator('.gallery-success');
    assert.equal(await success.getByRole('heading', { name: 'That’s it.', exact: true }).count(), 1);
    assert.equal(await success.evaluate(node => node.matches('.bleib-card.notification') && node.querySelectorAll('p').length), 1);

    // Three answers stack with the default on top and Cancel at the foot (NSAlert).
    await page.getByRole('button', { name: 'Unsaved Memory', exact: true }).click();
    const dirty = page.getByRole('alertdialog', { name: 'Save your changes?' });
    await dirty.waitFor();
    const stacked = await footer(dirty);
    assert.deepEqual([...stacked].sort((a, b) => a.top - b.top).map(item => item.name), ['Save', 'Discard Changes', 'Keep Editing']);
    await page.keyboard.press('Escape');
    await dirty.waitFor({ state: 'detached' });

    // A setting's row opens where it changes in one click.
    const row = page.locator('#display .navigation-row');
    assert.equal(await row.evaluate(node => node.tagName), 'BUTTON');
    assert.equal(await row.locator('.chevron').count(), 1);
    await row.click();
    await page.getByText('Opens Settings, Passkey & Passphrase.', { exact: true }).waitFor();

    // In a narrow window, or the toolbar popup, the sheet takes the full width.
    await page.setViewportSize({ width: 344, height: 600 });
    await opener.click();
    await sheet.waitFor();
    assert.equal(await sheet.evaluate(node => Math.round(node.getBoundingClientRect().width)), 344, 'a narrow sheet is full width');
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
  } finally {
    await context.close();
  }
}
