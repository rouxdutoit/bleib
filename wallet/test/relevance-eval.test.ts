import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { kinds } from '../src/domain.js';
import { splitMarkdown } from '../src/memory.js';
import { LocalPicker } from '../src/picker.js';
import { suggestBrowser } from '../src/browser-suggestions.js';
import { prepareKit, Store } from '../src/store.js';
import { Wallet } from '../src/wallet.js';
import { reuseRankingReads } from './fixtures/ranking-reads.js';
import { corpus } from './fixtures/real-shaped-corpus.js';
import { negativeTasks, positiveTasks, type RelevanceTask } from './fixtures/relevance-tasks.js';

// LOOPFIX 6 P0-1 (real-site finding 13): the synthetic real-shaped export is imported as the reveal saves it by default
// (past questions unticked), and every labelled task is asked with no picker model, as a release build runs. The ask
// offers at most three details; target ≥ 0.8 precision on what it offers, and nothing at all on plain questions, code
// and long pastes.
const passphrase = 'synthetic relevance evaluation wallet';
let root: string;
let store: Store;
let reads: ReturnType<typeof reuseRankingReads> | undefined;
const idOf = new Map<string, string>();

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-relevance-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => ({ needs: async () => [], memory: async () => [] }));
  const wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000, picker });
  await wallet.unlock(passphrase);
  const facts = corpus.map(item => item.text);
  const plan = await wallet.guidedImportPreview(facts);
  // What the reveal ticks by itself: everything but past questions, secrets and instructions. A line that differs from
  // another (two jobs) is kept as both, one of the person's choices.
  const ticked = plan.rows.filter(row => !row.pastQuestion && !row.secret && !row.steering);
  expect(plan.rows.filter(row => row.pastQuestion).length).toBe(corpus.filter(item => item.asked).length);
  await wallet.saveGuidedImport('ChatGPT', facts, ticked.map(row => ({ index: row.index })), plan.revision);
  await wallet.lock();
  store = await Store.unlock(home, passphrase);
  reads = reuseRankingReads(store);
  for (const entry of store.entries.values()) {
    const body = splitMarkdown(await store.readEntry(entry)).body.trim();
    const line = corpus.find(item => item.text === body);
    if (line) idOf.set(entry.id, line.id);
  }
}, 120_000);
afterAll(async () => { reads?.mockRestore(); store?.close(); await rm(root, { recursive: true, force: true }); });

async function offered({ task, language }: RelevanceTask) {
  const result = await suggestBrowser(store, { purpose: 'Use from bleib', kinds: [...kinds], question: task, language }, Date.now());
  if (process.env.BLEIB_EVAL_DEBUG) for (const skip of result.projection.skipped ?? []) process.stdout.write(`skipped ${task}: ${idOf.get(skip.entry.id)} ${skip.reason}\n`);
  return result.projection.entries.map(ref => idOf.get(ref.id) ?? ref.id);
}

export async function relevanceReport() {
  let shown = 0; let right = 0; let wanted = 0; let found = 0; let answered = 0;
  const misses: string[] = [];
  const nearMisses: string[] = [];
  for (const item of positiveTasks) {
    const ids = await offered(item);
    const good = ids.filter(id => item.relevant.includes(id));
    for (const id of ids.filter(id => item.never?.includes(id))) nearMisses.push(`${item.task} → ${id}`);
    shown += ids.length; right += good.length;
    wanted += Math.min(item.relevant.length, 3); found += good.length;
    if (ids.length) answered++;
    if (ids.length > good.length || !ids.length) misses.push(`${item.task} → [${ids.join(', ')}]`);
  }
  const falsePositives: string[] = [];
  for (const item of negativeTasks) {
    const ids = await offered(item);
    if (ids.length) falsePositives.push(`${item.task.slice(0, 60)} → [${ids.join(', ')}]`);
  }
  return { tasks: positiveTasks.length, negatives: negativeTasks.length, precision: right / (shown || 1), recall: found / wanted,
    answered: answered / positiveTasks.length, falsePositives, nearMisses, misses };
}

it('offers relevant memories, slot or not: ≥ 0.9 precision at three, no offer on questions, code or pastes (P0-1, LOOPFIX 7)', async () => {
  const report = await relevanceReport();
  process.stdout.write(`relevance ${JSON.stringify(report, null, 1)}\n`);
  expect(positiveTasks.length).toBeGreaterThanOrEqual(60);
  expect(report.precision).toBeGreaterThanOrEqual(0.9);
  expect(report.nearMisses).toEqual([]);
  expect(report.recall).toBeGreaterThanOrEqual(0.6);
  expect(report.answered).toBeGreaterThanOrEqual(0.9);
  expect(report.falsePositives).toEqual([]);
}, 120_000);

// Re-test of 0.9.11, N13 and N14: "book" the noun meets reading, not the seat someone books; any meal or shop meets the
// diet line.
it('offers the reading line for a book and the diet line for every meal and shop (N13, N14)', async () => {
  const find = (task: string) => positiveTasks.find(item => item.task === task)!;
  for (const task of ['Recommend a book for tonight', 'Empfiehl mir ein Buch für heute Abend']) {
    const ids = await offered(find(task));
    expect(ids, task).toContain('p11');
    expect(ids, task).not.toContain('p09');
  }
  for (const task of ['Plan dinner for Saturday', 'Plane ein Abendessen für Samstag', 'What should I cook tonight?', 'Make a shopping list for this week',
    'Was soll ich heute Abend kochen?', 'Erstelle eine Einkaufsliste für die Woche']) expect(await offered(find(task)), task).toContain('p71');
  expect(await offered(find('Book a flight to Tokyo'))).toContain('p09');
});

it('offers at most three details', async () => {
  for (const item of positiveTasks) expect((await offered(item)).length, item.task).toBeLessThanOrEqual(3);
}, 120_000);

it('matches a dentist visit to appointments in English and German while keeping unrelated visits out', async () => {
  for (const item of positiveTasks.filter(task => task.relevant.includes('dentist-visit'))) {
    const ids = await offered(item);
    expect(ids, item.task).toContain('dentist-visit');
    expect(ids, item.task).not.toContain('museum-visit');
  }
  expect(await offered({ task: 'What should I bring to my haircut appointment?', language: 'en', relevant: [] }))
    .not.toContain('dentist-visit');
});
