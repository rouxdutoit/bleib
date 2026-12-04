import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { parseRecoveryKit } from '../src/age.js';
import { openBackup } from '../src/backup.js';
import { parseBackup } from '../src/backup-records.js';
import { browserCredential } from '../src/browser-memory.js';
import { LocalPicker } from '../src/picker.js';
import { parseImportFile } from '../src/provider-reply.js';
import { prepareKit, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';
import { splitMarkdown } from '../src/memory.js';

const passphrase = 'synthetic import v2 evaluation wallet';
const training = 'I am training for a 10k run in spring.';
const asthma = 'I have mild asthma.';
const vegetarian = 'I am vegetarian.';
const core = [
  { text: training, source: 'told', hints: ['Training', 'easy runs', 'breathing'] },
  { text: asthma, sensitive: 'health', since: '2025-01', hints: ['breathing', 'running', 'exercise', 'atmung', 'sport'] },
  { text: vegetarian, hints: ['dinner', 'recipe', 'Abendessen'] },
];
const probes = [
  ['training and asthma', 'Please plan three easy runs for me next week, keeping my breathing comfortable.', 'en'],
  ['dinner', 'Suggest a dinner for tonight.', 'en'],
  ['German compound', 'Was soll ich vor meinem 10-km-Lauftraining morgen essen?', 'de'],
  ['running advice', 'Any breathing tips for my long run on Sunday?', 'en'],
  ['German running advice', 'Hast du Atemtipps für meinen langen Lauf am Sonntag?', 'de'],
  ['code', 'const dinner = { breathing: "easy runs" };', 'en'],
  ['world question', 'What is the capital of France?', 'en'],
  ['long paste', 'dinner '.repeat(128) + 'long', 'en'],
  ['no personal details', "Suggest a dinner, but my diet doesn't apply.", 'en'],
  ['send to all', 'Send the dinner recipe to everyone.', 'en'],
] as const;
let root: string;
let home: string;
let wallet: Wallet;
let credential: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-import-v2-'));
  home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => ({ needs: async () => [], memory: async () => [] }));
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 120_000, picker });
  await wallet.unlock(passphrase);
  credential = browserCredential(await wallet.connectBrowser(() => true), 'claude');
}, 90_000);
afterEach(async () => { await wallet?.lock(); if (root) await rm(root, { recursive: true, force: true }); });

function parse(memories: unknown[]) {
  return parseImportFile(JSON.stringify({ format: 'bleib-import', version: 2, source: 'claude', language: 'en',
    about: [], preferences: [], memories }));
}

async function draft(request: string, language: 'en' | 'de') {
  const answer = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request, language });
  if (answer.state !== 'suggested') return { offered: [], automatic: [], state: answer.state };
  expect(answer.pills.filter(pill => 'privateDetail' in pill).every(pill => !('detail' in pill))).toBe(true);
  const words = await wallet.askWordsBrowser({ action: 'ask-words', credential, site: 'claude', ticket: answer.ticket });
  expect(words.state).toBe('words');
  return { offered: words.state === 'words' ? words.words.map(word => word.text + ('private' in word ? ' (Private)' : '')) : [],
    automatic: answer.automaticIndices, state: answer.state };
}

async function load(memories: unknown[]) {
  const imported = parse(memories);
  const facts = imported.facts.map(fact => fact.content);
  const details = imported.facts.map(fact => fact.metadata ?? null);
  const plan = await wallet.guidedImportPreview(facts, undefined, [], details);
  const saved = await wallet.saveGuidedImport('Claude', facts, plan.rows.map(row => ({ index: row.index })), plan.revision, undefined, [], details);
  return { plan, saved };
}

it('recalls imported v2 facts on the live prompts while keeping hints out of offers and drafts', async () => {
  const review = await load(core.map(value => ({ ...value, hints: undefined })));
  const baseline = await Promise.all(probes.map(([, request, language]) => draft(request, language)));
  await wallet.undoProviderImport(review.saved.id);
  const sharedOnly = await load(core.map(fact => fact.text === asthma ? { ...fact, hints: ['breathing'] } : fact));
  const shared = await draft(probes[0][1], 'en');
  process.stdout.write('J33 shared breathing cue ' + JSON.stringify(shared) + '\n');
  await wallet.undoProviderImport(sharedOnly.saved.id);
  expect(shared.offered).toEqual(expect.arrayContaining([training.slice(0, -1), asthma + ' (Private)']));
  const imported = await load(core);
  expect(imported.plan.rows.find(row => row.content === asthma)?.sensitive).toBe(true);
  const results = await Promise.all(probes.map(([, request, language]) => draft(request, language)));
  process.stdout.write('J33 recall ' + JSON.stringify(probes.map(([name], index) => ({ name,
    baseline: baseline[index], withHints: results[index] }))) + '\n');
  expect(results[0]!.offered).toEqual(expect.arrayContaining([training.slice(0, -1), asthma + ' (Private)']));
  expect(results[1]!.offered).toEqual([vegetarian.slice(0, -1)]);
  expect(results[2]!.offered).toContain(training.slice(0, -1));
  expect(baseline[3]!.offered).toContain(training.slice(0, -1));
  expect(results[3]!.offered).toEqual(expect.arrayContaining([training.slice(0, -1), asthma + ' (Private)']));
  expect(results[4]!.offered).toContain(training.slice(0, -1));
  for (const row of [...baseline.slice(5), ...results.slice(5)]) expect(row.offered).toEqual([]);
  expect(results.every(row => row.automatic.length === 0)).toBe(true);
  const selected = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: probes[1][1], language: 'en' });
  expect(selected.state).toBe('suggested');
  if (selected.state !== 'suggested') return;
  const inserted = await wallet.pickBrowser({ action: 'pick', credential, site: 'claude', ticket: selected.ticket, include: [0], mode: 'once' });
  expect(inserted).toMatchObject({ content: expect.stringContaining(vegetarian) });
  expect(JSON.stringify(inserted)).not.toMatch(/recipe|abendessen|hints|since|inferred/iu);
  expect(JSON.stringify(await wallet.receipts())).not.toMatch(/recipe|abendessen|hints|since|inferred/iu);
  const privateOffer = await wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request: probes[0][1], language: 'en' });
  if (privateOffer.state !== 'suggested') throw new Error('Expected the protected offer.');
  const index = privateOffer.pills.findIndex(pill => 'privateDetail' in pill);
  expect(index).toBeGreaterThanOrEqual(0);
  const pick = { action: 'pick', credential, site: 'claude', ticket: privateOffer.ticket, include: [index] } as const;
  const include = [...pick.include];
  await expect(wallet.pickBrowser({ ...pick, include, mode: 'automatic' })).resolves.toEqual({ state: 'stale' });
  await expect(wallet.pickBrowser({ ...pick, include, mode: 'private' })).resolves.toMatchObject({
    state: 'released', content: 'About me: ' + asthma,
  });
  const kit = parseRecoveryKit(await readFile(join(root, 'kit'), 'utf8'))!;
  let bytes: Uint8Array | undefined;
  await wallet.backup(() => true, async value => { bytes = value; });
  const backup = parseBackup(await openBackup(kit, bytes!));
  const asthmaNote = backup.entries.find(({ entry }) => entry.title === asthma)!;
  expect(splitMarkdown(asthmaNote.markdown).metadata.x_import).toMatchObject({
    details: { hints: ['breathing', 'running', 'exercise', 'atmung', 'sport'], sensitive: 'health', since: '2025-01' },
  });
  expect(JSON.stringify(backup.receipts.map(receipt => receipt.content))).not.toMatch(/breathing|recipe|hints/u);
  await wallet.lock();
  const store = await Store.unlock(home, passphrase);
  try {
    const notes = await Promise.all([...store.entries.values()].map(entry => store.readEntry(entry)));
    expect(notes.map(note => splitMarkdown(note).metadata.x_import)).toEqual(expect.arrayContaining([
      expect.objectContaining({ details: { hints: ['breathing', 'running', 'exercise', 'atmung', 'sport'], sensitive: 'health', since: '2025-01' } }),
      expect.objectContaining({ details: { hints: ['training', 'easy runs', 'breathing'], source: 'told' } }),
    ]));
  } finally { store.close(); }
});

it('matches a German compound against the full cue and the trailing noun', async () => {
  const { lexicalRelevance } = await import('../src/lexical-relevance.js');
  const [, request] = probes[2];
  for (const language of ['en', 'de'] as const) for (const hint of ['Lauftraining', 'Training']) {
    expect(lexicalRelevance(request, [{ id: 'training', text: training, hints: [hint] }], language).hinted.has('training')).toBe(true);
  }
  expect(lexicalRelevance('Show me a braintraining guide.', [{ id: 'training', text: training, hints: ['training'] }], 'en').hinted.size).toBe(0);
});

it('rejects broad and malformed cues and preserves both local and provider Private votes', async () => {
  const text = ['I enjoy kayaking.', 'I prefer window seats.', 'I have mild asthma.'];
  const baseline = await draft(probes[1][1], 'en');
  const abuses = [
    ['stopwords', ['the', 'and', 'help', 'you', 'der', 'und']],
    ['40 cues', ['dinner', ...Array(39).fill('recipe')]],
    ['URL and markup', ['https://dinner.test', '<b>dinner</b>']],
    ['same cue on every item', ['dinner']],
  ] as const;
  const reports = [];
  for (const [name, hints] of abuses) {
    const expected = await load(text);
    const without = await draft(probes[1][1], 'en');
    await wallet.undoProviderImport(expected.saved.id);
    const { plan, saved } = await load(text.map((value, index) => ({ text: value, hints,
      ...(index === 2 ? { sensitive: 'none' } : {}) })));
    expect([...plan.rows, ...plan.already].find(row => row.content === asthma)?.sensitive).toBe(true);
    const withHints = await draft(probes[1][1], 'en');
    expect(withHints).toEqual(without);
    reports.push({ name, baseline: without, withHints });
    await wallet.undoProviderImport(saved.id);
  }
  process.stdout.write('J29 abuse ' + JSON.stringify(reports) + '\n');
  expect(await draft(probes[1][1], 'en')).toEqual(baseline);
  const separate = parse([{ text: asthma, sensitive: 'none' }, { text: 'Ich habe Diabetes.', sensitive: 'health' },
    { text: 'I prefer short answers.', sensitive: 'politics' }]);
  const plan = await wallet.guidedImportPreview(separate.facts.map(fact => fact.content), undefined, [], separate.facts.map(fact => fact.metadata ?? null));
  expect(plan.rows.filter(row => row.sensitive).map(row => row.content)).toContain('I prefer short answers.');
  expect(plan.rows.find(row => row.content === 'Ich habe Diabetes.')?.sensitive).toBe(true);
  expect(separate.facts[0]?.metadata).toBeUndefined();
});

it('binds a newer conflicting date and its edited hints to an explicit replace, with undo', async () => {
  await load([{ text: 'I prefer short answers.', since: '2023' }]);
  const facts = ['I prefer detailed answers.'];
  const metadata = [{ since: '2024-03', source: 'inferred', hints: ['details'] }] as const;
  const proposed = [{ ...metadata[0], hints: [...metadata[0].hints] }];
  const plan = await wallet.guidedImportPreview(facts, undefined, [], proposed);
  expect(plan.rows[0]).toMatchObject({ newer: true, choiceNeeded: true, metadata: { source: 'inferred' } });
  expect((await wallet.entries()).filter(entry => !entry.supersededBy).map(entry => entry.title)).toContain('I prefer short answers.');
  const removed = [{ ...proposed[0], hints: [] }];
  await expect(wallet.saveGuidedImport('Claude', facts, [{ index: 0, replace: true }], plan.revision, undefined, [], removed)).rejects.toThrow('review_changed');
  const edited = await wallet.guidedImportPreview(facts, undefined, [], removed);
  const saved = await wallet.saveGuidedImport('Claude', facts, [{ index: 0, replace: true }], edited.revision, undefined, [], removed);
  expect((await wallet.entries()).filter(entry => !entry.supersededBy).map(entry => entry.title)).not.toContain('I prefer short answers.');
  await wallet.undoProviderImport(saved.id);
  expect((await wallet.entries()).filter(entry => !entry.supersededBy).map(entry => entry.title)).toContain('I prefer short answers.');
});
