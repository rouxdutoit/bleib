import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { askFrame, privateFrameUrl } from './private-ask-helpers.mjs';

// Let Chrome issue the real beforeinput. The provider owns the edit and redraws
// its paragraph without issuing input, just as on the live composers.
async function erase(page, editor, action, text) {
  const lexical = action === 'lexical';
  await editor.evaluate((box, lexical) => {
    window.edits = [];
    box.addEventListener('input', () => window.edits.push('input'), true);
    box.addEventListener('beforeinput', function edit(event) {
      if (!event.isTrusted || !event.inputType.startsWith('delete') && event.inputType !== 'historyUndo') return;
      event.preventDefault();
      window.edits.push(event.inputType);
      const paragraph = document.createElement('p');
      const rest = lexical ? box.textContent.slice(0, -1) : '';
      if (rest) {
        const span = document.createElement('span');
        span.dataset.lexicalText = 'true';
        span.textContent = rest;
        paragraph.append(span);
      } else paragraph.append(document.createElement('br'));
      box.replaceChildren(paragraph);
      getSelection().collapse(paragraph, paragraph.childNodes.length);
      if (!rest) box.removeEventListener('beforeinput', edit);
    });
  }, lexical);
  if (lexical) {
    assert.equal(await editor.getAttribute('data-lexical-editor'), 'true');
    await editor.press('Backspace');
    await delay(350);
    assert.equal(await editor.textContent(), text.slice(0, -1));
    assert.ok(await page.locator('.chat-add').isVisible(), 'partial deletion retired the ask');
    for (let i = 1; i < text.length; i++) await editor.press('Backspace');
  } else if (action === 'undo') await editor.press('Control+z');
  else {
    await editor.press('Control+a');
    assert.equal(await page.evaluate(() => getSelection().toString()), text);
    await editor.press('Delete');
  }
  assert.deepEqual(await page.evaluate(() => window.edits), lexical ? Array(text.length).fill('deleteContentBackward')
    : [action === 'undo' ? 'historyUndo' : 'deleteContentForward']);
}

// New chat can replace the editor without navigating. Check the first frame
// of the new composer, before any further keystroke can dismiss the old ask.
async function newChat(page, card) {
  await card.evaluate(ask => {
    const button = document.createElement('button');
    button.textContent = 'New chat';
    button.onclick = () => {
      const old = document.querySelector('.composer-dock [contenteditable=true]');
      const fresh = old.cloneNode(false);
      fresh.innerHTML = '<p><br></p>';
      old.replaceWith(fresh);
      fresh.focus();
      window.firstFrame = new Promise(resolve => requestAnimationFrame(() => resolve(ask.isConnected)));
    };
    document.querySelector('h1').append(button);
  });
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  assert.equal(await page.evaluate(() => window.firstFrame), false, 'old ask reached the replacement editor');
}

export async function checkStaleCard({ context, call }, chat, site, action) {
  for (const sealed of [false, true]) {
    const page = await chat(context, site, '?layout=2026-12');
    try {
      const editor = page.locator('.composer-dock [contenteditable=true]');
      const text = sealed ? 'Plan a weekend in Lisbon' : 'What should I cook tonight?';
      const card = page.locator('.chat-add');
      async function ask() {
        assert.equal(await editor.textContent(), '');
        await editor.pressSequentially(text);
        if (sealed) await askFrame(page);
        else await page.getByRole('heading', { name: 'Add to your message?', exact: true }).waitFor();
        await card.waitFor({ state: 'visible' });
        assert.equal(await card.evaluate(node => node.classList.contains('private-ask')), sealed);
        assert.equal(await editor.textContent(), text);
      }
      await ask();
      if (action === 'swap') await newChat(page, card);
      else await erase(page, editor, action, text);
      assert.equal(await editor.textContent(), '');
      await card.waitFor({ state: 'detached', timeout: 8000 });
      await delay(350);
      assert.equal(await card.count(), 0, 'stale ask returned');
      assert.ok(!page.frames().some(frame => privateFrameUrl.test(frame.url())), 'old Private frame survived');
      await ask();
      // The Gemini fixture restores unsent text on every visit. Clear the repeat
      // with native input and check that path still retires the fresh ask too.
      await editor.press('Control+a');
      await editor.press('Backspace');
      await card.waitFor({ state: 'detached', timeout: 8000 });
      assert.equal(await editor.textContent(), '');
      assert.equal((await call({ action: 'verify-receipts' })).value.count, 0);
    } finally { await page.close(); }
  }
}
