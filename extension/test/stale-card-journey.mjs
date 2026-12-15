import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { askFrame, privateFrameUrl } from './private-ask-helpers.mjs';

// The provider can handle beforeinput without issuing input.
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

// In the live editors the provider can also cancel the key itself, so Chrome
// never dispatches either edit event. Observe both at document capture.
async function eraseOnKey(page, editor, card, action, site, text) {
  const key = action === 'key-delete' ? 'Delete' : 'Backspace';
  await editor.evaluate((box, site) => {
    window.edits = [];
    for (const type of ['beforeinput', 'input']) {
      document.addEventListener(type, event => window.edits.push(event.type), true);
    }
    box.addEventListener('keydown', function erase(event) {
      if (!event.isTrusted || !['Delete', 'Backspace'].includes(event.key)) return;
      event.preventDefault();
      window.edits.push(event.key);
      if (event.key === 'Backspace' && box.textContent.length > 1) {
        const node = document.createTreeWalker(box, NodeFilter.SHOW_TEXT).nextNode();
        node.deleteData(node.length - 1, 1);
        getSelection().collapse(node, node.length);
        return;
      }
      box.innerHTML = site === 'chatgpt'
        ? '<p data-empty-paragraph="true" data-placeholder="Ask ChatGPT" class="placeholder"><br class="ProseMirror-trailingBreak"></p>'
        : '<p class="x1ghz6dp"><br></p>';
      getSelection().collapse(box.firstChild, 0);
      box.removeEventListener('keydown', erase);
    });
  }, site);
  if (key === 'Delete') {
    await editor.press('Control+a');
    assert.equal(await page.evaluate(() => getSelection().toString()), text);
  } else {
    const original = await card.elementHandle();
    for (let i = 1; i < text.length; i++) await editor.press(key);
    await delay(350);
    assert.equal(await editor.textContent(), text[0]);
    assert.ok(await original.isVisible(), 'the same card must remain while one character survives');
  }
  await editor.press(key);
  assert.deepEqual(await page.evaluate(() => window.edits), Array(key === 'Delete' ? 1 : text.length).fill(key));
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

export async function checkStaleCard({ context, call }, chat, site, action, variants = [false, true]) {
  for (const sealed of variants) {
    const page = await chat(context, site, '?layout=2026-12');
    try {
      const editor = page.locator('.composer-dock [contenteditable=true]');
      const privatePrompt = action.startsWith('key-') ? 'Anything about my health I should keep in mind for a 10k?' : 'Plan a weekend in Lisbon';
      const text = sealed ? privatePrompt : 'What should I cook tonight?';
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
      else if (action.startsWith('key-')) await eraseOnKey(page, editor, card, action, site, text);
      else await erase(page, editor, action, text);
      assert.equal(await editor.textContent(), '');
      await card.waitFor({ state: 'detached', timeout: 8000 });
      await delay(350);
      assert.equal(await card.count(), 0, 'stale ask returned');
      assert.ok(!page.frames().some(frame => privateFrameUrl.test(frame.url())), 'old Private frame survived');
      if (action === 'key-delete') {
        // A provider restoring the exact words cannot turn them back into a typed request.
        await editor.evaluate((box, text) => { box.firstChild.textContent = text; }, text);
        await delay(350);
        assert.equal(await card.count(), 0, 'a page redraw revived the ask');
        assert.equal(await editor.textContent(), text);
        await editor.evaluate(box => { box.firstChild.replaceChildren(document.createElement('br')); });
      }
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
