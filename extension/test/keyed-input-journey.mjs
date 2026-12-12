import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const prompt = 'Plan a weekend in Lisbon';
const mode = (editor, value) => editor.evaluate((node, value) => { node.dataset.fixtureEdit = value; }, value);

export async function checkKeyedInput(openChat, { paste, setMuted } = {}) {
  const results = [];
  async function check(label, edit, { site = 'claude', metadata = false, offers = false, text = prompt } = {}) {
    const page = await openChat(site, '?keyedInputFixture=' + (metadata ? 'metadata' : 'bare'));
    try {
      const editor = page.getByRole('textbox', { name: 'Message' });
      await editor.click();
      await edit(page, editor);
      assert.equal(await editor.innerText(), text, label);
      const add = page.getByRole('button', { name: 'Add', exact: true });
      if (offers) await add.waitFor({ timeout: 5000 });
      else await assert.rejects(add.waitFor({ timeout: 650 }), { name: 'TimeoutError' }, label);
      results.push(label);
    } finally { await page.close(); }
  }

  await check('bare input and native Backspace offer Add', async (page, editor) => {
    await page.keyboard.type('Px');
    await editor.press('Backspace');
    await page.keyboard.type(prompt.slice(1));
  }, { offers: true });
  await check('input with matching metadata offers Add', page => page.keyboard.type(prompt), { metadata: true, offers: true });
  await check('typing over a selected range offers Add', async page => {
    await page.keyboard.type('Xlan a weekend in Lisbon');
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.type('P');
  }, { offers: true });
  await check('a bare input with no beforeinput or keystroke offers no Add', page =>
    page.evaluate(text => window.fixtureKeyedInput(text), prompt));
  await check('a page insertion alone offers no Add', page =>
    page.evaluate(text => window.fixtureKeyedInsert(text), prompt));
  await check('synthetic keyboard events offer no Add', async (page, editor) => {
    await editor.evaluate(node => {
      const options = { bubbles: true, cancelable: true, key: 'P' };
      node.dispatchEvent(new KeyboardEvent('keydown', options));
      node.dispatchEvent(new KeyboardEvent('keypress', options));
      window.fixtureKeyedInsert('P');
    });
    await page.keyboard.type(prompt.slice(1));
  });

  for (const [setting, label, key, written] of [
    ['bare-only', 'bare input without a matched beforeinput after keypress', 'P', 1],
    ['mismatch', 'beforeinput with a different letter', 'x', 1],
    ['long-before', 'beforeinput with multi-character data', 'P', 1],
    ['long-input', 'input with multi-character data', 'P', 1],
    ['extra-text', 'extra DOM text after input', 'P', 4],
    ['late-cancel', 'canceling keypress after dispatch', 'P', 1],
    ['blur', 'input after blur and refocus', 'P', 1],
  ]) {
    await check(label + ' offers no Add', async (page, editor) => {
      await mode(editor, setting);
      await page.keyboard.type(key);
      await mode(editor, '');
      await page.keyboard.type(prompt.slice(written));
    });
  }

  await check('input after pushState offers no Add', async (page, editor) => {
    await page.keyboard.type(prompt.slice(0, -1));
    await mode(editor, 'route');
    await page.keyboard.type(prompt.slice(-1));
  });

  for (const [setting, label, text] of [
    ['route-roundtrip', 'A→B→A after input and before the draft read', prompt],
    ['second-bare', 'a second bare input with another DOM edit before the draft read', prompt + 'n'],
    ['child-input', 'bare input on a child of the composer', prompt],
    ['other-input', 'bare input on a second contenteditable', prompt],
  ]) {
    await check(label + ' offers no Add', async (page, editor) => {
      if (setting === 'other-input') await page.evaluate(() => {
        const other = document.createElement('div');
        other.id = 'other-editor';
        other.contentEditable = 'true';
        document.body.append(other);
      });
      await page.keyboard.type(prompt.slice(0, -1));
      await mode(editor, setting);
      await page.keyboard.type(prompt.slice(-1));
    }, { text });
  }

  for (const [label, interrupt] of [
    ['100 ms', () => delay(120)],
    ['keyup', page => page.keyboard.up('P')],
  ]) {
    await check('input after ' + label + ' offers no Add', async (page, editor) => {
      await mode(editor, 'pending');
      await page.keyboard.down('P');
      await interrupt(page);
      await page.evaluate(() => window.fixtureKeyedInput('P'));
      if (label !== 'keyup') await page.keyboard.up('P');
      await mode(editor, '');
      await page.keyboard.type(prompt.slice(1));
    });
  }

  await check('a second insertion for one key offers no Add', async (page, editor) => {
    await page.keyboard.type('Plan a');
    await mode(editor, 'second');
    await page.keyboard.type(' ');
    await mode(editor, '');
    await page.keyboard.type('weekend in Lisbon');
  }, { text: 'Plan a  weekend in Lisbon' });
  for (const site of ['chatgpt', 'gemini']) {
    await check(site + ' canceled keypress plus synthetic edits offers no Add', async (page, editor) => {
      // Start from a live edit to exercise the typing gate instead of the restored-draft offer.
      await mode(editor, 'native');
      await page.keyboard.type('x');
      await page.keyboard.press('Backspace');
      await mode(editor, '');
      await page.keyboard.type(prompt);
    }, { site, metadata: true });
  }

  if (paste) await check('native paste offers no Add', (page, editor) => paste(page, editor, prompt));
  if (setMuted) {
    await check('input after mute interrupts a pending pair and offers no Add', async (page, editor) => {
      await mode(editor, 'pending');
      await page.keyboard.down('P');
      await setMuted(true);
      try { await page.evaluate(() => window.fixtureKeyedInput('P')); }
      finally {
        await page.keyboard.up('P');
        await setMuted(false);
      }
      await mode(editor, '');
      await page.keyboard.type(prompt.slice(1));
    });
  }

  const page = await openChat('claude', '?keyedInputFixture=bare');
  try {
    await page.getByRole('textbox', { name: 'Message' }).click();
    await page.keyboard.type('My key is ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8');
    await page.getByRole('heading', { name: 'Possible API key', exact: true }).waitFor({ timeout: 5000 });
    results.push('bare input with a synthetic fixture credential gets the draft warning');
  } finally { await page.close(); }
  return results;
}
