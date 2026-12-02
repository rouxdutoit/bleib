// Focused ownership-reset contract for carried route acknowledgments; all text is a published synthetic AWS example.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

export async function checkDraftOwnershipReset(context) {
  const dir=fileURLToPath(new URL('..',import.meta.url));
  const {outputFiles}=await build({stdin:{resolveDir:dir,contents:`
    import {draftCheck} from './src/draft-check-view';
    const editor=document.querySelector('[contenteditable]');
    const notice=document.querySelector('aside');
    const controller=new AbortController();
    const guard=draftCheck(controller.signal,'en',node=>notice.replaceChildren(node),node=>node.remove(),()=>location.href,
      async()=>({state:'ready',value:{salt:'synthetic-salt',digests:[]}}));
    editor.addEventListener('beforeinput',event=>guard.beforeInput(editor,event,editor.innerText));
    editor.addEventListener('input',event=>guard.input(editor,event));
    window.ownershipFixture={guard,controller};
  `},bundle:true,write:false,format:'iife',define:{FIXTURE_ORIGIN:'""',FIREFOX:'false'}});
  const page=await context.newPage();
  try {
    await page.route('https://ownership-reset.example/**',route=>route.fulfill({contentType:'text/html',body:
      '<!doctype html><html lang="en"><title>Ownership reset</title><body><div contenteditable="true" role="textbox" aria-label="Draft" style="min-height:40px"></div><aside></aside></body></html>'}));
    await page.goto('https://ownership-reset.example/');
    await page.addScriptTag({content:outputFiles[0].text});
    const editor=page.getByRole('textbox',{name:'Draft'});
    const inspect=()=>page.evaluate(async()=>{
      await window.ownershipFixture.guard.check(document.querySelector('[contenteditable]'),()=>true);
      return Boolean(document.querySelector('.draft-warning'));
    });
    const type=async()=>{await editor.focus();await editor.press('ControlOrMeta+a');await editor.press('Backspace');await editor.pressSequentially('AKIAIOSFODNN7EXAMPLE');};
    await type();
    assert.equal(await inspect(),true,'trusted text did not establish owned secret spans');
    await page.evaluate(()=>window.ownershipFixture.guard.reset(true));
    assert.equal(await page.locator('.draft-warning').count(),0,'carried reset retained stale warning UI');
    assert.equal(await inspect(),true,'carried reset erased already-owned spans');
    await page.evaluate(()=>window.ownershipFixture.guard.reset());
    assert.equal(await inspect(),false,'default reset preserved ownership');
    await page.evaluate(()=>window.ownershipFixture.guard.reset(true));
    assert.equal(await inspect(),false,'keepOwned created ownership after it was cleared');
    await type();assert.equal(await inspect(),true);
    await page.evaluate(()=>window.ownershipFixture.guard.reset(new Event('abort')));
    assert.equal(await inspect(),false,'a truthy Event argument preserved ownership');
    await type();assert.equal(await inspect(),true);
    await page.evaluate(()=>window.ownershipFixture.controller.abort());
    assert.equal(await page.locator('.draft-warning').count(),0,'abort retained warning UI');
    console.log('Privacy reset: owned-only carry, transient cleanup, default clear, no ownership recreation, Event/default and abort clear passed');
  } finally {await page.close();}
}
