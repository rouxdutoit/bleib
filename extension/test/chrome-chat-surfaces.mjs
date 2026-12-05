import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatPage, session } from './chrome-loop5.mjs';
import { contrast, flatten } from './contrast.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame, pressFrameButton } from './private-ask-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const before = process.argv.includes('--before');
const build = process.env.BLEIB_BUILD ?? resolve(dir, 'dist/chrome');
const output = process.env.BLEIB_ARTIFACTS;
if (!process.env.BLEIB_BUILD && !process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
if (output) await mkdir(output, { recursive: true });

// A notice's primary button as the page draws it: its fill, its label's ink and every background behind it out to the
// page, front to back. Theme changes are let finish first. Runs in the page, on the button.
function primaryColours(node) {
  const button = node ?? this;
  const chain = [];
  for (let at = button; at; at = at.parentElement ?? at.getRootNode().host) chain.push(at);
  for (const item of chain) for (const change of item.getAnimations()) if (change instanceof CSSTransition) change.finish();
  const text = button.ownerDocument.createTreeWalker(button, NodeFilter.SHOW_TEXT,
    { acceptNode: line => line.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP }).nextNode();
  // A layer outside the body (bleib's own) has the page's canvas, the body's colour, behind it.
  const canvas = chain.includes(button.ownerDocument.body) ? [] : [button.ownerDocument.body];
  const style = item => getComputedStyle(item);
  return { button: style(button).backgroundColor, label: style(text?.parentElement ?? button).color,
    behind: [...chain.slice(1), ...canvas].map(item => style(item).backgroundColor) };
}

// The notice keeps one primary in both themes (EXT-05): the button stands 3:1 off the notice glass (WCAG 1.4.11) and its
// label reads 4.5:1 on it (1.4.3). bleib's layer is a closed shadow root, so the button is reached through DevTools.
async function primaryContrast(page, cdp, frame, button) {
  assert.ok(frame || button, 'the notice shows no primary button');
  let drawn;
  if (frame) drawn = await frame.locator('.private-share').evaluate(primaryColours);
  else {
    const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: button.backendDOMNodeId });
    drawn = (await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: primaryColours.toString(),
      returnByValue: true })).result.value;
  }
  // bleib's private frame sits on the AI's page, so the page shows through anything the frame leaves clear.
  const under = frame ? [await page.evaluate(() => getComputedStyle(document.body).backgroundColor)] : [];
  const glass = flatten([...under, ...drawn.behind.toReversed()]);
  const fill = flatten([glass, drawn.button]);
  const ink = flatten([fill, drawn.label]);
  return { glass, fill, ink, edge: contrast(fill, glass), text: contrast(ink, fill) };
}

for (const locale of ['en-US', 'de-DE']) {
  const de = locale.startsWith('de');
  const s = await session(build, { locale });
  try {
    await s.call({ action: 'new-memory', body: 'I am vegetarian.', kind: 'preferences', sensitive: false });
    await s.call({ action: 'new-memory', body: 'I am training for a 10k run.', kind: 'activities', sensitive: false });
    await s.call({ action: 'new-memory', body: 'I have asthma.', kind: 'health', sensitive: true });
    const add = de ? 'Hinzufügen' : 'Add';
    const unreadable = [];
    const check = async (mode, task, name, privateAsk = false) => {
      await s.owner.evaluate(mode => chrome.storage.local.set({ chatFeedback: mode }), mode);
      const { page, editor, find, cdp } = await chatPage(s.context, 'https://chatgpt.com/?j39=' + name);
      try {
        await editor.pressSequentially(task);
        const frame = privateAsk ? await askFrame(page) : undefined;
        if (!frame) {
          const until = performance.now() + 10_000;
          while (!await find('button', add)) {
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
              if (width === 360) {
                const measured = await primaryContrast(page, cdp, frame, !frame && await find('button', add));
                const line = `${locale} ${name} ${colorScheme} ${width}: button ${measured.edge.toFixed(2)}:1 on the glass, label ${measured.text.toFixed(2)}:1`;
                console.log('notice primary ' + line);
                if (measured.edge < 3 || measured.text < 4.5) unreadable.push(`${line} ${JSON.stringify(measured)}`);
              }
            }
            if (output && [360, 1280].includes(width)) {
              await page.screenshot({ path: resolve(output, `${name}-${locale}-${colorScheme}-${width}.png`) });
            }
          }
        }
      } finally { await page.close(); }
    };
    if (!before) for (const mode of ['quiet', 'logo', 'full']) {
      await s.owner.evaluate(mode => chrome.storage.local.set({ chatFeedback: mode }), mode);
      const page = await s.context.newPage();
      await page.goto('https://chatgpt.com/?j39=unselected');
      await page.getByRole('textbox').first().pressSequentially('Plan a hike this weekend.');
      assert.equal(await page.locator('html > div[popover]').count(), 0, 'Unselected AI has a page overlay');
      await page.close();
    }
    await giveChatAccess(s.owner);
    for (const mode of ['quiet', 'logo', 'full']) {
      await check(mode, 'What should I cook tonight?', 'add-' + mode);
      await check(mode, 'Plan a hike for this weekend.', 'private-' + mode, true);
    }
    assert.deepEqual(unreadable, [], 'a notice’s primary button needs 3:1 against its glass and 4.5:1 for its label, in both themes');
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
      // bleib's card is in a closed shadow root: the approval line is read through the protocol, as the geometry checks do.
      const approvalLines = async cdp => {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        const roots = [];
        const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
        walk(root);
        const lines = [];
        for (const shadow of roots) {
          const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
          const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true,
            functionDeclaration: 'function () { return [...this.querySelectorAll(".chat-ask-sub")].filter(node => node.checkVisibility())' +
              '.map(node => { const range = document.createRange(); range.selectNodeContents(node); const text = range.getBoundingClientRect();' +
              ' const actions = node.closest(".chat-ask-head")?.querySelector(".chat-ask-actions")?.getBoundingClientRect();' +
              ' const clear = !actions || !actions.width || text.right <= actions.left || text.left >= actions.right || text.bottom <= actions.top || text.top >= actions.bottom;' +
              ' return { text: node.textContent, fits: node.scrollWidth <= node.clientWidth + 0.5, clear }; }); }' });
          lines.push(...result.value ?? []);
        }
        return lines;
      };
      // The consent words sit in the ask's visible approval line, whole at 360 px in either language (J39 review).
      const expectApproval = async (page, cdp, text, label) => {
        await page.setViewportSize({ width: 360, height: 800 });
        const lines = await until(() => approvalLines(cdp), found => found.some(line => line.text === text), `${label} approval line`);
        assert.ok(lines.find(line => line.text === text).fits, `${locale} ${label}: “${text}” is cut off at 360 px`);
        assert.ok(lines.find(line => line.text === text).clear, `${locale} ${label}: “${text}” runs under the ask’s buttons at 360 px`);
        if (output) await page.screenshot({ path: resolve(output, `approval-${label}-${locale}-360.png`) });
        await page.setViewportSize({ width: 1280, height: 800 });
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
          assert.ok(!(await nodes()).some(node => node.role?.value === 'heading' &&
            /Saved\. It’s yours now|Gespeichert\. Jetzt gehört es dir/u.test(node.name?.value ?? '')));
        } finally { await page.close(); }
        // The popup's Undo still takes a save back after Chrome stopped the idle worker (J39 review).
        await popupUndo(note, true);
        assert.ok(!(await s.titles()).includes(note));
      };
      await exerciseSave(say('I prefer green tea.', 'Ich mag grünen Tee.'), false);
      await exerciseSave(say('I have diabetes.', 'Ich habe Diabetes.'), true);

      // A working rule said in the chat: its approval line says where it applies, and the popup's Undo takes it back
      // after the worker restarted.
      {
        const { page, editor, click, cdp } = await chatPage(s.context, 'https://chatgpt.com/?j39=rule');
        // English "plain language" reads as a fact to detect.ts (candidateFact), which waits for Send instead.
        const rule = say('Always keep answers short', 'Immer in einfacher Sprache antworten');
        try {
          await editor.pressSequentially(rule);
          await expectApproval(page, cdp, say('For all your AIs and tools', 'Für alle deine KIs und Programme'), 'working-rule');
          await click('button', say('Save', 'Speichern'));
          await until(() => s.titles(), titles => titles.includes(rule + '.'), 'the working rule did not save');
        } finally { await page.close(); }
        await popupUndo(rule + '.', true);
        assert.ok(!(await s.titles()).includes(rule + '.'), `${locale} the undone working rule is still kept`);
      }

      // Update names the memory it replaces in the approval line.
      {
        const home = say('I live in Berlin.', 'Ich wohne in Berlin.');
        await s.call({ action: 'new-memory', body: home, sensitive: false });
        const { page, editor, find, click, cdp } = await chatPage(s.context, 'https://chatgpt.com/?j39=update');
        try {
          await editor.pressSequentially(say('I just moved to Hamburg.', 'Ich bin gerade nach Hamburg gezogen.'));
          await page.getByRole('button', { name: 'Send', exact: true }).click();
          await until(() => find('button', say('Update', 'Aktualisieren')), Boolean, 'Update ask');
          await expectApproval(page, cdp, say('Replaces Berlin', 'Ersetzt Berlin'), 'update');
          await click('button', say('Not Now', 'Nicht jetzt'));
        } finally { await page.close(); }
      }

      // The third Add of one category by hand offers Always Add; its approval line names the AI and that bleib adds them
      // by itself from now on.
      {
        let offered;
        for (let attempt = 0; attempt < 3; attempt++) {
          const { page, editor, find, click, cdp } = await chatPage(s.context, `https://chatgpt.com/?j39=always-${attempt}`);
          try {
            await editor.pressSequentially('What should I cook tonight?');
            await until(() => find('button', say('Add', 'Hinzufügen')), Boolean, 'Add ask');
            await click('button', say('Add', 'Hinzufügen'));
            await until(() => editor.innerText(), text => /^(?:About me|Über mich): /u.test(text), 'Add did not fill the draft');
            if (attempt === 2) {
              offered = await until(() => find('group', say('Always add these?', 'Diese immer hinzufügen?')), Boolean, 'Always Add follow-up');
              await expectApproval(page, cdp, say('In ChatGPT, by itself from now on', 'In ChatGPT ab jetzt von selbst'), 'always-add');
              await click('button', say('Not Now', 'Nicht jetzt'));
            }
          } finally { await page.close(); }
        }
        assert.ok(offered);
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
