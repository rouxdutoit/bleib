import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { mergeBackup, planBackupMerge } from '../src/backup-merge.js';
import type { BackupContents } from '../src/backup-records.js';
import { activeMemory, availableToProvider } from '../src/memory.js';
import { suggestBrowser } from '../src/browser-suggestions.js';
import { kindSchema } from '../src/request-schema.js';
import { kinds, type Ask } from '../src/domain.js';
import { formatMemory } from '../src/memory.js';
import { openMiniLM } from '../src/minilm.js';
import { highConfidence } from '../src/picker-learning.js';
import { memorySlot, type SlotScore } from '../src/picker.js';
import { isSlot } from '../src/slots.js';
import { applyGuidedImport, importDetails, planGuidedImport, settleImport, undoImport, type ProviderDetail } from '../src/provider-import.js';
import { prepareKit, Store } from '../src/store.js';
import { reuseRankingReads } from './fixtures/ranking-reads.js';

const passphrase = 'synthetic local import fixture';
const now = Date.parse('2026-11-26T12:00:00Z');
const fixtures = new URL('./fixtures/', import.meta.url);

async function withStore(run: (store: Store) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'bleib-provider-import-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const store = await Store.unlock(home, passphrase);
  try { await run(store); } finally { store.close(); await rm(root, { recursive: true, force: true }); }
}

const fixture = async () => (JSON.parse(await readFile(new URL('provider-export-303.json', fixtures), 'utf8')) as [string, string, number][])
  .filter(([role]) => role === 'user').map(([, content, time]): ProviderDetail => ({ content, source: 'chat', observedAt: time * 1000 }));

async function tsv(name: string): Promise<Record<string, string>[]> {
  const [head, ...lines] = (await readFile(new URL('picker/' + name + '.tsv', fixtures), 'utf8')).trimEnd().split('\n');
  return lines.map(line => Object.fromEntries(line.split('\t').map((value, index) => [head!.split('\t')[index], value])));
}

it('merges exact and dated superseded memories, reviews sensitive ones and undoes an import without touching other memories', async () => {
  await withStore(async store => {
    const classify = (text: string) => memorySlot(text);
    const fromChat = (content: string, observedAt: number): ProviderDetail => ({ content, observedAt, source: 'chat' });
    const original = await importDetails(store, 'Claude', [fromChat('I prefer aisle seats.', 1700000000000)], now, classify);
    const active = () => [...store.entries.values()].filter(item => !item.supersededBy);
    const before = active()[0]!;
    const newer = await importDetails(store, 'ChatGPT', [
      fromChat('I prefer window seats.', 1701000000000),
      fromChat('Ich bevorzuge einen Fensterplatz.', 1700500000000),
      fromChat('I prefer window seats', 1700800000000),
      fromChat('I live in Berlin.', 1700000000000), fromChat('Ich wohne in Hamburg.', 1701000000000),
      fromChat('I have asthma.', 1701000000000), fromChat('I prefer coffee today.', 1701000000000),
    ], now, classify);
    expect(original.summary).toMatchObject({ kept: 1 });
    // A home city is an everyday fact: the newer one replaces the older at once; only the health detail waits for review.
    expect(newer.summary).toMatchObject({ found: 6, kept: 2, sensitive: 1, merged: 3 });
    expect(active().map(entry => entry.title).sort()).toEqual(['I prefer window seats.', 'Ich wohne in Hamburg.']);
    expect([...store.entries.values()].filter(entry => entry.supersededBy).map(entry => entry.title).sort())
      .toEqual(['I live in Berlin.', 'I prefer aisle seats.', 'Ich bevorzuge einen Fensterplatz.']);
    expect(active()).toContainEqual(expect.objectContaining({ title: 'Ich wohne in Hamburg.', sensitive: false }));
    const asthma = [...store.proposals.values()].find(item => item.kind === 'health')!;
    await settleImport(store, newer.summary.id, 'remove', now, classify, asthma.id);
    const kept = await settleImport(store, newer.summary.id, 'keep', now, classify);
    newer.undo.entries.push(...kept);
    expect(store.proposals.size).toBe(0);
    await undoImport(store, newer.summary.id, newer.undo, now);
    expect([...store.entries.values()]).toEqual([before]);
    const undated = await importDetails(store, 'Claude', [
      { content: 'I prefer short answers.', source: 'memory' },
      { content: 'Ich bevorzuge lange Antworten.', source: 'memory', observedAt: now + 86_400_000 },
    ], now, classify);
    expect(undated.summary).toMatchObject({ found: 2, kept: 0, sensitive: 2, merged: 0 });
    expect([...store.entries.values()]).toEqual([before]);
    await settleImport(store, undated.summary.id, 'remove', now, classify);
    expect(store.proposals.size).toBe(0);
  });
});

it('measures the shipped picker on the same 152 held-out drafts before and after a large bilingual import', async () => {
  await withStore(async store => {
    const picker = await openMiniLM();
    try {
      const baseline = await tsv('memories');
      const originalIds = new Map<string, string>();
      for (const row of baseline) {
        const id = randomUUID();
        originalIds.set(row.id!, id);
        const kind = kindSchema.parse(row.kind);
        const title = row.text!;
        const sensitive = row.policy !== 'ordinary';
        const time = new Date(now).toISOString();
        const entry = await store.putEntry({ id, kind, title, sensitive, version: 1, slot: await memorySlot(title, picker) },
          formatMemory(title, {}, { id, title, kind, sensitive, updated: time, created: time }));
        await store.commit({ entries: [entry] });
      }
      const examples: { ask: Ask & { language: 'en' | 'de' }; expected: string[]; scores: SlotScore[] }[] = [];
      for (const row of (await tsv('drafts')).filter(item => item.split === 'test')) {
        for (const language of ['en', 'de'] as const) {
          const question = row[language]!;
          const expected = row.relevant === '-' ? [] : row.relevant!.split(',').map(id => originalIds.get(id)!);
          examples.push({ ask: { purpose: 'Fixture', kinds: [...kinds], question, language }, expected,
            scores: await picker.needs(question, language) });
        }
      }
      const score = async () => {
        const metrics = { right: 0, wrong: 0, expected: 0, highRight: 0, highWrong: 0 };
        const reads = reuseRankingReads(store);
        try {
          for (const { ask, expected, scores } of examples) {
            // This held-out comparison measures the model independently of authored task rules and the lexical tier.
            const { projection, scored } = await suggestBrowser(store, ask, now, scores, false, undefined, undefined, [], false);
            metrics.expected += expected.length;
            for (const [index, entry] of projection.entries.entries()) {
              const correct = expected.includes(entry.id);
              metrics[correct ? 'right' : 'wrong']++;
              const slot = store.entries.get(entry.id)?.slot;
              const confidence = scored.find(pick => slot && isSlot(slot) && pick.slot === slot && highConfidence({}, pick, ask.language));
              if (confidence && !projection.sensitiveKinds.includes(projection.releasedKinds[index]!)) {
                metrics[correct ? 'highRight' : 'highWrong']++;
              }
            }
          }
        } finally {
          reads.mockRestore();
        }
        return metrics;
      };
      const before = await score();
      const original = baseline.length;
      const classify = (content: string) => memorySlot(content, picker);
      const { summary } = await importDetails(store, 'ChatGPT', await fixture(), now, classify);
      await settleImport(store, summary.id, 'keep', now, classify);
      const total = [...store.entries.values()].filter(entry => !entry.supersededBy).length;
      const after = await score();
      console.log(JSON.stringify({ original, total, summary, before, after }));
      expect(original).toBe(40);
      expect(total).toBeGreaterThanOrEqual(300);
      expect(total).toBeLessThan(330);
      expect(after.right / (after.right + after.wrong)).toBeGreaterThanOrEqual(before.right / (before.right + before.wrong));
      expect(after.highWrong).toBe(0);
    } finally { await picker.close(); }
  });
}, 120_000);

it('merges structured backup notes without widening provider, owner-only or validity limits', async () => {
  await withStore(async store => {
    const fixtures = [
      { title: 'Scoped', providerScope: 'claude' as const, metadata: {} },
      { title: 'Owner only', ownerOnly: true, sensitive: true, metadata: {} },
      { title: 'Expired', metadata: { valid_until: '2026-10-01' } },
      { title: 'Ordinary', metadata: {} },
    ];
    const entries = await Promise.all(fixtures.map(async ({ title, metadata, ...restrictions }) => {
      const row = { id: randomUUID(), version: 1, title, kind: 'preferences' as const, sensitive: false, ...restrictions };
      const markdown = formatMemory(`${title} memory.`, metadata, { ...row, created: '2026-10-01', updated: '2026-10-01' });
      const entry = await store.putEntry(row, markdown);
      return { entry, markdown };
    }));
    const backup: BackupContents = { entries, privateKinds: [], receipts: [], rules: [], proposals: [] };
    const plan = await planBackupMerge(store, backup);
    expect(plan.omitted).toBe(0);
    const [scoped, privateRow, expired, normal] = await mergeBackup(store, backup, plan.revision, now);
    expect(availableToProvider(scoped!, 'claude')).toBe(true);
    expect(availableToProvider(scoped!, 'chatgpt')).toBe(false);
    expect(await activeMemory(store, privateRow!, now)).toBeUndefined();
    expect(await activeMemory(store, expired!, now)).toBeUndefined();
    expect(await activeMemory(store, normal!, now)).toBe('Ordinary memory.');
    expect((await planBackupMerge(store, backup)).omitted).toBe(4);
  });
});

it('adds every new memory from a large backup in one merge, and none twice', async () => {
  await withStore(async store => {
    const entries = [];
    for (let index = 0; index < 250; index++) {
      const row = { id: randomUUID(), version: 1, title: `Fixture ${index}`, kind: 'preferences' as const, sensitive: false };
      const markdown = formatMemory(`Synthetic fixture memory ${index}.`, {}, { ...row, created: '2026-10-01', updated: '2026-10-01' });
      const file = `${row.id}.1.${randomUUID()}.md.age`;
      const digest = createHash('sha256').update(markdown).digest('hex');
      entries.push({ entry: { ...row, file, digest }, markdown });
    }
    const backup: BackupContents = { entries, privateKinds: [], receipts: [], rules: [], proposals: [] };
    const plan = await planBackupMerge(store, backup);
    expect(plan.rows).toHaveLength(250);
    expect(plan.omitted).toBe(0);
    expect(await mergeBackup(store, backup, plan.revision, now)).toHaveLength(250);
    const again = await planBackupMerge(store, backup);
    expect(again.rows).toHaveLength(0);
    expect(again.omitted).toBe(250);
  });
});

it('keeps unplaced guided imports private independently of their default category', async () => {
  await withStore(async store => {
    const facts = ['The fixture uses the Quendra variation.', 'I prefer concise answers.'];
    const plan = await planGuidedImport(store, facts);
    expect(plan.rows.map(({ sensitive }) => sensitive)).toEqual([true, false]);
    const { undo } = await applyGuidedImport(store, 'ChatGPT', facts, [{ index: 0 }, { index: 1 }],
      plan.revision, now, async () => 'unclassified');
    expect(undo.entries.map(({ sensitive, ownerOnly }) => [sensitive, ownerOnly])).toEqual([[true, undefined], [false, undefined]]);
  });
});

it('commits guided arrivals with private review and never counts a repeated Claude reply as a save', async () => {
  await withStore(async store => {
    const facts = ['I prefer aisle seats.', 'I have asthma.'];
    const classify = (text: string) => memorySlot(text);
    const first = await planGuidedImport(store, facts);
    const { summary } = await applyGuidedImport(store, 'Claude', facts, [{ index: 0 }, { index: 1, review: true }],
      first.revision, now, classify);
    expect(summary).toMatchObject({ kept: 1, sensitive: 1 });
    expect([...store.entries.values()].map(item => item.title)).toEqual([facts[0]]);
    expect([...store.proposals.values()]).toMatchObject([{ agent: 'Claude', importId: summary.id, content: facts[1] }]);
    const second = await planGuidedImport(store, facts);
    const duplicate = await applyGuidedImport(store, 'Claude', facts, [{ index: 1, review: true }], second.revision, now, classify);
    expect(duplicate.summary).toMatchObject({ kept: 0, sensitive: 0 });
    expect(store.proposals.size).toBe(1);
    const kept = await settleImport(store, summary.id, 'keep', now, classify);
    expect(kept).toMatchObject([{ sensitive: true, title: facts[1] }]);
    expect(store.proposals.size).toBe(0);
  });
});
