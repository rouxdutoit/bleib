import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';
import { askFrame } from './private-ask-helpers.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const sites = {
  chatgpt: 'https://chatgpt.com/', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app?authuser=0',
};
const providerByHost = Object.fromEntries(Object.entries(sites).map(([site, href]) => [new URL(href).host, site]));
const markers = {
  chatgpt: '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>',
  claude: '<button data-testid="user-menu-trigger" data-account-id="account-a1" data-organization-id="workspace-a1">Profile</button>' +
    '<button data-testid="user-menu-button" data-account-id="account-a1" data-organization-id="workspace-a1">Account</button>',
  gemini: '<a href="https://accounts.google.com/SignOutOptions?authuser=0" aria-label="Google Account: Test (a@example.test)">Profile</a>',
};
const phrase = 'offline automatic scope fixture passphrase';
const query = 'Plan a weekend in Lisbon';

async function setup(owner) {
  await owner.getByRole('button', { name: 'Other Options', exact: true }).click();
  await owner.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
  await chooseOwnPassphrase(owner);
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
  await owner.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
  await skipFirstImport(owner, { feedback: 'full' });
}

export async function checkStableAutomatic(dist, output, waitFor) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-stable-automatic-'));
  let browser;
  let cases = 0;
  try {
    await cp(dist, path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    browser = await brandedChrome();
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      const site = providerByHost[url.host];
      if (!site) return route.abort();
      const local = new URL(fixturePaths[site].chat, url.origin);
      let identity = markers[site];
      if (site === 'claude' && url.searchParams.has('oneSignal')) identity = identity.split('</button>')[0] + '</button>';
      if (site === 'chatgpt' && url.searchParams.has('otherAccount')) identity = identity.replaceAll('account-a1', 'account-b1');
      return route.fulfill({ contentType: 'text/html', body: fixture(local).replace('</main>', `${identity}</main>`) });
    });
    const id = await browser.install(path);
    const owner = await waitFor(() => browser.context.pages().find(page => page.url() === `chrome-extension://${id}/owner.html`), 'Missing setup');
    await setup(owner);
    const command = async command => {
      const reply = await owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
      assert.equal(reply.state, 'owner_ok', command.action);
      return reply.value;
    };
    const { id: memory } = await command({ action: 'new-memory', body: 'I prefer aisle seats.', kind: 'preferences', sensitive: false });
    const { id: otherKind } = await command({ action: 'new-memory', body: 'I prefer brief meeting agendas.', kind: 'work', sensitive: false });
    const { id: health } = await command({ action: 'new-memory', body: 'I have asthma.', kind: 'health', sensitive: true });
    await command({ action: 'always-add', id: memory, enabled: true, version: 1 });
    await giveChatAccess(owner);
    assert.equal(await owner.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts())[0].runAt), 'document_start');

    let chat = await browser.context.newPage();
    let editor, cdp;
    async function control(role, name) {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      return nodes.find(node => !node.ignored && node.role?.value === role &&
        (name instanceof RegExp ? name.test(node.name?.value ?? '') : node.name?.value === name));
    }
    async function click(role, name) {
      const element = await waitFor(() => control(role, name), `Missing ${name}`);
      const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: element.backendDOMNodeId });
      await chat.mouse.click((border[0] + border[4]) / 2, (border[1] + border[5]) / 2);
    }
    const open = async href => {
      await chat.close();
      chat = await browser.context.newPage();
      cdp = await browser.context.newCDPSession(chat);
      await chat.goto(href);
      editor = chat.getByRole('textbox', { name: 'Message' });
    };
    const type = async (text = query) => {
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.pressSequentially(text);
    };
    const expectAsk = async (text = query) => {
      await waitFor(() => control('heading', 'Add to your message?'), 'Missing explicit share offer');
      assert.equal(await editor.innerText(), text);
    };
    const latest = async (insertion = 'unsent') => waitFor(async () => {
      const { items } = await command({ action: 'receipts', offset: 0 });
      return items[0]?.insertion === insertion && items[0];
    }, 'No matching insertion receipt');
    const optIn = async (href, text = query) => {
      await owner.evaluate(() => chrome.storage.local.set({ chatFeedback: 'full' }));
      let previous;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) {
          await open(href);
          await type(text);
          await expectAsk(text);
        }
        const always = await control('button', 'Always Add');
        assert.equal(Boolean(always), attempt === 2, `Always add appears after two confirmed one-time additions of this kind (${new URL(href).host}, attempt ${attempt + 1})`);
        await click('button', attempt === 2 ? 'Always Add' : 'Add');
        await waitFor(() => control('heading', 'Added'), `Missing added confirmation (${new URL(href).host}, attempt ${attempt + 1})`);
        const next = await latest();
        assert.notEqual(next.receipt_id, previous);
        previous = next.receipt_id;
        if (attempt === 2) return next;
      }
    };

    for (const [site, href] of Object.entries(sites)) {
      await open(href);
      await type();
      await expectAsk();
      const first = await optIn(href);
      assert.equal(first.browser_site, site);
      assert.equal(first.decisions[0].mode, 'once');
      await owner.evaluate(() => chrome.storage.local.set({ chatFeedback: 'logo' }));
      await chat.reload();
      await type();
      await chat.waitForFunction(() => document.querySelector('[role="textbox"]').innerText.startsWith('About me: '));
      const added = await latest();
      assert.equal(added.browser_share_mode, 'automatic');
      assert.equal(added.decisions[0].mode, 'automatic');
      assert.equal(added.browser_account_hint, first.destination.split('/').at(-1));
      assert.notEqual(added.receipt_id, first.receipt_id);
      const compact = await waitFor(() => control('button', 'bleib remembered'), 'Missing compact automatic logo');
      assert.equal(compact.properties.find(property => property.name === 'expanded')?.value.value, false);
      assert.equal(await control('button', /^Undo: /u), undefined, 'collapsed automatic Undo is still exposed');
      const beforeOpen = await editor.innerText();
      await chat.screenshot({ path: join(output, `fin4-${site}-automatic-collapsed.png`) });
      await click('button', 'bleib remembered');
      await waitFor(() => control('heading', /bleib remembered/u), 'Missing expanded automatic details');
      assert.ok(await control('button', /^Undo: /u), 'automatic details lost Undo');
      assert.equal(await control('button', 'View Receipt'), undefined, 'automatic details still expose a receipt action');
      assert.equal((await latest()).receipt_id, added.receipt_id, 'opening details changed the committed receipt');
      assert.equal(await editor.innerText(), beforeOpen, 'opening automatic details changed the draft');
      await chat.screenshot({ path: join(output, `fin4-${site}-automatic.png`) });
      cases += 2;
    }

    await open(sites.chatgpt);
    await chat.locator('[data-account-id]').evaluate(node => {
      node.dataset.accountId = 'account-b1';
      node.setAttribute('href', '/w/workspace-a1/account-b1');
    });
    await type();
    await expectAsk();
    assert.equal(await control('button', 'Always Add'), undefined);
    await editor.fill('');
    await chat.locator('[data-account-id]').evaluate(node => {
      node.dataset.accountId = 'account-a1';
      node.setAttribute('href', '/w/workspace-a1/account-a1');
    });
    const changedDraft = 'Plan a trip to London';
    await editor.pressSequentially(changedDraft);
    await expectAsk(changedDraft);
    assert.equal(await control('button', 'Always Add'), undefined);
    await chat.screenshot({ path: join(output, 'fin4-chatgpt-switched-asks.png') });
    cases++;

    await chat.reload();
    await type();
    await chat.waitForFunction(() => document.querySelector('[role="textbox"]').innerText.startsWith('About me: '));
    cases++;

    // A new document in the same tab still asks after switching, even with a grant for both accounts.
    const other = sites.chatgpt + '?otherAccount=1';
    await open(other);
    await type();
    await expectAsk();
    await optIn(other);
    await open(sites.chatgpt);
    await type();
    await chat.waitForFunction(() => document.querySelector('[role="textbox"]').innerText.startsWith('About me: '));
    await chat.goto(other);
    await type();
    await expectAsk();
    assert.equal(await control('button', 'Always Add'), undefined);
    cases++;

    await open(sites.chatgpt);
    await editor.evaluate((node, draft) => {
      node.addEventListener('input', () => {
        if (node.innerText !== draft) return;
        document.querySelector('[data-account-id]').focus();
        node.addEventListener('focus', () => {
          const profile = document.querySelector('[data-account-id]');
          // Change and restore the marker in one task, before the mutation observer can run.
          const account = profile.dataset.accountId;
          profile.dataset.accountId = 'account-b1';
          profile.dataset.accountId = account;
        }, { once: true });
      });
    }, query);
    await type();
    await expectAsk();
    const stopped = await latest('unconfirmed');
    assert.equal(stopped.browser_share_mode, 'automatic');
    assert.equal(await control('button', 'Always Add'), undefined);
    cases++;

    await open(sites.chatgpt);
    await chat.locator('[data-account-id]').evaluate(node => {
      const duplicate = node.cloneNode(true);
      node.after(duplicate);
      duplicate.remove();
    });
    await type();
    await expectAsk();
    cases++;
    await open(sites.claude + '?oneSignal=1');
    await type();
    await expectAsk();
    assert.equal(await control('button', 'Always Add'), undefined);
    cases++;
    await open(sites.chatgpt);
    await command({ action: 'always-add', id: memory, enabled: false, version: 1 });
    await command({ action: 'always-add', id: otherKind, enabled: true, version: 1 });
    const work = 'Write an email to my team';
    await type(work);
    // One automatic kind must not turn on another one.
    await expectAsk(work);
    // A later fresh draft still lets the person opt in for an additional kind.
    const followup = await optIn(sites.chatgpt, work);
    assert.deepEqual(followup.kinds, ['work']);
    assert.equal(followup.decisions[0].mode, 'once');
    cases++;
    await open(sites.chatgpt);
    await command({ action: 'always-add', id: otherKind, enabled: false, version: 1 });
    const privateDraft = 'Plan a run for my asthma';
    await type(privateDraft);
    // A Private detail asks in bleib's own frame, which never offers Always Add.
    const frame = await askFrame(chat);
    assert.equal(await editor.innerText(), privateDraft);
    assert.equal(await frame.getByRole('button', { name: 'Always Add' }).count(), 0);
    assert.equal(await control('button', 'Always Add'), undefined);
    assert.equal((await command({ action: 'memory-detail', id: health })).privateEntry, true);
    cases++;
    console.log(JSON.stringify({ stableAutomatic: cases, providers: Object.keys(sites) }));
  } finally {
    await browser?.close();
    await rm(path, { recursive: true, force: true });
  }
}

// Promise audit P61 and X04: Always Add adds a memory only where the request's task needs its category, only in the
// account and workspace that chose it, with the task on the receipt; the memory shows that it is added for you, and the
// person can switch it off on the memory and for its whole category. Each switch-off holds from the next draft.
export async function checkAlwaysAddScope(dist, output, waitFor) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-always-scope-'));
  let browser;
  try {
    await cp(dist, path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    browser = await brandedChrome();
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      if (url.host === 'claude.ai') return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths.claude.chat, url.origin)).replace('</main>', `${markers.claude}</main>`) });
      if (url.host !== 'chatgpt.com') return route.abort();
      let identity = markers.chatgpt;
      if (url.searchParams.has('otherAccount')) identity = identity.replaceAll('account-a1', 'account-b1');
      if (url.searchParams.has('otherWorkspace')) identity = identity.replaceAll('workspace-a1', 'workspace-b1');
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths.chatgpt.chat, url.origin)).replace('</main>', `${identity}</main>`) });
    });
    const id = await browser.install(path);
    const base = `chrome-extension://${id}`;
    const owner = await waitFor(() => browser.context.pages().find(page => page.url() === `${base}/owner.html`), 'Missing setup');
    await setup(owner);
    const command = async command => {
      const reply = await owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
      assert.equal(reply.state, 'owner_ok', command.action);
      return reply.value;
    };
    await command({ action: 'new-memory', body: 'I am vegetarian.', kind: 'preferences', category: 'food', sensitive: false });
    await giveChatAccess(owner);
    let chat = await browser.context.newPage();
    let editor, cdp;
    const control = async (role, name) => {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      return nodes.find(node => !node.ignored && node.role?.value === role && node.name?.value === name);
    };
    const click = async (role, name) => {
      const element = await waitFor(() => control(role, name), `Missing ${name}`);
      const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: element.backendDOMNodeId });
      await chat.mouse.click((border[0] + border[4]) / 2, (border[1] + border[5]) / 2);
    };
    const receipts = async () => (await command({ action: 'receipts', offset: 0 })).items;
    const draft = async (text, query = '') => {
      await chat.close();
      chat = await browser.context.newPage();
      cdp = await browser.context.newCDPSession(chat);
      await chat.goto('https://chatgpt.com/' + query);
      editor = chat.getByRole('textbox', { name: 'Message' });
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.pressSequentially(text);
    };
    const added = async text => {
      await chat.waitForFunction(() => document.querySelector('[role="textbox"]').innerText.startsWith('About me: '));
      const receipt = (await receipts())[0];
      assert.equal(receipt.browser_share_mode, 'automatic', `${text}: not an automatic add`);
      return receipt;
    };
    const asks = async (text, message) => {
      await waitFor(() => control('heading', 'Add to your message?'), message);
      assert.equal(await editor.innerText(), text, message);
    };
    // Founder decision 9: Always Add is offered after two confirmed one-time adds of the kind, here on cooking drafts.
    const cooking = ['What should I cook tonight?', 'Find a dinner recipe for tonight', 'Plan dinner for this evening'];
    for (const [index, text] of cooking.entries()) {
      await draft(index === 2 ? '' : text);
      // Loop 5 journey P2-3: the third draft is in a tab that went to Claude and back; Always Add is still offered.
      if (index === 2) {
        await chat.goto('https://claude.ai/new');
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
        await chat.goto('https://chatgpt.com/');
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
        await editor.pressSequentially(text);
      }
      await asks(text, 'A cooking draft does not offer the diet');
      await click('button', index === 2 ? 'Always Add' : 'Add');
      await waitFor(() => control('heading', 'Added'), `Missing added confirmation (cooking draft ${index + 1})`);
      await waitFor(async () => (await receipts())[0]?.insertion === 'unsent', 'The add is not confirmed');
    }
    // P61: a request whose task does not need the diet gets nothing, and no receipt is written for it.
    const before = (await receipts()).length;
    for (const text of ['Explain how photosynthesis works', 'Write a haiku about autumn', 'Make me a running plan for next month']) {
      await draft(text);
      await chat.waitForTimeout(2500);
      assert.equal(await editor.innerText(), text, `P61: "${text}" got the diet added`);
    }
    assert.equal((await receipts()).length, before, 'P61: an unrelated draft wrote a receipt');
    await chat.screenshot({ path: join(output, 'always-unrelated-nothing.png') });
    // A second cooking draft adds by itself, and the receipt names the task rather than "New chat on ChatGPT".
    await draft('What should I cook for lunch?');
    const automatic = await added('second cooking draft');
    assert.match(automatic.purpose, /^Meal planning/u, 'P61: the receipt does not name the task: ' + automatic.purpose);
    await chat.screenshot({ path: join(output, 'always-cooking-automatic.png') });
    // X04: the memory says it is added for you in ChatGPT, and Edit switches it to Suggest.
    const detail = async () => {
      await owner.goto(`${base}/owner.html`);
      await owner.locator('.memory-row').filter({ hasText: 'I am vegetarian.' }).click();
      const content = owner.locator('.memory-detail-content');
      await content.getByText('Sharing', { exact: true }).waitFor();
      return content;
    };
    const sharingValue = async () => (await detail()).locator('.group-rows li, .group-rows > *').filter({ hasText: 'ChatGPT' }).first().innerText();
    assert.match(await sharingValue(), /Always Add/u, 'X04: the memory does not show that bleib adds it automatically');
    await owner.screenshot({ path: join(output, 'always-memory-detail.png') });
    const choose = async (from, to) => {
      await owner.locator('.memory-detail-toolbar').getByRole('button', { name: 'Edit', exact: true }).click();
      const sheet = owner.getByRole('dialog');
      await sheet.getByRole('button', { name: `ChatGPT, ${from}`, exact: true }).click();
      await owner.getByRole('menuitemradio', { name: to, exact: true }).click();
      await sheet.getByRole('button', { name: 'Done', exact: true }).click();
      await sheet.waitFor({ state: 'detached' });
    };
    await choose('Always Add', 'Suggest');
    assert.match(await sharingValue(), /Suggest/u, 'X04: the switch-off does not show on the memory');
    await draft('What should I cook on Sunday?');
    await asks('What should I cook on Sunday?', 'X04: after Suggest on the memory the next cooking draft does not ask');
    await chat.screenshot({ path: join(output, 'always-memory-switched-off.png') });
    // On again from the memory, then off for the whole category in Settings → Sharing Defaults.
    await detail();
    await choose('Suggest', 'Always Add');
    await draft('What should I cook on Monday?');
    await added('cooking draft after switching back on');
    await owner.goto(`${base}/owner.html#settings/defaults`);
    const pane = owner.locator('[data-settings-pane="defaults"]');
    await pane.getByRole('button', { name: 'ChatGPT · Food, Always Add', exact: true }).click();
    await owner.getByRole('menuitemradio', { name: 'Suggest', exact: true }).click();
    await pane.getByRole('button', { name: 'ChatGPT · Food, Suggest', exact: true }).waitFor();
    await owner.screenshot({ path: join(output, 'always-category-switched-off.png') });
    assert.match(await sharingValue(), /Suggest/u, 'X04: the category switch-off does not show on the memory');
    await draft('What should I cook on Tuesday?');
    await asks('What should I cook on Tuesday?', 'X04: after the category switch-off the next cooking draft does not ask');
    // P61: another account or workspace of the same AI never inherits it; on again in this one, they still ask.
    await owner.goto(`${base}/owner.html#settings/defaults`);
    await pane.getByRole('button', { name: 'ChatGPT · Food, Suggest', exact: true }).click();
    await owner.getByRole('menuitemradio', { name: 'Always Add', exact: true }).click();
    await draft('What should I cook on Wednesday?');
    await added('cooking draft after the category is back on');
    for (const query of ['?otherAccount=1', '?otherWorkspace=1']) {
      await draft('What should I cook on Thursday?', query);
      await asks('What should I cook on Thursday?', `P61: ${query} got the diet without asking`);
    }
    console.log(JSON.stringify({ alwaysAddScope: 'P61 and X04 hold' }));
  } finally {
    await browser?.close();
    await rm(path, { recursive: true, force: true });
  }
}
