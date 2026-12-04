import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatPage, session } from './chrome-loop5.mjs';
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
    await s.call({ action: 'new-memory', body: 'I am vegetarian.', kind: 'preferences', sensitive: false });
    await s.call({ action: 'new-memory', body: 'I am training for a 10k run.', kind: 'activities', sensitive: false });
    await s.call({ action: 'new-memory', body: 'I have asthma.', kind: 'health', sensitive: true });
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
    if (!before) {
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
          const popup = await s.context.newPage();
          try {
            await popup.goto(s.base + '/popup.html');
            const undo = popup.getByRole('button', { name: (de ? 'Rückgängig: ' : 'Undo: ') + note, exact: true });
            await undo.waitFor();
            assert.ok((await s.titles()).includes(note));
            assert.ok(!(await nodes()).some(node => node.role?.value === 'heading' &&
              /Saved\. It’s yours now|Gespeichert\. Jetzt gehört es dir/u.test(node.name?.value ?? '')));
            if (output) await popup.screenshot({ path: resolve(output, `recent-${locale}-${sensitive ? 'private' : 'everyday'}.png`) });
            await undo.click();
            await undo.waitFor({ state: 'detached' });
            assert.ok(!(await s.titles()).includes(note));
          } finally { await popup.close(); }
        } finally { await page.close(); }
      };
      await exerciseSave(de ? 'Ich mag grünen Tee.' : 'I prefer green tea.', false);
      await exerciseSave(de ? 'Ich habe Diabetes.' : 'I have diabetes.', true);
    }
    console.log(`chat surfaces ${locale} ${before ? 'baseline' : 'mode, access and size checks'}`);
  } finally { await s.close(); }
}
