// Gemini's observed 1 December 2026 composer has no rich-textarea: main > form contains the one editable Ask Gemini
// textbox. Keep the older layouts, and keep the canary closed for ambiguous, hidden-only and unrelated fields.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { brandedChrome } from './chrome-session.mjs';
import { session } from './chrome-loop5.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { geminiModelScript } from './gemini-model-fixture.mjs';
import { askFrame, pressShare } from './private-ask-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const current = '<div id="current" role="textbox" contenteditable="true" aria-label="Ask Gemini"><p><br></p></div>';
const account = '<a aria-label="Google Account: Mika (mika@example.test)">Account</a>';

async function waitFor(read, message) {
  const end = Date.now() + 15_000;
  do {
    const value = await read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < end);
  throw new Error(message);
}

export async function checkGeminiComposer(dist = resolve(dir, 'dist/chrome')) {
  const { outputFiles } = await build({ entryPoints: [resolve(dir, 'src/providers.ts')], bundle: true, write: false,
    format: 'iife', globalName: 'bleibProviders', define: { FIXTURE_ORIGIN: '""', FIREFOX: 'false' } });
  const insertion = await build({ entryPoints: [resolve(dir, 'src/insert.ts')], bundle: true, write: false,
    format: 'iife', globalName: 'bleibInsert' });
  const browser = await brandedChrome();
  const cases = [
    ['current form', `<main><form>${current}</form></main>`, '/app', 'current'],
    ['old role', '<main><rich-textarea><div id="old" role="textbox" contenteditable="true"><br></div></rich-textarea></main>', '/app', 'old'],
    ['old editor class', '<main><rich-textarea><div id="old" class="ql-editor" contenteditable="true"><br></div></rich-textarea></main>', '/app', 'old'],
    ['two current editors', `<main><form>${current}${current.replace('id="current"', 'id="other"')}</form></main>`, '/app', null],
    ['two old editors', '<main><rich-textarea><div role="textbox" contenteditable="true"><br></div><div role="textbox" contenteditable="true"><br></div></rich-textarea></main>', '/app', null],
    ...['hidden', 'aria-hidden="true"', 'inert', 'style="display:none"', 'style="visibility:hidden"'].map(hidden =>
      ['hidden extra ' + hidden, `<main><form>${current}<section ${hidden}>${current.replace('id="current"', 'id="hidden"')}</section></form></main>`, '/app/chat-id', 'current']),
    ['wrong route', `<main><form>${current}</form></main>`, '/settings', null],
    ['unlabelled', `<main><form>${current.replace(' aria-label="Ask Gemini"', '')}</form></main>`, '/app', null],
    ['outside form', `<main>${current}</main>`, '/app', null],
    ['outside main', `<form>${current}</form>`, '/app', null],
    ['not editable', `<main><form>${current.replace('contenteditable="true"', 'contenteditable="false"')}</form></main>`, '/app', null],
  ];
  try {
    await browser.context.route(/^https?:\/\//u, route => route.abort());
    const page = await browser.context.newPage();
    await page.setContent('<!doctype html><style>[contenteditable]{min-height:24px;width:452px}form{width:660px;min-height:64px}</style>');
    await page.addScriptTag({ content: outputFiles[0].text });
    for (const [name, html, path, expected] of cases) {
      const state = await page.evaluate(({ html, path, account }) => {
        document.body.innerHTML = html + account + account;
        const found = bleibProviders.surface(bleibProviders.destination('https://gemini.google.com' + path));
        return { state: found.state, editor: found.editor?.id ?? null, signedIn: bleibProviders.signedIn('gemini') };
      }, { html, path, account });
      assert.deepEqual(state, { state: expected ? 'chat' : 'paused', editor: expected, signedIn: true }, name);
    }
    const absent = await page.evaluate(html => {
      document.body.innerHTML = html;
      return { signedIn: bleibProviders.signedIn('gemini'), wrongOrigin: bleibProviders.surface(bleibProviders.destination('https://example.test/app')).state };
    }, `<main><form>${current}</form></main>`);
    assert.deepEqual(absent, { signedIn: false, wrongOrigin: 'paused' });
    await page.setContent('<main><form>' + current.replace('id="current"', 'id="current" data-lexical-editor="true"') + '</form></main>');
    await page.addScriptTag({ content: insertion.outputFiles[0].text });
    const serialization = await page.evaluate(async () => {
      const e=document.querySelector('#current');
      e.innerHTML='<p><span>  Keep  spaces  </span></p><p><br></p><p><span>second\nliteral</span><br><span>tail </span></p>';
      const exact=bleibInsert.draft(e);
      e.innerHTML='<p><br></p><p><br></p>';
      const blank={text:bleibInsert.draft(e),empty:bleibInsert.emptyDraft(e)};
      e.innerHTML='<p><strong>unknown rich structure</strong></p><p><span>second</span></p>';
      const before=e.innerHTML,raw=e.innerText,unknown=bleibInsert.draft(e);
      const unknownWrite=await bleibInsert.prependDraftSettled(e,raw,'About me: I like spicy food.\n');
      return{exact,blank,unknown,raw,unknownWrite,unchanged:e.innerHTML===before};
    });
    assert.equal(serialization.exact,'  Keep  spaces  \n\nsecond\nliteral\ntail ');
    assert.deepEqual(serialization.blank,{text:'\n',empty:false});
    assert.equal(serialization.unknown,serialization.raw,'an unknown rich structure was normalized');
    assert.equal(serialization.unknownWrite,false,'an unfamiliar rich editor was written before validation');
    assert.equal(serialization.unchanged,true,'a rejected rich editor was partially mutated');
    await page.setContent('<main><form>' + current.replace('id="current"', 'id="current" data-lexical-editor="true"') + '</form></main>' + geminiModelScript());
    await page.addScriptTag({ content: insertion.outputFiles[0].text });
    const manual=await page.evaluate(async()=>{
      const e=document.querySelector('#current');const content='About me: I like spicy food.\nPlan dinner\n\n  Keep these spaces  ';
      const inserted=await bleibInsert.prependDraftSettled(e,'',content);
      const exact=bleibInsert.draft(e);
      const pastes=window.geminiPastes;
      e.lastElementChild.firstElementChild.textContent+=' later user edit';
      const refused=await bleibInsert.undoPrefixSettled(e,content.slice(content.indexOf('\n')+1),content.slice(0,content.indexOf('\n')+1));
      const retained=bleibInsert.draft(e);
      return{inserted,exact,content,refused,retained,pastes};
    });
    assert.equal(manual.inserted,manual.content,'empty-composer manual/approval insertion failed');
    assert.equal(manual.exact,manual.content,'manual insertion changed multiline text, blank lines or spaces');
    assert.equal(manual.refused,false,'Undo overwrote a later user edit');
    assert.equal(manual.retained,manual.content+' later user edit');
    assert.deepEqual(manual.pastes,[{plain:manual.content,types:['text/plain'],selection:{start:0,end:0}}]);
    await page.setContent('<main><form>' + current.replace('id="current"', 'id="current" data-lexical-editor="true"') + '</form></main>' + geminiModelScript());
    await page.addScriptTag({ content: insertion.outputFiles[0].text });
    const revoked=await page.evaluate(async()=>{let allowed=true;setTimeout(()=>{allowed=false;},0);const e=document.querySelector('#current');
      return{result:await bleibInsert.prependDraftSettled(e,'','About me: I like spicy food.\n',document,()=>allowed),text:bleibInsert.draft(e),pastes:window.geminiPastes.length};});
    assert.deepEqual(revoked,{result:false,text:'',pastes:0},'an expired authorization changed the editor');
    const changedDuringWait=await page.evaluate(async()=>{const e=document.querySelector('#current');setTimeout(()=>{e.firstElementChild.replaceChildren(Object.assign(document.createElement('span'),{textContent:'Later user edit.'}));},0);
      return{result:await bleibInsert.prependDraftSettled(e,'','About me: I like spicy food.\n'),text:bleibInsert.draft(e),pastes:window.geminiPastes.length};});
    assert.deepEqual(changedDuringWait,{result:false,text:'Later user edit.',pastes:0},'an edit during selection settling was overwritten');
  } finally { await browser.close(); }
  if (process.env.BLEIB_PROVIDER_CANARY_ONLY === '1') return;

  // The actual store content script must leave its canary and offer a detail on the new form shape, then Add exactly
  // once with a committed receipt. Other provider fixtures keep their original structure.
  const s = await session(dist);
  try {
    await s.context.route('https://gemini.google.com/**', route => {
      const extra = new URL(route.request().url()).searchParams.has('extra') ? ' page-added text' : '';
      // The observed Lexical editor handles its first trusted beforeinput without a native input event.
      const handledFirst = geminiModelScript(extra);
      return route.fulfill({ contentType: 'text/html', body:
        fixture(new URL(fixturePaths.gemini.chat, 'http://127.0.0.1:65523'))
          .replace('<rich-textarea>', '<form>').replace('</rich-textarea>', '</form>')
          .replace('aria-label="Message" data-placeholder="Ask Gemini"', 'id="current" data-lexical-editor="true" aria-label="Ask Gemini" data-placeholder="Ask Gemini"')
          .replace('</body>', handledFirst + '</body>') });
    });
    const facts = ['I like spicy food.', 'I usually cook for two.', 'I eat fish once a week, otherwise vegetarian.'];
    for (const fact of facts) assert.equal((await s.call({ action: 'new-memory', body: fact, kind: 'preferences', category: 'food', sensitive: false })).state, 'owner_ok');
    assert.equal((await s.call({ action: 'new-memory', body: 'I had knee surgery last year and avoid running downhill.', kind: 'health', sensitive: true })).state, 'owner_ok');
    assert.equal((await s.call({ action: 'new-memory', body: 'I am training for a half marathon in May.', kind: 'preferences', sensitive: false })).state, 'owner_ok');
    await giveChatAccess(s.owner);
    const before = (await s.call({ action: 'verify-receipts' })).value.count;
    const page = await s.context.newPage();
    await page.goto('https://gemini.google.com/app');
    assert.equal(await page.locator('rich-textarea').count(), 0);
    const editor = page.getByRole('textbox', { name: 'Ask Gemini', exact: true });
    const task = 'What should I cook tonight?';
    await editor.pressSequentially(task);
    assert.deepEqual(await page.evaluate(() => window.geminiFirst), { trusted: true, payloadLength: 1 });
    assert.equal(await page.evaluate(() => window.geminiInputs.includes(1)), false, 'the fixture emitted a first-character input');
    const cdp = await s.context.newCDPSession(page);
    const add = await waitFor(async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.find(node =>
      !node.ignored && node.role?.value === 'button' && node.name?.value === 'Add' &&
      !node.properties?.some(prop => prop.name === 'disabled' && prop.value.value)), 'the Gemini Add preview did not settle');
    assert.equal((await s.call({ action: 'verify-receipts' })).value.count, before, 'a suggestion wrote a receipt before Add');
    const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: add.backendDOMNodeId });
    await page.mouse.click((border[0] + border[4]) / 2, (border[1] + border[5]) / 2);
    await waitFor(async () => { const text=await editor.innerText();return facts.every(fact=>text.includes(fact)); }, 'Add did not write the chosen details into Gemini');
    const inserted = await editor.innerText();
    assert.equal(inserted.endsWith('\n\n' + task), true, 'Add did not preserve the separate original task');
    assert.equal((await s.call({ action: 'verify-receipts' })).value.count, before + 1);
    const buttons = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored && node.role?.value === 'button');
    assert.equal((await buttons()).some(node=>node.name?.value==='View Receipt'),false,'Added still exposes a receipt action');
    const storedReceipt=(await s.call({action:'receipts',offset:0})).value.items[0];
    assert.equal(storedReceipt.insertion,'unsent');
    for(const fact of facts) assert.ok(storedReceipt.content.includes(fact),'the stored receipt omitted an exact fact');
    const undoControls = () => s.owner.evaluate(async href => {
      const tab=(await chrome.tabs.query({})).find(tab=>tab.url===href);
      const [read]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:()=>{
        const root=[...document.querySelectorAll('html>div[popover]')].map(host=>chrome.dom.openOrClosedShadowRoot(host)).find(root=>root?.querySelector('.chat-tells'));
        if(!globalThis.geminiUndoTrace){globalThis.geminiUndoTrace=[];root.addEventListener('click',event=>{const button=event.target.closest?.('button.pill-remove');if(button)geminiUndoTrace.push({label:button.getAttribute('aria-label'),trusted:event.isTrusted});});}
        return{buttons:[...root.querySelectorAll('button.pill-remove')].filter(button=>button.checkVisibility()).map(button=>{const r=button.getBoundingClientRect();return{label:button.getAttribute('aria-label'),x:r.x+r.width/2,y:r.y+r.height/2};}),trace:geminiUndoTrace};
      }});return read.result;
    },page.url());
    const undo=(await undoControls()).buttons;assert.equal(undo.length,3);
    // Two distinct trusted presses before the first model edit settles must both succeed in order.
    await page.evaluate(()=>{window.geminiDelay=80;});
    await page.mouse.click(undo[0].x,undo[0].y);await page.mouse.click(undo[1].x,undo[1].y);
    try { await waitFor(async()=>(await undoControls()).buttons.length===1,'rapid Undo presses did not serialize'); }
    catch(error){console.error(JSON.stringify({draft:await editor.innerText(),pastes:await page.evaluate(()=>window.geminiPastes),controls:await undoControls()}));throw error;}
    const traced=(await undoControls()).trace;assert.deepEqual(traced,[{label:undo[0].label,trusted:true},{label:undo[1].label,trusted:true}]);
    const last=(await undoControls()).buttons[0];await page.mouse.click(last.x,last.y);
    await waitFor(async()=>await editor.innerText()===task,'the final Undo did not restore the original task');
    await page.evaluate(()=>{window.geminiDelay=5;});
    assert.equal(await editor.innerText(),task,'three pill Undos changed the original draft');
    await editor.press('ControlOrMeta+a');await editor.press('Backspace');await editor.pressSequentially('Make me a running plan for a half marathon.');
    // A long Private detail shows as its category; its exact words are in the pill's preview and its remove control's name.
    const privateAsk=await askFrame(page);assert.equal(await privateAsk.locator('.private-notice .pill-remove[aria-label*="knee surgery"]').count(),1,'the ask does not carry the exact Private words');await pressShare(page);
    await waitFor(async()=>/knee surgery/u.test(await editor.innerText()),'Private Share did not commit the exact detail');
    assert.equal((await editor.innerText()).endsWith('\n\nMake me a running plan for a half marathon.'),true);
    assert.equal(await page.evaluate(() => window.events.filter(event => /send$/u.test(event.type)).length), 0, 'the compatibility change pressed Send');
    await page.close();
    const changed = await s.context.newPage();
    await changed.goto('https://gemini.google.com/app?extra=1');
    await changed.getByRole('textbox', { name: 'Ask Gemini', exact: true }).pressSequentially(task);
    await changed.waitForTimeout(1000);
    const changedCdp = await s.context.newCDPSession(changed);
    assert.equal((await changedCdp.send('Accessibility.getFullAXTree')).nodes.some(node =>
      !node.ignored && node.role?.value === 'button' && node.name?.value === 'Add'), false, 'page-added text became a typed draft');
    assert.equal((await s.call({ action: 'verify-receipts' })).value.count, before + 2, 'page-added text wrote a receipt');
    await changedCdp.detach();
    await changed.close();
  } finally { await s.close(); }
  console.log(`Gemini composer: ${cases.length + 1} canary cases; exact logical text, manual multiline, revoked proof, Add/receipt/3 Undo, Private Share, and page-added-text rejection passed.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await checkGeminiComposer();
