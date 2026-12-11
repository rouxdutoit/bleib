import assert from 'node:assert/strict';
import { revealWords } from './import-reveal.mjs';

// The import tour's paste step and review, driven with the answer shapes the round-2 review found dropped or refused
// (loop 2 P0-1, P1-1): the 5-line mixed answer, a JSON array, a Markdown table, a partly readable answer and an
// unreadable one. A plain Ctrl+V into the waiting box reviews it; bleib never reads the clipboard itself.
const shapes = {
  en: {
    mixed: ['- I prefer aisle seats.\n- I eat no meat, I’m vegetarian.\n- You live in Berlin.\n- Works as a product designer.\n- I am allergic to peanuts.',
      ['I prefer aisle seats.', 'I eat no meat, I’m vegetarian.', 'I live in Berlin.', 'I work as a product designer.', 'I am allergic to peanuts.']],
    json: ['```json\n[\n  "I prefer aisle seats.",\n  "I am vegetarian.",\n  "I live in Berlin."\n]\n```',
      ['I prefer aisle seats.', 'I am vegetarian.', 'I live in Berlin.']],
    table: ['| Category | Memory |\n| --- | --- |\n| Travel | Prefers aisle seats |\n| Food | I am vegetarian. |\n| Places | Location: Berlin |',
      ['I prefer aisle seats.', 'I am vegetarian.', 'I live in Berlin.']],
    partly: ['- I prefer aisle seats.\n- Sam\n- I read https://news.example.com every morning.\n- Works as a product designer.\n- Berlin',
      ['I prefer aisle seats.', 'I work as a product designer.'], ['Sam', 'I read https://news.example.com every morning.', 'Berlin']],
    unreadable: 'Sorry, here is a poem instead.\nRoses are red\nViolets are blue',
  },
  de: {
    mixed: ['- Ich bevorzuge einen Gangplatz.\n- Ich esse vegetarisch.\n- Du wohnst in Berlin.\n- Arbeitet als Produktdesignerin.\n- Ich trinke morgens grünen Tee.',
      ['Ich bevorzuge einen Gangplatz.', 'Ich esse vegetarisch.', 'Ich wohne in Berlin.', 'Ich arbeite als Produktdesignerin.', 'Ich trinke morgens grünen Tee.']],
    json: ['```json\n["Ich bevorzuge einen Gangplatz.", "Ich esse vegetarisch.", "Ich wohne in Berlin."]\n```',
      ['Ich bevorzuge einen Gangplatz.', 'Ich esse vegetarisch.', 'Ich wohne in Berlin.']],
    table: ['| Kategorie | Erinnerung |\n|---|---|\n| Reisen | Bevorzugt einen Gangplatz |\n| Essen | Isst vegetarisch |\n| Orte | Wohnort: Berlin |',
      ['Ich bevorzuge einen Gangplatz.', 'Ich esse vegetarisch.', 'Ich wohne in Berlin.']],
    partly: ['- Ich bevorzuge einen Gangplatz.\n- Sam\n- Ich lese jeden Morgen https://zeitung.example.\n- Arbeitet als Produktdesignerin.\n- Berlin',
      ['Ich bevorzuge einen Gangplatz.', 'Ich arbeite als Produktdesignerin.'], ['Sam', 'Ich lese jeden Morgen https://zeitung.example.', 'Berlin']],
    unreadable: 'Leider habe ich nur ein Gedicht.\nRosen sind rot\nVeilchen sind blau',
  },
};

const near = (a, b) => Math.abs(a - b) <= 0.5;
const centre = box => box.top + box.height / 2;

// The paste step as it opens: the box is there at once, borderless, focused, saying what to paste and the paste keys.
export async function checkPasteStep(page, { locale, provider, capture, site }) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const sheet = page.getByRole('dialog', { name: t(`From ${provider}`, `Von ${provider}`) });
  const box = sheet.getByRole('textbox', { name: t(`${provider}’s answer`, `Antwort von ${provider}`), exact: true });
  await box.waitFor();
  const step = await box.evaluate(field => {
    const keys = field.parentElement.querySelector('.paste-keys');
    const style = getComputedStyle(field);
    const area = field.getBoundingClientRect();
    const hint = keys.getBoundingClientRect();
    const body = field.closest('.sheet-body').getBoundingClientRect();
    return { focused: document.activeElement === field, placeholder: field.placeholder, keys: keys.textContent, visible: keys.checkVisibility({ visibilityProperty: true }),
      described: (field.getAttribute('aria-describedby') ?? '').split(' ').includes(keys.id), border: style.borderTopWidth,
      endInset: area.right - hint.right, bottomInset: area.bottom - hint.bottom, width: area.width, bodyWidth: body.width,
      primaries: field.closest('dialog').querySelectorAll('.sheet-actions button.primary').length,
      dimmed: field.closest('dialog').querySelector('.sheet-actions button.primary').disabled,
      buttons: [...field.closest('dialog').querySelectorAll('.sheet-actions button')].map(node => node.textContent.trim()) };
  });
  assert.equal(step.focused, true, 'focus waits in the paste box');
  assert.equal(step.placeholder, t(`Paste ${provider}’s answer here`, `Füge hier die Antwort von ${provider} ein`));
  assert.equal(step.keys, process.platform === 'darwin' ? '⌘V' : t('Ctrl+V', 'Strg+V'));
  assert.equal(step.visible && step.described, true, 'the paste keys show in the empty box and describe it');
  assert.equal(step.border, '0px', 'the paste box is borderless');
  assert.ok(near(step.endInset, 8) && near(step.bottomInset, 8), `the paste keys sit 8 px in from the corner: ${step.endInset}, ${step.bottomInset}`);
  assert.equal(step.primaries, 1, 'one primary button');
  // No Paste Answer and no clipboard permission: the box takes the paste keys, and the one primary waits dimmed for an
  // answer (re-test of 0.9.11, N20).
  assert.deepEqual(step.buttons, [t('Cancel', 'Abbrechen'), t('Review Memories and Preferences', 'Erinnerungen und Vorlieben prüfen')]);
  assert.equal(step.dimmed, true, 'the primary is not dimmed while the box is empty');
  assert.equal(await sheet.getByRole('button', { name: t('Paste Manually', 'Manuell einfügen') }).count(), 0);
  await capture(page, locale, 'ap-paste-' + site);
}

// Coming back from the AI tab. Headless Chrome keeps every tab focused (and with Playwright's focus emulation off it
// does not reliably move focus between tabs), so after switching tabs the window gets the focus event Chrome sends
// when the person comes back to it.
export async function returnFrom(ai, page) {
  await ai.bringToFront();
  await page.bringToFront();
  await page.evaluate(() => { dispatchEvent(new FocusEvent('focus')); });
}

// Coming back from the AI puts focus back in the box.
export async function checkReturnFocus(page, ai, { locale, provider }) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  const box = page.getByRole('textbox', { name: t(`${provider}’s answer`, `Antwort von ${provider}`), exact: true });
  await page.evaluate(() => document.activeElement?.blur());
  assert.equal(await box.evaluate(field => document.activeElement === field), false);
  await returnFrom(ai, page);
  await page.waitForFunction(() => document.activeElement?.classList.contains('paste-field'));
}

// The answer is copied before the sheet opens, as the person copies it in the AI, and the person presses the paste keys
// in the waiting box: bleib never reads the clipboard itself (re-test of 0.9.11, N20).
export async function pasteAnswer(page, { locale, provider }, text) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await page.evaluate(value => navigator.clipboard.writeText(value), text);
  await page.evaluate(() => { location.hash = 'import-reply'; location.reload(); });
  const box = page.getByRole('textbox', { name: t(`${provider}’s answer`, `Antwort von ${provider}`), exact: true });
  await box.waitFor();
  await page.waitForTimeout(400);
  assert.equal(await box.inputValue(), '', 'bleib read the clipboard before the person pasted');
  await page.keyboard.press('ControlOrMeta+V');
  return box;
}

async function rows(sheet) {
  await sheet.locator('.import-reveal-row').first().waitFor();
  return sheet.locator('.import-reveal-row .checkbox span').allInnerTexts();
}

// The reveal saves nothing until the person chooses (loop 5 security P1-1), so the next shape starts from the same bleib.
async function nothingSaved(page, sheet) {
  await page.waitForTimeout(600);
  const shown = await sheet.locator('.import-reveal-row .checkbox span').allInnerTexts();
  const saved = await page.evaluate(async () => (await window.bleibFixtureOwner({ action: 'owner', command: { action: 'memory-index' } }))
    .value.items.map(item => item.title));
  for (const line of shown) assert.ok(!saved.includes(line), `the reveal saved "${line}" before the person chose`);
}

// Every shape is driven through the real sheet. Reloading the owner page keeps the tour at its review step, so each
// shape gets a fresh sheet; the caller saves its own answer afterwards.
export async function checkAnswerShapes(page, { locale, provider, capture, site }) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const set = shapes[de ? 'de' : 'en'];
  const words = revealWords(locale, provider);
  const sheet = page.getByRole('dialog', { name: words.title, exact: true });
  const count = async () => (await sheet.locator('.sheet-description-row > p').textContent()).split(' · ')[0]
    .match(/\d+/gu)?.reduce((total, part) => total + Number(part), 0) ?? 0;
  for (const name of ['mixed', 'json', 'table']) {
    const [text, facts] = set[name];
    await pasteAnswer(page, { locale, provider }, text);
    assert.deepEqual(await rows(sheet), facts, `${locale} ${name}: every fact is a ticked row`);
    assert.equal(await sheet.getByRole('button', { name: t('Show Unread Line', 'Ungelesene Zeile anzeigen') }).count(), 0, `${locale} ${name}: nothing left unread`);
    assert.equal(await count(), facts.length);
    assert.equal(await sheet.locator('.sheet-note').textContent(), words.pending);
    await nothingSaved(page, sheet);
  }

  // A pasted password or key is never ticked: the row waits, saying why (promise audit 3 N24),
  // with the secret's middle hidden and left out of the count (journey loop 4 P2-5, P2-6).
  const secret = t('Password: 5b-X9r_N!qke', 'Passwort: 5b-X9r_N!qke');
  const masked = t('Password: 5b-X9r••••qke', 'Passwort: 5b-X9r••••qke');
  await pasteAnswer(page, { locale, provider }, `- ${t('I prefer aisle seats.', 'Ich bevorzuge einen Gangplatz.')}\n- ${secret}`);
  await sheet.locator('.import-reveal-row').first().waitFor();
  const secretRow = sheet.getByRole('checkbox', { name: masked, exact: true });
  assert.equal(await secretRow.isChecked(), false, 'a line that looks like a password is not ticked');
  assert.equal(await sheet.getByText(secret).count(), 0, 'the secret is never printed in the reveal');
  await sheet.getByText(t('Looks like a password or key, so bleib leaves it out unless you tick it.',
    'Sieht aus wie ein Passwort oder Schlüssel. bleib lässt es weg, außer du hakst es an.'), { exact: true }).waitFor();
  assert.equal(await count(), 1, 'the line bleib left out is not counted');
  await nothingSaved(page, sheet);

  // 2 of 5: Show Unread Lines lists the three unticked, and a fixed line ticks itself and counts.
  const [text, facts, unread] = set.partly;
  await pasteAnswer(page, { locale, provider }, text);
  assert.deepEqual(await rows(sheet), facts);
  assert.equal(await count(), 2);
  const show = sheet.getByRole('button', { name: t('Show Unread Lines', 'Ungelesene Zeilen anzeigen'), exact: true });
  assert.equal(await show.getAttribute('aria-expanded'), 'false');
  const lines = sheet.locator('.import-unread-rows');
  assert.equal(await lines.isVisible(), false, 'the unread lines wait behind Show Unread Lines');
  await capture(page, locale, 'ap-paste-unread-' + site);
  await show.click();
  const hide = sheet.getByRole('button', { name: t('Hide Unread Lines', 'Ungelesene Zeilen ausblenden'), exact: true });
  assert.equal(await hide.getAttribute('aria-expanded'), 'true');
  assert.equal(await hide.getAttribute('aria-controls'), await sheet.locator('.import-unread-rows').evaluate(rows => rows.closest('section').id));
  assert.deepEqual(await lines.locator('textarea').evaluateAll(fields => fields.map(field => field.value)), unread);
  assert.deepEqual(await lines.locator('input[type=checkbox]').evaluateAll(boxes => boxes.map(box => box.checked)), [false, false, false]);
  await measureReview(sheet, locale);
  // A line with a link can't be ticked until the link goes; the reason sits under it.
  const link = lines.getByRole('checkbox', { name: t(`Add “${unread[1]}”`, `„${unread[1]}“ hinzufügen`), exact: true });
  await link.click();
  assert.equal(await link.isChecked(), false);
  await lines.getByText(t('Remove the link to add this line.', 'Entferne den Link, um diese Zeile hinzuzufügen.'), { exact: true }).waitFor();
  assert.equal(await lines.locator('textarea').nth(1).getAttribute('aria-invalid'), 'true');
  // Fixing a line ticks it, and the count follows.
  const fixed = t('I live in Berlin.', 'Ich wohne in Berlin.');
  await lines.locator('textarea').nth(2).fill(fixed);
  assert.equal(await lines.getByRole('checkbox', { name: t(`Add “${fixed}”`, `„${fixed}“ hinzufügen`), exact: true }).isChecked(), true);
  await page.waitForFunction(() => (document.querySelector('dialog.import-reveal .sheet-description-row > p')?.textContent?.split(' · ')[0]
    .match(/\d+/gu) ?? []).reduce((total, part) => total + Number(part), 0) === 3);
  await capture(page, locale, 'ap-paste-lines-' + site);
  await page.waitForTimeout(700);
  await nothingSaved(page, sheet);
  const left = (await page.evaluate(() => window.bleibFixtureOwner({ action: 'owner', command: { action: 'memory-index' } }))).value.items;
  assert.equal(left.length, 0, 'Undo Import took every shape back out: ' + left.map(item => item.title).join(' | '));

  // Nothing readable: the error belongs to the field and says what to do, with the prompt one tap away.
  const pasteSheet = page.getByRole('dialog', { name: t(`From ${provider}`, `Von ${provider}`) });
  const box = await pasteAnswer(page, { locale, provider }, set.unreadable, false);
  const error = pasteSheet.locator('.field-error');
  const sentence = t(`This answer isn’t a list bleib can read. Ask ${provider} again with the bleib prompt.`,
    `Diese Antwort ist keine Liste, die bleib lesen kann. Frag ${provider} noch einmal mit dem bleib-Prompt.`);
  await error.locator('p').waitFor();
  assert.equal((await error.locator('p').innerText()).replace(/\s+/gu, ' '), sentence, 'the error says what to do');
  assert.equal(await error.locator('p br').count(), 1, 'the error sets one sentence per line');
  assert.equal(await box.getAttribute('aria-invalid'), 'true');
  const describedBy = (await box.getAttribute('aria-describedby')).split(' ');
  assert.ok(describedBy.includes(await error.locator('p').getAttribute('id')), 'the error describes the paste box');
  assert.equal(await error.locator('svg[data-symbol=warning]').count(), 1, 'the warning glyph leads the error');
  assert.equal(await pasteSheet.getByText(/Copy the whole answer|Kopiere die ganze Antwort/u).count(), 0);
  await capture(page, locale, 'ap-paste-error-' + site);
  await page.evaluate(() => {
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = async text => { window.bleibCopiedPrompt = text; return write(text); };
  });
  await error.getByRole('button', { name: t('Copy Prompt', 'Prompt kopieren'), exact: true }).click();
  const prompt = await page.evaluate(() => window.bleibCopiedPrompt);
  assert.match(prompt, new RegExp(`"source":"${site}".*"language":"${de ? 'de' : 'en'}"`, 'u'));
  await error.getByRole('button', { name: t('Copied', 'Kopiert'), exact: true }).waitFor();
  const geometry = await error.evaluate(row => {
    const field = row.closest('.paste-step').querySelector('.paste-field').getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    const glyph = row.querySelector('svg').getBoundingClientRect();
    const action = row.querySelector('button').getBoundingClientRect();
    return { gap: bounds.top - field.bottom, glyph: glyph.top + glyph.height / 2, action: action.top + action.height / 2,
      row: bounds.top + bounds.height / 2, leading: glyph.left - field.left, trailing: field.right - action.right };
  });
  assert.ok(near(geometry.gap, 8), `the error sits 8 px under the field: ${geometry.gap}`);
  assert.ok(near(geometry.glyph, geometry.row) && near(geometry.action, geometry.row), `glyph and Copy Prompt centre on the error row: ${JSON.stringify(geometry)}`);
  assert.ok(near(geometry.leading, 0) && near(geometry.trailing, 0), `the error spans the field: ${JSON.stringify(geometry)}`);
}

// Item 17: the unread rows line up with the found rows and the checkbox centres on its line.
async function measureReview(sheet, locale) {
  const metrics = await sheet.evaluate(dialog => {
    const box = node => node.getBoundingClientRect();
    const found = dialog.querySelector('.import-reveal-row:has(input)');
    const unread = [...dialog.querySelectorAll('.import-unread-rows .import-review-row')];
    const scroller = dialog.querySelector('.sheet-body');
    return {
      foundCheck: box(found.querySelector('input')), foundText: box(found.querySelector('.checkbox span')), foundRow: box(found),
      unread: unread.map(row => ({ row: box(row), check: box(row.querySelector('input')), text: box(row.querySelector('textarea')) })),
      sideways: scroller.scrollWidth - scroller.clientWidth,
    };
  });
  const issues = [];
  if (metrics.sideways > 0) issues.push(`the review scrolls sideways by ${metrics.sideways} px`);
  for (const [index, row] of metrics.unread.entries()) {
    if (!near(row.check.left, metrics.foundCheck.left)) issues.push(`unread row ${index} checkbox x ${row.check.left} ≠ ${metrics.foundCheck.left}`);
    if (!near(row.text.left, metrics.foundText.left)) issues.push(`unread row ${index} text x ${row.text.left} ≠ ${metrics.foundText.left}`);
    if (!near(centre(row.check), centre(row.text))) issues.push(`unread row ${index} checkbox off its line`);
    if (!near(row.row.top + row.row.height / 2, centre(row.text))) issues.push(`unread row ${index} line off the row centre`);
  }
  assert.deepEqual(issues, [], `${locale} review geometry`);
}
