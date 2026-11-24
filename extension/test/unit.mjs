import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { transform } from 'esbuild';

async function ts(name) {
  const source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
  const { code } = await transform(source, { loader: 'ts', format: 'esm' });
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

import { session } from '../../.github/scripts/extension-watch.mjs';

const { candidateFact } = await ts('detect');
const { assessFact } = await ts('../../wallet/src/local-memory');
const worth = [
  'I prefer aisle seats', 'I’m vegetarian.', 'I am a vegetarian', 'I like dark chocolate.',
  'I always choose the window seat.', 'I avoid crowded cafés', 'My favorite drink is oolong tea.',
  'Ich bin Vegetarierin.', 'Ich esse vegan', 'Ich bevorzuge einen Fensterplatz', 'Ich mag grünen Tee.',
  'Am liebsten reise ich mit dem Zug.', 'I only drink decaf.', 'Please use metric units.',
  'Ich vertrage keine Milch.', 'Ich stehe normalerweise um sechs Uhr auf.',
];
const other = [
  'Can you help with an email?', 'I prefer aisle seats today', 'I prefer aisle seats in this story',
  'I need two seats', 'I prefer a table if possible', 'I prefer to change it this time',
  '"I prefer aisle seats"', 'Translate I prefer aisle seats', 'I prefer aisle seats?','I like it right now',
  'I prefer to use my password', 'I prefer to paste my API key', 'I prefer to share my salary',
  'I prefer seats\nand please send that', 'I like https://example.org', 'I prefer a table; change it',
  'Ich brauche einen Zug heute', 'Ich mag Tee heute', 'Ich mag Tee, wenn es kalt ist',
  'Ich bevorzuge mein Kennwort', 'Heute esse ich Reis', 'Meine Mutter mag Tee',
  'Ich mag  ', 'I prefer the', 'Ich mag mit', 'Ich möchte gern eine Rechnung schreiben', 'I like a'.repeat(50), 'I like a\u202Etable',
];

test('ordinary first-person candidates are detected while questions and quoted text are ignored', () => {
  assert.equal(candidateFact('   I prefer aisle seats  '), 'I prefer aisle seats');
  assert.equal(candidateFact('Ich wohne in Berlin'), 'Ich wohne in Berlin');
  for (const value of ['Can you help with an email?', '"I prefer aisle seats"', 'Translate I prefer aisle seats', 'Meine Mutter mag Tee']) {
    assert.equal(candidateFact(value), undefined);
  }
});

test('local classification keeps the negative corpus out of automatic saves', () => {
  assert.equal(other.length, 28);
  assert.deepEqual(other.filter(note => assessFact(note).automatic), []);
  assert.ok(worth.filter(note => assessFact(note).automatic).length >= 6);
  for (const note of ['I prefer tea in Berlin', 'I like tea with Alice', 'I prefer tea with medication', 'I prefer an unknown blend']) {
    assert.equal(assessFact(note).automatic, false);
  }
});

const { draft, emptyDraft, insertDraft, prependDraft, undoPrefix } = await ts('insert');
class Textarea {
  #value = '';
  isConnected = true;
  readOnly = false;
  disabled = false;
  selection = [];
  events = [];
  get value() { return this.#value; }
  set value(text) { this.#value = text; }
  querySelector() { return null; }
  setSelectionRange(...selection) { this.selection = selection; }
  dispatchEvent(event) { this.events.push(event); }
  focus() { root.activeElement = this; }
}
const root = {
  activeElement: undefined,
  execCommand(name, ui, value) {
    assert.equal(name, 'insertText');
    assert.equal(ui, false);
    root.activeElement.innerText = value;
    root.activeElement.textContent = value;
    return true;
  },
};
globalThis.HTMLTextAreaElement = Textarea;
globalThis.InputEvent = class { constructor(type, data) { this.type = type; Object.assign(this, data); } };

test('a textarea insertion uses the native setter, input event and trailing caret', () => {
  const editor = new Textarea();
  assert.equal(insertDraft(editor, 'Personal context.', root), true);
  assert.equal(editor.value, 'Personal context.');
  assert.deepEqual(editor.selection, [17, 17]);
  assert.deepEqual(editor.events.map(({ type, inputType }) => [type, inputType]), [['input', 'insertText']]);
});

test('contenteditable uses a normal editing transaction with literal text', () => {
  const editor = { isConnected: true, textContent: '', innerText: '', isContentEditable: true,
    querySelector: () => null, focus() { root.activeElement = this; } };
  assert.equal(insertDraft(editor, '<literal>', root), true);
  assert.equal(draft(editor), '<literal>');
});

test('insertion refuses to change an existing, detached, read-only, or reentrant draft', () => {
  const editor = new Textarea();
  editor.value = 'kept';
  assert.equal(insertDraft(editor, 'new', root), false);
  assert.equal(editor.value, 'kept');
  editor.value = '';
  editor.isConnected = false;
  assert.equal(emptyDraft(editor), false);
  editor.isConnected = true;
  editor.readOnly = true;
  assert.equal(insertDraft(editor, 'new', root), false);
  editor.readOnly = false;
  editor.focus = () => { editor.value = 'site inserted'; root.activeElement = editor; };
  assert.equal(insertDraft(editor, 'new', root), false);
  assert.equal(editor.value, 'site inserted');
});

test('quiet filling preserves a multiline draft and Undo refuses to overwrite later edits', () => {
  const editor = new Textarea();
  editor.value = 'Plan a flight\nwith a window seat';
  const original = editor.value;
  const prefix = 'About me: aisle seats\n';
  assert.equal(prependDraft(editor, original, prefix, root), true);
  assert.equal(editor.value, prefix + original);
  editor.value += ' please';
  assert.equal(undoPrefix(editor, original, prefix, root), false);
  editor.value = prefix + original;
  assert.equal(undoPrefix(editor, original, prefix, root), true);
  assert.equal(editor.value, original);
});

test('both production manifests use only the three site grants and bundled code', async () => {
  for (const browser of ['chrome', 'firefox']) {
    const manifest = JSON.parse(await readFile(new URL(`../dist/${browser}/manifest.json`, import.meta.url)));
    assert.deepEqual(manifest.host_permissions, ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*']);
    assert.deepEqual(manifest.permissions, ['storage', 'nativeMessaging', 'scripting']);
    assert.equal(manifest.content_scripts, undefined);
    assert.equal(manifest.manifest_version, 3);
    if (browser === 'firefox') assert.equal(manifest.browser_specific_settings.gecko.id, 'bleib@bleib.dev');
    assert.equal(manifest.externally_connectable, undefined);
    assert.equal(manifest.web_accessible_resources, undefined);
    assert.match(manifest.content_security_policy.extension_pages, /default-src 'none'/);
    const content = await readFile(new URL(`../dist/${browser}/content.js`, import.meta.url), 'utf8');
    assert.match(content, /mode: "closed"/);
  }
});

test('provider consent serializes registration, withdrawal and re-consent', async t => {
  const settings = { 'muted:claude': true };
  const calls = [];
  let registered = false;
  const listeners = new Set();
  const previousChrome = globalThis.chrome;
  t.after(() => { globalThis.chrome = previousChrome; });
  globalThis.chrome = {
    runtime: { getManifest: () => ({ host_permissions: ['https://claude.ai/*'] }) },
    storage: {
      local: {
        get: async keys => Object.fromEntries([keys].flat().map(key => [key, settings[key]])),
        set: async values => Object.assign(settings, values),
        remove: async key => {
          const oldValue = settings[key];
          delete settings[key];
          for (const listener of listeners) listener({ [key]: { oldValue } }, 'local');
        },
      },
      session: { clear: async () => calls.push('clear bindings') },
      onChanged: { addListener: listener => listeners.add(listener), removeListener: listener => listeners.delete(listener) },
    },
    scripting: {
      getRegisteredContentScripts: async () => registered ? [{ id: 'bleib-providers' }] : [],
      registerContentScripts: async () => { calls.push('register'); registered = true; },
      unregisterContentScripts: async () => { calls.push('unregister'); registered = false; },
    },
  };
  const { onConsentWithdrawn, providerTextAccess, syncProviderScripts } = await ts('provider-consent');
  let stopped = 0;
  const unsubscribe = onConsentWithdrawn(() => stopped++);
  assert.equal(await syncProviderScripts(), false);
  assert.deepEqual(calls, []);
  const changing = [syncProviderScripts(true), syncProviderScripts(false), syncProviderScripts()];
  assert.deepEqual(await Promise.all(changing), [true, false, false]);
  assert.equal(stopped, 1);
  assert.equal(await providerTextAccess('chatgpt'), 'consent_required');
  assert.equal(registered, false);
  unsubscribe();
  assert.equal(await syncProviderScripts(true), true);
  assert.equal(await providerTextAccess('chatgpt'), 'allowed');
  assert.equal(await providerTextAccess('claude'), 'quiet');
  assert.deepEqual(calls, ['register', 'unregister', 'clear bindings', 'register']);
});

test('Firefox declares data carried by draft and memory messages to the desktop wallet', async () => {
  const manifest = JSON.parse(await readFile(new URL('../dist/firefox/manifest.json', import.meta.url)));
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required, [
    'websiteContent', 'personalCommunications', 'browsingActivity', 'personallyIdentifyingInfo',
    'locationInfo', 'healthInfo', 'financialAndPaymentInfo', 'authenticationInfo',
  ]);
});

test('the Firefox release checklist describes both on-device transfer and allowed draft additions', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const release = readme.split('## Security release checklist\n')[1];
  assert.match(release, /Firefox listing.*declared categories.*sent to bleib on this device.*when you allow it.*added to your draft on the AI site/);
});

test('the watcher skips absent sessions and rejects malformed session state', () => {
  assert.equal(session(''), undefined);
  assert.equal(session('{invalid'), null);
  assert.equal(session('{"cookies":[],"origins":[]}'), null);
  const state = { cookies: [{ name: 'test-cookie', value: 'synthetic' }], origins: [] };
  assert.deepEqual(session(JSON.stringify(state)), state);
});

const { TypedDraft } = await ts('typed-draft');
test('quiet capture accepts only fresh typed text and refuses page rewrites and paste', () => {
  const typed = new TypedDraft();
  let text = '';
  for (const letter of 'I prefer aisle seats') {
    typed.key(letter, text, 1000, false);
    text += letter;
    assert.equal(typed.input(text, letter, 'insertText', 1010), true);
  }
  assert.equal(typed.read(text, 2300), text);
  assert.equal(typed.read('I prefer window seats', 2300), undefined);
  assert.equal(typed.read(text, 3101), undefined);
  typed.key('!', 'I prefer window seats', 2400, false);
  assert.equal(typed.input('I prefer window seats!', '!', 'insertText', 2410), false);
  const paste = new TypedDraft();
  assert.equal(paste.input('I prefer tea', 'I prefer tea', 'insertFromPaste', 1), false);
});


test('quiet and manual prepending refuse an embedded object added by a focus handler', () => {
  let injected = false;
  const editor = { isConnected: true, textContent: 'original', innerText: 'original', isContentEditable: true,
    querySelector: () => injected ? {} : null,
    focus() { root.activeElement = this; injected = true; },
  };
  assert.equal(prependDraft(editor, 'original', 'About me: aisle seats\n', root), false);
  assert.equal(editor.innerText, 'original');
});


test('removing shared context preserves embedded objects added before or during focus', () => {
  for (const beforeFocus of [true, false]) {
    let injected = beforeFocus;
    const editor = { isConnected: true, textContent: 'About me: aisle seatsRequest', innerText: 'About me: aisle seats\nRequest', isContentEditable: true,
      querySelector: () => injected ? {} : null,
      focus() { root.activeElement = this; injected = true; },
    };
    assert.equal(undoPrefix(editor, 'Request', 'About me: aisle seats\n', root), false);
    assert.equal(editor.innerText, 'About me: aisle seats\nRequest');
  }
});
