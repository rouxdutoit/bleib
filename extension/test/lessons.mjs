import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';
import { memoryIndexedDB } from './memory-indexeddb.mjs';

// Bundles one module with its imports, as unit.mjs does, so each lesson's logic is tested without a browser.
async function bundle(name, define = {}) {
  const built = await build({
    entryPoints: [new URL(`../src/${name}.ts`, import.meta.url).pathname], bundle: true,
    format: 'esm', write: false, define: { FIXTURE_ORIGIN: '""', FIREFOX: 'false', ...define },
  });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].contents).toString('base64')}`);
}

const memories = [
  { id: '1', text: 'I’m vegetarian.', kind: 'preferences', category: 'food', private: false,
    source: { origin: 'import', app: 'ChatGPT' }, created: '2026-11-20T10:00:00.000Z' },
  { id: '2', text: 'I have asthma.\nMild, since childhood.', kind: 'health', category: 'health', private: true,
    source: { origin: 'user' }, created: '2026-11-21T10:00:00.000Z' },
  { id: '3', text: 'I prefer an aisle seat.', kind: 'preferences', category: 'travel', private: false,
    source: { origin: 'chat', app: 'Claude' } },
];
const exportedAt = new Date('2026-11-27T12:00:00.000Z');
// Receipts as Activity reads them (ActivityReceipt): a sent automatic chat add, an unsent draft add, and a tool share.
const receiptBase = { destination_basis: 'observed', provider: null, model: null, grant_id: 'g', grant_ids: ['g'],
  content_digest: 'd', entries: [], prev_hash: null };
const receipts = [
  { ...receiptBase, receipt_id: 'r3', time: '2026-11-26T09:30:00.000Z', agent: 'ChatGPT', agent_id: 'a1', destination: 'chatgpt.com',
    browser_site: 'chatgpt', browser_share_mode: 'automatic', browser_account_hint: '0123456789abcdef0123456789abcdef',
    purpose: 'Plan a trip to Lisbon', kinds: ['travel', 'food'], entries: [{ id: '3', version: 1 }, { id: '1', version: 1 }], content: 'About me: I prefer an aisle seat. I’m vegetarian.',
    not_shared_kinds: ['health'], insertion: 'sent', hash: 'h3' },
  { ...receiptBase, receipt_id: 'r2', time: '2026-11-25T08:00:00.000Z', agent: 'Claude', agent_id: 'a2', destination: 'claude.ai',
    browser_site: 'claude', browser_write: 'acknowledge', purpose: 'Dinner ideas', kinds: ['food'], entries: [{ id: '1', version: 1 }], content: 'About me: I’m vegetarian.',
    not_shared_kinds: [], insertion: 'unsent', hash: 'h2' },
  { ...receiptBase, receipt_id: 'r1', time: '2026-11-24T07:00:00.000Z', agent: 'Cursor', agent_id: 'a3', destination: 'api.example.com',
    provider: 'Example', purpose: 'Code review', kinds: [], content: '', hash: 'h1' },
];

test('L1: the readable export lists every memory under its category with the private flag and its source', async () => {
  const { readableMarkdown, readableExportNote } = await bundle('readable-export');
  const english = readableMarkdown(memories, 'en', exportedAt);
  assert.match(english, /^# Your bleib\n\nExported 2026-11-27\. This copy isn’t encrypted\./u);
  assert.ok(english.includes(readableExportNote.en));
  assert.ok(english.indexOf('### Food') < english.indexOf('### Health') && english.indexOf('### Health') < english.indexOf('### Travel'));
  assert.ok(english.includes('- I’m vegetarian.\n  _Imported from ChatGPT · Added 2026-11-20_'));
  assert.ok(english.includes('- I have asthma. (Private)\n  Mild, since childhood.\n  _You added it · Added 2026-11-21_'));
  assert.ok(english.includes('- I prefer an aisle seat.\n  _Saved from Claude_'));
  const german = readableMarkdown(memories, 'de', exportedAt);
  assert.match(german, /^# Dein bleib\n\nExportiert 2026-11-27\. Diese Kopie ist nicht verschlüsselt\./u);
  assert.ok(german.includes('### Essen') && german.includes('### Gesundheit') && german.includes('### Reisen'));
  assert.ok(german.includes('- I have asthma. (Privat)'));
  assert.ok(german.includes('_Importiert aus ChatGPT · Hinzugefügt 2026-11-20_'));
});

test('L1: the JSON export keeps every field, says it is unencrypted, and the files are Blobs for the UI to save', async () => {
  const { readableFiles, readableJson } = await bundle('readable-export');
  const json = JSON.parse(readableJson(memories, exportedAt));
  assert.equal(json.format, 'bleib-readable-export');
  assert.equal(json.encrypted, false);
  assert.equal(json.exportedAt, exportedAt.toISOString());
  assert.deepEqual(json.memories.map(item => [item.text, item.category, item.private, item.source.origin]), [
    ['I’m vegetarian.', 'food', false, 'import'], ['I have asthma.\nMild, since childhood.', 'health', true, 'user'],
    ['I prefer an aisle seat.', 'travel', false, 'chat'],
  ]);
  const files = readableFiles(memories, ['markdown', 'json'], 'en', exportedAt);
  assert.deepEqual(files.map(file => [file.name, file.type, file.blob instanceof Blob]), [
    ['bleib-2026-11-27.md', 'text/markdown', true], ['bleib-2026-11-27.json', 'application/json', true],
  ]);
  assert.match(await files[0].blob.text(), /### Food/u);
  assert.equal(JSON.parse(await files[1].blob.text()).memories.length, 3);
});

test('X09: the readable export carries every receipt with its AI, account, date, sent state, purpose and what was shared', async () => {
  const { readableMarkdown, readableJson } = await bundle('readable-export');
  const english = readableMarkdown({ memories, receipts }, 'en', exportedAt);
  assert.ok(english.indexOf('## Memories') < english.indexOf('## Receipts'));
  assert.ok(english.includes(['### ChatGPT · 2026-11-26', '', '- Where: ChatGPT’s chat', '- When: 2026-11-26 09:30 UTC',
    '- Why: Plan a trip to Lisbon', '- Account hint: 01234567', '- State: Added automatically · sent', '- What was shared:',
    '  - I prefer an aisle seat.', '  - I’m vegetarian.', '- Not shared: Health'].join('\n')));
  assert.ok(english.includes('- Where: Claude’s chat\n- When: 2026-11-25 08:00 UTC\n- Why: Dinner ideas\n- State: Added to a draft · not sent'));
  assert.ok(english.includes('### Cursor · 2026-11-24\n\n- Where: Example\n- When: 2026-11-24 07:00 UTC\n- Why: Code review\n- State: Nothing was shared.'));
  const german = readableMarkdown({ memories, receipts }, 'de', exportedAt);
  assert.ok(german.includes('## Erinnerungen') && german.includes('## Belege'));
  assert.ok(german.includes('- Wo: Chat in ChatGPT\n- Wann: 2026-11-26 09:30 UTC\n- Warum: Plan a trip to Lisbon\n- Kontohinweis: 01234567\n' +
    '- Status: Automatisch hinzugefügt · gesendet\n- Was geteilt wurde:'));
  assert.ok(german.includes('- Status: Zu einem Entwurf hinzugefügt · nicht gesendet'));
  assert.ok(german.includes('- Nicht geteilt: Gesundheit'));
  assert.ok(readableMarkdown({ memories: [], receipts: [] }, 'de', exportedAt).includes('Noch keine Erinnerungen.\n\n## Belege\n\nNoch keine Belege.'));
  const json = JSON.parse(readableJson({ memories, receipts }, exportedAt));
  assert.deepEqual(Object.keys(json), ['format', 'version', 'exportedAt', 'encrypted', 'memories', 'receipts']);
  assert.deepEqual(json.receipts.map(item => [item.ai, item.site, item.account, item.time, item.state, item.purpose, item.shared]), [
    ['ChatGPT', 'chatgpt', '01234567', '2026-11-26T09:30:00.000Z', 'sent_automatically', 'Plan a trip to Lisbon', ['I prefer an aisle seat.', 'I’m vegetarian.']],
    ['Claude', 'claude', undefined, '2026-11-25T08:00:00.000Z', 'not_sent', 'Dinner ideas', ['I’m vegetarian.']],
    ['Cursor', undefined, undefined, '2026-11-24T07:00:00.000Z', 'nothing_shared', 'Code review', []],
  ]);
  assert.equal(json.receipts[0].fingerprint, 'h3');
  // A message sent without one of the added details lists only the detail it held.
  const trimmed = JSON.parse(readableJson({ memories, receipts: [{ ...receipts[0], sent_entries: [1] }] }, exportedAt));
  assert.deepEqual([trimmed.receipts[0].shared, trimmed.receipts[0].kinds], [['I’m vegetarian.'], ['Food']]);
});

test('readable export uses v1 entry positions for kept facts and category labels', async () => {
  const { readableJson } = await bundle('readable-export');
  const draft = { ...receipts[0], chain: 'everyday', kinds: ['location', 'preferences'],
    entries: ['a', 'b', 'c'].map(id => ({ id, version: 1 })), entry_kinds: ['preferences', 'preferences', 'location'],
    content: 'About me: I like jasmine tea. I prefer an aisle seat. I live in Lisbon.', sent_entries: [1, 2] };
  const exported = receipt => JSON.parse(readableJson({ memories: [], receipts: [receipt] }, exportedAt)).receipts[0];
  const { shared, kinds } = exported(draft);
  assert.deepEqual(shared, ['I prefer an aisle seat.', 'I live in Lisbon.']);
  assert.deepEqual(kinds, ['Preferences', 'Places']);
  assert.deepEqual(exported({ ...draft, entry_kinds: undefined }).kinds, []);
});

test('L1: the readable export asks the owner proof runner every time and passes its refusal on unchanged', async () => {
  const { requestReadableExport } = await bundle('readable-export');
  const asked = [];
  const refused = await requestReadableExport(async message => { asked.push(message); return { state: 'proof_failed' }; }, 'en');
  assert.deepEqual(refused, { state: 'proof_failed' });
  assert.deepEqual(asked, [{ action: 'owner-file', file: 'export-readable', language: 'en' }]);
  const done = await requestReadableExport(async () => ({ state: 'owner_ok', value: { data: JSON.stringify(memories) } }), 'de', ['json']);
  assert.equal(done.state, 'owner_ok');
  assert.deepEqual(done.files.map(file => file.name), ['bleib-' + new Date().toISOString().slice(0, 10) + '.json']);
  assert.deepEqual(await requestReadableExport(async () => ({ state: 'owner_ok', value: { data: '{' } }), 'en'), { state: 'request_failed' });
  const both = await requestReadableExport(async () => ({ state: 'owner_ok', value: { data: JSON.stringify({ memories, receipts }) } }), 'en');
  assert.match(await both.files[0].blob.text(), /## Receipts\n\n### ChatGPT/u);
  assert.equal(JSON.parse(await both.files[1].blob.text()).receipts.length, 3);
});

function memoryArea(initial = {}) {
  const data = { ...initial };
  return { data, get: async key => (key in data ? { [key]: data[key] } : {}), set: async values => { Object.assign(data, values); } };
}

test('L4: "Not on this site" and "Don\'t suggest this kind" persist, list newest first and undo', async () => {
  const prefs = await bundle('ask-preferences');
  const area = memoryArea();
  assert.deepEqual(await prefs.loadAskPreferences(area), { hosts: [], kinds: [], tabAdds: true });
  await prefs.changeAskPreferences({ type: 'not-on-site', site: 'claude' }, area, 1);
  await prefs.changeAskPreferences({ type: 'not-this-kind', kind: 'food' }, area, 2);
  await prefs.changeAskPreferences({ type: 'not-on-site', site: 'claude' }, area, 3);
  assert.equal(await prefs.changeAskPreferences({ type: 'not-this-kind', kind: 'evil' }, area, 4), undefined);
  const stored = await prefs.loadAskPreferences(area);
  assert.deepEqual(stored.hosts, [{ host: 'claude.ai', site: 'claude', at: 3 }], 'one entry per host, refreshed');
  assert.equal(prefs.quietOnSite(stored, 'claude'), true);
  assert.equal(prefs.quietOnSite(stored, 'chatgpt'), false);
  const list = prefs.askExclusions(stored);
  assert.deepEqual(list.map(item => [item.type, item.id]), [['site', 'claude.ai'], ['kind', 'food']]);
  for (const item of list) await prefs.changeAskPreferences(item.undo, area, 5);
  assert.deepEqual(await prefs.loadAskPreferences(area), { hosts: [], kinds: [], tabAdds: true });
  await prefs.changeAskPreferences({ type: 'tab-adds', enabled: false }, area);
  assert.equal((await prefs.loadAskPreferences(area)).tabAdds, false);
  // Damaged or foreign stored values fall back instead of silencing bleib somewhere unexpected.
  assert.deepEqual(prefs.readAskPreferences({ hosts: [{ host: 'evil.example', site: 'claude' }, 'x'], kinds: [{ kind: 'nope' }], tabAdds: 'no' }),
    { hosts: [], kinds: [], tabAdds: true });
  assert.equal(prefs.parseAskPreferenceChange({ type: 'restore-site', host: 'evil.example' }), undefined);
  assert.deepEqual(prefs.parseAskPreferenceChange({ type: 'restore-kind', kind: 'travel' }), { type: 'restore-kind', kind: 'travel' });
});

test('L4: excluded kinds leave the ask, automatic additions included, and an empty ask becomes no match', async () => {
  const prefs = await bundle('ask-preferences');
  const offer = { state: 'suggested', ticket: 't', automatic: true, automaticIndices: [0, 2], pills: [
    { index: 0, kind: 'preferences', detail: 'Vegetarian', slot: 'food.diet' },
    { index: 1, kind: 'preferences', detail: 'Aisle seat', slot: 'seat' },
    { index: 2, kind: 'preferences', detail: 'Metric units' },
    { index: 3, privateDetail: true },
  ] };
  assert.deepEqual(offer.pills.map(prefs.pillCategory), ['food', 'travel', 'preferences', undefined]);
  const none = { hosts: [], kinds: [], tabAdds: true };
  assert.equal(prefs.withoutExcludedKinds(offer, none), offer);
  const noFood = prefs.withoutExcludedKinds(offer, { ...none, kinds: [{ kind: 'food', at: 1 }] });
  assert.deepEqual(noFood.pills.map(pill => pill.index), [1, 2, 3], 'private details keep asking');
  assert.deepEqual(noFood.automaticIndices, [2]);
  assert.equal(noFood.automatic, true);
  const only = { ...offer, automaticIndices: [], pills: [offer.pills[0]] };
  assert.deepEqual(prefs.withoutExcludedKinds(only, { ...none, kinds: [{ kind: 'food', at: 1 }] }), { state: 'no_match' });
  assert.deepEqual(prefs.withoutExcludedKinds({ state: 'locked' }, { ...none, kinds: [{ kind: 'food', at: 1 }] }), { state: 'locked' });
});

test('L4: the ask may exclude or undo only its own site, and Settings sees the same list', async t => {
  // The worker's own copy of consent, pauses and exclusions (policy-mirror.ts), fresh for each test.
  const previousDB = globalThis.indexedDB;
  globalThis.indexedDB = memoryIndexedDB();
  t.after(() => { globalThis.indexedDB = previousDB; });
  const prefs = await bundle('ask-preferences');
  const area = memoryArea();
  const previous = globalThis.chrome;
  globalThis.chrome = { storage: { local: area } };
  t.after(() => { globalThis.chrome = previous; });
  assert.deepEqual(await prefs.askExclusionFromChat('claude', { type: 'not-on-site', site: 'chatgpt' }), { state: 'invalid' });
  assert.deepEqual(await prefs.askExclusionFromChat('claude', { type: 'restore-site', host: 'chatgpt.com' }), { state: 'invalid' });
  const site = await prefs.askExclusionFromChat('claude', { type: 'not-on-site', site: 'claude' });
  assert.deepEqual(site, { state: 'updated', value: { undo: { type: 'restore-site', host: 'claude.ai' } } });
  const kind = await prefs.askExclusionFromChat('claude', { type: 'not-this-kind', kind: 'travel' });
  assert.deepEqual(kind.value.undo, { type: 'restore-kind', kind: 'travel' });
  let settings = await prefs.askPreferenceReply({ action: 'ask-preferences' });
  assert.deepEqual(settings.value.exclusions.map(item => item.id).sort(), ['claude.ai', 'travel']);
  assert.equal(settings.value.tabAdds, true);
  await prefs.askExclusionFromChat('claude', site.value.undo);
  settings = await prefs.askPreferenceReply({ action: 'ask-preference-change', change: { type: 'restore-kind', kind: 'travel' } });
  assert.deepEqual(settings.value.exclusions, []);
  assert.deepEqual(await prefs.askPreferenceReply({ action: 'ask-preference-change', change: { type: 'tab-adds' } }), { state: 'invalid' });
});

test('L4: Tab adds only with the ask showing, the caret in the composer and the provider not using Tab', async () => {
  const { tabAdds } = await bundle('ask-keys');
  const tab = { key: 'Tab', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, defaultPrevented: false };
  const ready = { enabled: true, askReady: true, caretInComposer: true, selectionCollapsed: true, providerMenuOpen: false };
  assert.equal(tabAdds(tab, ready), true);
  for (const change of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true },
    { defaultPrevented: true }, { key: 'Enter' }]) assert.equal(tabAdds({ ...tab, ...change }, ready), false, JSON.stringify(change));
  for (const change of [{ enabled: false }, { askReady: false }, { caretInComposer: false }, { selectionCollapsed: false },
    { providerMenuOpen: true }]) assert.equal(tabAdds(tab, { ...ready, ...change }), false, JSON.stringify(change));
});

test('L4: Alt+Shift+U adds, pressing again cycles each detail and back to all, and keys survive new tickets', async () => {
  const keys = await bundle('ask-keys');
  assert.deepEqual(keys.cycleChoices([]), []);
  assert.deepEqual(keys.cycleChoices(['a']), [['a']]);
  assert.deepEqual(keys.cycleChoices(['a', 'b']), [['a', 'b'], ['a'], ['b']]);
  let step = 0;
  const seen = [];
  for (let press = 0; press < 4; press++) { step = keys.nextCycleStep(step, 3); seen.push(step); }
  assert.deepEqual(seen, [1, 2, 0, 1]);
  assert.equal(keys.nextCycleStep(0, 1), 0, 'one detail has nothing to cycle to');
  const state = { askShowing: false, addedByKey: false, draftUnchanged: false, emptyDraft: false };
  assert.equal(keys.shortcutAction({ ...state, askShowing: true, addedByKey: true, draftUnchanged: true }), 'add');
  assert.equal(keys.shortcutAction({ ...state, addedByKey: true, draftUnchanged: true }), 'cycle');
  assert.equal(keys.shortcutAction({ ...state, addedByKey: true }), 'check-draft', 'an edited draft is asked about afresh');
  assert.equal(keys.shortcutAction({ ...state, emptyDraft: true }), 'manual-fill');
  assert.equal(keys.detailKey({ index: 4, kind: 'preferences', detail: 'Aisle seat', slot: 'seat' }),
    keys.detailKey({ index: 0, kind: 'preferences', detail: 'Aisle seat', slot: 'seat' }));
  assert.equal(keys.detailKey({ index: 1, privateDetail: true }), '');
});

test('L3: each tab has one status, in the order the person can act on it', async () => {
  const { tabStatus, tabStatuses } = await bundle('tab-status');
  assert.deepEqual(tabStatuses, ['active', 'paused-on-site', 'needs-access', 'disconnected', 'page-changed', 'locked']);
  const ready = { access: 'allowed', notOnSite: false, recognised: true, unlocked: true };
  assert.equal(tabStatus(ready), 'active');
  assert.equal(tabStatus({ ...ready, recognised: undefined }), 'active', 'a page not yet looked at is not reported as changed');
  assert.equal(tabStatus({ ...ready, unlocked: false }), 'locked');
  assert.equal(tabStatus({ ...ready, unlocked: false, recognised: false }), 'page-changed', 'unlocking would not help');
  assert.equal(tabStatus({ ...ready, notOnSite: true, recognised: false, unlocked: false }), 'paused-on-site');
  assert.equal(tabStatus({ ...ready, access: 'quiet' }), 'paused-on-site');
  assert.equal(tabStatus({ ...ready, access: 'consent_required', notOnSite: true }), 'needs-access');
  // Journey loop 4 P0-1: a disconnected account says so (Turn On reconnects it), before a pause it would not lift.
  assert.equal(tabStatus({ ...ready, disconnected: true }), 'disconnected');
  assert.equal(tabStatus({ ...ready, disconnected: true, access: 'quiet', recognised: false }), 'disconnected');
  assert.equal(tabStatus({ ...ready, disconnected: true, unlocked: false }), 'locked', 'only an open bleib knows the account');
  assert.equal(tabStatus({ ...ready, disconnected: true, access: 'consent_required' }), 'needs-access');
});

test('L3: a disconnected account is checked by its own tab and remembered for the popup; pushes ask the tab again', async t => {
  // The worker's own copy of consent, pauses and exclusions (policy-mirror.ts), fresh for each test.
  const previousDB = globalThis.indexedDB;
  globalThis.indexedDB = memoryIndexedDB();
  t.after(() => { globalThis.indexedDB = previousDB; });
  const service = await bundle('tab-status-service');
  const area = (initial = {}) => {
    const data = { ...initial };
    const keys = key => key === undefined || key === null ? Object.keys(data) : Array.isArray(key) ? key : [key];
    return { data, get: async key => Object.fromEntries(keys(key).filter(name => name in data).map(name => [name, data[name]])),
      set: async values => { Object.assign(data, values); }, remove: async key => { for (const name of keys(key)) delete data[name]; } };
  };
  const local = area({ providerTextConsentV1: true });
  const session = area();
  const sent = [];
  const previous = globalThis.chrome;
  globalThis.chrome = { storage: { local, session }, permissions: { contains: async () => true },
    tabs: { get: async () => ({ url: 'https://chatgpt.com/' }), sendMessage: async (tab, message) => { sent.push([tab, message]); } } };
  t.after(() => { globalThis.chrome = previous; });
  const off = async () => true;
  assert.equal((await service.statusFor(7, 'https://chatgpt.com/', true, off)).status, 'disconnected');
  assert.equal((await service.statusFor(7, 'https://chatgpt.com/', true)).status, 'disconnected', 'the popup reads what the tab found');
  assert.equal((await service.statusFor(7, 'https://chatgpt.com/', false)).status, 'locked');
  assert.equal((await service.statusFor(8, 'https://chatgpt.com/', true)).status, 'active', 'another tab has its own account');
  await service.recordPage(7, 'chatgpt', 'https://chatgpt.com/', true);
  await service.pushStatuses(true);
  assert.deepEqual(sent, [[7, { action: 'tab-status', status: undefined }]], 'only the tab knows its account, so it asks again');
  assert.equal((await service.statusFor(7, 'https://chatgpt.com/', true, async () => false)).status, 'active');
  assert.equal((await service.statusFor(7, 'https://chatgpt.com/', true)).status, 'active', 'Turn On clears what the popup reads');
  await service.forgetTab(7);
  assert.deepEqual(Object.keys(session.data), []);
});

test('P2-16: one content instance per version runs in a tab, and an update replaces the old version\'s controls', async () => {
  const { claimTab, orphanHosts } = await bundle('content-instance');
  const tab = {};
  assert.equal(claimTab(tab, '0.9.9', () => true), true, 'a fresh tab starts');
  assert.equal(claimTab(tab, '0.9.9', () => true), false, 'a second injection of the same version does nothing');
  tab.bleibContent.live = () => false;
  assert.equal(claimTab(tab, '0.9.9', () => true), true, 'an orphaned instance of the same version is replaced');
  assert.equal(claimTab(tab, '0.10.0', () => true), true, 'an update starts the new version');
  assert.equal(tab.bleibContent.version, '0.10.0');
  // A shadow root as Chrome gives it: its top-level children, and a querySelector in which `:scope` matches nothing.
  const child = (tag, classes) => ({ matches: selector => selector === 'aside.surface' && tag === 'aside' && classes.includes('surface') });
  const shadow = hasControls => ({ children: hasControls ? [child('div', []), child('aside', ['surface', 'quiet'])] : [child('div', [])],
    querySelector: selector => selector.startsWith(':scope') ? null : undefined });
  const old = { name: 'old bleib', shadow: shadow(true) };
  const page = { name: 'the page\'s own popover', shadow: shadow(false) };
  const plain = { name: 'no shadow' };
  const root = { querySelectorAll: selector => selector === ':scope > div[popover]' ? [old, page, plain] : [] };
  assert.deepEqual(orphanHosts(root, host => host.shadow).map(host => host.name), ['old bleib'], 'only bleib\'s controls go');
});

test("P2-16: the Firefox build reads the element's closed shadow root when replacing an old notice", async () => {
  const { openShadow, orphanHosts } = await bundle('content-instance', { FIREFOX: 'true' });
  const old = { openOrClosedShadowRoot: { children: [{ matches: selector => selector === 'aside.surface' }] } };
  const page = { openOrClosedShadowRoot: null };
  const root = { querySelectorAll: () => [old, page] };
  assert.deepEqual(orphanHosts(root, openShadow), [old]);
});

test('P2-16: after an update the new version goes into open tabs of allowed and paused AIs only', async t => {
  // The worker's own copy of consent, pauses and exclusions (policy-mirror.ts), fresh for each test.
  const previousDB = globalThis.indexedDB;
  globalThis.indexedDB = memoryIndexedDB();
  t.after(() => { globalThis.indexedDB = previousDB; });
  const { injectAfterUpdate } = await bundle('provider-consent');
  const local = { providerTextConsentV1: true, 'muted:claude': true };
  const injected = [];
  const tabs = [
    { id: 1, url: 'https://chatgpt.com/c/1' }, { id: 2, url: 'https://chatgpt.com/', incognito: true },
    { id: 3, url: 'https://chatgpt.com/', discarded: true }, { id: 4, url: 'https://claude.ai/new' },
    { id: 5, url: 'https://gemini.google.com/app' }, { id: 6, url: 'https://chatgpt.com/c/2' },
  ];
  const previous = globalThis.chrome;
  globalThis.chrome = {
    storage: { local: { get: async keys => Object.fromEntries([keys].flat().filter(key => key in local).map(key => [key, local[key]])) } },
    permissions: { contains: async ({ origins }) => !origins[0].includes('gemini') },
    tabs: { query: async ({ url }) => tabs.filter(tab => tab.url.startsWith(url.replace('/*', ''))) },
    scripting: { executeScript: async ({ target, files }) => {
      injected.push([target.tabId, files[0]]);
      if (target.tabId === 1) throw new Error('Cannot access this page');
    } },
  };
  t.after(() => { globalThis.chrome = previous; });
  await injectAfterUpdate();
  assert.deepEqual(injected, [[1, 'content.js'], [6, 'content.js'], [4, 'content.js']],
    'one failed tab does not stop the rest; incognito, discarded and not-allowed AIs are left alone');
  injected.length = 0;
  delete local.providerTextConsentV1;
  globalThis.indexedDB = memoryIndexedDB(); // the worker's copy, now saying chat access is off
  await injectAfterUpdate();
  assert.deepEqual(injected, [], 'nothing goes in with chat access off');
});

test('L3: the page reporter sends one message when recognition settles, and ignores a composer that only blinks', async () => {
  const { pageReporter } = await bundle('tab-status');
  const timers = new Map();
  let next = 0;
  const clock = { setTimeout: (run, delay) => { timers.set(++next, { run, delay }); return next; }, clearTimeout: id => timers.delete(id) };
  const sent = [];
  const reporter = pageReporter(value => sent.push(value), 3000, clock);
  for (let paint = 0; paint < 5; paint++) reporter.observe(true);
  assert.deepEqual(sent, [true]);
  reporter.observe(false);
  reporter.observe(false);
  assert.equal(timers.size, 1);
  reporter.observe(true);
  assert.equal(timers.size, 0, 'the composer came back before the grace period ended');
  reporter.observe(false);
  const [[, { run, delay }]] = timers;
  assert.equal(delay, 3000);
  run();
  reporter.observe(false);
  assert.deepEqual(sent, [true, false]);
  reporter.observe(true);
  assert.deepEqual(sent, [true, false, true]);
});

test('L7: the setup check gives one ok or warn row per item, each with the action that fixes it', async () => {
  const { setupRows, setupFixSection } = await bundle('setup-check');
  const now = Date.UTC(2026, 10, 27);
  const healthy = {
    access: { chatgpt: 'allowed', claude: 'allowed', gemini: 'consent_required' }, recognition: { chatgpt: { recognised: true } },
    kitSaved: true, protectionOfferedAt: now - 2 * 86_400_000, backupAt: now - 2 * 86_400_000, lock: { after: '10', withDevice: true }, deviceSignal: true, now,
  };
  const rows = setupRows(healthy);
  assert.deepEqual(rows.map(row => [row.id, row.state, row.fix]), [
    ['ai:chatgpt', 'ok', 'allow-ai'], ['ai:claude', 'ok', 'allow-ai'], ['page-recognised', 'ok', 'report-page'],
    ['recovery-kit', 'ok', 'save-recovery-kit'], ['backup-recent', 'ok', 'back-up-now'], ['lock-timer', 'ok', 'lock-settings'],
  ]);
  // The Locking row carries the person's choice, so its title follows it; Never warns while it is on.
  assert.deepEqual(rows.at(-1).lock, { after: '10', withDevice: true, deviceSignal: true });
  assert.equal(setupRows({ ...healthy, lock: { after: 'never', withDevice: true } }).at(-1).state, 'warn');
  assert.equal(setupRows({ ...healthy, lock: { after: 'quit', withDevice: true } }).at(-1).state, 'ok');
  assert.equal(setupRows({ ...healthy, deviceSignal: false }).at(-1).state, 'warn');
  const troubled = setupRows({ ...healthy, access: { chatgpt: 'allowed', claude: 'quiet', gemini: 'consent_required' },
    recognition: { chatgpt: { recognised: false }, gemini: { recognised: false } }, kitSaved: false,
    backupAt: now - 8 * 86_400_000, lock: { after: '10', withDevice: false } });
  assert.deepEqual(troubled.filter(row => row.state === 'warn').map(row => [row.id, row.fix, row.sites]), [
    ['ai:claude', 'resume-ai', undefined], ['page-recognised', 'report-page', ['chatgpt']],
    ['recovery-kit', 'save-recovery-kit', undefined], ['backup-recent', 'back-up-now', undefined], ['lock-timer', 'lock-settings', undefined],
  ]);
  const unchosen = setupRows({ ...healthy, access: { chatgpt: 'consent_required', claude: 'consent_required', gemini: 'consent_required' } });
  assert.deepEqual(unchosen.slice(0, 1), [{ id: 'ai-access', state: 'warn', fix: 'allow-ai' }], 'no AI chosen yet is one row, not three');
  assert.equal(unchosen.some(row => row.id === 'page-recognised'), false, 'pages are checked only once an AI is allowed');
  assert.equal(setupRows({ ...healthy, backupAt: undefined }).find(row => row.id === 'backup-recent').state, 'warn');
  assert.deepEqual(setupRows({ ...healthy, folder: { issue: 'permission' } }).find(row => row.id === 'backup-recent'),
    { id: 'backup-recent', state: 'warn', fix: 'fix-backup-folder' });
  for (const row of troubled) assert.ok(row.fix === 'report-page' || setupFixSection[row.fix], row.fix);
  // Design loop 4 P2-9: a brand-new bleib has nothing to fix. Its kit and first backup are suggestions until Protect is
  // offered; a backup that went stale, a paused folder or Never stay real warnings.
  const dayOne = setupRows({ ...healthy, kitSaved: false, backupAt: undefined, protectionOfferedAt: undefined });
  assert.deepEqual(dayOne.filter(row => row.state !== 'ok').map(row => [row.id, row.state]),
    [['recovery-kit', 'suggest'], ['backup-recent', 'suggest']]);
  // Loop 5 journey P2-2: on the day Protect was offered they are still suggestions; the day after, real warnings.
  assert.deepEqual(setupRows({ ...healthy, kitSaved: false, backupAt: undefined, protectionOfferedAt: now - 3_600_000 })
    .filter(row => row.state !== 'ok').map(row => row.state), ['suggest', 'suggest']);
  assert.equal(setupRows({ ...healthy, protectionOfferedAt: undefined, backupAt: now - 8 * 86_400_000 }).find(row => row.id === 'backup-recent').state, 'warn');
  assert.equal(setupRows({ ...healthy, protectionOfferedAt: undefined, folder: { issue: 'permission' } }).find(row => row.id === 'backup-recent').state, 'warn');
  assert.equal(setupRows({ ...healthy, kitSaved: false }).find(row => row.id === 'recovery-kit').state, 'warn', 'after Protect was offered');
  // Journey loop 4 P0-1: a disconnected AI is never "Allowed"; its row is the Reconnect.
  const away = setupRows({ ...healthy, disconnected: ['claude'] });
  assert.deepEqual(away.slice(0, 2).map(row => [row.id, row.state, row.fix]), [['ai:chatgpt', 'ok', 'allow-ai'], ['ai:claude', 'warn', 'reconnect-ai']]);
  assert.equal(setupFixSection['reconnect-ai'], 'settings/ais');
});

test('L7: a fix from the popup opens its place in the owner window and refuses unknown actions', async () => {
  const { runSetupFix } = await bundle('setup-check');
  const opened = [];
  const open = async section => { opened.push(section); return { state: 'opened' }; };
  assert.deepEqual(await runSetupFix('back-up-now', open), { state: 'opened' });
  assert.deepEqual(await runSetupFix('resume-ai', open), { state: 'opened' });
  assert.deepEqual(await runSetupFix('reconnect-ai', open), { state: 'opened' });
  // Journey loop 4 P2-17: the page report is copied in Setup Check, never a GitHub page.
  assert.deepEqual(await runSetupFix('report-page', open), { state: 'opened' });
  assert.deepEqual(await runSetupFix('https://example.org', open), { state: 'invalid' });
  assert.deepEqual(opened, ['protect', 'settings/chatAccess', 'settings/ais', 'settings/setupCheck']);
});

test('P2-17, loop 5: a page report names the AI host, the step, the check, bleib, the browser and the system, and nothing from the page or the person', async () => {
  const { pageReport, browserName, systemName, reportCopy } = await bundle('page-report');
  const chrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
  assert.equal(browserName(chrome), 'Chrome 158');
  assert.equal(browserName(chrome + ' Edg/158.0.1.2'), 'Edge 158');
  assert.equal(browserName(chrome.replace('Chrome/', 'HeadlessChrome/')), 'Chrome 158');
  assert.equal(browserName('Mozilla/5.0 (X11; Linux x86_64; rv:153.0) Gecko/20100101 Firefox/153.0'), 'Firefox 153');
  assert.equal(systemName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'macOS');
  const date = new Date('2026-11-29T10:00:00Z');
  assert.equal(pageReport(['chatgpt'], 'en', '0.9.10', chrome, date, 'import'), ['bleib: page change', 'AI: ChatGPT (chatgpt.com)', 'Step: import',
    'Page check: a chat page has no message box.', 'bleib version: 0.9.10', 'Browser: Chrome 158', 'System: Linux', 'Date: 2026-11-29'].join('\n'));
  const german = pageReport(['claude', 'gemini'], 'de', '0.9.10', chrome, date);
  assert.match(german, /^KI: Claude \(claude\.ai\), Gemini \(gemini\.google\.com\)$/mu);
  assert.match(german, /fehlt das Eingabefeld\./u);
  assert.doesNotMatch(german + pageReport(['chatgpt'], 'en', '0.9.10', chrome, date), /github|https?:|X11|\/c\//iu);
  assert.equal(reportCopy('en').copy, 'Copy Report');
  assert.match(reportCopy('de').copied, /^Kopiert\. Füg den Bericht in eine E-Mail an hello@bleib\.dev ein\.$/u);
  assert.doesNotMatch(JSON.stringify([reportCopy('en'), reportCopy('de')]), /couldn’t copy|konnte .* nicht kopieren/u, 'a dead end');
});

test('loop 5: a Cloudflare, Turnstile or Google check page is a challenge, never a page change', async () => {
  const { challengePage } = await bundle('page-challenge');
  const page = (title, body = '') => ({ title, querySelector: selector => body && selector.split(', ').some(part => body.includes(part.replace(/[#.]/u, ''))) ? {} : null });
  assert.equal(challengePage(page('Just a moment...')), true);
  assert.equal(challengePage(page('ChatGPT', 'challenge-form')), true);
  assert.equal(challengePage(page('ChatGPT', 'cf-turnstile')), true);
  assert.equal(challengePage(page('ChatGPT')), false);
});

test('L10: an update queues each new default once, a fresh install queues nothing, and dismissing retires it', async () => {
  const news = await bundle('whats-new');
  const registry = [
    { id: 'old', version: '0.9.3', kind: 'new', text: { en: 'New: old.', de: 'Neu: alt.' } },
    { id: 'tab', version: '0.9.5', kind: 'new', text: { en: 'New: Tab.', de: 'Neu: Tab.' }, settings: 'settings' },
    { id: 'default', version: '0.10.0', kind: 'default-changed', text: { en: 'Changed.', de: 'Geändert.' } },
    { id: 'future', version: '0.11.0', kind: 'new', text: { en: 'Later.', de: 'Später.' } },
  ];
  assert.equal(news.compareVersions('0.10.0', '0.9.5'), 1);
  assert.equal(news.compareVersions('0.9.5', '0.9.5.0'), 0);
  const empty = { queue: [], seen: [] };
  const fresh = news.afterInstall(empty, 'install', undefined, '0.10.0', registry);
  assert.deepEqual(fresh, { queue: [], seen: ['old', 'tab', 'default'] });
  assert.equal(news.nextTell(fresh, registry), undefined);
  let state = news.afterInstall(empty, 'update', '0.9.4', '0.10.0', registry);
  assert.deepEqual(state.queue, ['tab', 'default']);
  assert.equal(news.afterInstall(state, 'update', '0.9.4', '0.10.0', registry).queue.length, 2, 'queued once');
  assert.equal(news.nextTell(state, registry).id, 'tab');
  state = news.dismissTell(state, 'tab');
  assert.equal(news.nextTell(state, registry).id, 'default');
  state = news.afterInstall(news.dismissTell(state, 'default'), 'update', '0.9.4', '0.11.0', registry);
  assert.deepEqual(state, { queue: ['future'], seen: ['tab', 'default'] }, 'a seen tell never returns');
  assert.deepEqual(news.afterInstall(empty, 'chrome_update', '0.9.4', '0.10.0', registry), empty);
  assert.deepEqual(news.whatsNewList('0.10.0', registry).map(entry => entry.id), ['default', 'tab', 'old']);
  assert.deepEqual(news.readWhatsNew({ queue: ['tab', 'evil', 'tab'], seen: 'x' }, registry), { queue: ['tab'], seen: [] });
});

test('L10: the shipped registry names a version and both languages, and a setting is a link, never directions', async () => {
  const { whatsNew, whatsNewReply, recordInstall, compareVersions } = await bundle('whats-new');
  const { placeRoute } = await bundle('bleib-places');
  for (const entry of whatsNew) {
    assert.match(entry.version, /^\d+\.\d+\.\d+$/u);
    assert.match(entry.text.en, entry.kind === 'new' ? /^New: .+\.$/u : /^Changed: .+\.$/u);
    assert.match(entry.text.de, entry.kind === 'new' ? /^Neu: .+\.$/u : /^Geändert: .+\.$/u);
    assert.doesNotMatch(entry.text.en + entry.text.de, /Change in Settings|Einstellungen/u, entry.id);
    if (entry.settings) assert.equal(placeRoute(entry.settings.split('/')[1]), entry.settings, entry.id);
  }
  const ids = whatsNew.map(entry => entry.id);
  const area = memoryArea();
  await recordInstall('update', '0.9.4', '0.9.5', area);
  const tell = await whatsNewReply({ action: 'whats-new' }, '0.9.5', area);
  assert.equal(tell.value.id, ids[0]);
  assert.deepEqual(await whatsNewReply({ action: 'whats-new-dismiss', id: 'nope' }, '0.9.5', area), { state: 'invalid' });
  for (const id of ids) assert.deepEqual(await whatsNewReply({ action: 'whats-new-dismiss', id }, '0.9.5', area), { state: 'updated' });
  assert.deepEqual(await whatsNewReply({ action: 'whats-new' }, '0.9.5', area), { state: 'quiet' });
  assert.deepEqual((await whatsNewReply({ action: 'whats-new-list' }, '0.9.5', area)).value.map(entry => entry.id),
    whatsNew.filter(entry => entry.version === '0.9.5').map(entry => entry.id));
  // Loop 2 P2-10: every version Settings names has its lines, newest first.
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const listed = (await whatsNewReply({ action: 'whats-new-list' }, version, area)).value;
  assert.ok(listed.some(entry => entry.version === '0.9.8'), 'What’s New has no 0.9.8 lines');
  assert.ok(listed.some(entry => entry.version === '0.9.9'), 'What’s New has no 0.9.9 lines');
  assert.deepEqual(listed.map(entry => entry.id), [...whatsNew].filter(entry => compareVersions(entry.version, version) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version)).map(entry => entry.id));
});

test('L3: draft reads after an edit wait for the paint, and anything that reads the draft settles them first, in order', async () => {
  const { afterPaint } = await bundle('after-paint');
  let scheduled;
  let schedules = 0;
  const queue = afterPaint(run => { schedules++; scheduled = run; });
  const order = [];
  queue.defer(() => order.push('input 1'));
  queue.defer(() => order.push('input 2'));
  assert.equal(schedules, 1, 'one paint callback for a burst');
  assert.deepEqual(order, []);
  queue.settle();
  assert.deepEqual(order, ['input 1', 'input 2'], 'the next key settles earlier edits before it reads');
  scheduled();
  assert.deepEqual(order, ['input 1', 'input 2'], 'a late paint callback has nothing left to run');
  queue.defer(() => order.push('input 3'));
  assert.equal(schedules, 2);
  scheduled();
  assert.deepEqual(order, ['input 1', 'input 2', 'input 3']);
});

test('L3: the ask changes only once typing pauses, and knows when newer typing took over', async () => {
  const { typingPauses, askPause } = await bundle('typing-pause');
  assert.equal(askPause, 250);
  let clock = 0;
  const waits = [];
  const pauses = typingPauses(250, () => clock, async ms => { waits.push(ms); clock += ms; });
  assert.equal(await pauses.settled(), true, 'nothing typed yet');
  assert.deepEqual(waits, []);
  pauses.typed();
  clock += 100;
  assert.equal(await pauses.settled(), true);
  assert.deepEqual(waits, [150]);
  const typedOn = typingPauses(250, () => clock, async ms => { clock += ms; if (waits.push(ms) === 2) typedOn.typed(); });
  typedOn.typed();
  assert.equal(await typedOn.settled(), false, 'typing during the wait hands the change to the newer check');
  assert.equal(waits.length, 3);
});

// Founder, loop 5: every label says whose thing it is. "Memory" alone reads as bleib's own, so a line that says a memory
// is on or off names the AI ("ChatGPT’s memory is off", "Claude’s own memory is still on"), or says "its"/"their"
// beside the AI's name. UI strings, What's New and the store notes.
test('L11: no bare "Memory on/off": every memory switch line says whose memory it is', async () => {
  const { readdir } = await import('node:fs/promises');
  const root = new URL('../', import.meta.url);
  const files = [];
  for (const folder of ['src', 'src/ui']) {
    for (const name of await readdir(new URL(folder + '/', root))) if (name.endsWith('.ts')) files.push(`${folder}/${name}`);
  }
  for (const folder of ['store', 'store/edge']) {
    for (const name of await readdir(new URL(folder + '/', root))) if (name.endsWith('.md')) files.push(`${folder}/${name}`);
  }
  files.push('CHROMEWEBSTORE.md');
  // "on"/"off" as the switch's state, not "memory on this device".
  const state = '(?=[.,;:!?)’"\'`]|\\s*$|\\s+(?:in|for|again|now|here|and|but|✓))';
  const english = new RegExp(`(\\S+\\s+)?\\b[Mm]emory (?:setting )?(?:is (?:still )?|was |stays )?(?:on|off)${state}`, 'gu');
  const german = new RegExp(`(\\S+\\s+)?\\bGedächtnis (?:ist (?:noch )?)?(?:an|aus)${state}`, 'gu');
  const owner = /(?:[’']s?|\bown|\beigenes?|\$\{[^}]+\})$/u;
  const pronoun = /^(?:its|their|ihr|ihre|sein|seine|deren)$/iu;
  const named = /ChatGPT|Claude|Gemini|\bAIs?\b|\bKIs?\b|\$\{/u;
  const found = [];
  for (const file of files) {
    const text = await readFile(new URL(file, root), 'utf8');
    // TypeScript: only string literals, never comments or code; Markdown: each line.
    const pieces = file.endsWith('.ts') ? text.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/gu) ?? [] : text.split('\n');
    for (const piece of pieces) {
      for (const pattern of [english, german]) {
        for (const match of piece.matchAll(pattern)) {
          const before = (match[1] ?? '').trim();
          if (owner.test(before) || owner.test(before.replace(/['"`}]+$/u, ''))) continue;
          if (pronoun.test(before) && named.test(piece)) continue;
          found.push(`${file}: ${piece.trim().slice(0, 140)}`);
        }
      }
    }
  }
  assert.deepEqual(found, [], 'a memory on/off line without its owner');
});
