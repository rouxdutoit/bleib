// Founder placement contract: one fixed composer band, and actual Return from a centred new chat to a bottom composer.
// Every HTTP page and fact is synthetic. Chrome executes the production extension, not an extracted position helper.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { session } from './chrome-loop5.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame } from './private-ask-helpers.mjs';
import { checkDraftOwnershipReset } from './delayed-route-privacy.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const sites = { chatgpt: 'https://chatgpt.com/', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app' };
const routes = { chatgpt: '/c/first-message', claude: '/chat/first-message', gemini: '/app/first-message' };
const markers = {
  chatgpt: '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>',
  claude: '<button data-testid="user-menu-button" data-account-id="account-a1" data-organization-id="workspace-a1">Profile</button>',
  gemini: '<a href="https://accounts.google.com/SignOutOptions?authuser=0" aria-label="Google Account: Synthetic (synthetic@example.test)">Profile</a>',
};
const wait = async (read, message, timeout = 15000) => {
  const end = Date.now() + timeout;
  do { const value = await read(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)); } while (Date.now() < end);
  throw new Error(message);
};

async function shadowTools(page, context) {
  const cdp = await context.newCDPSession(page);
  const read = async (body, ...values) => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const roots = [];
    const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
    walk(root);
    for (const root of roots) {
      const { object } = await cdp.send('DOM.resolveNode', { nodeId: root.nodeId });
      const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId,
        functionDeclaration: `function(root,...args){if(!root.querySelector('aside.surface'))return;return (${body})(root,...args);}`,
        arguments: [{ objectId: object.objectId }, ...values.map(value => ({ value }))], returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      if (result.value !== undefined) return result.value;
    }
  };
  const click = async selector => {
    const point = await read(`(root,selector)=>{const box=root.querySelector(selector)?.getBoundingClientRect();return box&&[box.x+box.width/2,box.y+box.height/2];}`, selector);
    assert.ok(point, selector);
    await page.mouse.click(...point);
  };
  return { read, click, cdp, ready: () => read('root => Boolean(root.querySelector("aside.surface"))') };
}

const measure = `(root,selector)=>{
  const node=root.querySelector(selector);if(!node)return;
  const editor=document.querySelector('.composer-dock :is([role=textbox],textarea)');
  const composer=editor.closest('form,fieldset,rich-textarea');const box=node.getBoundingClientRect(),frame=composer.getBoundingClientRect();
  const manual=root.querySelector('.composer-no-room');const control=manual?.querySelector('button');
  return {shown:node.checkVisibility({visibilityProperty:true}),box:box.toJSON(),frame:frame.toJSON(),
    gap:frame.top-box.bottom,width:box.width-frame.width,left:box.left-frame.left,
    noRoom:node.closest('.surface')?.hasAttribute('data-no-room'),manual:control&&{shown:!manual.hidden&&!manual.hasAttribute('data-no-room')&&control.checkVisibility({visibilityProperty:true}),label:control.getAttribute('aria-label')},
    editorClear:box.bottom<=frame.top,focused:root.activeElement?.className,
    copies:root.querySelectorAll(selector).length};}`;
const anchored = (value, label) => {
  assert.ok(value?.shown && value.editorClear && !value.noRoom && value.copies === 1, label + ': ' + JSON.stringify(value));
  for (const [key, expected] of [['gap', 8], ['width', 0], ['left', 0]]) assert.ok(Math.abs(value[key] - expected) <= .5, label + ' ' + key + ': ' + JSON.stringify(value));
};

async function checkLinkedGreeting(context, locale, output) {
  const task = 'What should I cook tonight?';
  const open = async (width, colorScheme, path = '/') => {
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme });
    await page.goto(new URL(path + '?greeting=linked', sites.chatgpt).href);
    const tools = await shadowTools(page, context);
    const editor = page.getByRole('textbox', { name: 'Message', exact: true });
    await editor.focus();
    await wait(tools.ready, 'linked greeting fixture ready');
    return { page, editor, tools };
  };
  const placement = async ({ page, editor, tools }, control) => {
    await editor.pressSequentially(task);
    const ask = await wait(() => tools.read(measure, '.chat-suggestion:not([data-refreshing])'), 'linked greeting Add ask');
    const box = await page.locator(control).boundingBox();
    assert.ok(box && box.width && box.height && box.y < ask.box.bottom && box.y + box.height > ask.box.top &&
      box.x < ask.box.right && box.x + box.width > ask.box.left, 'fixture control missed the Add band');
    assert.equal(await editor.innerText(), task);
    return ask;
  };
  const matches = [];
  for (const theme of ['light', 'dark']) for (const width of [360, 390, 1280, 1440]) {
    const fixture = await open(width, theme);
    const key = `chatgpt-${locale}-${theme}-${width}-linked-greeting`;
    const ask = await placement(fixture, 'h1.greeting a');
    if (locale === 'en-US' && theme === 'light' && [360, 1280].includes(width)) {
      await fixture.page.screenshot({ path: resolve(output, key + '.png') });
    }
    matches.push({ key, ask });
    await fixture.page.close();
  }
  for (const { key, ask } of matches) anchored(ask, key);

  const settingsLink = '<a href="/settings/fixture-name">Demo</a>';
  for (const [name, markup, path] of [
    ['provider-button', `<h1 class="greeting">${settingsLink} <button type="button">Action</button></h1>`],
    ['outside-heading', `<p class="greeting">${settingsLink}</p>`],
    ['in-toolbar', `<div role="toolbar"><h1 class="greeting">${settingsLink}</h1></div>`],
    ['opens-popup', '<h1 class="greeting"><a href="/settings/fixture-name" aria-haspopup="menu">Demo</a></h1>'],
    ['button-role', '<h1 class="greeting"><a href="/settings/fixture-name" role="button">Demo</a></h1>'],
    ['other-path', '<h1 class="greeting"><a href="/help">Demo</a></h1>'],
    ['other-origin', '<h1 class="greeting"><a href="https://example.test/settings/fixture-name">Demo</a></h1>'],
    ['existing-chat', `<h1 class="greeting">${settingsLink}</h1>`, '/c/fixture-chat'],
  ]) {
    const fixture = await open(1280, 'light', path);
    await fixture.page.locator('h1.greeting').evaluate((heading, html) => { heading.outerHTML = html; }, markup);
    const ask = await placement(fixture, name === 'provider-button' ? '.greeting button' : '.greeting a');
    assert.ok(ask.noRoom && !ask.shown, name + ': ' + JSON.stringify(ask));
    matches.push({ key: `chatgpt-${locale}-${name}`, ask });
    await fixture.page.close();
  }
  console.log(`ChatGPT ${locale}: linked greeting stays behind Add, overlapping provider controls still block it`);
  return matches;
}

export async function checkComposerPlacement(dist = resolve(dir, 'dist/chrome')) {
  const mode=process.env.BLEIB_PLACEMENT_MODE??'all';
  assert.ok(['all','fast','edges','help','delayed','compact','greeting'].includes(mode));
  const output = resolve(process.env.BLEIB_ARTIFACTS ?? '/tmp/bleib-clickthrough-2026-12-01', 'composer-placement');
  await mkdir(output, { recursive: true });
  const results = [];
  try {
    for (const locale of process.env.BLEIB_PLACEMENT_SMOKE ? ['en-US'] : ['en-US', 'de-DE']) {
      const s = await session(dist, { locale });
      try {
        await giveChatAccess(s.owner);
        for (const [body, kind, category, sensitive] of [['I like spicy food.', 'preferences', 'food', false], ['I have asthma.', 'health', undefined, true]]) {
          assert.equal((await s.call({ action: 'new-memory', body, kind, ...(category && { category }), sensitive })).state, 'owner_ok');
        }
        await s.context.route(/^https?:\/\//u, route => {
          const url = new URL(route.request().url());
          const site = Object.keys(sites).find(site => new URL(sites[site]).hostname === url.hostname);
          if (!site) return route.abort();
          const script = `<script>window.enterSubmissions=[];document.addEventListener('keydown',event=>{
            const editor=event.target;if(event.key!=='Enter'||event.shiftKey||!event.isTrusted||!editor.matches('[role=textbox],textarea'))return;
            event.preventDefault();window.enterSubmissions.push({trusted:event.isTrusted,text:editor.value??editor.innerText,from:location.pathname});
            if(window.failSubmission)return;
            if(editor instanceof HTMLTextAreaElement)editor.value='';else editor.replaceChildren();
            editor.dispatchEvent(new InputEvent('input',{bubbles:true}));
            document.querySelectorAll('.greeting,.greeting-note').forEach(node=>node.remove());
            document.querySelector('.composer-dock').classList.remove('centred');
            if(window.enterSubmissions.length===1){
              const acknowledge=()=>{
                const variant=${JSON.stringify(url.searchParams.get('ackVariant'))};
                const addPageText=()=>{const text=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT).nextNode();if(text)text.textContent+=' page-added';};
                if(variant==='page-added')addPageText();
                if(variant==='new-editor'){const next=editor.cloneNode(true);editor.replaceWith(next);next.focus();}
                if(variant==='account-change')document.querySelector('a[href^="https://accounts.google.com/SignOutOptions"]').setAttribute('aria-label','Google Account: Other (other@example.test)');
                history.pushState({},'',${JSON.stringify(routes[site])});window.routeAckAt=performance.now();
                if(${url.searchParams.has('ackDelay')})window.dispatchEvent(new PopStateEvent('popstate'));
                if(variant==='after-proof')setTimeout(addPageText,50);
              };
              const delay=${Number(url.searchParams.get('ackDelay')??0)};if(delay)setTimeout(acknowledge,delay);else acknowledge();
            }
          });</script>`;
          const greeting = site === 'chatgpt' && url.searchParams.get('greeting') === 'linked' ? 'linked' : 'centred';
          let html=fixture(new URL(fixturePaths[site].chat + '?greeting=' + greeting, 'http://127.0.0.1:65522'));
          if(site==='chatgpt'&&url.searchParams.has('textarea'))html=html.replace(/<div class="ProseMirror"[^>]*><p><br><\/p><\/div>/u,'<textarea id="prompt-textarea" role="textbox" aria-label="Message"></textarea>');
          return route.fulfill({ contentType: 'text/html', body: html.replace('</main>', markers[site] + '</main>').replace('</body>', script + '</body>') });
        });
        if (mode === 'all' || mode === 'greeting') results.push(...await checkLinkedGreeting(s.context, locale, output));
        if (mode === 'greeting') continue;
        // A person can start the next message before the 200 ms route batch runs. Do not lose their first characters.
        for (const site of ['edges','help','delayed','compact'].includes(mode) ? [] : process.env.BLEIB_PLACEMENT_SMOKE ? ['chatgpt'] : Object.keys(sites)) for (const entry of ['keys','text','added','failed','cancel',...(site==='chatgpt'?['textarea','textarea-failed']:[])].filter(entry=>!process.env.BLEIB_PLACEMENT_CASE||entry===process.env.BLEIB_PLACEMENT_CASE)) {
          const page = await s.context.newPage();
          await page.setViewportSize({width:390,height:800});
          await page.goto(sites[site]+(entry.startsWith('textarea')?'?textarea':''));
          const tools = await shadowTools(page,s.context);
          const editor = page.getByRole('textbox',{name:'Message',exact:true});
          const readDraft=()=>editor.evaluate(node=>node instanceof HTMLTextAreaElement?node.value:node.innerText);
          const added=!['keys','text'].includes(entry);
          const previousReceipts=new Set(added?(await s.call({action:'receipts',offset:0})).value.items.map(item=>item.receipt_id):[]);
          let addedReceipt;
          await editor.focus();
          await wait(tools.ready,site+locale+' content ready');
          if(added) {
            await editor.pressSequentially('What should I cook tonight?');
            await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),site+locale+' first Add ask');
            await tools.click('.chat-suggestion .share-confirm');
            await wait(async()=> (await readDraft()).includes('I like spicy food.'),site+locale+' first Add');
            addedReceipt=await wait(async()=>{
              const items=(await s.call({action:'receipts',offset:0})).value.items;
              return items.find(item=>!previousReceipts.has(item.receipt_id)&&item.browser_site===site&&item.insertion==='unsent');
            },site+locale+' committed draft receipt');
            await editor.focus();
          } else {
            await editor.pressSequentially(locale==='de-DE'?'Ich bevorzuge einen Fensterplatz.':'I prefer window seats.');
            await page.waitForTimeout(300);
          }
          const failed=['failed','textarea-failed','cancel'].includes(entry);
          const submitted=await readDraft();
          if(failed)await page.evaluate(()=>{window.failSubmission=true;});
          await editor.press('Enter');
          if(failed) {
            if(entry==='cancel') {
              await page.waitForTimeout(100);
              await editor.press('ControlOrMeta+a');await editor.press('Backspace');
              assert.equal((await readDraft()).trim(),'');
              await page.waitForTimeout(300);
              const receipt=(await s.call({action:'receipts',offset:0})).value.items.find(item=>item.receipt_id===addedReceipt.receipt_id);
              assert.equal(receipt.insertion,'unsent','trusted clear after failed Enter falsely marked Sent');
              results.push({site,locale,cancelledSubmit:true,receiptState:receipt.insertion});
              console.log(site+'-'+locale+': trusted clear within pending failed-submit watch kept receipt unsent');
              await page.close();continue;
            }
            await page.waitForTimeout(2200);
            const receipt=(await s.call({action:'receipts',offset:0})).value.items.find(item=>item.receipt_id===addedReceipt.receipt_id);
            assert.equal(receipt.insertion,'unsent','a failed nonempty submission marked its receipt sent');
            assert.equal(await readDraft(),submitted,'the failed submission changed the draft');
            // After the bounded failed-submit watch expires, a later clear without another trusted Send is unrelated.
            await editor.evaluate(node=>{
              if(node instanceof HTMLTextAreaElement)node.value='';else node.replaceChildren();
              node.dispatchEvent(new InputEvent('input',{bubbles:true}));
            });
            await page.waitForTimeout(100);
            assert.equal((await s.call({action:'receipts',offset:0})).value.items.find(item=>item.receipt_id===addedReceipt.receipt_id).insertion,'unsent','an expired observer marked a later unrelated clear sent');
            results.push({site,locale,failedSubmit:entry,receiptState:receipt.insertion});
            console.log(site+'-'+locale+': '+entry+' nonempty submission kept its matching receipt unsent');
            await page.close();
            continue;
          }
          const task='What should I cook tonight?';
          if (entry!=='text') await editor.pressSequentially(task,{delay:45});
          else await page.keyboard.insertText(task);
          const fast=await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),site+locale+' fast post-Enter typing lost its ask');
          anchored(fast,site+locale+' fast post-Enter typing');
          assert.equal(await readDraft(),task);
          let receiptState;
          if(added) {
            assert.equal(await tools.read(`root=>Boolean(root.querySelector('.chat-tells > .bleib-card'))`),false,'a stale first-message Added tell survived Send and the route transition');
            const receipt=await wait(async()=>{
              const item=(await s.call({action:'receipts',offset:0})).value.items.find(item=>item.receipt_id===addedReceipt.receipt_id);
              return item?.insertion==='sent'&&item;
            },site+locale+' matching first-Add receipt did not become sent',4000);
            receiptState=receipt.insertion;
          }
          results.push({site,locale,fast,nextEntry:entry,nextKeyDelay:entry!=='text'?45:null,...(receiptState&&{receiptState})});
          console.log(site+'-'+locale+': immediate next message '+(entry==='text'?'via trusted beforeinput without keydown':entry==='added'?'after first Add at45ms/key':entry==='textarea'?'after textarea Add at45ms/key':'at45ms/key')+' after trusted Enter passed');
          await page.close();
        }
        for (const site of mode!=='all' ? [] : process.env.BLEIB_PLACEMENT_SMOKE ? ['chatgpt'] : Object.keys(sites)) for (const theme of process.env.BLEIB_PLACEMENT_SMOKE ? ['light'] : ['light', 'dark']) for (const width of process.env.BLEIB_PLACEMENT_SMOKE ? [360] : [360, 390, 1280]) {
          const key = `${site}-${locale}-${theme}-${width}`;
          const page = await s.context.newPage();
          await page.setViewportSize({ width, height: 800 });
          await page.emulateMedia({ colorScheme: theme });
          await page.goto(sites[site]);
          const tools = await shadowTools(page, s.context);
          const editor = page.getByRole('textbox', { name: 'Message', exact: true });
          const ready=async()=>{await editor.focus();await wait(tools.ready,site+locale+' content ready');};
          await ready();
          const shot = async name => {
            if (locale === 'en-US' && theme === 'light' && width === 1280 || locale === 'de-DE' && theme === 'dark' && width === 360) {
              await page.screenshot({ path: resolve(output, `${key}-${name}.png`) });
            }
          };
          // A real key starts a fresh draft; this first ask is directly over the decorative new-chat greeting.
          await editor.pressSequentially('What should I cook tonight?');
          const initial = await wait(() => tools.read(measure, '.chat-suggestion:not([data-refreshing])'), key + ' initial ask');
          anchored(initial, key + ' centred');
          const firstFrame = initial.frame;
          await shot('centred-ask');
          // Start the send flow in a fresh new-chat document; an explicit Not Now deliberately suppresses that kind.
          await page.reload();
          await ready();
          const fact = locale === 'de-DE' ? 'Ich bevorzuge einen Fensterplatz.' : 'I prefer window seats.';
          await editor.pressSequentially(fact);
          await page.waitForTimeout(300);
          // Unlike the older Return tests, this trusted Enter really moves the composer and changes the chat route.
          await editor.press('Enter');
          await wait(() => page.evaluate(() => window.enterSubmissions.length === 1), key + ' Enter not submitted');
          assert.equal((await page.evaluate(() => window.enterSubmissions[0])).trusted, true);
          await page.waitForURL(new RegExp(routes[site] + '$', 'u'));
          const saved = await wait(() => tools.read(measure, '.chat-tells > .chat-saved'), key + ' notification after Enter');
          anchored(saved, key + ' notification after Enter');
          assert.ok(saved.frame.top > firstFrame.top + 100, key + ': the fixture did not move its composer to the bottom');
          assert.equal(await editor.innerText(), '');
          await shot('after-enter-saved');
          // The extension batches provider DOM/route observation for 200 ms. Wait for that transition, rather than
          // typing a second complete message into the same frame as the fixture's synchronous history update.
          await page.waitForTimeout(300);
          // The existing keyboard route reaches and dismisses the resulting notification, with focus back in the editor.
          await editor.press('Alt+Shift+ArrowDown');
          await page.keyboard.press('Escape');
          // An already-saved tell may offer only its fact-preview button; Escape closes that innermost hint first.
          if (await tools.read(measure,'.chat-tells > .chat-saved')) await page.keyboard.press('Escape');
          await wait(async () => !(await tools.read(measure, '.chat-tells > .chat-saved')), key + ' notification failed to dismiss');
          await editor.pressSequentially('What should I cook tonight?');
          const next = await wait(() => tools.read(measure, '.chat-suggestion:not([data-refreshing])'), key + ' next ask').catch(async error => {
            console.log('Next ask failure', await page.evaluate(() => ({href:location.href,text:document.querySelector('[role=textbox]').innerText,events:window.enterSubmissions})),
              await tools.read(`root=>({surfaces:[...root.querySelectorAll('aside.surface')].map(node=>node.innerText),description:[...root.querySelectorAll('[role=status]')].map(node=>node.textContent)})`));
            await page.screenshot({path:resolve(output,key+'-failure.png')});
            throw error;
          });
          anchored(next, key + ' bottom ask');
          await editor.press('Alt+Shift+ArrowDown');
          assert.match(await tools.read(`root=>root.activeElement?.className??''`), /share-confirm/u);
          await page.keyboard.press('Enter');
          const added = await wait(() => tools.read(measure, '.chat-tells > .bleib-card'), key + ' Added');
          anchored(added, key + ' Added');
          assert.match(await editor.innerText(), /I like spicy food\./u);
          assert.equal(await tools.read(`root=>root.querySelectorAll('.receipt-popover').length`),0,'Added still exposes a receipt action');
          const storedReceipt=(await s.call({action:'receipts',offset:0})).value.items[0];
          assert.equal(storedReceipt.insertion,'unsent');
          assert.match(storedReceipt.content,/I like spicy food\./u);
          await shot('bottom-added');
          await editor.focus();
          await editor.press('Enter');
          await wait(() => page.evaluate(() => window.enterSubmissions.length === 2), key + ' second Enter');
          await wait(async () => !(await tools.read(measure, '.chat-tells > .bleib-card')), key + ' stale Added tell after Send');
          // At each provider/locale's desktop light case, exercise the sealed ask on the transitioned composer too.
          if (width === 1280 && theme === 'light') {
            await editor.pressSequentially('Plan a hike for this weekend.');
            await askFrame(page);
            const privateAsk = await wait(() => tools.read(measure, '.private-ask'), key + ' Private ask');
            anchored(privateAsk, key + ' Private ask');
            assert.equal(await page.locator('iframe.private-ask-frame').count(), 0, 'closed-root frame leaked into page selectors');
            await shot('bottom-private');
            results.push({ key, privateAsk });
          }
          results.push({ key, initial, saved, next, added, receipt: storedReceipt, trustedEnter: true });
          console.log(key + ': centred ask, trusted Enter → bottom notification, keyboard Add, receipt and Send cleanup passed');
          await page.close();
        }
        for (const site of ['fast','help','delayed','compact'].includes(mode) ? [] : process.env.BLEIB_PLACEMENT_SMOKE ? ['chatgpt'] : Object.keys(sites)) {
          const page = await s.context.newPage();
          await page.setViewportSize({ width: 1280, height: 800 });
          await page.goto(sites[site]);
          const tools = await shadowTools(page, s.context);
          const editor = page.getByRole('textbox', { name: 'Message', exact: true });
          const ready=async()=>{await editor.focus();await wait(tools.ready,site+locale+' content ready');};
          await ready();
          // A historical action can scroll behind the temporary card; it must not suppress the new suggestion.
          await editor.evaluate(editor=>{
            const frame=editor.closest('form,fieldset,rich-textarea').getBoundingClientRect();
            const history=document.createElement('section');
            history.style.cssText=`position:fixed;left:${frame.left}px;top:${frame.top-180}px;width:${frame.width}px;height:172px;overflow:auto`;
            const filler=document.createElement('div');filler.style.height='600px';
            const copy=document.createElement('button');copy.textContent='Copy previous answer';
            copy.style.cssText='position:absolute;left:50%;top:100px;height:24px;width:120px';
            history.append(copy,filler);document.body.append(history);
          });
          await editor.pressSequentially('What should I cook tonight?');
          const historical=await wait(()=>tools.read(measure,'.chat-suggestion'),site+locale+' historical message action');
          anchored(historical,site+locale+' historical message action');
          await page.reload();
          await ready();
          // A real provider control occupies the candidate card band, but leaves room for the smaller explicit key.
          await editor.evaluate(editor => {
            const frame = editor.closest('form,fieldset,rich-textarea').getBoundingClientRect();
            const control = document.createElement('button');
            control.textContent = 'Provider action';
            control.style.cssText = `position:fixed;left:${frame.left + frame.width / 2}px;top:${frame.top - 80}px;height:24px;width:120px`;
            // A scrollable app shell can contain both the composer and its persistent controls. It is not history.
            const app=editor.closest('main');app.style.height='800px';app.style.overflowY='auto';
            const filler=document.createElement('div');filler.style.height='1600px';app.append(filler,control);
          });
          await editor.pressSequentially('What should I cook tonight?');
          const collision = await wait(async () => {
            const value = await tools.read(measure, '.chat-suggestion');
            return value?.noRoom && !value.shown && value.manual?.shown && value;
          }, site + locale + ' control collision did not offer Open bleib');
          const before = await editor.innerText();
          await editor.press('Tab');
          assert.equal(await editor.innerText(), before, 'Tab added an unseen preview over a provider control');
          await editor.focus();
          await editor.press('Alt+Shift+ArrowDown');
          assert.match(await tools.read(`root=>root.activeElement?.className??''`), /composer-use/u);
          await page.screenshot({path:resolve(output,`${site}-${locale}-control-collision.png`)});
          await page.keyboard.press('Enter');
          await wait(() => s.owner.evaluate(() => document.visibilityState === 'visible'), 'Open bleib did not open the owner');
          await page.reload();
          await page.bringToFront();
          await ready();
          const zoom = async factor => s.owner.evaluate(async ({href,factor}) => {
            const tab = (await chrome.tabs.query({})).find(tab => tab.url === href);
            await chrome.tabs.setZoom(tab.id,factor);
            return chrome.tabs.getZoom(tab.id);
          }, {href:page.url(),factor});
          assert.equal(await zoom(2),2);
          await editor.pressSequentially('What should I cook tonight?');
          const zoomed = await wait(() => tools.read(measure,'.chat-suggestion'),site+locale+' zoomed ask');
          anchored(zoomed,site+locale+' 200% browser zoom');
          await page.screenshot({path:resolve(output,`${site}-${locale}-zoom-200.png`)});
          assert.ok(await page.evaluate(()=>innerWidth<=640),'browser zoom did not change the CSS viewport');
          await zoom(1);
          await page.setViewportSize({width:1280,height:260});
          await page.locator('.composer-dock').evaluate(node=>node.classList.remove('centred'));
          // Grow the existing composer to five line-heights without changing the user-authored draft or its provenance.
          await editor.evaluate(node=>{node.style.minHeight='calc(5lh + 8px)';});
          const multiline=await editor.innerText();
          const small = await wait(async()=>{
            const value=await tools.read(measure,'.chat-suggestion');
            return value?.noRoom&&!value.shown&&value.manual?.shown&&value;
          },site+locale+' five-line small-height fallback').catch(async error=>{
            console.log('Small fixture state',await tools.read(measure,'.chat-suggestion'),await page.evaluate(()=>({inner:document.querySelector('[role=textbox]').innerText,html:document.querySelector('[role=textbox]').innerHTML,viewport:[innerWidth,innerHeight],frame:document.querySelector('.composer-dock :is(form,fieldset,rich-textarea)').getBoundingClientRect().toJSON()})));
            throw error;
          });
          await editor.press('Tab');
          assert.equal(await editor.innerText(),multiline,'Tab added a hidden multiline preview');
          await page.screenshot({path:resolve(output,`${site}-${locale}-five-line-no-room.png`)});
          results.push({site,locale,historical,collision,zoomed,small,browserZoom:2});
          console.log(site+'-'+locale+': historical action ignored, interactive collision, keyboard manual route, real200% browser zoom and five-line no-room passed');
          await page.close();
        }
        if (mode==='all'||mode==='help') {
          const first='https://support.google.com/gemini/answer/13275745?p=temp_chats#temp_chats';
          const second='https://support.google.com/gemini/answer/13666746';
          const cases=[
            ['temporary-intro',`<a role="link" target="_blank" href="${first}">Temporary chats</a> · <a target="_blank" href="${second}">recent chats</a>`,true],
            ['persistent-control','<button type="button">Manage chat</button>',false],
            ['internal-navigation','<a href="/app">Open recent chats</a>',false],
            ['other-external','<a target="_blank" href="https://example.test/help">Other information</a>',false],
            ['other-help-document','<a target="_blank" href="https://support.google.com/gemini/answer/999999">Other help</a>',false],
            ['same-tab-help',`<a href="${first}">Temporary chats</a>`,false],
            ['help-in-navigation',`<nav><p><a target="_blank" href="${first}">Temporary chats</a></p></nav>`,false],
            ['help-with-button-role',`<a target="_blank" role="button" href="${first}">Temporary chats</a>`,false],
          ];
          for(const [name,markup,allowed] of cases)for(const width of allowed?[360,1280]:[1280]) {
            const page=await s.context.newPage();
            await page.setViewportSize({width,height:800});
            await page.goto(sites.gemini);
            const tools=await shadowTools(page,s.context);
            const editor=page.getByRole('textbox',{name:'Message',exact:true});
            await editor.focus();
            await wait(tools.ready,locale+' help fixture ready');
            await editor.evaluate((editor,markup)=>{
              const frame=editor.closest('form,fieldset,rich-textarea').getBoundingClientRect();
              const paragraph=document.createElement('p');
              paragraph.style.cssText=`position:fixed;left:${frame.left}px;top:${frame.top-72}px;width:${frame.width}px;margin:0;line-height:24px`;
              paragraph.innerHTML=markup;
              paragraph.querySelectorAll('p').forEach(node=>{node.style.margin='0';});
              editor.closest('main').append(paragraph);
            },markup);
            await editor.pressSequentially('What should I cook tonight?');
            const value=await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),locale+name+' help ask');
            if(allowed)anchored(value,locale+name+width);
            else assert.ok(value.noRoom&&!value.shown&&value.manual?.shown,locale+name+': '+JSON.stringify(value));
            if(allowed||locale==='en-US'&&name==='persistent-control')await page.screenshot({path:resolve(output,`gemini-${locale}-${name}-${width}.png`)});
            assert.equal(await editor.innerText(),'What should I cook tonight?');
            results.push({locale,name,width,allowed,helpPlacement:value});
            console.log('gemini-'+locale+'-'+name+'-'+width+': '+(allowed?'official intro help stays behind attached ask':'control collision retains Open bleib'));
            await page.close();
          }
        }
        if(mode==='all'||mode==='delayed') {
          await checkDraftOwnershipReset(s.context);
          {
            const page=await s.context.newPage();await page.goto(sites.gemini);
            const tools=await shadowTools(page,s.context);
            const editor=page.getByRole('textbox',{name:'Message',exact:true});
            await editor.focus();await wait(tools.ready,locale+' retype ready');
            const task='What should I cook tonight?';
            await editor.pressSequentially(task);await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),locale+' first retype ask');
            await editor.evaluate(node=>node.addEventListener('beforeinput',event=>{
              if(event.inputType!=='deleteContentBackward')return;
              event.preventDefault();node.replaceChildren();window.omittedDelete={trusted:event.isTrusted,type:event.inputType};
            },{once:true}));
            await editor.press('ControlOrMeta+a');await editor.press('Backspace');
            assert.deepEqual(await page.evaluate(()=>window.omittedDelete),{trusted:true,type:'deleteContentBackward'});
            assert.equal(await editor.innerText(),'');
            await editor.pressSequentially(task);
            const ask=await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),locale+' same task after omitted delete input got no ask');
            assert.equal(await editor.innerText(),task);assert.ok(ask.shown);
            results.push({locale,sameTaskRetype:true,draft:task});
            console.log('gemini-'+locale+': omitted-delete-input clear/retype same exact task passed');await page.close();
          }
          const cases=[...['keys','text'].flatMap(entry=>[0,500].map(delay=>({entry,delay,variant:''}))),
            ...['page-added','after-proof','new-editor','account-change'].map(variant=>({entry:'text',delay:500,variant}))];
          for(const {entry,delay,variant} of cases) {
            const page=await s.context.newPage();
            await page.setViewportSize({width:390,height:800});
            await page.goto(sites.gemini+`?ackDelay=${delay}&ackVariant=${variant}`);
            const tools=await shadowTools(page,s.context);
            const editor=page.getByRole('textbox',{name:'Message',exact:true});
            await editor.focus();
            await wait(tools.ready,locale+' delayed ready');
            const previous=new Set((await s.call({action:'receipts',offset:0})).value.items.map(item=>item.receipt_id));
            await editor.pressSequentially('What should I cook tonight?');
            await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),locale+' delayed first ask');
            await tools.click('.chat-suggestion .share-confirm');
            const inserted=await wait(async()=> (await s.call({action:'receipts',offset:0})).value.items.find(item=>!previous.has(item.receipt_id)&&item.insertion==='unsent'),locale+' delayed receipt');
            await editor.focus();await editor.press('Enter');
            const task='What should I cook tonight?';
            if(entry==='keys')await editor.pressSequentially(task,{delay:45});else await page.keyboard.insertText(task);
            await wait(()=>page.evaluate(()=>Boolean(window.routeAckAt)),locale+' delayed route ack');
            await page.waitForTimeout(600);
            const actual=await editor.innerText();
            const receipt=(await s.call({action:'receipts',offset:0})).value.items.find(item=>item.receipt_id===inserted.receipt_id);
            assert.equal(receipt.insertion,'sent','delayed route lost Sent');
            if(variant==='page-added'||variant==='after-proof'){
              assert.ok(actual.includes(' page-added'),'page-write fixture did not add its text');
              assert.equal(actual.replace(' page-added',''),task);
            }
            else assert.equal(actual,task);
            const ask=await tools.read(measure,'.chat-suggestion:not([data-refreshing])');
            if(!variant)anchored(ask,locale+entry+delay+' delayed own draft');
            else assert.ok(!ask?.shown,locale+variant+' promoted an untrusted/replaced/account-changed draft');
            results.push({locale,entry,delay,variant,delayedRoute:true,draft:actual,receiptState:receipt.insertion,ask:ask??null});
            console.log('gemini-'+locale+'-ack'+delay+'-'+entry+'-'+(variant||'owned')+': '+(!variant?'ask + exact draft + Sent':'untrusted/replaced scope refused'));
            await page.close();
          }
        }
        if(mode==='all'||mode==='compact')for(const side of ['right','left']) {
          const page=await s.context.newPage();await page.setViewportSize({width:1280,height:800});
          await page.goto(sites.claude);const tools=await shadowTools(page,s.context);
          const editor=page.getByRole('textbox',{name:'Message',exact:true});
          await editor.focus();await wait(tools.ready,locale+' compact ready');
          await editor.evaluate((editor,side)=>{
            const frame=editor.closest('fieldset').getBoundingClientRect();const button=document.createElement('button');
            button.textContent='X';button.setAttribute('aria-label','Provider control');
            button.style.cssText=`position:fixed;left:${side==='right'?frame.right-38:frame.left}px;top:${frame.top-46}px;width:28px;height:28px`;
            document.body.append(button);
          },side);
          await editor.pressSequentially('What should I cook tonight?');
          const value=await wait(()=>tools.read(measure,'.chat-suggestion:not([data-refreshing])'),locale+' compact full ask');
          assert.ok(value.noRoom&&!value.shown,'full-width card covered the provider control');
          assert.equal(Math.round(value.width),0,'full card stopped matching composer width');
          assert.equal(value.manual?.shown,side==='right',side+' provider control used the wrong compact collision width');
          const key=await tools.read(`root=>root.querySelector('.composer-no-room button')?.getBoundingClientRect().toJSON()`);
          assert.ok(Math.abs(key.left-value.frame.left)<.5&&key.width<value.frame.width,'fallback key lost its compact left alignment');
          await page.screenshot({path:resolve(output,`claude-${locale}-compact-${side}-control.png`)});
          results.push({locale,compactCollision:side,fullCard:value,key});
          console.log('claude-'+locale+'-compact-'+side+': full card hidden; compact key '+(side==='right'?'visible and clear':'blocked by real overlap'));
          await page.close();
        }
      } finally { await s.close(); }
    }
  } finally { await writeFile(resolve(output, 'results.json'), JSON.stringify(results, null, 2)); }
  console.log(`Composer placement: ${results.filter(item=>item.trustedEnter).length} provider/locale/theme/width transitions, ${results.filter(item=>item.fast).length} immediate-entry cases, ${results.filter(item=>item.failedSubmit).length} failed-submit checks, ${results.filter(item=>item.privateAsk).length} sealed asks, ${results.filter(item=>item.small).length} collision/zoom/multiline sets and ${results.filter(item=>item.helpPlacement).length} intro-help cases, ${results.filter(item=>item.delayedRoute).length} delayed-route cases, ${results.filter(item=>item.sameTaskRetype).length} same-task retypes and ${results.filter(item=>item.cancelledSubmit).length} trusted Cancels and ${results.filter(item=>item.compactCollision).length} compact collision cases passed.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await checkComposerPlacement();
