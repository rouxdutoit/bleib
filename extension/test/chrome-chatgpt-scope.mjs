// Always Add in ChatGPT (30 Nov 2026), in Google Chrome with the store build on chatgpt.com fixtures. Real ChatGPT's
// profile button carries no account id, so bleib reads what the page already draws, without opening anything:
// - the address in the account menu the profile control controls tells two accounts apart: they never share Always Add,
//   even when the profile control draws only after the page has loaded, as ChatGPT's sidebar does;
// - after the third Add of a category in one account, the Added tell offers once to add it by itself; one tap says yes,
//   and from then on the compact logo opens "bleib remembered · Just what ChatGPT needs", with receipt and per-pill Undo;
// - with no address and no workspace name, an Add asks once "Is this your personal or work ChatGPT?"; the answer is
//   remembered for this browser session and that profile, another profile asks again, and a page with no profile at
//   all only ever offers Add.
// node test/chrome-chatgpt-scope.mjs (chrome.mjs runs it in the gate).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const phrase = 'offline chatgpt scope fixture passphrase';
// The profile control as ChatGPT draws it: a name, and an account menu in the DOM that holds the address.
const account = (name, address) => `<button data-testid="accounts-profile-button" aria-controls="account-menu">${name}</button>` +
  (address ? `<div id="account-menu" hidden><span>${address}</span><span>Settings</span><span>Log out</span></div>` : '');
const late = markup => `<script>setTimeout(() => document.querySelector('main').insertAdjacentHTML('beforeend', ${JSON.stringify(markup)}), 900);</script>`;
const markers = {
  mika: late(account('Mika Example', 'mika@example.test')),
  sam: account('Mika Example', 'sam@example.test'),
  unnamed: account('Robin Example'),
  other: account('Kim Example'),
  signedOut: '',
};

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value) return value;
    await delay(50);
  } while (performance.now() < expires);
  throw new Error(message);
}

export async function checkChatGptScope(dist) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-chatgpt-scope-'));
  let browser;
  try {
    await cp(dist, path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    browser = await brandedChrome();
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      if (url.host !== 'chatgpt.com') return route.abort();
      const marker = markers[url.searchParams.get('as')] ?? '';
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths.chatgpt.chat, url.origin)).replace('</main>', `${marker}</main>`) });
    });
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    const owner = await waitFor(async () => browser.context.pages().find(page => page.url() === `${base}/owner.html`), 'Missing setup');
    await owner.getByRole('button', { name: 'Other Options', exact: true }).click();
    await owner.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
    await chooseOwnPassphrase(owner);
    await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
    await owner.getByLabel('Confirm').fill(phrase);
    await owner.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
    await skipFirstImport(owner, { feedback: 'full' });
    const call = command => owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
    assert.equal((await call({ action: 'new-memory', body: 'I prefer aisle seats.', kind: 'preferences', category: 'travel', sensitive: false })).state, 'owner_ok');
    await giveChatAccess(owner);
    const receipts = async () => (await call({ action: 'receipts', offset: 0 })).value.items;

    // Each draft in its own tab, as a person opens ChatGPT in a new tab: the tab's account is judged from its own load.
    let count = 0;
    async function draft(as, task = 'Plan a weekend trip to Lisbon') {
      const chat = await browser.context.newPage();
      await chat.setViewportSize({ width: 1280, height: 800 });
      const cdp = await browser.context.newCDPSession(chat);
      await chat.goto(`https://chatgpt.com/?as=${as}&n=${++count}`);
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      if (as === 'mika') await chat.locator('[data-testid="accounts-profile-button"]').waitFor();
      await delay(300);
      const editor = chat.getByRole('textbox', { name: 'Message' });
      await editor.pressSequentially(task);
      const nodes = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored);
      const control = async (role, name) => (await nodes()).find(node => node.role?.value === role &&
        (name instanceof RegExp ? name.test(node.name?.value ?? '') : node.name?.value === name));
      const click = async node => {
        const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: node.backendDOMNodeId });
        await chat.mouse.click((border[0] + border[4]) / 2, (border[1] + border[5]) / 2);
      };
      const added = async () => /aisle/iu.test(await editor.innerText());
      return { chat, editor, control, click, added, close: () => chat.close(), text: async () => (await nodes()).map(node => node.name?.value ?? '').join(' | ') };
    }
    async function addOnce(as) {
      const page = await draft(as);
      await page.click(await waitFor(() => page.control('button', 'Add'), `no ask for ${as}`));
      await waitFor(page.added, `Add did not add for ${as}`);
      await waitFor(async () => (await receipts())[0]?.insertion === 'unsent', 'the add is not confirmed');
      return page;
    }

    // Two accounts drawn only by their menu's address: three Adds in Mika's account offer to add travel by itself there.
    for (let index = 0; index < 2; index++) {
      const page = await addOnce('mika');
      assert.equal(await page.control('StaticText', /by yourself from now on/u), undefined, 'the offer came before the third Add');
      await page.close();
    }
    const third = await addOnce('mika');
    const offer = await waitFor(() => third.control('StaticText', 'Add travel details in ChatGPT by yourself from now on?'),
      `the third Add did not offer to add travel by itself: ${await third.text()}`);
    assert.ok(offer);
    await third.click(await third.control('button', 'Always Add'));
    await waitFor(() => third.control('StaticText', 'Always add is on'), 'one tap on the offer did not turn Always Add on');
    await third.close();
    // Mika's next travel draft adds by itself. Its named logo keeps the details out of the way until a trusted open.
    await owner.evaluate(() => chrome.storage.local.set({ chatFeedback: 'logo' }));
    const automatic = await draft('mika');
    await waitFor(automatic.added, 'Always Add did not add by itself in the same account');
    assert.equal((await receipts())[0].browser_share_mode, 'automatic');
    const compact = await waitFor(() => automatic.control('button', 'bleib remembered'), 'the automatic logo is missing');
    assert.equal(compact.properties.find(property => property.name === 'expanded')?.value.value, false);
    assert.equal(await automatic.control('heading', /bleib remembered/u), undefined, 'collapsed automatic details remained in the accessibility tree');
    assert.equal(await automatic.control('button', /^Undo: /u), undefined, 'collapsed Undo remained keyboard reachable');
    const beforeOpen = await automatic.editor.innerText();
    await automatic.click(compact);
    await waitFor(() => automatic.control('heading', /bleib remembered/u), 'the automatic notice does not read bleib remembered');
    assert.equal(await automatic.editor.innerText(), beforeOpen, 'opening automatic details changed the draft');
    const said = await automatic.text();
    assert.match(said, /Just what ChatGPT needs/u, 'the automatic notice does not say Just what ChatGPT needs: ' + said);
    assert.equal(await automatic.control('button', /Always Add|^Add$/u), undefined, 'the automatic notice offers to share again');
    assert.equal(await automatic.control('button', 'View Receipt'), undefined, 'the automatic notice still exposes a receipt action');
    assert.ok((await receipts()).length, 'the automatic notice lost its committed receipt');
    assert.ok(await automatic.control('button', /^Undo: /u), 'the automatic notice lost its pill ×');
    await automatic.close();
    await owner.evaluate(() => chrome.storage.local.set({ chatFeedback: 'full' }));
    // Sam, the same name but another address, never gets Mika's Always Add: Add asks, with no offer to add by itself.
    const before = (await receipts()).length;
    const sam = await draft('sam');
    await waitFor(() => sam.control('button', 'Add'), 'Sam got no ask');
    await delay(1500);
    assert.equal(await sam.added(), false, 'Mika’s Always Add added in Sam’s account');
    assert.equal((await receipts()).length, before, 'Sam’s draft wrote a receipt by itself');
    assert.equal(await sam.control('button', 'Always Add'), undefined, 'Sam was offered Always Add on Mika’s Adds');
    await sam.close();

    // No address and no workspace name: the Add asks once whether this ChatGPT is personal or work.
    const unnamed = await addOnce('unnamed');
    const question = 'Is this your personal or work ChatGPT?';
    await waitFor(() => unnamed.control('StaticText', question), `the Add did not ask personal or work: ${await unnamed.text()}`);
    assert.equal(await unnamed.control('button', 'Always Add'), undefined);
    await unnamed.click(await unnamed.control('button', 'Personal'));
    await waitFor(async () => !await unnamed.control('StaticText', question), 'the question stayed after the answer');
    await unnamed.close();
    // The answer is remembered for this profile in this browser session: no question, and three Adds in that answered
    // account offer to add travel by itself.
    for (let index = 0; index < 3; index++) {
      const page = await addOnce('unnamed');
      await delay(400);
      assert.equal(await page.control('StaticText', question), undefined, 'the remembered answer was asked again');
      if (index === 2) await waitFor(() => page.control('StaticText', 'Add travel details in ChatGPT by yourself from now on?'),
        'an answered account was never offered Always Add');
      await page.close();
    }
    // Another profile look asks again, and a page with no profile at all only ever offers Add.
    const other = await addOnce('other');
    await waitFor(() => other.control('StaticText', question), 'another profile was not asked');
    await other.close();
    for (let index = 0; index < 3; index++) {
      const page = await addOnce('signedOut');
      await delay(400);
      assert.equal(await page.control('StaticText', question), undefined, 'a page with no profile asked personal or work');
      assert.equal(await page.control('StaticText', /by yourself from now on/u), undefined, 'an account bleib can’t name was offered Always Add');
      await page.close();
    }

    // LOOPFIX 8 P1-6: in Settings → AIs, the switch for an account bleib can't name never flips and snaps back. It is
    // dimmed, and its footnote says why and what to do; Mika's, where Always Add is on, still turns off and on again.
    await owner.goto(`${base}/owner.html#settings/ais`);
    const rows = owner.locator('.ai-settings-row').filter({ hasText: 'ChatGPT' });
    await rows.first().waitFor();
    const footnotes = [];
    let movable = 0;
    for (let index = 0; index < await rows.count(); index++) {
      await rows.nth(index).click();
      const sheet = owner.getByRole('dialog', { name: 'ChatGPT' });
      const toggle = sheet.getByRole('switch', { name: 'Always add everyday details' });
      await toggle.waitFor();
      const before = await toggle.isChecked();
      if (await toggle.isDisabled()) {
        const why = (await sheet.locator('.automatic-footnote').innerText()).replace(/\s+/gu, ' ');
        assert.ok(why.trim(), 'a dimmed Always Add switch says nothing about why');
        assert.equal(await toggle.getAttribute('aria-describedby'), await sheet.locator('.automatic-footnote').getAttribute('id'));
        await toggle.click({ force: true });
        await delay(500);
        assert.equal(await toggle.isChecked(), before, 'a dimmed switch moved');
        footnotes.push(why);
      } else {
        await toggle.click();
        await waitFor(async () => await toggle.isChecked() !== before && !await toggle.isDisabled(), 'an Always Add switch that can turn on snapped back');
        await toggle.click();
        await waitFor(async () => await toggle.isChecked() === before && !await toggle.isDisabled(), 'an Always Add switch did not move back');
        movable++;
      }
      await sheet.getByRole('button', { name: 'Done', exact: true }).click();
      await sheet.waitFor({ state: 'detached' });
    }
    assert.ok(movable >= 1, 'no ChatGPT account could switch Always Add');
    assert.ok(footnotes.includes('bleib can’t tell which ChatGPT account this is, so it asks each time. Add a detail in ChatGPT and answer Personal or Work.'),
      'the account bleib can’t name has no footnote that says why: ' + JSON.stringify(footnotes));
  } finally {
    await browser?.close();
    await rm(path, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  await checkChatGptScope(resolve(dir, 'dist/chrome'));
  console.log(JSON.stringify({ chatgptScope: 'green' }));
}
