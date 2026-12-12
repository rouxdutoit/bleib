// ChatGPT account scoping with offline fixtures. Repeated manual Adds never open an Always Add question;
// default automatic adding and an account-specific opt-out stay scoped to the observed account.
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
import { chooseManualAdding, skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const phrase = 'offline chatgpt scope fixture passphrase';
// Current verified profiles carry matching account and workspace identifiers; unnamed profiles do not.
const verified = id => `<a data-testid="accounts-profile-button" data-account-id="${id}" data-workspace-id="workspace-a1" ` +
  `href="/w/workspace-a1/${id}">Profile</a>`;
const account = name => `<button data-testid="accounts-profile-button">${name}</button>`;
const late = markup => `<script>setTimeout(() => document.querySelector('main').insertAdjacentHTML('beforeend', ${JSON.stringify(markup)}), 900);</script>`;
const markers = {
  mika: late(verified('account-mika')),
  sam: verified('account-sam'),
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
    await chooseManualAdding(owner);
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
      const add = await waitFor(async () => {
        const node = await page.control('button', 'Add');
        return node && !node.properties?.some(property => property.name === 'disabled' && property.value?.value) && node;
      }, `no settled Add for ${as}`);
      await page.click(add);
      await waitFor(page.added, `Add did not add for ${as}`);
      await waitFor(async () => (await receipts())[0]?.insertion === 'unsent', 'the add is not confirmed');
      return page;
    }

    // Repeated manual Adds in one identified account never produce the old question.
    for (let index = 0; index < 3; index++) {
      const page = await addOnce('mika');
      await delay(400);
      assert.equal(await page.control('StaticText', 'Always add these?'), undefined);
      assert.equal(await page.control('button', 'Always Add'), undefined);
      await page.close();
    }
    // Create a separate known account and turn off automatic adding for that account in the owner window.
    const samInitial = await addOnce('sam');
    const samAgent = (await receipts())[0].agent_id;
    await samInitial.close();
    assert.equal((await call({ action: 'automatic', id: samAgent, enabled: false })).state, 'owner_ok');
    await chooseManualAdding(owner, false);
    await owner.evaluate(() => chrome.storage.local.set({ chatFeedback: 'logo' }));
    const automatic = await draft('mika');
    await waitFor(automatic.added, 'default automatic adding did not add in the verified account');
    assert.equal((await receipts())[0].browser_share_mode, 'automatic');
    const compact = await waitFor(() => automatic.control('button', 'Added details'), 'the automatic logo is missing');
    assert.equal(compact.properties.find(property => property.name === 'expanded')?.value.value, false);
    assert.equal(await automatic.control('button', /^Leave out /u), undefined);
    const beforeOpen = await automatic.editor.innerText();
    await automatic.click(compact);
    await waitFor(() => automatic.control('button', /^Leave out /u), 'the automatic details are missing');
    assert.equal(await automatic.editor.innerText(), beforeOpen);
    await automatic.close();
    const before = (await receipts()).length;
    const sam = await draft('sam');
    await waitFor(() => sam.control('button', 'Add'), 'the opted-out account did not ask');
    await delay(500);
    assert.equal(await sam.added(), false);
    assert.equal((await receipts()).length, before);
    await sam.close();

    // Without a verifiable account, every Add remains manual and never opens an Always Add offer.
    for (const as of ['unnamed', 'other', 'signedOut']) {
      for (let index = 0; index < 3; index++) {
        const page = await addOnce(as);
        await delay(400);
        assert.equal(await page.control('StaticText', 'Always add these?'), undefined);
        assert.equal(await page.control('button', 'Always Add'), undefined);
        await page.close();
      }
    }

    // Per-account controls remain usable in Settings after the chat offer is removed.
    await owner.goto(`${base}/owner.html#settings/ais`);
    const rows = owner.locator('.ai-settings-row').filter({ hasText: 'ChatGPT' });
    await rows.first().waitFor();
    let movable = 0;
    for (let index = 0; index < await rows.count(); index++) {
      await rows.nth(index).click();
      const sheet = owner.getByRole('dialog', { name: 'ChatGPT' });
      const toggle = sheet.getByRole('switch', { name: 'Always add everyday details' });
      await toggle.waitFor();
      const before = await toggle.isChecked();
      if (!await toggle.isDisabled()) {
        await toggle.click();
        await waitFor(async () => await toggle.isChecked() !== before && !await toggle.isDisabled(), 'the account switch did not move');
        await toggle.click();
        await waitFor(async () => await toggle.isChecked() === before && !await toggle.isDisabled(), 'the account switch did not move back');
        movable++;
      }
      await sheet.getByRole('button', { name: 'Done', exact: true }).click();
      await sheet.waitFor({ state: 'detached' });
    }
    assert.ok(movable >= 1, 'no ChatGPT account could change automatic adding');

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
