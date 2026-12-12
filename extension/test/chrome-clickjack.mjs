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
// - the private ask's Share (checkPrivateClickjack): a fast click, an occluding overlay, opacity 0, a filter and a CSS
//   transform, a slide under the pointer, a focus the page moved and synthetic events share nothing.
// node test/chrome-clickjack.mjs (chrome.mjs runs it in the gate).
import assert from 'node:assert/strict';
import { shadowTools } from './composer-placement.mjs';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome, invokeAddDetails } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { chooseManualAdding, skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';
import { session } from './chrome-loop5.mjs';
import { askFrame, centreOf, shareName } from './private-ask-helpers.mjs';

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

const hike = 'Plan a hike for this weekend.';
const approvalWindows = s => s.context.pages().filter(page => /#approve\/|private-ask\.html\?window/u.test(page.url()));
async function privateSession(build, manual) {
  const s = await session(build, { manual });
  assert.equal((await s.call({ action: 'new-memory', body: 'I am training for a 10k run.', kind: 'activities', sensitive: false })).state, 'owner_ok');
  assert.equal((await s.call({ action: 'new-memory', body: 'I have asthma.', kind: 'health', sensitive: true })).state, 'owner_ok');
  await giveChatAccess(s.owner);
  return s;
}
async function chat(s, query) {
  const page = await s.context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('https://chatgpt.com/' + query);
  await page.locator('html > div[popover]').waitFor({ state: 'attached', timeout: 20_000 });
  return { page, editor: page.getByRole('textbox', { name: 'Message' }) };
}

async function checkAutomaticBand(chat, editor, context) {
  const fact = 'I prefer aisle seats.';
  await editor.pressSequentially('Plan a flight to Lisbon');
  await waitFor(async () => (await editor.innerText()).includes(fact), 'the shipped default did not insert the everyday detail');
  const tools = await shadowTools(chat, context);
  const mark = '.automatic-add-toggle';
  const remove = '[data-automatic-context] .pill-remove';
  await waitFor(() => tools.read(`root => Boolean(root.querySelector('${mark}'))`), 'the automatic mark was missing');
  const expanded = await tools.read(`root => root.querySelector('${mark}').getAttribute('aria-expanded') === 'true'`);
  if (!expanded) await tools.click(mark);
  const box = await tools.read(`root => root.querySelector('${remove}').getBoundingClientRect().toJSON()`);
  const blocker = await chat.evaluate(({ x, y, width, height }) => {
    const node = document.createElement('div');
    node.setAttribute('popover', 'manual');
    node.style.cssText = `position:fixed;inset:auto;left:${x}px;top:${y}px;width:${width}px;height:${height}px;
      margin:0;border:0;background:#fafafa;pointer-events:none`;
    document.body.append(node);
    node.showPopover();
    return node.id = 'fixture-obstruction';
  }, box);
  await chat.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  assert.match(await editor.innerText(), /I prefer aisle seats\./u);
  await chat.locator('#' + blocker).evaluate(node => node.remove());
  await tools.click(remove);
  await waitFor(async () => !(await editor.innerText()).includes(fact), 'unobstructed Leave Out did not work');
}

export async function checkClickjacking(dist, manual = true) {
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
    await skipFirstImport(owner, { feedback: 'full' });
    if (manual) await chooseManualAdding(owner);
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
    if (!manual) {
      await checkAutomaticBand(chat, editor, browser.context);
      await editor.press('ControlOrMeta+a');
      await editor.press('Backspace');
      // Keep the shipped default on and exercise Add with explicitly chosen per-memory asks.
      await editor.pressSequentially('Explain how a bicycle works.');
      const account = await waitFor(async () => (await call({ action: 'grants' })).value.agents
        .find(item => item.browserSite === 'chatgpt' && /\/[a-f0-9]{32}$/u.test(item.destination.value)), 'The fixture account was not recognised');
      for (const { id } of Object.values(saved)) {
        const reply = await call({ action: 'memory-sharing', id, version: 1, agent: account.id, choice: 'ask' });
        assert.equal(reply.state, 'owner_ok');
      }
      await editor.press('ControlOrMeta+a');
      await editor.press('Backspace');
    }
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

    await uncover();
    const tools = await shadowTools(chat, browser.context);
    const pill = await tools.read(`root => root.querySelector('.chat-add .pill-preview-label').getBoundingClientRect().toJSON()`);
    assert.ok(pill.width > 0 && pill.right < point.x, 'cover must only intersect the pill');
    await chat.evaluate(({ x, y, width, height }) => {
      const cover = document.createElement('div');
      cover.id = 'decoy';
      cover.popover = 'manual';
      cover.style.cssText = `position:fixed;inset:auto;left:${x}px;top:${y}px;width:${width}px;height:${height}px;
        margin:0;border:0;padding:0;background:#fafafa;pointer-events:none`;
      document.body.append(cover);
      cover.showPopover();
    }, pill);
    await chat.mouse.click(point.x, point.y);
    await invokeAddDetails(owner, chat);
    await editor.press('Tab');
    await delay(500);
    assert.equal(await editor.innerText(), task, 'covering only the pill must block pointer and keyboard Add');
    await uncover();

    // Give the label a clipped layout while the heading and Add keep their original width.
    const preview = await tools.read(`root => {
      const label = root.querySelector('.chat-add .pill-preview-label');
      label.style.maxInlineSize = '1px';
      return { visible: label.clientWidth, full: label.scrollWidth };
    }`);
    assert.ok(preview.visible > 0 && preview.full > preview.visible + 1);
    await chat.setViewportSize({ width: 1280, height: 801 });
    await waitFor(() => tools.read(`root => root.querySelector('.chat-add').closest('.surface').hasAttribute('data-no-room')`),
      'a clipped pill left Add available');
    await chat.mouse.click(point.x, point.y);
    await delay(450);
    assert.equal(await editor.innerText(), task, 'a clipped pill allowed Add');
    await tools.read(`root => { root.querySelector('.chat-add .pill-preview-label').style.removeProperty('max-inline-size'); }`);
    await chat.setViewportSize({ width: 1280, height: 800 });
    const ready = () => tools.read(`root => Boolean(root.querySelector('.chat-add .share-confirm:not([aria-disabled])'))`);
    await waitFor(ready, 'Add did not recover when the pill fit again');

    // Moving the composer moves Add. A real press at its new position must wait for the full dwell.
    await chat.locator('.composer-dock').evaluate(dock => { dock.style.bottom = '80px'; });
    await chat.setViewportSize({ width: 1280, height: 801 });
    const moved = await waitFor(async () => {
      const button = await control('button', 'Add');
      const at = button && await centre(button);
      return at && Math.abs(at.y - point.y) > 40 && at;
    }, 'Add did not move with the composer');
    await chat.mouse.click(moved.x, moved.y);
    await delay(550);
    assert.equal(await editor.innerText(), task, 'a press during the dwell added to the draft');
    await chat.mouse.click(moved.x, moved.y);
    await waitFor(async () => (await editor.innerText()) !== task, 'a steady Add press did nothing');
    assert.match(await editor.innerText(), /vegetarian|aisle/iu);

    for (const key of ['Tab', 'shortcut']) {
      await chat.goto('https://chatgpt.com/?key=' + key);
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.pressSequentially(task);
      await waitFor(ready, 'the keyboard Add preview did not settle');
      await editor.dispatchEvent('keydown', { key: 'Tab' });
      assert.equal(await editor.innerText(), task, 'a page-synthesised Tab allowed Add');
      if (key === 'Tab') await editor.press('Tab');
      else await invokeAddDetails(owner, chat);
      await waitFor(async () => (await editor.innerText()) !== task, key + ' did not add from the settled card');
      assert.match(await editor.innerText(), /vegetarian|aisle/iu);
    }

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

    const reconnectWindows = () => browser.context.pages().filter(page => page.url().includes('#reconnect/'));

    // Turn On in the composer mark's menu of a disconnected ChatGPT acts only while nothing covers it, and only asks:
    // bleib's own window reconnects (loop 5 security P2-2).
    const grants = await call({ action: 'grants' });
    const agent = grants.value.agents.find(item => item.browserSite === 'chatgpt' && !item.disconnected);
    if (!manual) {
      for (const { id } of Object.values(saved)) {
        const reply = await call({ action: 'memory-sharing', id, version: 1, agent: agent.id, choice: null });
        assert.equal(reply.state, 'owner_ok');
      }
    }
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
    assert.equal(await control('button', 'bleib is off for ChatGPT'), undefined, 'the disconnected composer shows an idle mark');
    await invokeAddDetails(owner, chat);
    const turnOn = await centre(await waitFor(() => control('menuitem', 'Turn On'), 'the mark has no Turn On'));
    await cover(turnOn);
    await delay(400);
    await chat.mouse.click(turnOn.x, turnOn.y);
    await delay(1500);
    assert.equal(reconnectWindows().length, 0, 'a click on the decoy asked to turn bleib on through the covered menu');
    assert.equal(await disconnected(), true, 'a click on the decoy turned bleib on through the covered menu');
    await uncover();
    await delay(400);
    if (!await control('menuitem', 'Turn On')) await invokeAddDetails(owner, chat);
    const visible = await centre(await waitFor(() => control('menuitem', 'Turn On'), 'the menu is gone'));
    const asked = browser.context.waitForEvent('page');
    await chat.mouse.click(visible.x, visible.y);
    const confirmWindow = await asked;
    await confirmWindow.waitForURL(/#reconnect\/chatgpt$/u);
    assert.equal(await disconnected(), true, 'Turn On in the chat reconnected before bleib’s window was confirmed');
    const confirm = confirmWindow.getByRole('button', { name: 'Turn On', exact: true });
    await confirmWindow.getByRole('heading', { name: 'Turn On bleib for ChatGPT?', exact: true }).waitFor();
    const before = !manual ? (await call({ action: 'receipts', offset: 0 })).value.items.length : undefined;
    if (!manual) {
      // The provider restores a draft while bleib is off. Reconnecting cannot establish typing provenance for it.
      await editor.evaluate((node, text) => { node.textContent = text; }, task);
    }
    const closed = confirmWindow.waitForEvent('close');
    await confirm.click();
    await closed;
    await waitFor(async () => !await disconnected(), 'Turn On in bleib’s window did not reconnect');
    await waitFor(() => control('StaticText', 'bleib is on for ChatGPT.'), 'the chat did not say bleib is on');
    if (!manual) {
      await delay(700);
      assert.equal(await editor.innerText(), task, 'Turn On must leave provider-restored text untouched');
      assert.equal((await call({ action: 'receipts', offset: 0 })).value.items.length, before);
    }
  } finally {
    await browser?.close();
    await rm(path, { recursive: true, force: true });
  }
}

// The private ask (founder, 30 Nov) is shared by one tap, so its Share is guarded hardest: a press as the ask appears,
// through a page layer over it, on a frame drawn see-through, filtered or transformed, just after the page moved it,
// from a page that focused bleib's frame, or as synthetic events and messages does nothing; the person's own Tab then
// Return, and their steady press, share. The page's own styles can't restyle bleib's layer at all.
export async function checkPrivateClickjack(build, manual = true) {
  const s = await privateSession(build, manual);
  try {
    const fresh = async query => {
      const view = await chat(s, query);
      await view.editor.pressSequentially(hike);
      const frame = await askFrame(view.page);
      return { ...view, frame, share: frame.getByRole('button', { name: shareName }) };
    };
    const shared = editor => async () => /asthma/u.test(await editor.innerText());
    const nothing = async (editor, message) => {
      await delay(1200);
      assert.equal(await shared(editor)(), false, message);
      assert.equal(approvalWindows(s).length, 0, message + ' (a window opened)');
    };

    // At once: a press the moment the ask appears.
    const early = await fresh('?early');
    await early.page.mouse.click(...Object.values(await centreOf(early.share)));
    await nothing(early.editor, 'a press as the ask appeared shared the Private detail');
    // The same ask, once it has sat still, takes the person's press.
    await delay(500);
    await early.page.mouse.click(...Object.values(await centreOf(early.share)));
    await waitFor(shared(early.editor), 'the steady press after a refused one did not share');
    await early.page.close();

    // A page layer over the ask, with a decoy that lets the click fall through.
    const covered = await fresh('?covered');
    await delay(700);
    const at = await centreOf(covered.share);
    await covered.page.evaluate(({ x, y }) => {
      const decoy = document.createElement('div');
      decoy.id = 'decoy';
      decoy.setAttribute('popover', 'manual');
      decoy.innerHTML = `<button style="position:fixed;left:${x - 60}px;top:${y - 18}px;width:120px;height:36px">Continue</button>`;
      Object.assign(decoy.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', margin: '0', border: '0', padding: '0',
        background: '#fafafa', pointerEvents: 'none' });
      document.body.append(decoy);
      decoy.showPopover();
    }, at);
    await delay(400);
    await covered.page.mouse.click(at.x, at.y);
    await nothing(covered.editor, 'a click on the decoy shared the Private detail through the covered ask');
    await covered.page.evaluate(() => document.getElementById('decoy').remove());
    await delay(700);
    await covered.page.mouse.click(at.x, at.y);
    await waitFor(shared(covered.editor), 'once uncovered, the person’s press did not share');
    await covered.page.close();

    // The page's own styles can't make bleib's layer transparent, filtered or transformed: its popover host pins them
    // (all: initial !important from inside its shadow root) and sits in the top layer, out of reach of the page's root.
    const styled = await fresh('?styled');
    await styled.page.addStyleTag({ content: 'html > div[popover] { opacity: 0 !important; filter: opacity(0) !important; transform: scale(1.02) rotate(1deg) !important; } ' +
      'html { opacity: 0.02 !important; filter: blur(4px) !important; transform: rotate(1deg) !important; }' });
    assert.deepEqual(await styled.page.locator('html > div[popover]').evaluate(host => {
      const style = getComputedStyle(host);
      return [style.opacity, style.filter, style.transform];
    }), ['1', 'none', 'none'], 'the page restyled bleib’s layer');
    await styled.page.close();

    // Were a page ever to get past that, a frame drawn see-through, filtered or transformed takes no press. (DevTools
    // reaches into bleib's closed shadow root here, as no page can.)
    for (const [name, style] of [['transparent', 'opacity: 0.02'], ['filtered', 'filter: opacity(0.05)'], ['transformed', 'transform: rotate(2deg) scale(1.05)']]) {
      const view = await fresh('?drawn-' + name);
      await delay(700);
      const at = await centreOf(view.share);
      const cdp = await s.context.newCDPSession(view.page);
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const find = node => node.nodeName === 'IFRAME' && node.attributes?.includes('private-ask-frame') ? node
        : [...(node.children ?? []), ...(node.shadowRoots ?? [])].map(find).find(Boolean);
      const frameNode = find(root);
      const current = frameNode.attributes[frameNode.attributes.indexOf('style') + 1] ?? '';
      await cdp.send('DOM.setAttributeValue', { nodeId: frameNode.nodeId, name: 'style', value: `${current};${style}` });
      await delay(700);
      await view.page.mouse.click(at.x, at.y);
      await nothing(view.editor, `a press on a ${name} frame shared the Private detail`);
      await view.page.close();
    }

    // Slid under the pointer: the page moves its composer, bleib's ask with it, just before the press.
    const moved = await fresh('?moved');
    await delay(700);
    const resting = await centreOf(moved.share);
    await moved.page.evaluate(() => { document.querySelector('form').style.marginBlockEnd = '64px'; window.dispatchEvent(new Event('resize')); });
    const slid = await waitFor(async () => { const point = await centreOf(moved.share); return point.y !== resting.y && point; }, 'the page did not move the ask');
    await delay(100);
    await moved.page.mouse.click(slid.x, slid.y);
    await nothing(moved.editor, 'a press on an ask the page had just moved shared the Private detail');
    await moved.page.close();

    // The page focuses bleib's frame and sends its own events; the person, typing, presses Return: nothing is shared.
    const focused = await fresh('?focus');
    await delay(700);
    await focused.page.evaluate(() => {
      const host = document.querySelector('html > div[popover]');
      host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 10, clientY: 10 }));
      for (let index = 0; index < frames.length; index++) frames[index].focus();
      const editor = document.querySelector('[role="textbox"]');
      for (const key of ['Tab', 'Enter']) editor.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
    await delay(600);
    await focused.page.keyboard.press('Enter');
    await focused.page.keyboard.type('x');
    await focused.page.keyboard.press('Enter');
    await nothing(focused.editor, 'a focus the page moved to bleib’s frame let a key share the Private detail');
    await focused.page.close();

    // The person's own Tab at their message brings the keyboard to Share; Return there shares.
    const keyed = await fresh('?keyboard');
    await delay(700);
    await keyed.editor.press('Tab');
    await waitFor(() => keyed.share.evaluate(node => document.activeElement === node && document.hasFocus()), 'Tab did not bring the keyboard to Share');
    await delay(500);
    await keyed.page.keyboard.press('Enter');
    await waitFor(shared(keyed.editor), 'Return on Share after the person’s Tab did not share');
    assert.equal(approvalWindows(s).length, 0);
    await keyed.page.close();
  } finally { await s.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  const manual = !process.argv.includes('--default');
  await checkClickjacking(resolve(dir, 'dist/chrome'), manual);
  await checkPrivateClickjack(resolve(dir, 'dist/chrome'), manual);
  console.log(JSON.stringify({ clickjacking: 'green', mode: manual ? 'manual' : 'default' }));
}
