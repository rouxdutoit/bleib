import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { geometryIssues } from './geometry.mjs';

// The reveal that ends every import from an AI (founder, 28 Nov). These are its words, and what the import tour and the
// geometry gate expect of it, in English and German.
const possessive = name => /s$/iu.test(name) ? `${name}’` : `${name}’s`;
export const revealWords = (locale, name) => locale === 'de-DE' ? {
  title: `Das hat ${name} über dich gespeichert.`, pending: 'Beide Schaltflächen speichern deine Auswahl.',
  primary: `Gedächtnis von ${name} ausschalten`, notNow: `Gedächtnis von ${name} anlassen`, undo: 'Import widerrufen', already: 'Schon in deinem bleib',
  groups: { about: 'Über dich', preferences: 'Wie KIs antworten sollen', memories: 'Erinnerungen', asked: `Was du ${name} gefragt hast` },
} : {
  title: `This is what ${name} kept about you.`, pending: 'Either button saves your selection.',
  primary: `Switch Off ${possessive(name)} Memory`, notNow: `Leave ${possessive(name)} Memory On`, undo: 'Undo Import', already: 'Already in your bleib',
  groups: { about: 'About you', preferences: 'How AIs should answer', memories: 'Memories', asked: `Things you asked ${name} about` },
};

// Measured in the page (founder item 17): the sheet centred in the window, its padding symmetric, header, body and footer
// on one leading and one trailing edge, the moment centred in order (mark and title, hero figure, count, closing line one
// sentence per line), every footer control at one height on one centre line with the primary trailing, and the quiet undo
// on the count's centre line. Returns a list of problems.
export function revealIssues() {
  const issues = [];
  const near = (a, b, tolerance = 0.5) => Math.abs(a - b) <= tolerance;
  const sheet = document.querySelector('dialog.import-reveal[open]');
  if (!sheet) return ['no reveal sheet is open'];
  const card = sheet.querySelector(':scope > .card');
  const box = sheet.getBoundingClientRect();
  if (!near(box.left + box.width / 2, innerWidth / 2)) issues.push(`the sheet is ${(box.left + box.width / 2 - innerWidth / 2).toFixed(2)} px off the window's centre`);
  const style = getComputedStyle(card);
  const pad = side => parseFloat(style[`padding${side}`]);
  if (!near(pad('Left'), pad('Right')) || !near(pad('Top'), pad('Bottom')) || !near(pad('Left'), pad('Top')))
    issues.push(`the sheet's padding is ${['Top', 'Right', 'Bottom', 'Left'].map(pad).join(' / ')}`);
  const inner = card.getBoundingClientRect();
  const [left, right] = [inner.left + pad('Left'), inner.right - pad('Right')];
  const parts = ['.sheet-header', '.sheet-body', '.sheet-actions'].map(selector => [selector, card.querySelector(`:scope > ${selector}`)]);
  for (const [selector, part] of parts) {
    if (!part) { issues.push(`the reveal has no ${selector}`); continue; }
    const rect = part.getBoundingClientRect();
    // The body keeps a focus ring's room inside its scroll edge, as every sheet body does.
    const ring = selector === '.sheet-body' ? parseFloat(getComputedStyle(part).paddingLeft) : 0;
    if (!near(rect.left + ring, left) || !near(rect.right - ring, right)) issues.push(`${selector} is off the sheet's edges: ${rect.left + ring}–${rect.right - ring} against ${left}–${right}`);
  }
  const order = parts.map(([, part]) => part?.getBoundingClientRect().top ?? 0);
  if (order.some((top, index) => index && top < order[index - 1])) issues.push('the header, list and footer are out of order');
  // The moment, centred (reveal polish, 29 Nov): the AI's mark leading the title on its line, one hero figure, the count
  // with its quiet undo beside it, then the founder's line, one sentence per line; the list last before the footer.
  const header = card.querySelector(':scope > .sheet-header');
  const titleRow = header?.querySelector(':scope > .sheet-title-row');
  const figure = header?.querySelector(':scope > .reveal-figure');
  const description = header?.querySelector(':scope > .sheet-description-row');
  const noteRow = header?.querySelector(':scope > .sheet-note-row');
  const note = noteRow?.querySelector(':scope > .sheet-note');
  const centre = (left + right) / 2;
  const centred = (node, name) => {
    if (!node) { issues.push(`the reveal has no ${name}`); return; }
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = node.matches('.sheet-note') ? range.getBoundingClientRect() : node.getBoundingClientRect();
    if (!near(rect.left + rect.width / 2, centre, 1)) issues.push(`the ${name} is ${(rect.left + rect.width / 2 - centre).toFixed(2)} px off the sheet's centre`);
  };
  const glyph = titleRow?.querySelector(':scope > .reveal-glyph');
  const heading = titleRow?.querySelector(':scope > .sheet-title');
  if (!glyph || !heading) issues.push('the reveal has no AI mark leading its title');
  else {
    const [mark, words] = [glyph.getBoundingClientRect(), heading.getBoundingClientRect()];
    if (mark.right > words.left + 0.5) issues.push('the AI mark does not lead the title');
    if (!near(mark.top + mark.height / 2, words.top + words.height / 2)) issues.push('the AI mark is off the title\'s centre line');
    if (words.height > parseFloat(getComputedStyle(heading).lineHeight) + 0.5) issues.push('the title wraps onto a second line');
  }
  // The title row's content (mark and title), not the row box, is what sits on the centre.
  if (glyph && heading) {
    const [start, end] = [glyph.getBoundingClientRect().left, heading.getBoundingClientRect().right];
    if (!near((start + end) / 2, centre, 1)) issues.push(`the title is ${((start + end) / 2 - centre).toFixed(2)} px off the sheet's centre`);
  }
  centred(figure, 'hero figure');
  centred(description, 'count');
  centred(note, 'closing line');
  const sequence = [titleRow, figure, description, noteRow].map(node => node?.getBoundingClientRect());
  if (sequence.some((rect, index) => rect && index && sequence[index - 1] && rect.top < sequence[index - 1].bottom - 0.5)) issues.push('the title, figure, count and closing line are out of order');
  // The figure is the one hero: what every row adds up to, larger than anything else in the sheet.
  // The reveal is the review (journey loop 4 P1-1): a row bleib left out for safety counts once ticked, a fixed line once added.
  const listed = card.querySelectorAll('.import-reveal-row:not(.unread):not([data-uncounted])').length +
    card.querySelectorAll('.import-unread-rows input[type="checkbox"]:checked').length;
  if (figure && figure.textContent.replace(/\D/gu, '') !== String(listed)) issues.push(`the hero figure reads ${figure.textContent} for ${listed} rows`);
  if (figure && note && parseFloat(getComputedStyle(figure).fontSize) < 2 * parseFloat(getComputedStyle(note).fontSize)) issues.push('the hero figure does not lead the hierarchy');
  if (figure && figure.getAttribute('aria-hidden') !== 'true') issues.push('the hero figure is read out as well as the count');
  // The founder's line is the headline statement: each sentence on its own single line at desktop sizes, German included.
  const lines = note ? [...note.querySelectorAll(':scope > .sheet-note-line')] : [];
  if (note && (!lines.length || lines.some(line => line.textContent.split(/(?<=\.) /u).length > 1))) issues.push('the closing line is not set one sentence per line');
  if (innerWidth >= 1000) for (const line of lines) {
    if (line.getBoundingClientRect().height > parseFloat(getComputedStyle(note).lineHeight) + 0.5) issues.push(`“${line.textContent}” wraps`);
  }
  if (note && description && noteRow.getBoundingClientRect().top < description.getBoundingClientRect().bottom - 0.5) issues.push('the closing line is not under the count');
  const controls = [...card.querySelectorAll(':scope > .sheet-actions > *')].filter(node => node.checkVisibility());
  const rects = controls.map(node => node.getBoundingClientRect());
  if (controls.length !== 2) issues.push(`the footer holds ${controls.length} controls`);
  if (rects.some(rect => !near(rect.height, rects[0].height))) issues.push('footer controls differ in height: ' + rects.map(rect => rect.height).join(', '));
  if (innerWidth < 480) {
    if (rects.some((rect, index) => !near(rect.width, right - left) || index && rect.top < rects[index - 1].bottom))
      issues.push('narrow footer controls are not full width in reading order');
  } else if (rects.some(rect => !near(rect.top + rect.height / 2, rects[0].top + rects[0].height / 2))) issues.push('footer controls are not on one centre line');
  if (!controls.at(-1)?.matches('.primary') || !near(rects.at(-1)?.right ?? 0, right)) issues.push('the primary does not trail the footer');
  if (controls.filter(node => node.matches('.primary')).length !== 1) issues.push('the footer needs exactly one primary');
  const row = card.querySelector('.sheet-description-row');
  const count = row?.querySelector(':scope > p');
  const undo = row?.querySelector(':scope > button:not([hidden])');
  if (count && undo) {
    const range = document.createRange();
    range.selectNodeContents(count);
    const text = range.getBoundingClientRect();
    const action = undo.getBoundingClientRect();
    if (!near(text.top + text.height / 2, action.top + action.height / 2)) issues.push('the undo is off the count\'s centre line');
    if (action.left < text.right) issues.push('the undo does not follow the count');
  }
  // The count stays on one line beside its quiet undo, in German too (side-by-side check, loop 3).
  if (count && parseFloat(getComputedStyle(count).lineHeight) && count.getBoundingClientRect().height > parseFloat(getComputedStyle(count).lineHeight) + 0.5)
    issues.push('the count wraps onto a second line');
  const rows = [...card.querySelectorAll('.import-reveal-row')];
  // A row's own tick or choice is the review in place; anything more (a button) would be a second action per row.
  if (rows.some(node => node.querySelector('button:not(.pop-up-face)'))) issues.push('a reveal row has a button');
  return issues;
}

// The reveal at the end of a paste import, as the tour drives it: words, count, list, focus, axe and geometry, and that
// nothing moves on by itself for three seconds.
export async function checkReveal(page, ai, { locale, provider, count, figure, groups, privateRow, already = 0 }) {
  const words = revealWords(locale, provider);
  const sheet = page.getByRole('dialog', { name: words.title, exact: true });
  await sheet.waitFor();
  assert.equal(await sheet.locator('.sheet-description-row > p').textContent(), count, 'the reveal counts what came in');
  assert.equal(await sheet.getAttribute('aria-describedby'), await sheet.locator('.sheet-description-row > p').getAttribute('id'));
  assert.equal(await sheet.locator('.sheet-note').textContent(), words.pending);
  // The one hero figure: everything the AI kept, the count's total (reveal polish).
  if (figure) assert.equal(await sheet.locator('.sheet-header > .reveal-figure').textContent(), figure, 'the reveal’s hero figure');
  assert.deepEqual(await sheet.locator('.sheet-note-line').allTextContents(), [words.pending], 'the review explains when it saves');
  // The lines bleib couldn't read keep their own list (fixed there, they count in the figure and the count).
  const listed = await sheet.locator('.sheet-body .grouped-list:not(:has(.import-unread-rows))').evaluateAll(sections => sections.map(section => [
    section.querySelector('.group-heading')?.textContent, [...section.querySelectorAll('.import-reveal-row > .cell-copy')].map(node => node.textContent)]));
  assert.deepEqual(listed, Object.entries(groups).map(([group, items]) => [words.groups[group], items]), 'the reveal lists what came in, grouped as the review');
  if (privateRow) assert.match(await sheet.locator('.import-reveal-row').filter({ hasText: privateRow }).innerText(), locale === 'de-DE' ? /Privat/u : /Private/u);
  // What bleib already had is listed quietly, each with one pill saying so (loop 3 P1-2).
  const quiet = sheet.locator('.import-reveal-row.already');
  assert.equal(await quiet.count(), already, 'the reveal lists what bleib already had');
  for (const pill of await quiet.locator('.pill').allTextContents()) assert.equal(pill.trim(), words.already);
  const footer = await sheet.locator('.sheet-actions > *').evaluateAll(nodes => nodes.map(node => [node.textContent.trim(), node.classList.contains('primary')]));
  assert.deepEqual(footer, [[words.notNow, false], [words.primary, true]], 'Not Now leads and the one primary trails');
  // Side by side the primary trails; when stacked the controls follow their reading order.
  const [leading, trailing] = await sheet.locator('.sheet-actions > *').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
  if (Math.abs(leading.top - trailing.top) < 1) assert.ok(trailing.left > leading.right, 'the primary does not trail');
  else assert.ok(leading.bottom <= trailing.top, 'the stacked reveal buttons follow their reading order');
  assert.equal(await sheet.getByRole('button', { name: words.primary, exact: true }).evaluate(node => node === document.activeElement), true, 'the primary is focused');
  // The reveal saves nothing until the person chooses (loop 5 security P1-1), so there is no import to undo while it shows.
  await page.waitForTimeout(500);
  assert.equal(await sheet.getByRole('button', { name: words.undo, exact: true }).count(), 0, 'the reveal offers Undo Import before anything was saved');
  assert.equal(await page.locator('dialog[open]').count(), 1, 'the reveal is the import sheet itself, not a second sheet');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    const material = await sheet.evaluate(node => {
      const style = getComputedStyle(node);
      return { fill: style.backgroundColor, ink: style.color, border: style.borderTopWidth, frosted: style.backdropFilter !== 'none' };
    });
    const dark = colorScheme === 'dark';
    const fill = material.frosted ? (dark ? 'rgba(65, 65, 65, 0.9)' : 'rgba(222, 222, 222, 0.94)') :
      (dark ? 'rgb(65, 65, 65)' : 'rgb(222, 222, 222)');
    assert.deepEqual([material.fill, material.ink, material.border], [fill, dark ? 'rgb(246, 246, 246)' : 'rgb(30, 30, 30)', '0px'],
      'the reveal uses borderless glass with readable text');
    const issues = [...await page.evaluate(`(${geometryIssues.toString()})(document.querySelector('dialog[open]'))`), ...await page.evaluate(revealIssues)];
    assert.deepEqual(issues, [], `the reveal's measured geometry (${locale} ${colorScheme} ${provider})`);
  }
  // The peak moment stays until the person chooses: nothing advances, closes or opens the AI's settings on its own.
  const aiUrl = ai.url();
  await delay(3200);
  assert.equal(await sheet.isVisible(), true, 'the reveal is still there after 3 s');
  assert.equal(await sheet.getByRole('button', { name: words.primary, exact: true }).evaluate(node => node === document.activeElement), true);
  assert.equal(ai.url(), aiUrl, 'the AI tab stayed where it was');
  return { sheet, words };
}
