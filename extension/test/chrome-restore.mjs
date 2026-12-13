// Promise audit P46/X07 in Google Chrome: a backup and recovery kit from one profile bring every memory, privacy flag,
// receipt and its sent state back in a brand-new profile, through setup's Restore, for the downloaded backup and the
// folder backup's copy, for a passkey bleib and a passphrase bleib; Settings → Restore from Backup… opens the same files.
// node test/chrome-restore.mjs (chrome.mjs runs it in the gate).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { chooseManualAdding, skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const phrase = 'offline restore round trip passphrase';
const chatgpt = 'https://chatgpt.com/';
const marker = '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>';
const folderName = 'restore-test';

async function waitFor(read, message, timeout = 10_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(50);
  } while (performance.now() < expires);
  throw new Error(message);
}

export async function profile(path) {
  const browser = await brandedChrome();
  try {
    // Chrome's real folder handle, write and read-back APIs, with the private origin folder standing in for the system picker.
    await browser.context.addInitScript(name => {
      if (location.protocol === 'chrome-extension:') window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
    }, folderName);
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      if (url.host !== 'chatgpt.com') return route.abort();
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths.chatgpt.chat, url.origin)).replace('</main>', marker + '</main>') });
    });
    const id = await browser.install(path);
    const owner = await waitFor(() => browser.context.pages().find(page => page.url() === `chrome-extension://${id}/owner.html`), 'Setup did not open');
    await owner.waitForLoadState();
    const command = async value => {
      const reply = await owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), value);
      assert.equal(reply.state, 'owner_ok', `${value.action}: ${JSON.stringify(reply)}`);
      return reply.value;
    };
    return { browser, owner, command };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export async function virtualAuthenticator(browser, owner) {
  const cdp = await browser.context.newCDPSession(owner);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'usb', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true,
  } });
  return { cdp, authenticatorId };
}

export async function createVault(browser, owner, method, passphrase = phrase) {
  let authenticator;
  if (method === 'passkey') {
    authenticator = await virtualAuthenticator(browser, owner);
    await owner.getByRole('button', { name: 'Continue with Passkey', exact: true }).click({ timeout: 10_000 });
  } else {
    await owner.getByRole('button', { name: 'Other Options', exact: true }).click();
    await owner.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
    await chooseOwnPassphrase(owner);
    await owner.getByLabel('Passphrase', { exact: true }).first().fill(passphrase);
    await owner.getByLabel('Confirm').fill(passphrase);
    await owner.getByRole('button', { name: 'Create Your bleib', exact: true }).click();
  }
  await skipFirstImport(owner, { feedback: 'full' });
  return authenticator;
}

// Every memory, as the vault keeps it, without the file it lives in and the sharing choices that name this profile's apps.
export async function snapshot(command) {
  const pages = async action => {
    const items = [];
    for (let offset = 0; offset !== null;) {
      const page = await command({ action, offset });
      items.push(...page.items);
      offset = page.next;
    }
    return items;
  };
  const entries = (await pages('entries')).map(({ file: _file, digest: _digest, sharing: _sharing, ...entry }) => entry)
    .sort((a, b) => a.id.localeCompare(b.id));
  const receipts = await pages('receipts');
  const proposals = (await pages('proposals')).map(item => item.content).sort();
  // What the library shows as Private.
  const privacy = Object.fromEntries((await pages('memory-index')).map(item => [item.title, item.privateEntry]));
  return { entries, receipts, proposals, privacy, privateKinds: (await command({ action: 'private-kinds' })).sort(),
    rules: (await command({ action: 'rules' })).map(rule => rule.text).sort() };
}

async function shadowTools(chat, cdp) {
  const inShadow = async (declaration, args = []) => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const roots = [];
    const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
    walk(root);
    for (const shadow of roots) {
      const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
      const { result } = await cdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
        arguments: [{ objectId: object.objectId }, ...args.map(value => ({ value }))], returnByValue: true, awaitPromise: true });
      if (result.value !== undefined && result.value !== null) return result.value;
    }
  };
  const waitShadow = selector => waitFor(() => inShadow('function (root, selector) { return root.querySelector(selector)?.checkVisibility() || null; }', [selector]),
    'Missing ' + selector);
  const clickShadow = async selector => {
    const box = await inShadow('function (root, selector) { const box = root.querySelector(selector)?.getBoundingClientRect(); return box && [box.left + box.width / 2, box.top + box.height / 2]; }', [selector]);
    if (!box) throw new Error('Cannot click ' + selector);
    await chat.mouse.click(box[0], box[1]);
    await chat.mouse.move(1, 1);
  };
  return { waitShadow, clickShadow };
}

// Writes a memory through every path that stores a different shape.
async function fill(browser, owner, command) {
  for (const [body, kind, category] of [['I prefer aisle seats.', 'preferences', 'travel'], ['I am vegetarian.', 'preferences', 'food']]) {
    await command({ action: 'new-memory', body, kind, category, sensitive: false });
  }
  // Tell bleib, as a person types it in New memory.
  await owner.locator('.owner-nav').getByRole('link', { name: 'Your bleib', exact: true }).click();
  await owner.getByRole('button', { name: 'New memory', exact: true }).click();
  const tell = owner.locator('dialog.chat-sheet');
  await tell.locator('textarea').fill('I love anchovies');
  await tell.locator('textarea').press('Enter');
  await tell.locator('.chat-saved .pill').waitFor();
  await owner.keyboard.press('Escape');
  // Tell bleib saves a sensitive detail at once, as Private.
  const told = await command({ action: 'capture-memory', note: 'I have asthma.' });
  assert.equal(told.state, 'saved');
  assert.equal(told.private, true);
  // A private memory, a kind kept private, an edit and Always add.
  await command({ action: 'new-memory', body: 'My salary is confidential.', kind: 'finances', sensitive: true });
  // An everyday detail the person chose to keep Private: only the flag, not its words, says so.
  await command({ action: 'new-memory', body: 'I prefer quiet hotels.', kind: 'preferences', sensitive: true });
  await command({ action: 'mark-private', kinds: ['relationships'] });
  const { id: work } = await command({ action: 'new-memory', body: 'I work as an editor.', kind: 'work', sensitive: false });
  await command({ action: 'edit', id: work, version: 1, title: 'Editor', body: 'I work as a senior editor.', kind: 'work', sensitive: false });
  const food = (await command({ action: 'memory-index', offset: 0 })).items.find(item => item.title === 'I am vegetarian.');
  await command({ action: 'always-add', id: food.id, version: food.version, enabled: true });
  // Imports: a provider export, answers kept per AI, pasted memories left for review.
  await command({ action: 'import-provider-export', provider: 'Gemini', entries: [{ content: 'I live in Lisbon.', source: 'memory' }] });
  for (const [provider, fact] of [['ChatGPT', 'I prefer short answers.'], ['Claude', 'I prefer long answers.']]) {
    const plan = await command({ action: 'guided-import-preview', facts: [fact] });
    await command({ action: 'guided-import-save', provider, facts: [fact], revision: plan.revision, selection: [{ index: 0 }] });
  }
  await command({ action: 'paste', provider: 'ChatGPT', body: '- I like jazz\n- I have two cats' });
  // Working rules: one of mine switched off, a rule pack, and a sharing rule.
  const rule = await command({ action: 'working-rule-save', text: 'Design: Keep controls compact.', fields: { target: 'all' } });
  await command({ action: 'working-rule-enabled', id: rule.id, version: 1, enabled: false });
  const pack = { format: 'bleib-rules', version: 1, name: 'Product style', publisher: 'Example', revision: 1,
    rules: [{ text: 'Copy: Use simple words.' }, { text: 'Design: Follow the team style.' }] };
  const staged = await command({ action: 'working-rules-preview', name: 'bleib-rules.json', text: JSON.stringify(pack) });
  await command({ action: 'working-rules-import', token: staged.token, selected: [0, 1] });
  const policy = await command({ action: 'preview-rule', text: 'never share finances' });
  await command({ action: 'save-rule', text: policy.text, fingerprint: policy.fingerprint });

  await shareTravelMemory(browser, owner, command, async (chat, editor) => {
    // A fresh composer keeps this capture independent of the draft used for the sent receipt.
    await chat.goto(chatgpt + '?quiet-save');
    await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
    const note = 'I prefer cold tea';
    await editor.pressSequentially(note, { delay: 15 });
    await chat.locator('#provider-send').click();
    // The setup data already fills the first page of entries.
    await waitFor(async () => (await snapshot(command)).entries.some(entry =>
      entry.automaticCapture && entry.captureAgentId !== 'owner' && entry.title === note), 'The sent preference was not saved');
  });
}

export async function shareTravelMemory(browser, owner, command, afterSend) {
  await giveChatAccess(owner);
  await chooseManualAdding(owner);
  const chat = await browser.context.newPage();
  await chat.setViewportSize({ width: 1280, height: 800 });
  const cdp = await browser.context.newCDPSession(chat);
  const { waitShadow, clickShadow } = await shadowTools(chat, cdp);
  await chat.goto(chatgpt);
  await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await editor.pressSequentially('Plan a weekend in Lisbon');
  const add = '.chat-ask.chat-add .share-confirm:not([aria-disabled])';
  await waitShadow(add);
  await clickShadow(add);
  await waitFor(async () => (await editor.innerText()).includes('I prefer aisle seats'), 'Add did not update the draft');
  await chat.locator('#provider-send').click();
  await waitFor(async () => (await command({ action: 'receipts', offset: 0 })).items[0]?.insertion === 'sent', 'The shared message was not recorded as sent');
  await afterSend?.(chat, editor);
  await chat.close();
}

async function settingsBackup(owner) {
  await owner.bringToFront();
  await owner.locator('.owner-nav').getByRole('link', { name: 'Settings', exact: true }).click();
  await owner.getByRole('button', { name: 'Backup and Recovery', exact: true }).click();
  const pane = owner.locator('[data-settings-pane="backup"]');
  await pane.locator('.grouped-list').first().waitFor();
  return pane;
}

// A proof sheet: the passkey answers on its own; a passphrase is typed.
async function confirmSheet(owner, method, primary, passphrase = phrase) {
  const sheet = owner.locator('dialog[open]');
  await sheet.waitFor();
  const button = sheet.getByRole('button', { name: primary, exact: true });
  // 0.9.11 P2: every confirm-it's-you sheet keeps its primary dimmed until the passphrase has text.
  if (method === 'passphrase') {
    await sheet.getByLabel('Passphrase', { exact: true }).waitFor();
    assert.equal(await button.isDisabled(), true, `${primary} is not dimmed while the passphrase is empty`);
    await sheet.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  }
  return { sheet, button };
}

export async function downloadRecoveryFiles(owner, method, folder, passphrase = phrase) {
  let pane = await settingsBackup(owner);
  // Save Recovery Kit…
  await pane.getByRole('button', { name: 'Save Recovery Kit…', exact: true }).click();
  const proof = await confirmSheet(owner, method, 'Save…', passphrase);
  const [kit] = await Promise.all([owner.waitForEvent('download'), proof.button.click()]);
  await kit.saveAs(join(folder, 'kit.txt'));
  // 0.9.11 P2: saved, the sheet closes by itself and the row says so.
  await proof.sheet.waitFor({ state: 'detached', timeout: 10_000 });
  await pane.getByText('Recovery kit saved', { exact: true }).waitFor();
  // Back Up Now downloads a verified copy directly for both unlock methods.
  pane = await settingsBackup(owner);
  const saved = owner.waitForEvent('download', { timeout: 20_000 });
  saved.catch(() => {});
  await pane.getByRole('button', { name: 'Back Up Now', exact: true }).click();
  assert.equal(await owner.locator('dialog[open]').count(), 0, 'Back Up Now opened a proof sheet');
  const problem = owner.locator('[role=alert]').filter({ hasText: /\S/u });
  const outcome = await Promise.race([saved.then(file => ({ file })),
    problem.first().waitFor({ timeout: 20_000 }).then(async () => ({ problem: await problem.first().textContent() }), () => new Promise(() => {}))]);
  if (outcome.problem) throw new Error('Back Up Now: ' + outcome.problem);
  const backup = outcome.file;
  await backup.saveAs(join(folder, 'backup.age'));
  await owner.locator('.status-banner').getByText('Backup verified', { exact: true }).waitFor({ timeout: 20_000 });
  await pane.getByText(/^Last verified /u).waitFor();
  // 0.9.11 P2: the automatic backups row agrees at once; it never says "No backup yet" beside "Last verified".
  await pane.getByRole('status').filter({ hasText: /^Last backup today at /u }).waitFor({ timeout: 5000 });
  assert.equal(await pane.getByText('No backup yet', { exact: true }).count(), 0, 'Backup and Recovery shows two dates that disagree');
  return { kit: join(folder, 'kit.txt'), download: join(folder, 'backup.age') };
}

async function saveFiles(owner, method, folder) {
  const files = await downloadRecoveryFiles(owner, method, folder);
  // The automatic folder backup writes its own verified copy.
  const pane = await settingsBackup(owner);
  await pane.getByRole('button', { name: 'Choose…', exact: true }).click();
  await pane.getByRole('switch', { name: 'Automatic backups', exact: true }).waitFor();
  await owner.waitForFunction(() => document.querySelector('[data-settings-pane="backup"] input[role="switch"]')?.checked);
  assert.equal(await owner.locator('dialog[open]').count(), 0, 'Folder pick opened a proof sheet');
  const bytes = await owner.evaluate(async name => {
    const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
    const files = [];
    for await (const handle of directory.values()) if (handle.kind === 'file' && handle.name.endsWith('.age')) files.push(await handle.getFile());
    return files.length === 1 ? [...new Uint8Array(await files[0].arrayBuffer())] : files.map(file => file.name);
  }, folderName);
  assert.ok(typeof bytes[0] === 'number', 'The folder holds one backup: ' + JSON.stringify(bytes));
  await writeFile(join(folder, 'folder.age'), Buffer.from(bytes));
  return { ...files, folder: join(folder, 'folder.age') };
}

async function chooseFiles(page, scope, backup, kit) {
  for (const [name, path] of [['Choose Encrypted Backup…', backup], ['Choose Recovery Kit…', kit]]) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), scope.getByRole('button', { name, exact: true }).click()]);
    await chooser.setFiles(path);
  }
}

export async function restoreFromSetup(owner, backup, kit, passphrase, label) {
  await owner.getByRole('button', { name: 'Other Options', exact: true }).click();
  await owner.getByRole('menuitem', { name: 'Restore Your bleib', exact: true }).click();
  const form = owner.locator('.restore-form');
  await chooseFiles(owner, form, backup, kit);
  if (passphrase) {
    const phraseOption = form.getByRole('button', { name: 'Use a Passphrase Instead', exact: true });
    if (await phraseOption.isVisible()) await phraseOption.click();
    await form.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  }
  await form.getByRole('button', { name: passphrase ? 'Restore Your bleib' : 'Continue with Passkey', exact: true }).click();
  await owner.locator('.owner-nav').waitFor({ timeout: 15_000 }).catch(async error => {
    throw new Error(`${label}: restore did not open the library (${await form.getByRole('alert').textContent({ timeout: 1000 }).catch(() => '')})`, { cause: error });
  });
}

// Setup's Restore in a brand-new profile brings everything back, privacy and receipts included.
async function restoreInNewProfile(path, files, backup, before, label) {
  const { browser, owner, command } = await profile(path);
  try {
    const key = label.startsWith('passkey');
    if (key) await virtualAuthenticator(browser, owner);
    await restoreFromSetup(owner, backup, files.kit, key ? undefined : phrase, label);
    assert.equal(Boolean((await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }))).value.passkey), key);
    const after = await snapshot(command);
    assert.deepEqual(after.entries, before.entries, label + ': every memory and its privacy come back');
    assert.deepEqual(after.receipts, before.receipts, label + ': every receipt and its sent state come back');
    assert.deepEqual(after.proposals, before.proposals, label + ': memories waiting for review come back');
    assert.deepEqual(after.privateKinds, before.privateKinds, label + ': kinds kept private stay private');
    assert.deepEqual(after.privacy, before.privacy, label + ': the library shows the same memories Private');
    assert.deepEqual(after.rules, before.rules, label + ': sharing rules come back');
    // The library shows them: All counts every current memory, and Private is there.
    const index = (await command({ action: 'memory-index', offset: 0 })).items;
    await owner.locator('.owner-nav').getByRole('link', { name: 'Your bleib', exact: true }).click();
    const expected = index.length;
    await owner.waitForFunction(count => document.querySelector('.owner-nav [data-key=all] .nav-count')?.textContent === String(count), expected)
      .catch(async error => { throw new Error(`${label}: All shows ${await owner.locator('.owner-nav [data-key=all] .nav-count').textContent()} of ${expected}: ${JSON.stringify(index.map(item => [item.title, item.kind]))}`, { cause: error }); });
    await owner.locator('.owner-nav [data-key=private]').waitFor();
  } finally { await browser.close(); }
}

// Settings → Restore from Backup… in another bleib opens both files and adds what it lacks, private details as Private.
async function restoreIntoOpenBleib(path, files, before, label) {
  const { browser, owner, command } = await profile(path);
  try {
    await createVault(browser, owner, 'passphrase');
    const pane = await settingsBackup(owner);
    await pane.getByRole('button', { name: 'Restore from Backup…', exact: true }).click();
    const sheet = owner.getByRole('dialog', { name: 'Restore a Backup' });
    // Each picker validates the file before showing its tick and names the required format on failure.
    const notes = join(path, '..', 'notes.txt');
    await writeFile(notes, 'Shopping: oat milk, lemons.\n');
    const pick = async (name, file) => {
      const [chooser] = await Promise.all([owner.waitForEvent('filechooser'), sheet.getByRole('button', { name, exact: true }).click()]);
      await chooser.setFiles(file);
    };
    const notice = sheet.locator('.file-notice');
    const ticks = () => sheet.locator('.file-selection').evaluateAll(nodes => nodes.map(node => node.textContent));
    await pick('Choose Encrypted Backup…', notes);
    await notice.getByText('Choose a bleib backup file that uses hybrid encryption.', { exact: true }).waitFor();
    assert.deepEqual(await ticks(), ['', ''], 'a file that isn’t a backup got its tick');
    await pick('Choose Encrypted Backup…', files.download);
    await waitFor(async () => (await ticks())[0] === 'backup.age' && await notice.textContent() === '', 'the backup got no tick');
    await pick('Choose Recovery Kit…', files.download);
    await notice.getByText('Choose a recovery kit file from a bleib that uses hybrid encryption.', { exact: true }).waitFor();
    assert.deepEqual(await ticks(), ['backup.age', ''], 'a backup chosen as the recovery kit got its tick');
    assert.equal(await sheet.getByRole('button', { name: 'Open Backup', exact: true }).isDisabled(), true);
    await chooseFiles(owner, sheet, files.download, files.kit);
    await sheet.getByRole('button', { name: 'Open Backup', exact: true }).click();
    const current = before.entries.filter(entry => !entry.supersededBy && !entry.workingRule).map(entry => entry.title);
    const kept = Object.entries(before.privacy).filter(([title, hidden]) => hidden && current.includes(title)).map(([title]) => title);
    assert.ok(kept.includes('I prefer quiet hotels.'));
    const add = sheet.getByRole('button', { name: 'Add Memories', exact: true });
    await add.waitFor({ timeout: 15_000 });
    assert.deepEqual((await sheet.locator('ul > li').allTextContents()).sort(), [...current].sort());
    await add.click();
    await sheet.waitFor({ state: 'detached' });
    await owner.locator('.status-banner').getByText(/^Added .* memor/u).waitFor();
    const index = (await command({ action: 'memory-index', offset: 0 })).items;
    await owner.waitForFunction(count => document.querySelector('.owner-nav [data-key=all] .nav-count')?.textContent === String(count), index.length);
    for (const fact of current) assert.ok(index.some(item => item.title === fact), `${label}: ${fact} comes back`);
    for (const fact of kept) assert.equal(index.find(item => item.title === fact)?.privateEntry, true, `${label}: ${fact} stays Private`);
    // The folder copy opens too, and has nothing left to add.
    await pane.getByRole('button', { name: 'Restore from Backup…', exact: true }).click();
    const again = owner.getByRole('dialog', { name: 'Restore a Backup' });
    await chooseFiles(owner, again, files.folder, files.kit);
    await again.getByRole('button', { name: 'Open Backup', exact: true }).click();
    await again.waitFor({ state: 'detached' });
    await owner.locator('.status-banner').getByText('This backup has no memories to add.', { exact: true }).waitFor();
    await pane.getByRole('button', { name: 'Undo Restore', exact: true }).click();
    await owner.locator('.status-banner').getByText('Restore undone.', { exact: true }).waitFor();
    const undone = (await command({ action: 'memory-index', offset: 0 })).items;
    for (const fact of current) assert.equal(undone.some(item => item.title === fact), false, fact + ' was removed by Undo Restore');

  } finally { await browser.close(); }
}

export async function checkRestoreRoundTrip(dist) {
  const work = await mkdtemp(join(tmpdir(), 'bleib-restore-'));
  try {
    const path = join(work, 'extension');
    await cp(dist, path, { recursive: true });
    for (const method of ['passkey', 'passphrase']) {
      const started = performance.now();
      const source = await profile(path);
      let files, before;
      try {
        await createVault(source.browser, source.owner, method);
        await fill(source.browser, source.owner, source.command);
        before = await snapshot(source.command);
        // The run must hold each shape for the round trip to mean anything.
        assert.ok(before.entries.some(entry => entry.captureAgentId === 'owner'), 'a memory told to bleib');
        assert.ok(before.entries.some(entry => entry.automaticCapture && entry.captureAgentId !== 'owner'), 'a quiet save from a chat');
        assert.ok(before.entries.some(entry => entry.sensitive && entry.captureAgentId === 'owner'), 'a Private memory told to bleib');
        assert.ok(before.entries.some(entry => entry.providerScope), 'a memory kept for one AI');
        assert.ok(before.entries.some(entry => entry.workingRule?.pack) && before.entries.some(entry => entry.workingRule?.disabled), 'working rules');
        assert.ok(before.receipts.some(receipt => receipt.insertion === 'sent'), 'a sent receipt');
        assert.ok(before.proposals.length >= 2, 'memories waiting for review');
        files = await saveFiles(source.owner, method, work);
      } finally { await source.browser.close(); }
      for (const [file, backup] of [['downloaded backup', files.download], ['folder backup', files.folder]]) {
        await restoreInNewProfile(path, files, backup, before, `${method} bleib, ${file}`);
      }
      await restoreIntoOpenBleib(path, files, before, `${method} bleib, Restore from Backup…`);
      console.log(JSON.stringify({ restoreRoundTrip: method, memories: before.entries.length, receipts: before.receipts.length,
        files: ['download', 'folder'], ms: Math.round(performance.now() - started) }));
    }
  } finally { await rm(work, { recursive: true, force: true }); }
}

async function checkSyncedProtection(path) {
  const { browser, owner } = await profile(path);
  try {
    await createVault(browser, owner, 'passphrase');
    // Simulate the vault status the sync release will provide. Both file actions still reach the real worker.
    await owner.evaluate(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message, respond) => {
        if (message.action !== 'vault-status' || typeof respond !== 'function') return send(message, ...(respond ? [respond] : []));
        return send(message, result => respond({ ...result, value: { ...result.value, syncEnabled: true } }));
      };
      const download = chrome.downloads.download.bind(chrome.downloads);
      window.backupDownloads = [];
      chrome.downloads.download = options => {
        window.backupDownloads.push({ filename: options.filename, saveAs: Object.hasOwn(options, 'saveAs') });
        return download(options);
      };
      location.hash = 'protect';
    });
    const sheet = owner.getByRole('dialog', { name: 'Protect your bleib', exact: true });
    const save = sheet.getByRole('button', { name: 'Save Recovery Kit', exact: true });
    assert.equal(await save.isDisabled(), true);
    await sheet.getByLabel('Passphrase', { exact: true }).fill(phrase);
    await Promise.all([owner.waitForEvent('download'), save.click()]);
    await sheet.waitFor({ state: 'detached' });
    await owner.locator('.status-banner').getByText('Recovery kit saved.', { exact: true }).waitFor();
    assert.deepEqual(await owner.evaluate(() => window.backupDownloads), [{ filename: 'bleib-recovery.txt', saveAs: false }]);
    const status = await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }));
    assert.equal(status.value.kitSaved, true);
    assert.equal(status.value.backupAt, undefined);
    const pane = await settingsBackup(owner);
    await pane.getByRole('button', { name: 'Export Readable Copy…', exact: true }).click();
    const exportSheet = owner.getByRole('dialog', { name: 'Export a readable copy', exact: true });
    const exportCopy = exportSheet.getByRole('button', { name: 'Export…', exact: true });
    assert.equal(await exportCopy.isDisabled(), true);
    await exportSheet.getByLabel('Passphrase', { exact: true }).fill(phrase);
    const [archive] = await Promise.all([owner.waitForEvent('download'), exportCopy.click()]);
    await exportSheet.waitFor({ state: 'detached' });
    const files = await owner.evaluate(() => window.backupDownloads);
    assert.equal(files.length, 2, 'The kit and the complete readable copy each use one download');
    const zip = files[1];
    assert.match(zip.filename, /^bleib-\d{4}-\d{2}-\d{2}\.zip$/u);
    assert.equal(zip.saveAs, false);
    const entries = execFileSync('unzip', ['-Z1', await archive.path()], { encoding: 'utf8' }).trim().split('\n');
    const exportName = zip.filename.slice(0, -4);
    assert.deepEqual(entries, [exportName + '.md', exportName + '.json']);

  } finally { await browser.close(); }
}

async function checkEraseRetry(path) {
  const { browser, owner, command } = await profile(path);
  try {
    await createVault(browser, owner, 'passphrase');
    await command({ action: 'new-memory', body: 'I prefer pears.', kind: 'preferences', sensitive: false });
    await command({ action: 'lock' });
    await owner.evaluate(() => new Promise(resolve => {
      const open = indexedDB.open('bleib-vault');
      open.onsuccess = () => { window.fixtureDatabase = open.result; resolve(); };
    }));
    const reset = () => owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-start-over', confirmed: true }));
    assert.equal((await reset()).state, 'erase_pending');
    assert.equal(await owner.evaluate(async () => (await chrome.storage.local.get('vaultErasePending')).vaultErasePending), true);
    assert.equal((await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }))).value.phase, 'erasing');
    await owner.evaluate(() => window.fixtureDatabase.close());
    assert.equal((await reset()).state, 'owner_ok');
    assert.equal((await owner.evaluate(() => chrome.runtime.sendMessage({ action: 'vault-status' }))).value.phase, 'new');
  } finally { await browser.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  if (process.env.BLEIB_SKIP_BUILD !== '1') execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  const build = resolve(dir, 'dist/chrome');
  if (process.argv[2] === 'erase') { await checkEraseRetry(build); console.log('Start Over: blocked storage reported and verified retry passed'); }
  else {
    await checkSyncedProtection(build);
    console.log('Sync enabled in vault status: Protect saved only the kit and closed');
    console.log('The readable export required proof and downloaded one ZIP with Markdown and JSON');
    await checkRestoreRoundTrip(build);
  }
}
