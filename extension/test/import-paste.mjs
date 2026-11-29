import assert from 'node:assert/strict';

// The import tour's paste step and review, driven with the answer shapes the round-2 review found dropped or refused
// (loop 2 P0-1, P1-1): the 5-line mixed answer, a JSON array, a Markdown table, a partly readable answer and an
// unreadable one. `auto` is true where bleib may read the clipboard (real Chrome grants it), so the answer is read for
// the person; elsewhere a plain Ctrl+V into the waiting box reviews it.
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
      buttons: [...field.closest('dialog').querySelectorAll('.sheet-actions button')].map(node => node.textContent.trim()) };
  });
  assert.equal(step.focused, true, 'focus waits in the paste box');
  assert.equal(step.placeholder, t(`Paste ${provider}’s answer here`, `Füge hier die Antwort von ${provider} ein`));
  assert.equal(step.keys, process.platform === 'darwin' ? '⌘V' : t('Ctrl+V', 'Strg+V'));
  assert.equal(step.visible && step.described, true, 'the paste keys show in the empty box and describe it');
  assert.equal(step.border, '0px', 'the paste box is borderless');
  assert.ok(near(step.endInset, 8) && near(step.bottomInset, 8), `the paste keys sit 8 px in from the corner: ${step.endInset}, ${step.bottomInset}`);
  assert.equal(step.primaries, 1, 'one primary button');
  assert.deepEqual(step.buttons, [t('Cancel', 'Abbrechen'), t('Paste Answer', 'Antwort einfügen')]);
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

// The answer is copied before the sheet opens, as the person copies it in the AI; where bleib may read the clipboard
// it reads it on its own, elsewhere the person presses the paste keys in the waiting box.
export async function pasteAnswer(page, { locale, provider }, text, auto) {
  const t = (en, german) => locale === 'de-DE' ? german : en;
  await page.evaluate(value => navigator.clipboard.writeText(value), text);
  await page.evaluate(() => { location.hash = 'import-reply'; location.reload(); });
  const box = page.getByRole('textbox', { name: t(`${provider}’s answer`, `Antwort von ${provider}`), exact: true });
  // Only the answer the prompt asks for (its bleib-import block) is read from the clipboard by itself (promise audit 3 N24).
  if (auto && /"format"\s*:\s*"bleib-import"/u.test(text)) {
    // Read for the person: the review (or, for an answer with nothing to keep, the waiting box) is all they see.
    await page.locator('.import-review-row').first().or(box).first().waitFor();
    return box;
  }
  await box.waitFor();
  if (auto) {
    // Anything else in the clipboard is left alone until the person pastes it.
    await page.waitForTimeout(800);
    assert.equal(await box.inputValue(), '', 'bleib never reads a clipboard that holds no bleib answer');
    assert.equal(await page.locator('.import-review-row').count(), 0, 'nothing is reviewed before the person pastes');
  }
  await page.keyboard.press('ControlOrMeta+V');
  return box;
}

async function rows(sheet) {
  await sheet.locator('.import-review-row').first().waitFor();
  return sheet.locator('.import-review-row:not(:has(.import-unread-copy)) .checkbox span').allInnerTexts();
}

// Every shape is driven through the real sheet. Reloading the owner page keeps the tour at its review step, so each
// shape gets a fresh sheet without saving; the caller saves its own answer afterwards.
export async function checkAnswerShapes(page, { locale, provider, capture, site, auto }) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const set = shapes[de ? 'de' : 'en'];
  const sheet = page.getByRole('dialog', { name: t(`From ${provider}`, `Von ${provider}`) });
  for (const name of ['mixed', 'json', 'table']) {
    const [text, facts] = set[name];
    await pasteAnswer(page, { locale, provider }, text, auto);
    assert.deepEqual(await rows(sheet), facts, `${locale} ${name}: every fact is a row`);
    assert.equal(await sheet.locator('.import-unread-notice').count(), 0, `${locale} ${name}: nothing left unread`);
    await sheet.getByText(t(`${facts.length} found · ${facts.length} kept`, `${facts.length} gefunden · ${facts.length} behalten`), { exact: true }).waitFor();
  }

  // A copied password or key is never read by itself and never ticked: the row waits, saying why (promise audit 3 N24).
  const secret = t('Password: 5b-X9r_N!qke', 'Passwort: 5b-X9r_N!qke');
  if (auto) await pasteAnswer(page, { locale, provider }, secret, auto);
  await pasteAnswer(page, { locale, provider }, `- ${t('I prefer aisle seats.', 'Ich bevorzuge einen Gangplatz.')}\n- ${secret}`, auto);
  await sheet.locator('.import-review-row').first().waitFor();
  const secretRow = sheet.getByRole('checkbox', { name: secret, exact: true });
  assert.equal(await secretRow.isChecked(), false, 'a line that looks like a password is not ticked');
  await sheet.getByText(t('Looks like a password or key, so bleib leaves it out unless you tick it.',
    'Sieht aus wie ein Passwort oder Schlüssel. bleib lässt es weg, außer du hakst es an.'), { exact: true }).waitFor();
  await sheet.getByText(t('2 found · 1 kept', '2 gefunden · 1 behalten'), { exact: true }).waitFor();

  // 2 of 5: the count says so, Show Lines lists the three unticked, and a fixed line ticks itself and counts.
  const [text, facts, unread] = set.partly;
  await pasteAnswer(page, { locale, provider }, text, auto);
  assert.deepEqual(await rows(sheet), facts);
  const tally = sheet.locator('.import-review-tally');
  await tally.getByText(t('2 of 5 found · 2 kept', '2 von 5 gefunden · 2 behalten'), { exact: true }).waitFor();
  await tally.getByText(t('bleib couldn’t read 3 lines.', 'bleib konnte 3 Zeilen nicht lesen.'), { exact: true }).waitFor();
  const show = sheet.getByRole('button', { name: t('Show Lines', 'Zeilen anzeigen'), exact: true });
  assert.equal(await show.getAttribute('aria-expanded'), 'false');
  const lines = sheet.locator('.import-unread-rows');
  assert.equal(await lines.isVisible(), false, 'the unread lines wait behind Show Lines');
  await capture(page, locale, 'ap-paste-unread-' + site);
  await show.click();
  const hide = sheet.getByRole('button', { name: t('Hide Lines', 'Zeilen ausblenden'), exact: true });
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
  await tally.getByText(t('2 of 5 found · 3 kept', '2 von 5 gefunden · 3 behalten'), { exact: true }).waitFor();
  await capture(page, locale, 'ap-paste-lines-' + site);

  // Nothing readable: the error belongs to the field and says what to do, with the prompt one tap away.
  const box = await pasteAnswer(page, { locale, provider }, set.unreadable, false);
  const error = sheet.locator('.field-error');
  const sentence = t(`This answer isn’t a list bleib can read. Ask ${provider} again with the bleib prompt.`,
    `Diese Antwort ist keine Liste, die bleib lesen kann. Frag ${provider} noch einmal mit dem bleib-Prompt.`);
  await error.getByText(sentence, { exact: true }).waitFor();
  assert.equal(await box.getAttribute('aria-invalid'), 'true');
  const describedBy = (await box.getAttribute('aria-describedby')).split(' ');
  assert.ok(describedBy.includes(await error.locator('p').getAttribute('id')), 'the error describes the paste box');
  assert.equal(await error.locator('svg[data-symbol=warning]').count(), 1, 'the warning glyph leads the error');
  assert.equal(await sheet.getByText(/Copy the whole answer|Kopiere die ganze Antwort/u).count(), 0);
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

// Item 17: the unread rows line up with the found rows, the checkbox centres on its line and Show Lines on its sentence.
async function measureReview(sheet, locale) {
  const metrics = await sheet.evaluate(dialog => {
    const box = node => node.getBoundingClientRect();
    const found = dialog.querySelector('.import-review-row:not(:has(.import-unread-copy))');
    const unread = [...dialog.querySelectorAll('.import-unread-rows .import-review-row')];
    const notice = dialog.querySelector('.import-unread-notice');
    const scroller = dialog.querySelector('.import-review-scroll');
    return {
      foundCheck: box(found.querySelector('input')), foundText: box(found.querySelector('.checkbox span')), foundRow: box(found),
      unread: unread.map(row => ({ row: box(row), check: box(row.querySelector('input')), text: box(row.querySelector('textarea')) })),
      sentence: box(notice.querySelector('p')), toggle: box(notice.querySelector('button')), sideways: scroller.scrollWidth - scroller.clientWidth,
    };
  });
  const issues = [];
  if (metrics.sideways > 0) issues.push(`the review scrolls sideways by ${metrics.sideways} px`);
  if (!near(centre(metrics.sentence), centre(metrics.toggle))) issues.push('Show Lines is off its sentence’s centre');
  for (const [index, row] of metrics.unread.entries()) {
    if (!near(row.check.left, metrics.foundCheck.left)) issues.push(`unread row ${index} checkbox x ${row.check.left} ≠ ${metrics.foundCheck.left}`);
    if (!near(row.text.left, metrics.foundText.left)) issues.push(`unread row ${index} text x ${row.text.left} ≠ ${metrics.foundText.left}`);
    if (!near(row.text.right, metrics.foundRow.right - 16)) issues.push(`unread row ${index} text ends at ${row.text.right}, not the row inset`);
    if (!near(row.row.height, metrics.foundRow.height)) issues.push(`unread row ${index} is ${row.row.height} px, found rows ${metrics.foundRow.height} px`);
    if (!near(centre(row.check), centre(row.text))) issues.push(`unread row ${index} checkbox off its line`);
    if (!near(row.row.top + row.row.height / 2, centre(row.text))) issues.push(`unread row ${index} line off the row centre`);
  }
  assert.deepEqual(issues, [], `${locale} review geometry`);
}
