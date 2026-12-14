import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { session } from './chrome-loop5.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { giveChatAccess } from './policy-keys.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const exit = '<button aria-label="Exit incognito" data-cds="Button" data-cds-icon-only="">Exit</button>';
const account = '<button type="button" class="account" data-testid="user-menu-button">Account</button>';

async function waitFor(read, message) {
  const end = Date.now() + 15_000;
  do {
    const value = await read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < end);
  throw new Error(message);
}

export async function checkClaudeIncognito(dist = resolve(dir, 'dist/chrome')) {
  const s = await session(dist);
  try {
    const providers = await build({ entryPoints: [resolve(dir, 'src/providers.ts')], bundle: true, write: false,
      format: 'iife', globalName: 'bleibProviders', define: { FIXTURE_ORIGIN: '""', FIREFOX: 'false' } });
    const scope = await build({ entryPoints: [resolve(dir, 'src/chat-scope.ts')], bundle: true, write: false,
      format: 'iife', globalName: 'bleibScope', define: { FIXTURE_ORIGIN: '""', FIREFOX: 'false' } });
    const canary = await s.context.newPage();
    await canary.setContent('<!doctype html><main></main>');
    await canary.addScriptTag({ content: providers.outputFiles[0].text });
    await canary.addScriptTag({ content: scope.outputFiles[0].text });
    const cases = [
      ['exact native exit', exit, true], ['duplicate exits', exit + exit, false],
      ['hidden', exit.replace('<button ', '<button hidden '), false],
      ['inert', '<section inert>' + exit + '</section>', false],
      ['aria hidden', '<section aria-hidden="true">' + exit + '</section>', false],
      ['display none', exit.replace('<button ', '<button style="display:none" '), false],
      ['disabled', exit.replace('<button ', '<button disabled '), false],
      ['aria disabled', exit.replace('<button ', '<button aria-disabled="true" '), false],
      ['hidden extra', exit + '<section hidden>' + exit + '</section>', true],
      ['not a button', '<div role="button" aria-label="Exit incognito">Exit</div>', false],
      ['different label', exit.replace('Exit incognito', 'Use incognito'), false], ['signed out', '', false],
    ];
    for (const [name, html, expected] of cases) {
      const state = await canary.evaluate(html => {
        document.querySelector('main').innerHTML = html;
        return { session: bleibProviders.chatSessionPresent('claude'), importSignedIn: bleibProviders.signedIn('claude'),
          recipient: bleibScope.providerRecipient('claude', new URL('https://claude.ai/new?incognito'), document) ?? null,
          otherSites: ['chatgpt', 'gemini'].map(site => bleibProviders.chatSessionPresent(site)) };
      }, html);
      assert.deepEqual(state, { session: expected, importSignedIn: false, recipient: null, otherSites: [false, false] }, name);
    }
    await canary.close();

    await s.context.route('https://claude.ai/**', route => {
      const url = new URL(route.request().url());
      const marker = url.searchParams.has('signedOut') ? '' : url.searchParams.has('ambiguous') ? exit + exit : exit;
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths.claude.chat, 'http://127.0.0.1:65523')).replace(account, marker) });
    });
    const fact = 'I like spicy food.';
    assert.equal((await s.call({ action: 'new-memory', body: fact, kind: 'preferences', category: 'food', sensitive: false })).state, 'owner_ok');
    await giveChatAccess(s.owner);
    const before = (await s.call({ action: 'verify-receipts' })).value.count;
    for (const mode of ['incognito', 'signedOut', 'ambiguous']) {
      const page = await s.context.newPage();
      await page.goto('https://claude.ai/new?' + mode);
      const editor = page.getByRole('textbox', { name: 'Message', exact: true });
      await editor.pressSequentially('Plan a spicy dinner.');
      const cdp = await s.context.newCDPSession(page);
      const buttons = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored && node.role?.value === 'button');
      if (mode === 'incognito') {
        const add = await waitFor(async () => (await buttons()).find(node => node.name?.value === 'Add'), 'Incognito offered no manual Add');
        assert.equal((await buttons()).some(node => node.name?.value === 'Always Add'), false, 'An unnamed incognito session offered Always Add');
        // The Add card accepts a press once it has settled in view (privateSettle, 400 ms), as a person would see it.
        await page.waitForTimeout(600);
        const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: add.backendDOMNodeId });
        await page.mouse.click((border[0] + border[4]) / 2, (border[1] + border[5]) / 2);
        await waitFor(async () => (await editor.innerText()).includes(fact), 'Incognito Add did not insert the exact detail');
        assert.equal((await s.call({ action: 'verify-receipts' })).value.count, before + 1);
        assert.equal((await buttons()).some(node => node.name?.value === 'Always Add'), false);
      } else {
        await page.waitForTimeout(1000);
        // Existing owner-approved site access can offer a manual choice even without a named account. The canary
        // still abstains above, Automatic stays unavailable, and nothing is disclosed without the person's tap.
        assert.equal((await buttons()).some(node => node.name?.value === 'Always Add'), false, mode + ' offered Always Add');
        assert.equal((await s.call({ action: 'verify-receipts' })).value.count, before + 1, mode + ' disclosed a detail');
      }
      assert.equal(await page.evaluate(() => window.events.filter(event => /send$/u.test(event.type)).length), 0);
      await cdp.detach();
      await page.close();
    }
    console.log(`Claude incognito: ${cases.length} exact-marker cases; import/fingerprint unchanged; manual Add/receipt without Always Add; signed-out/ambiguous canary refusal and no automatic disclosure passed.`);
  } finally { await s.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await checkClaudeIncognito();
