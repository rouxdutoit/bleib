import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatPage, session } from './chrome-loop5.mjs';
import { invokeAddDetails } from './chrome-session.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame, pressFrameButton } from './private-ask-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const before = process.argv.includes('--before');
const build = process.env.BLEIB_BUILD ?? resolve(dir, 'dist/chrome');
const output = process.env.BLEIB_ARTIFACTS;
if (!process.env.BLEIB_BUILD && !process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
if (output) await mkdir(output, { recursive: true });

for (const locale of ['en-US', 'de-DE']) {
  const de = locale.startsWith('de');
  const s = await session(build, { locale });
  try {
    const check = async (mode, task, name, privateAsk = false) => {
      await s.owner.evaluate(mode => chrome.storage.local.set({ chatFeedback: mode }), mode);
      const { page, editor, find, cdp } = await chatPage(s.context, 'https://chatgpt.com/?j39=' + name);
      try {
        await editor.pressSequentially(task);
        const frame = privateAsk ? await askFrame(page) : undefined;
        if (!frame) {
          const until = performance.now() + 10_000;
          const title = de ? 'Hinzufügen' : 'Add';
          while (!await find('button', title)) {
            assert.ok(performance.now() < until, 'Missing everyday permission ask');
            await new Promise(resolve => setTimeout(resolve, 50));
          }
        }
        for (const width of [320, 360, 1280, 1440]) {
          await page.setViewportSize({ width, height: 800 });
          for (const colorScheme of ['light', 'dark']) {
            await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
            await page.waitForTimeout(120);
            if (!before) {
              const title = de ? 'Zu deiner Nachricht hinzufügen?' : 'Add to your message?';
              const group = !frame && await find('toolbar', title);
              const quad = group && (await cdp.send('DOM.getBoxModel', { backendNodeId: group.backendDOMNodeId })).model.border;
              const height = frame ? (await (await frame.frameElement()).boundingBox())?.height : quad && quad[5] - quad[1];
              assert.ok(height && height <= 96, `${locale} ${name} ${width} drew ${height}px`);
            }
            if (output && [360, 1280].includes(width)) {
              await page.screenshot({ path: resolve(output, `${name}-${locale}-${colorScheme}-${width}.png`) });
            }
          }
        }
      } finally { await page.close(); }
    };
    // Access to all three AIs comes with the install (FR-B); an AI the person switched off draws nothing on its page.
    if (!before) await s.owner.evaluate(() => chrome.runtime.sendMessage({ action: 'provider-remove', site: 'chatgpt' }));
    if (!before) for (const mode of ['quiet', 'logo', 'full']) {
      await s.owner.evaluate(mode => chrome.storage.local.set({ chatFeedback: mode }), mode);
      const page = await s.context.newPage();
      await page.goto('https://chatgpt.com/?j39=unselected');
      await page.getByRole('textbox').first().pressSequentially('Plan a hike this weekend.');
      // A paused AI keeps its quiet content script (the shortcut still leads to Settings), but draws nothing.
      await page.waitForTimeout(300);
      // The shipped host's shadow root is closed, so CDP pierces it and counts the elements that render a box.
      const cdp = await s.context.newCDPSession(page);
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const html = root.children?.find(node => node.nodeName === 'HTML');
      const hosts = (html?.children ?? []).filter(node => node.nodeName === 'DIV' && node.attributes?.includes('popover'));
      const inside = [];
      const walk = node => { for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) {
        if (child.nodeType === 1) inside.push(child);
        walk(child);
      } };
      for (const host of hosts) for (const shadowRoot of host.shadowRoots ?? []) walk(shadowRoot);
      const drawn = [];
      for (const node of inside) {
        const box = await cdp.send('DOM.getBoxModel', { backendNodeId: node.backendNodeId }).catch(() => undefined);
        if (box && box.model.width > 1 && box.model.height > 1) drawn.push(`${node.nodeName}.${node.attributes?.[node.attributes.indexOf('class') + 1] ?? ''} ${box.model.width}x${box.model.height}`);
      }
      await cdp.detach();
      assert.ok(hosts.length === 0 || inside.length > 0, 'the bleib host was not pierced');
      assert.deepEqual(drawn, [], 'A switched-off AI draws bleib UI on its page');
      await page.close();
    }
    if (!before) await s.owner.evaluate(() => chrome.runtime.sendMessage({ action: 'provider-resume', site: 'chatgpt' }));
    await giveChatAccess(s.owner);
    if (!before) {
      const { page, editor, find, click } = await chatPage(s.context, 'https://chatgpt.com/?j39=empty');
      try {
        await editor.focus();
        const tabs = s.context.pages().length;
        await invokeAddDetails(s.owner, page);
        const search = de ? 'In deinem bleib suchen …' : 'Search Your bleib…';
        await page.waitForTimeout(300);
        assert.equal(s.context.pages().length, tabs, 'an empty picker opened a Fill tab');
        assert.ok(await find('StaticText', de ? 'Nichts passt' : 'Nothing fits'), 'the empty menu has no status');
        assert.ok(await find('menuitem', search), 'the empty menu has no Search');
        if (output) await page.screenshot({ path: resolve(output, `empty-menu-${locale}.png`) });
        await click('menuitem', search);
        await page.waitForTimeout(200);
        assert.ok(await find('dialog', de ? 'In deinem bleib suchen' : 'Search Your bleib'));
      } finally { await page.close(); }
    }
    await s.call({ action: 'new-memory', body: 'I am vegetarian.', kind: 'preferences', sensitive: false });
    await s.call({ action: 'new-memory', body: 'I am training for a 10k run.', kind: 'activities', sensitive: false });
    await s.call({ action: 'new-memory', body: 'I have asthma.', kind: 'health', sensitive: true });
    for (const mode of ['quiet', 'logo', 'full']) {
      await check(mode, 'What should I cook tonight?', 'add-' + mode);
      await check(mode, 'Plan a hike for this weekend.', 'private-' + mode, true);
    }
    if (!before) {
      const say = (en, german) => de ? german : en;
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      const until = async (read, want, label, ms = 10_000) => {
        const end = performance.now() + ms;
        let value;
        do {
          value = await read();
          if (want(value)) return value;
          await delay(100);
        } while (performance.now() < end);
        throw new Error(`${locale} ${label}: ${JSON.stringify(value)}`);
      };
      // The service worker stops as Chrome stops an idle one, and the wallet's in-memory Undo tickets go with it. A mark
      // left in the old worker's globals proves the Undo then ran in a new one: the worker's target (and Playwright's
      // handle) outlives a stop while bleib's pages are open, so neither going away can be waited for.
      const background = () => s.context.serviceWorkers().filter(item => item.url() === s.base + '/background.js').at(-1);
      const stopWorker = async () => {
        const worker = background();
        assert.ok(worker, `${locale} no service worker to stop`);
        await worker.evaluate(() => { globalThis.bleibIdleProbe = true; });
        const cdp = await s.context.newCDPSession(s.owner);
        try {
          await cdp.send('ServiceWorker.enable');
          await cdp.send('ServiceWorker.stopAllWorkers');
        } finally { await cdp.detach(); }
        // Before the popup opens, bleib answers from a new worker, still unlocked from storage.session, as after an idle
        // stop; right after stopAllWorkers the popup alone could meet the old worker mid-stop.
        await until(async () => {
          const status = await Promise.race([s.owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' })),
            delay(3000).then(() => ({ error: 'no answer' }))])
            .catch(error => ({ error: String(error) }));
          const fresh = await Promise.race([background()?.evaluate(() => globalThis.bleibIdleProbe === undefined), delay(2000)])
            .catch(() => false);
          return { unlocked: status?.value?.unlocked, fresh, state: status?.state ?? status?.error };
        }, value => value.unlocked === true && value.fresh === true, 'bleib did not come back unlocked in a new worker', 15_000);
      };
      const restarted = async () => assert.equal(await background().evaluate(() => globalThis.bleibIdleProbe), undefined,
        `${locale} the worker that held the Undo ticket did not stop`);
      const quietShot = async (page, name, check) => {
        if (!output && !check) return;
        for (const width of [360, 1280, 1440]) {
          await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
          for (const colorScheme of ['light', 'dark']) {
            await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            if (check) await check(width);
            if (output) await page.screenshot({ path: resolve(output, `${name}-${locale}-${colorScheme}-${width}.png`) });
          }
        }
      };
      const popupUndo = async (text, restart) => {
        if (restart) await stopWorker();
        const popup = await s.context.newPage();
        try {
          await popup.goto(s.base + '/popup.html');
          const undo = popup.getByRole('button', { name: say('Undo: ', 'Rückgängig: ') + text, exact: true });
          await undo.waitFor({ timeout: 15_000 }).catch(async error => {
            throw new Error(`${locale} no Undo for “${text}” in the popup: ${JSON.stringify(await popup.locator('body').innerText())}`, { cause: error });
          });
          if (output) await popup.screenshot({ path: resolve(output, `recent-${locale}-${text.replace(/\W+/gu, '-')}.png`) });
          await undo.click();
          await undo.waitFor({ state: 'detached' });
          if (restart) await restarted();
          assert.equal(await popup.locator('.recent-chat-saves [role=status]').textContent(), say('Save undone.', 'Speichern rückgängig gemacht.'),
            `${locale} Undo of “${text}” ${restart ? 'after the worker restarted ' : ''}did not take it back`);
        } finally { await popup.close(); }
      };
      const exerciseSave = async (note, sensitive) => {
        const { page, editor, nodes } = await chatPage(s.context, 'https://chatgpt.com/?j39=save');
        try {
          await editor.pressSequentially(note);
          await page.getByRole('button', { name: 'Send', exact: true }).click();
          if (sensitive) {
            const frame = await askFrame(page);
            await frame.locator('.private-share').waitFor();
            await pressFrameButton(page, de ? /^Speichern$/u : /^Save$/u, { settle: 800 });
            await frame.locator('.private-notice').waitFor({ state: 'detached' }).catch(() => undefined);
          }
          await until(() => s.titles(), titles => titles.includes(note), `${note} did not save`);
          if (!sensitive) await quietShot(page, 'ordinary-preference-saved');
          assert.ok(!(await nodes()).some(node => node.role?.value === 'heading' &&
            /Saved\. It’s yours now|Gespeichert\. Jetzt gehört es dir/u.test(node.name?.value ?? '')));
        } finally { await page.close(); }
        // The popup's Undo still takes a save back after Chrome stopped the idle worker (J39 review).
        await popupUndo(note, true);
        assert.ok(!(await s.titles()).includes(note));
      };
      await exerciseSave(say('I love anchovies.', 'Ich liebe Kapern.'), false);
      await exerciseSave(say('I have diabetes.', 'Ich habe Diabetes.'), true);

      // A rule is learnt only from a confirmed Send. Its scoped Undo survives a worker restart.
      {
        const { page, editor, nodes } = await chatPage(s.context, 'https://chatgpt.com/?j39=rule');
        const rule = say('Always keep answers short', 'Immer in einfacher Sprache antworten');
        try {
          await editor.pressSequentially(rule);
          await delay(800);
          assert.ok(!(await s.titles()).includes(rule + '.'), 'typing alone saved a rule');
          assert.ok(!(await nodes()).some(node => /Keep a working rule|Arbeitsregel merken/u.test(node.name?.value ?? '')));
          await quietShot(page, 'working-rule-draft');
          await page.getByRole('button', { name: 'Send', exact: true }).click();
          await until(() => s.titles(), titles => titles.includes(rule + '.'), 'the sent working rule did not save');
        } finally { await page.close(); }
        await popupUndo(rule + '.', true);
        assert.ok(!(await s.titles()).includes(rule + '.'), `${locale} the undone working rule is still kept`);
      }

      // A sent move quietly supersedes the old public home and Undo in bleib brings it back.
      {
        const home = say('I live in Berlin.', 'Ich wohne in Berlin.');
        const replacement = say('I live in Hamburg.', 'Ich wohne in Hamburg.');
        await s.call({ action: 'new-memory', body: home, sensitive: false });
        const { page, editor, find } = await chatPage(s.context, 'https://chatgpt.com/?j39=update');
        try {
          await editor.pressSequentially(say('I just moved to Hamburg.', 'Ich bin gerade nach Hamburg gezogen.'));
          await page.getByRole('button', { name: 'Send', exact: true }).click();
          await until(() => s.titles(), titles => titles.includes(replacement) && !titles.includes(home), 'quiet home update');
          assert.equal(await find('button', say('Update', 'Aktualisieren')), undefined);
          await quietShot(page, 'city-saved');
        } finally { await page.close(); }
        await popupUndo(replacement, true);
        assert.ok((await s.titles()).includes(home), 'Undo did not restore the old home');
      }

      // A script-restored draft stays quiet through focus and reload. The shortcut requests an everyday preview.
      {
        const { page, editor, find } = await chatPage(s.context, 'https://chatgpt.com/?j39=restored');
        try {
          const task = say('Plan a vegetarian dinner.', 'Plane ein vegetarisches Abendessen.');
          await editor.evaluate((node, text) => { node.textContent = text; }, task);
          await editor.focus();
          await delay(850);
          const add = say('Add', 'Hinzufügen');
          assert.equal(await find('button', add), undefined);
          assert.equal(await editor.innerText(), task);
          await quietShot(page, 'restored-draft');
          await invokeAddDetails(s.owner, page);
          await until(() => find('button', add), Boolean, 'explicit shortcut did not show an everyday preview');
          assert.equal(await editor.innerText(), task, 'shortcut without typed provenance inserted context');
        } finally { await page.close(); }
      }

      // The guard ignores contact and bank details. It still intervenes for an API key in the same editor.
      {
        const { page, editor, find } = await chatPage(s.context, 'https://chatgpt.com/?j39=credentials');
        try {
          await editor.pressSequentially('fixture@demo.example.com, +1 202 555 0100, 123 Example Street, Boston, MA 02108, DE89370400440532013000');
          await delay(800);
          const replace = say('Replace with Placeholder', 'Durch Platzhalter ersetzen');
          assert.equal(await find('button', replace), undefined);
          await quietShot(page, 'ordinary-contact-draft');
          await editor.press('End');
          await editor.pressSequentially(' ghp_0123456789abcdefghijklmnopqrstuvwxyz');
          await until(() => find('button', replace), Boolean, 'API key did not warn');
          await quietShot(page, 'credential-warning');
        } finally { await page.close(); }
      }

      // Three manual Adds never open an Always Add question.
      {
        for (let attempt = 0; attempt < 3; attempt++) {
          const { page, editor, find, click } = await chatPage(s.context, `https://chatgpt.com/?j39=repeat-${attempt}`);
          try {
            await editor.pressSequentially('What should I cook tonight?');
            await until(() => find('button', say('Add', 'Hinzufügen')), node => node &&
              !node.properties?.some(property => property.name === 'disabled' && property.value?.value), 'settled Add ask');
            await click('button', say('Add', 'Hinzufügen'));
            await until(() => editor.innerText(), text => /^(?:About me|Über mich): /u.test(text), 'Add did not fill the draft');
            await delay(500);
            assert.equal(await find('group', say('Always add these?', 'Diese immer hinzufügen?')), undefined);
          } finally { await page.close(); }
        }
      }

      // The tab's own badge gives way to the global "•" (an approval waiting, mcp-bridge.ts) when it has nothing to say,
      // and shows "Ⅱ" while bleib is off on the site and "!" when the page stopped looking like the AI's chat.
      {
        await s.owner.evaluate(() => chrome.action.setBadgeText({ text: '•' }));
        const { page } = await chatPage(s.context, 'https://chatgpt.com/?j39=badge');
        try {
          const badge = () => s.owner.evaluate(async href => {
            const tab = (await chrome.tabs.query({})).find(item => item.url === href);
            return chrome.action.getBadgeText({ tabId: tab.id });
          }, page.url());
          await delay(1500);
          assert.equal(await badge(), '•', `${locale} the AI tab hides the global badge`);
          const preference = change => s.owner.evaluate(change => chrome.runtime.sendMessage({ action: 'ask-preference-change', change }), change);
          await preference({ type: 'not-on-site', site: 'chatgpt' });
          await until(badge, text => text === 'Ⅱ', 'paused badge');
          await preference({ type: 'restore-site', host: 'chatgpt.com' });
          await until(badge, text => text === '•', 'the global badge after the pause');
          await page.evaluate(() => {
            const dock = document.querySelector('.composer-dock');
            window.bleibDock = { dock, holder: dock.parentElement };
            dock.remove();
          });
          await until(badge, text => text === '!', 'changed-page badge', 12_000);
          await page.evaluate(() => window.bleibDock.holder.append(window.bleibDock.dock));
          await until(badge, text => text === '•', 'the global badge after the page came back');
        } finally {
          await page.close();
          await s.owner.evaluate(() => chrome.action.setBadgeText({ text: '' }));
        }
      }

      // The requested reconnect uses one trusted action in its own frame at every release size.
      {
        const { value: { agents } } = await s.call({ action: 'grants' });
        const ai = agents.find(agent => agent.browserSite === 'chatgpt' && !agent.disconnected);
        assert.ok(ai, 'the fixture has no ChatGPT account');
        assert.equal((await s.call({ action: 'revoke', target: ai.id })).state, 'owner_ok');
        const { page, editor } = await chatPage(s.context, 'https://chatgpt.com/?j39=turn-on');
        try {
          const tabs = s.context.pages().length;
          await editor.focus();
          await invokeAddDetails(s.owner, page);
          const frame = await askFrame(page);
          const turnOn = say('Turn On', 'Einschalten');
          await frame.getByRole('button', { name: turnOn, exact: true }).waitFor();
          const embedded = await frame.frameElement();
          await quietShot(page, 'turn-on-frame', width =>
            until(() => embedded.evaluate(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true })),
              Boolean, 'Turn On frame fits at ' + width + ' px', 3000));
          await pressFrameButton(page, turnOn, { settle: 800 });
          await until(async () => s.owner.evaluate(() => chrome.runtime.sendMessage({ action: 'disconnected-sites' })),
            result => !result.value.includes('chatgpt'), 'the sealed Turn On restores the account');
          assert.equal(s.context.pages().length, tabs, 'the sealed Turn On opened another window');
        } finally { await page.close(); }
      }

      // Locking ends the session Recently Saved's references belong to, so they go with it (J39 review).
      {
        const note = say('I like green tea in the morning.', 'Ich trinke morgens gern grünen Tee.');
        const { page, editor } = await chatPage(s.context, 'https://chatgpt.com/?j39=lock');
        try {
          await editor.pressSequentially(note);
          await page.getByRole('button', { name: 'Send', exact: true }).click();
          await until(() => s.titles(), titles => titles.includes(note), `${note} did not save`);
        } finally { await page.close(); }
        const recent = () => s.owner.evaluate(async () => (await chrome.storage.session.get('recentChatSavesV1')).recentChatSavesV1 ?? []);
        assert.ok((await recent()).length > 0, `${locale} the save is not in Recently Saved`);
        await s.call({ action: 'lock' });
        await until(recent, saves => saves.length === 0, 'Recently Saved outlived the lock');
      }
    }
    console.log(`chat surfaces ${locale} ${before ? 'baseline' : 'mode, access and size checks'}`);
  } finally { await s.close(); }
}
