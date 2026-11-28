import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { skipFirstImport } from './first-import.mjs';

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
  await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
  await owner.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
  await skipFirstImport(owner);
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
    await owner.evaluate(async () => {
      await chrome.storage.local.set({ providerTextConsentV1: true });
      await chrome.runtime.sendMessage({ action: 'consent-status' });
    });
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
    const latest = async (insertion = 'confirmed') => waitFor(async () => {
      const { items } = await command({ action: 'receipts', offset: 0 });
      return items[0]?.insertion === insertion && items[0];
    }, 'No matching insertion receipt');
    const optIn = async (href, text = query) => {
      let previous;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) {
          await open(href);
          await type(text);
          await expectAsk(text);
        }
        const always = await control('button', 'Always Add');
        assert.equal(Boolean(always), attempt === 2, 'Always add appears after two confirmed one-time additions of this kind');
        await click('button', attempt === 2 ? 'Always Add' : 'Add');
        await waitFor(() => control('heading', 'Added'), 'Missing added confirmation');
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
      await chat.reload();
      await type();
      await chat.waitForFunction(() => document.querySelector('[role="textbox"]').innerText.startsWith('About me: '));
      const added = await latest();
      assert.equal(added.browser_share_mode, 'automatic');
      assert.equal(added.decisions[0].mode, 'automatic');
      assert.equal(added.browser_account_hint, first.destination.split('/').at(-1));
      assert.notEqual(added.receipt_id, first.receipt_id);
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
    await expectAsk(privateDraft);
    assert.equal(await control('button', 'Always Add'), undefined);
    assert.equal((await command({ action: 'memory-detail', id: health })).privateEntry, true);
    cases++;
    console.log(JSON.stringify({ stableAutomatic: cases, providers: Object.keys(sites) }));
  } finally {
    await browser?.close();
    await rm(path, { recursive: true, force: true });
  }
}
