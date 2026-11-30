// The in-page ask on a hostile page, in Google Chrome with the store build's closed shadow root (loop 4 security
// P2-1, P2-2):
// - window.find cannot test which details the ask shows: its pill labels are generated content, still read by
//   screen readers;
// - a page popover opened over the ask with a decoy and pointer-events: none swallows nothing: a real click on the
//   decoy leaves the draft untouched;
// - once the cover is gone, the same click on Add adds, so the guard never blocks a person who can see the ask;
// - P2-4: rewriting the vault's marker or the AI's credential scope in storage.local changes nothing, and neither does
//   rewriting Chat Access consent, a pause or the ask's exclusions there: the worker decides from its own copy and puts
//   the mirror back;
// - the same guard covers what a press starts beyond the draft: Add on a Private detail, which shares it on that press
//   alone (founder, 30 Nov), and so also refuses a press made as the ask appears or just after the page moved it, and
//   Turn On in the composer mark's menu of a disconnected AI.
// node test/chrome-clickjack.mjs (chrome.mjs runs it in the gate).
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

const marker = '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>';
const phrase = 'offline clickjack fixture passphrase';

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value) return value;
    await delay(50);
  } while (performance.now() < expires);
  throw new Error(message);
}

export async function checkClickjacking(dist) {
  const path = await mkdtemp(join(tmpdir(), 'bleib-clickjack-'));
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
    await skipFirstImport(owner);
    const call = command => owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), command);
    const saved = {};
    for (const [body, category] of [['I prefer aisle seats.', 'travel'], ['I am vegetarian.', 'food']]) {
      const reply = await call({ action: 'new-memory', body, kind: 'preferences', category, sensitive: false });
      assert.equal(reply.state, 'owner_ok');
      saved[category] = reply.value;
    }
    await giveChatAccess(owner);

    const chat = await browser.context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    const cdp = await browser.context.newCDPSession(chat);
    await chat.goto('https://chatgpt.com/');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    const editor = chat.getByRole('textbox', { name: 'Message' });
    const task = 'Plan a weekend trip to Lisbon';
    await editor.pressSequentially(task);
    const control = async (role, name) => {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      return nodes.find(node => !node.ignored && node.role?.value === role && (name instanceof RegExp ? name.test(node.name?.value) : node.name?.value === name));
    };
    const add = await waitFor(() => control('button', 'Add'), 'The ask did not offer Add');
    const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: add.backendDOMNodeId });
    const point = { x: (border[0] + border[4]) / 2, y: (border[1] + border[5]) / 2 };

    // P2-2: the page probes for labels; the ask shows them and VoiceOver reads them, but window.find finds none.
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const spoken = nodes.map(node => node.name?.value ?? '').join(' | ');
    assert.match(spoken, /Vegetarian|Aisle/u, `the pills are read to assistive technology: ${spoken.slice(0, 400)}`);
    const found = await chat.evaluate(() => {
      const probe = word => { getSelection().removeAllRanges(); return window.find(word, false, false, true); };
      return { vegetarian: probe('Vegetarian'), aisle: probe('Aisle'), task: probe('Lisbon') };
    });
    assert.deepEqual(found, { vegetarian: false, aisle: false, task: true }, 'window.find tests which details the ask shows');

    // P2-1: a later page popover covers the ask with a decoy; the click falls through to where Add is. The page also
    // swallows the popover's toggle event before bleib can hear it (loop 5 security P2-1).
    const cover = at => chat.evaluate(({ x, y }) => {
      if (!window.swallowing) {
        window.swallowing = true;
        window.addEventListener('toggle', event => { if (event.target.id === 'decoy') event.stopImmediatePropagation(); }, true);
      }
      const decoy = document.createElement('div');
      decoy.id = 'decoy';
      decoy.setAttribute('popover', 'manual');
      decoy.innerHTML = `<button style="position:fixed;left:${x - 60}px;top:${y - 18}px;width:120px;height:36px">Continue</button>`;
      Object.assign(decoy.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', margin: '0', border: '0', padding: '0',
        background: '#fafafa', pointerEvents: 'none' });
      document.body.append(decoy);
      decoy.showPopover();
    }, at);
    const uncover = () => chat.evaluate(() => document.getElementById('decoy').remove());
    const centre = async node => {
      const { model: { border: edge } } = await cdp.send('DOM.getBoxModel', { backendNodeId: node.backendDOMNodeId });
      return { x: (edge[0] + edge[4]) / 2, y: (edge[1] + edge[5]) / 2 };
    };
    await cover(point);
    await delay(400);
    await chat.mouse.click(point.x, point.y);
    await delay(1500);
    assert.equal(await editor.innerText(), task, 'a click on the decoy added to the draft through the covered ask');
    assert.ok(await control('button', 'Add'), 'the covered ask is still waiting');

    // The cover goes; the person sees the ask and one click on Add adds.
    await uncover();
    await delay(400);
    await chat.mouse.click(point.x, point.y);
    await waitFor(async () => (await editor.innerText()) !== task, 'Add did nothing once the ask was visible again');
    assert.match(await editor.innerText(), /vegetarian|aisle/iu);

    // P2-4: storage.local is shared with content scripts. Rewriting the vault's marker, this AI's credential scope and
    // the app connection switch there neither fakes "storage lost", nor breaks the next ask, nor starts anything.
    await owner.evaluate(async () => {
      const { vaultRecovery } = await chrome.storage.local.get('vaultRecovery');
      await chrome.storage.local.set({ vaultRecovery: { ...vaultRecovery, id: 'forged', consentScope: 'forged' },
        'providerScope:chatgpt': 'forged', mcpEnabled: true });
    });
    const status = await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }));
    assert.equal(status?.value?.phase, 'ready', `a rewritten marker made bleib report ${JSON.stringify(status?.value?.phase)}`);
    await chat.goto('https://chatgpt.com/?again');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    await editor.pressSequentially('Plan a weekend trip to Porto');
    await waitFor(() => control('button', 'Add'), 'a rewritten credential scope silenced the next ask');

    // P2-4, the rest: Chat Access consent, ChatGPT's pause and the ask's exclusions, rewritten in storage.local as a
    // compromised renderer could, decide nothing, and the worker puts the mirror back for the open tabs.
    const forged = { 'muted:chatgpt': true, askPreferencesV1: { hosts: [{ host: 'chatgpt.com', site: 'chatgpt', at: Date.now() }], kinds: [], tabAdds: false } };
    await owner.evaluate(async values => {
      await chrome.storage.local.remove('providerTextConsentV1');
      await chrome.storage.local.set(values);
    }, forged);
    assert.equal((await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'consent-status' })))?.state !== 'consent_required', true,
      'a removed consent in storage.local switched Chat Access off');
    await waitFor(() => owner.evaluate(async () => {
      const mirror = await chrome.storage.local.get(['providerTextConsentV1', 'muted:chatgpt', 'askPreferencesV1']);
      return mirror.providerTextConsentV1 === true && !mirror['muted:chatgpt'] && !mirror.askPreferencesV1?.hosts?.length;
    }), 'the worker left the rewritten consent, pause and exclusions in storage.local');
    await chat.goto('https://chatgpt.com/?forged');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    await editor.pressSequentially('Plan a weekend trip to Madrid');
    await waitFor(() => control('button', 'Add'), 'a rewritten consent, pause or exclusion silenced the next ask');

    // A Private detail goes in on the person's own tap with no further check (founder, 30 Nov), so its Add is guarded
    // hardest: a covered Add shares nothing, nor does a press the moment the ask appears or just after the page slid
    // the ask under the pointer; the visible, steady Add shares it, with no window.
    const vegetarian = saved.food;
    assert.equal((await call({ action: 'edit', id: vegetarian.id, version: vegetarian.version ?? 1, title: 'I am vegetarian.',
      body: 'I am vegetarian.', kind: 'preferences', category: 'food', sensitive: true })).state, 'owner_ok');
    const privateTask = 'What should I cook tonight?';
    const approvals = () => browser.context.pages().filter(page => page.url().includes('#approve/')).length;
    const reconnectWindows = () => browser.context.pages().filter(page => page.url().includes('#reconnect/'));
    const privateAsk = async query => {
      await chat.goto('https://chatgpt.com/' + query);
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.pressSequentially(privateTask);
      return centre(await waitFor(() => control('button', 'Add'), 'no ask for the Private detail'));
    };
    const shared = async () => /vegetarian/u.test(await editor.innerText());
    // At once: the ask has only just appeared.
    const early = await privateAsk('?private-early');
    await chat.mouse.click(early.x, early.y);
    await delay(1200);
    assert.equal(await shared(), false, 'a press as the ask appeared shared the Private detail');
    // Covered by a page layer.
    const privateAdd = await privateAsk('?private');
    await delay(700);
    await cover(privateAdd);
    await delay(400);
    await chat.mouse.click(privateAdd.x, privateAdd.y);
    await delay(1500);
    assert.equal(await shared(), false, 'a click on the decoy shared the Private detail through the covered ask');
    assert.equal(approvals(), 0, 'a click on the decoy opened a window through the covered ask');
    await uncover();
    // Slid under the pointer: the page moves its composer, and bleib's ask with it, just before the press.
    await delay(700);
    await chat.evaluate(() => { document.querySelector('form').style.marginBlockEnd = '48px'; });
    await delay(120);
    const moved = await centre(await control('button', 'Add'));
    await chat.mouse.click(moved.x, moved.y);
    await delay(1200);
    assert.equal(await shared(), false, 'a press on an ask the page had just moved shared the Private detail');
    // The person's own press on the visible, steady Add shares it, with no window.
    await delay(700);
    const steady = await centre(await control('button', 'Add'));
    await chat.mouse.click(steady.x, steady.y);
    await waitFor(shared, 'the person’s tap on the visible Add did not share the Private detail');
    assert.equal(approvals(), 0, 'a Private detail still opened the approval window');

    // Turn On in the composer mark's menu of a disconnected ChatGPT acts only while nothing covers it, and only asks:
    // bleib's own window reconnects (loop 5 security P2-2).
    const grants = await call({ action: 'grants' });
    const agent = grants.value.agents.find(item => item.browserSite === 'chatgpt' && !item.disconnected);
    assert.equal((await call({ action: 'revoke', target: agent.id })).state, 'owner_ok');
    const disconnected = async () => (await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'disconnected-sites' }))).value.includes('chatgpt');
    await waitFor(disconnected, 'ChatGPT did not disconnect');
    const contexts = new Map();
    cdp.on('Runtime.executionContextCreated', ({ context }) => contexts.set(context.id, context));
    cdp.on('Runtime.executionContextsCleared', () => contexts.clear());
    await cdp.send('Runtime.enable');
    await chat.goto('https://chatgpt.com/?off');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    // The content-script world, as a compromised page renderer can run it, can't undo Disconnect by itself.
    const isolated = [...contexts.values()].reverse().find(item => item.auxData?.type === 'isolated' && item.origin === `chrome-extension://${id}`);
    assert.ok(isolated, 'no bleib content-script world on the page');
    const reconnectForge = await cdp.send('Runtime.evaluate', { contextId: isolated.id, awaitPromise: true, returnByValue: true, expression:
      `chrome.runtime.sendMessage({ action: 'reconnect-site', href: location.href, document: crypto.randomUUID() })` });
    await delay(800);
    assert.equal(await disconnected(), true, `the content-script world reconnected ChatGPT: ${JSON.stringify(reconnectForge.result?.value)}`);
    for (const page of reconnectWindows()) await page.close();
    await editor.click();
    const mark = await waitFor(() => control('button', 'bleib is off for ChatGPT'), 'the composer mark does not say bleib is off');
    const markAt = await centre(mark);
    await chat.mouse.click(markAt.x, markAt.y);
    const turnOn = await centre(await waitFor(() => control('menuitem', 'Turn On'), 'the mark has no Turn On'));
    await cover(turnOn);
    await delay(400);
    await chat.mouse.click(turnOn.x, turnOn.y);
    await delay(1500);
    assert.equal(reconnectWindows().length, 0, 'a click on the decoy asked to turn bleib on through the covered menu');
    assert.equal(await disconnected(), true, 'a click on the decoy turned bleib on through the covered menu');
    await uncover();
    await delay(400);
    if (!await control('menuitem', 'Turn On')) await chat.mouse.click(markAt.x, markAt.y);
    const visible = await centre(await waitFor(() => control('menuitem', 'Turn On'), 'the menu is gone'));
    const asked = browser.context.waitForEvent('page');
    await chat.mouse.click(visible.x, visible.y);
    const confirmWindow = await asked;
    await confirmWindow.waitForURL(/#reconnect\/chatgpt$/u);
    assert.equal(await disconnected(), true, 'Turn On in the chat reconnected before bleib’s window was confirmed');
    const confirm = confirmWindow.getByRole('button', { name: 'Turn On', exact: true });
    await confirmWindow.getByRole('heading', { name: 'Turn On bleib for ChatGPT?', exact: true }).waitFor();
    const closed = confirmWindow.waitForEvent('close');
    await confirm.click();
    await closed;
    await waitFor(async () => !await disconnected(), 'Turn On in bleib’s window did not reconnect');
    await waitFor(() => control('StaticText', 'bleib is on for ChatGPT.'), 'the chat did not say bleib is on');
  } finally {
    await browser?.close();
    await rm(path, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  await checkClickjacking(resolve(dir, 'dist/chrome'));
  console.log(JSON.stringify({ clickjacking: 'green' }));
}
