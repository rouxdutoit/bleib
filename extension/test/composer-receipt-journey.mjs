import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const changed = 'Your message changed while bleib was adding details, so it stopped. Check Activity.';
export const receiptQuery = '?receiptJourney';
const composer = page => page.getByRole('textbox', { name: 'Message' });
const add = page => page.getByRole('button', { name: 'Add', exact: true }).click();

async function waitForReceipt(read, matches, description) {
  const until = performance.now() + 6000;
  let latest;
  do {
    latest = await read();
    if (matches(latest)) return latest;
    await delay(80);
  } while (performance.now() < until);
  assert.fail(description + ' · latest receipt ' + JSON.stringify(latest));
}

async function send(page, site, expected) {
  await page.bringToFront();
  if (site === 'claude') {
    await composer(page).press('Enter');
    await page.waitForURL('**/claude/chat/receipt-fixture');
  } else await page.locator('#provider-send').click();
  assert.deepEqual(await page.evaluate(() => window.events.filter(event => /^user-(?:enter|send)$/u.test(event.type))), [
    { type: site === 'claude' ? 'user-enter' : 'user-send', value: expected },
  ]);
  assert.equal(await composer(page).innerText(), '');
}

export async function confirmedSend(page, site, question, fact, previous, read, keepTyping = false) {
  const editor = composer(page);
  const line = 'About me: ' + fact;
  const separator = site === 'claude' ? '\n\n' : '\n';
  await page.waitForFunction(({ line, separator, question }) =>
    document.querySelector('[aria-label="Message"]').innerText === line + separator + question,
  { line, separator, question }, { timeout: 6000 }).catch(async error => {
    throw new Error(`${site} draft: ${JSON.stringify(await editor.innerText())}; bleib: ${await page.locator('aside.quiet').allInnerTexts()}`,
      { cause: error });
  });
  if (site === 'claude') assert.deepEqual(await editor.locator(':scope > p').allInnerTexts(), [line, question]);
  const added = await waitForReceipt(read, item => item?.receipt_id !== previous && item?.insertion === 'unsent',
    site + ' did not confirm the draft insertion');
  const extra = keepTyping ? ' Please give two options.' : '';
  if (extra) {
    await page.bringToFront();
    await editor.press('Control+End');
    await editor.pressSequentially(extra);
  }
  await send(page, site, line + separator + question + extra);
  return waitForReceipt(read, item => item?.receipt_id === added.receipt_id && item.insertion === 'sent',
    site + ' did not confirm the send');
}

export async function confirmedEmptyAdd(page, choose, fact, read, { question, retry, undo }) {
  const editor = composer(page);
  assert.equal(await editor.locator(':scope > p:only-child > br:only-child').count(), 1);
  const previous = (await read())?.receipt_id;
  await choose(editor);
  const line = 'About me: ' + fact;
  await editor.locator(':scope > p:nth-child(2)').waitFor({ timeout: 6000 }).catch(async error => {
    throw new Error('Empty Claude composer after Add: ' + await editor.innerHTML(), { cause: error });
  });
  assert.equal(await editor.locator(':scope > p').count(), 2);
  assert.equal(await editor.locator(':scope > p').first().innerText(), line);
  assert.equal(await editor.locator(':scope > p:last-child > br:only-child').count(), 1);
  const receipt = await waitForReceipt(read, item => item?.receipt_id !== previous && item?.insertion === 'unsent',
    'Claude did not confirm Add into its empty composer');
  if (question) {
    await editor.pressSequentially(question, { delay: 15 });
    assert.deepEqual(await editor.locator(':scope > p').allInnerTexts(), [line, question]);
  }
  if (undo) {
    await undo();
    if (question) assert.equal(await editor.innerText(), question);
    else assert.equal(await editor.textContent(), '');
    return;
  }
  await delay(350);
  await retry();
  assert.equal(await page.getByRole('button', { name: 'Add', exact: true }).count(), 0, 'a second request reopened Add');
  assert.equal(await editor.innerText(), line + '\n\n' + question);
  assert.equal((await read()).receipt_id, receipt.receipt_id);
  await send(page, 'claude', line + '\n\n' + question);
  await waitForReceipt(read, item => item?.receipt_id === receipt.receipt_id && item.insertion === 'sent',
    'Claude did not confirm Send from the initially empty composer');
}

export async function confirmedUndo(page, question, read) {
  const previous = (await read())?.receipt_id;
  await page.bringToFront();
  await composer(page).pressSequentially(question, { delay: 15 });
  await add(page);
  const receipt = await waitForReceipt(read, item => item?.receipt_id !== previous && item?.insertion === 'unsent',
    'Claude did not confirm the insertion before Undo');
  await page.bringToFront();
  await page.locator('.chat-tells .pill-remove').click();
  assert.equal(await composer(page).innerText(), question);
  assert.deepEqual(await composer(page).locator(':scope > p').allInnerTexts(), [question]);
  await send(page, 'claude', question);
  const latest = await read();
  assert.equal(latest.receipt_id, receipt.receipt_id);
  assert.equal(latest.insertion, 'unsent');
}

export async function checkEverydayReceipts(open, read, question, fact) {
  const type = async site => {
    const page = await open(site, receiptQuery);
    await composer(page).pressSequentially(question, { delay: 15 });
    return page;
  };
  let previous = (await read())?.receipt_id;
  for (const site of ['claude', 'chatgpt', 'gemini']) {
    const page = await type(site);
    try {
      await add(page);
      const sent = await confirmedSend(page, site, question, fact, previous, read, site === 'claude');
      previous = sent.receipt_id;
    } finally { await page.close(); }
  }

  for (const [site, revision] of [['claude', 'changed text'], ['claude', 'non-paragraph'], ['chatgpt', 'non-Claude paragraphs']]) {
    const altered = await type(site);
    try {
      const expected = 'About me: ' + fact + '\n\n' + question;
      await altered.evaluate(({ revision, expected }) => {
        document.addEventListener('input', event => {
          if (event.inputType !== 'insertLineBreak') return;
          const editor = event.target;
          if (revision === 'changed text') editor.lastElementChild.append(' Page change.');
          else if (revision === 'non-paragraph') {
            editor.append(Object.assign(document.createElement('span'), { hidden: true }));
          } else {
            const paragraphs = expected.split('\n\n').map(textContent =>
              Object.assign(document.createElement('p'), { textContent }));
            editor.replaceChildren(...paragraphs);
          }
        });
      }, { revision, expected });
      await add(altered);
      await altered.locator('.chat-tells').getByText(changed, { exact: true }).waitFor({ timeout: 6000 });
      const content = revision === 'changed text' ? expected + ' Page change.' : expected;
      assert.equal(await composer(altered).innerText(), content);
      const rejected = await waitForReceipt(read, item => item?.receipt_id !== previous && item?.insertion === 'unconfirmed',
        revision + ' did not leave a new unconfirmed receipt');
      await send(altered, site, content);
      // Let the background process any send acknowledgement before checking the rejected receipt again.
      await delay(500);
      const latest = await read();
      assert.equal(latest.receipt_id, rejected.receipt_id);
      assert.equal(latest.insertion, 'unconfirmed');
      previous = latest.receipt_id;
    } finally { await altered.close(); }
  }
}
